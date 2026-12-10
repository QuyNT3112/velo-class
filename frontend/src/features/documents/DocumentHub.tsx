'use client';

import React, { useEffect, useState } from 'react';
import { BadgeCheck, FileText, FileUp, MessageSquare, ThumbsUp } from 'lucide-react';
import { api } from '@/lib/api';
import type { DocumentComment, DocumentItem, User } from '@/types';

interface DocumentHubProps {
  classroomId: string;
  token: string;
  currentUser: User;
}

function CommentNode({
  comment,
  currentUser,
  onReply,
  onUpvote,
  onVerify,
}: {
  comment: DocumentComment;
  currentUser: User;
  onReply: (parentId: string, text: string) => void;
  onUpvote: (commentId: string) => void;
  onVerify: (commentId: string, verified: boolean) => void;
}) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');

  return (
    <div className="border-l-2 border-slate-200 pl-3 dark:border-slate-700">
      <div className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold">
            <span>{comment.author_name}</span>
            {comment.is_verified_answer && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <BadgeCheck className="h-3 w-3" /> Verified Answer
              </span>
            )}
          </div>
          <span className="text-[10px] text-slate-400">
            {new Date(comment.created_at).toLocaleDateString()}
          </span>
        </div>
        <p className="mt-1 text-slate-700 dark:text-slate-200">{comment.content}</p>
        <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
          <button
            type="button"
            onClick={() => onUpvote(comment.id)}
            className="flex items-center gap-1 hover:text-indigo-600"
          >
            <ThumbsUp className="h-3 w-3" /> {comment.upvotes}
          </button>
          <button
            type="button"
            onClick={() => setReplyOpen(!replyOpen)}
            className="hover:text-indigo-600"
          >
            Reply
          </button>
          {currentUser.role === 'INSTRUCTOR' && (
            <button
              type="button"
              onClick={() => onVerify(comment.id, !comment.is_verified_answer)}
              className="text-emerald-600 hover:underline"
            >
              {comment.is_verified_answer ? 'Unverify' : 'Mark Verified'}
            </button>
          )}
        </div>
      </div>

      {replyOpen && (
        <div className="mt-2 flex gap-2">
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Write a reply..."
            className="flex-1 rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
          />
          <button
            type="button"
            onClick={() => {
              if (!replyText.trim()) return;
              onReply(comment.id, replyText.trim());
              setReplyText('');
              setReplyOpen(false);
            }}
            className="rounded bg-indigo-600 px-2.5 py-1 text-xs text-white"
          >
            Send
          </button>
        </div>
      )}

      {comment.replies.length > 0 && (
        <div className="mt-2 space-y-2">
          {comment.replies.map((r) => (
            <CommentNode
              key={r.id}
              comment={r}
              currentUser={currentUser}
              onReply={onReply}
              onUpvote={onUpvote}
              onVerify={onVerify}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function DocumentHub({ classroomId, token, currentUser }: DocumentHubProps) {
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [comments, setComments] = useState<DocumentComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [moduleName, setModuleName] = useState('Module 1');

  useEffect(() => {
    api.listDocuments(token, classroomId).then(setDocs).catch(() => {});
  }, [classroomId, token]);

  useEffect(() => {
    if (!selectedDoc) return;
    api.listComments(token, selectedDoc.id).then(setComments).catch(() => {});
  }, [selectedDoc, token]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const uploaded = await api.uploadDocument(token, classroomId, file.name, moduleName, file);
    setDocs((prev) => [uploaded, ...prev]);
    setSelectedDoc(uploaded);
  };

  const refreshComments = async () => {
    if (!selectedDoc) return;
    const updated = await api.listComments(token, selectedDoc.id);
    setComments(updated);
  };

  const handlePostComment = async (parentId?: string, text?: string) => {
    if (!selectedDoc) return;
    const body = text ?? newComment;
    if (!body.trim()) return;
    await api.createComment(token, selectedDoc.id, body.trim(), parentId);
    if (!parentId) setNewComment('');
    await refreshComments();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Document List */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Document Repository</h3>
          {currentUser.role === 'INSTRUCTOR' && (
            <label className="flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white">
              <FileUp className="h-3.5 w-3.5" /> Upload PDF
              <input type="file" accept=".pdf,.tex,.txt,.md" onChange={handleUpload} className="hidden" />
            </label>
          )}
        </div>

        {currentUser.role === 'INSTRUCTOR' && (
          <input
            type="text"
            value={moduleName}
            onChange={(e) => setModuleName(e.target.value)}
            placeholder="Module / Chapter name"
            className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1 text-xs dark:border-slate-700"
          />
        )}

        <div className="space-y-1.5">
          {docs.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDoc(d)}
              className={`flex w-full items-center gap-2 rounded-lg border p-2.5 text-left text-xs ${
                selectedDoc?.id === d.id
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <FileText className="h-4 w-4 shrink-0 text-indigo-500" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{d.title}</div>
                <div className="text-[10px] text-slate-400">{d.module_name}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* In-Browser Viewer & Threaded Discussion */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
        {!selectedDoc ? (
          <div className="py-12 text-center text-sm text-slate-400">
            Select a document to view and join the threaded Q&amp;A.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold">{selectedDoc.title}</h3>
                <span className="text-xs text-slate-400">{selectedDoc.module_name}</span>
              </div>
              <a
                href={api.getDocumentDownloadUrl(selectedDoc.id)}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Open in New Tab
              </a>
            </div>

            <iframe
              src={api.getDocumentDownloadUrl(selectedDoc.id)}
              title={selectedDoc.title}
              className="h-72 w-full rounded-lg border border-slate-200 dark:border-slate-800"
            />

            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <MessageSquare className="h-4 w-4 text-indigo-500" /> Threaded Discussion (
                {comments.length})
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Ask a question about this document..."
                  className="flex-1 rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => handlePostComment()}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Post
                </button>
              </div>

              <div className="space-y-3">
                {comments.map((c) => (
                  <CommentNode
                    key={c.id}
                    comment={c}
                    currentUser={currentUser}
                    onReply={(pid, txt) => handlePostComment(pid, txt)}
                    onUpvote={async (cid) => {
                      await api.upvoteComment(token, cid);
                      await refreshComments();
                    }}
                    onVerify={async (cid, v) => {
                      await api.verifyComment(token, cid, v);
                      await refreshComments();
                    }}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
