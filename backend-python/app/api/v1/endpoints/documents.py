from typing import Dict, List
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import delete, desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.deps import get_current_user, require_instructor
from app.core.database import get_db
from app.models.document import Document, DocumentComment
from app.models.user import User
from app.schemas.document import CommentCreateRequest, CommentResponse, DocumentResponse
from app.services.storage import StorageService
from app.services.telemetry import telemetry

router = APIRouter(prefix="/documents", tags=["Documents"])


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    classroom_id: str = Form(...),
    title: str = Form(...),
    module_name: str = Form("General"),
    file: UploadFile = File(...),
    instructor: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> DocumentResponse:
    """Upload a lecture PDF, slide deck, or problem set (Instructor only)."""
    data = await file.read()
    storage = StorageService()
    storage_key = storage.save_bytes(file.filename or "document.pdf", data, subdir="documents")

    doc = Document(
        classroom_id=classroom_id,
        module_name=module_name,
        title=title,
        file_path=storage_key,
        content_type=file.content_type or "application/pdf",
        uploaded_by=instructor.id,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)
    return DocumentResponse.model_validate(doc)


@router.get("/classroom/{classroom_id}", response_model=List[DocumentResponse])
async def list_documents(
    classroom_id: str,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[DocumentResponse]:
    """List documents in a classroom grouped/ordered by creation."""
    res = await db.execute(
        select(Document).where(Document.classroom_id == classroom_id).order_by(desc(Document.created_at))
    )
    return [DocumentResponse.model_validate(d) for d in res.scalars().all()]


@router.get("/{document_id}/download")
async def download_document(
    document_id: str,
    download: bool = False,
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    """Stream document file for in-browser PDF viewing or download."""
    res = await db.execute(select(Document).where(Document.id == document_id))
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    storage = StorageService()
    file_path = storage.resolve_path(doc.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file missing")

    media_type = "application/pdf" if file_path.suffix.lower() == ".pdf" else doc.content_type
    disposition = "attachment" if download else "inline"

    telemetry.emit_background(
        topic="veloclass.document.events",
        event_type="document_viewed",
        class_id=doc.classroom_id,
        user_id="anonymous",
        session_id=doc.id,
        payload={"document_id": doc.id, "title": doc.title, "view_seconds": 60},
    )
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        filename=file_path.name,
        content_disposition_type=disposition,
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: str,
    _: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a document, its comments, and its stored file (Instructor only)."""
    res = await db.execute(select(Document).where(Document.id == document_id))
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    await db.execute(delete(DocumentComment).where(DocumentComment.document_id == document_id))
    await db.delete(doc)
    await db.commit()

    storage = StorageService()
    file_path = storage.resolve_path(doc.file_path)
    file_path.unlink(missing_ok=True)


@router.get("/{document_id}/comments", response_model=List[CommentResponse])
async def list_document_comments(
    document_id: str,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[CommentResponse]:
    """Return nested threaded comments for a document."""
    res = await db.execute(
        select(DocumentComment, User)
        .join(User, User.id == DocumentComment.author_id)
        .where(DocumentComment.document_id == document_id)
        .order_by(DocumentComment.created_at)
    )
    rows = res.all()

    nodes: Dict[str, CommentResponse] = {}
    roots: List[CommentResponse] = []

    for comment, user in rows:
        node = CommentResponse(
            id=comment.id,
            document_id=comment.document_id,
            author_id=comment.author_id,
            author_name=user.full_name,
            author_role=user.role.value,
            parent_id=comment.parent_id,
            content=comment.content,
            upvotes=comment.upvotes,
            is_verified_answer=comment.is_verified_answer,
            created_at=comment.created_at,
            replies=[],
        )
        nodes[node.id] = node

    for node in nodes.values():
        if node.parent_id and node.parent_id in nodes:
            nodes[node.parent_id].replies.append(node)
        else:
            roots.append(node)

    return roots


@router.post("/{document_id}/comments", response_model=CommentResponse, status_code=status.HTTP_201_CREATED)
async def create_document_comment(
    document_id: str,
    payload: CommentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CommentResponse:
    """Post a new comment or nested reply under a document."""
    doc_res = await db.execute(select(Document).where(Document.id == document_id))
    if not doc_res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    if payload.parent_id:
        parent_res = await db.execute(
            select(DocumentComment).where(
                DocumentComment.id == payload.parent_id,
                DocumentComment.document_id == document_id,
            )
        )
        if not parent_res.scalar_one_or_none():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent comment not found")

    comment = DocumentComment(
        document_id=document_id,
        author_id=current_user.id,
        parent_id=payload.parent_id,
        content=payload.content,
    )
    db.add(comment)
    await db.commit()
    await db.refresh(comment)

    return CommentResponse(
        id=comment.id,
        document_id=comment.document_id,
        author_id=comment.author_id,
        author_name=current_user.full_name,
        author_role=current_user.role.value,
        parent_id=comment.parent_id,
        content=comment.content,
        upvotes=comment.upvotes,
        is_verified_answer=comment.is_verified_answer,
        created_at=comment.created_at,
        replies=[],
    )


@router.post("/comments/{comment_id}/upvote", response_model=CommentResponse)
async def upvote_comment(
    comment_id: str,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CommentResponse:
    """Increment helpful upvote count on a comment."""
    res = await db.execute(
        select(DocumentComment, User)
        .join(User, User.id == DocumentComment.author_id)
        .where(DocumentComment.id == comment_id)
    )
    row = res.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found")

    comment, user = row
    comment.upvotes += 1
    await db.commit()
    await db.refresh(comment)

    return CommentResponse(
        id=comment.id,
        document_id=comment.document_id,
        author_id=comment.author_id,
        author_name=user.full_name,
        author_role=user.role.value,
        parent_id=comment.parent_id,
        content=comment.content,
        upvotes=comment.upvotes,
        is_verified_answer=comment.is_verified_answer,
        created_at=comment.created_at,
        replies=[],
    )


@router.post("/comments/{comment_id}/verify", response_model=CommentResponse)
async def toggle_verify_comment(
    comment_id: str,
    verified: bool = True,
    _: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> CommentResponse:
    """Mark or unmark a comment with the Instructor 'Verified Answer' badge."""
    res = await db.execute(
        select(DocumentComment, User)
        .join(User, User.id == DocumentComment.author_id)
        .where(DocumentComment.id == comment_id)
    )
    row = res.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found")

    comment, user = row
    comment.is_verified_answer = verified
    await db.commit()
    await db.refresh(comment)

    return CommentResponse(
        id=comment.id,
        document_id=comment.document_id,
        author_id=comment.author_id,
        author_name=user.full_name,
        author_role=user.role.value,
        parent_id=comment.parent_id,
        content=comment.content,
        upvotes=comment.upvotes,
        is_verified_answer=comment.is_verified_answer,
        created_at=comment.created_at,
        replies=[],
    )
