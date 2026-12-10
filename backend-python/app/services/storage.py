from pathlib import Path
import uuid
from app.core.config import get_settings

settings = get_settings()


class StorageService:
    """File storage service supporting local filesystem (and S3/MinIO extension)."""

    def __init__(self, base_path: str | None = None) -> None:
        self.base_dir = Path(base_path or settings.LOCAL_STORAGE_PATH)
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def save_bytes(self, filename: str, data: bytes, subdir: str = "uploads") -> str:
        """Persist binary content and return the relative storage key."""
        target_dir = self.base_dir / subdir
        target_dir.mkdir(parents=True, exist_ok=True)
        safe_name = Path(filename).name
        unique_name = f"{uuid.uuid4().hex}_{safe_name}"
        full_path = target_dir / unique_name
        full_path.write_bytes(data)
        return f"{subdir}/{unique_name}"

    def resolve_path(self, storage_key: str) -> Path:
        """Resolve a relative storage key to an absolute path inside base_dir."""
        resolved = (self.base_dir / storage_key).resolve()
        if not str(resolved).startswith(str(self.base_dir.resolve())):
            raise ValueError("Invalid storage path traversal")
        return resolved
