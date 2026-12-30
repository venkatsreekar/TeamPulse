'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { KbArticleCategory, KbArticleSummary, KbAttachment, KbResourceType } from '@/types/teampulse';
import KtVideoModal from './KtVideoModal';

const TYPE_LABEL: Record<KbResourceType, string> = {
  KT_DOC: 'KT Document',
  RECORDING_VIDEO: 'Recording Video',
  NOTES: 'Handoff Notes',
};

const CATEGORIES: KbArticleCategory[] = [
  'FRONTEND',
  'BACKEND',
  'DATABASE',
  'DEVOPS',
  'TESTING',
  'DESIGN',
  'DOCUMENTATION',
  'OTHER',
];

function getErrorMessage(json: unknown, fallback: string): string {
  const data = json as { error?: string | { message?: string } } | null;
  if (typeof data?.error === 'string' && data.error) return data.error;
  if (data?.error && typeof data.error === 'object' && typeof data.error.message === 'string' && data.error.message) {
    return data.error.message;
  }
  return fallback;
}

function resolveFileUrl(url: string): string {
  if (!url) return '#';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const base =
    typeof window !== 'undefined' && window.location.hostname === 'localhost'
      ? 'http://localhost:1337'
      : '';
  return `${base}${url}`;
}

export default function KnowledgeArticleDetailView({
  documentId,
  portal,
  currentMembershipDocumentId,
}: {
  documentId: string;
  portal: 'manager' | 'resource';
  currentMembershipDocumentId: string | null;
}) {
  const [article, setArticle] = useState<KbArticleSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<KbArticleCategory>('OTHER');
  const [resourceType, setResourceType] = useState<KbResourceType>('KT_DOC');
  const [videoUrl, setVideoUrl] = useState('');
  const [existingAttachments, setExistingAttachments] = useState<KbAttachment[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [tagsText, setTagsText] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`/api/v2/knowledge-articles/${encodeURIComponent(documentId)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(getErrorMessage(json, 'Failed to load article'));
        }
        return json.data as KbArticleSummary;
      })
      .then((data) => {
        if (!active) return;
        setArticle(data);
        setTitle(data.title);
        setSummary(data.summary || '');
        setContent(data.content);
        setCategory(data.category);
        setResourceType(data.resourceType ?? 'KT_DOC');
        setVideoUrl(data.videoUrl ?? '');
        setExistingAttachments(Array.isArray(data.attachments) ? data.attachments : []);
        setTagsText((data.tags || []).join(', '));
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load article');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  const canEdit =
    portal === 'manager' ||
    (article !== null &&
      currentMembershipDocumentId !== null &&
      article.authorMembership?.documentId === currentMembershipDocumentId &&
      article.status !== 'ARCHIVED');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      let newAttachmentIds: number[] = [];
      if (selectedFiles.length > 0) {
        const formData = new FormData();
        for (const f of selectedFiles) {
          formData.append('files', f, f.name);
        }
        const uploadRes = await fetch('/api/v2/knowledge-articles/upload', {
          method: 'POST',
          body: formData,
        });
        const uploadJson = await uploadRes.json().catch(() => ({}));
        if (!uploadRes.ok) {
          throw new Error(getErrorMessage(uploadJson, 'Failed to upload selected file(s)'));
        }
        const uploadedItems: KbAttachment[] = Array.isArray(uploadJson.data) ? uploadJson.data : [];
        newAttachmentIds = uploadedItems.map((u) => u.id).filter((id) => id > 0);
      }

      const attachmentIds = [
        ...existingAttachments.map((a) => a.id),
        ...newAttachmentIds,
      ];

      const res = await fetch(`/api/v2/knowledge-articles/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          summary: summary.trim() || null,
          content,
          category,
          resourceType,
          videoUrl: videoUrl.trim() || null,
          attachmentIds,
          tags,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to update article'));
      }
      const updated = json.data as KbArticleSummary;
      setArticle(updated);
      setExistingAttachments(Array.isArray(updated.attachments) ? updated.attachments : []);
      setSelectedFiles([]);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update article');
    } finally {
      setSaving(false);
    }
  };

  const handleLifecycle = async (action: 'publish' | 'archive') => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v2/knowledge-articles/${encodeURIComponent(documentId)}/${action}`,
        { method: 'POST' }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, `Failed to ${action} article`));
      }
      setArticle(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} article`);
    } finally {
      setSaving(false);
    }
  };

  const backHref = portal === 'manager' ? '/manager/knowledge' : '/resource/knowledge';

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading article...
      </div>
    );
  }

  if (error && !article) {
    return (
      <div className="space-y-4">
        <Link href={backHref} className="text-sm font-medium text-blue-600 hover:underline">
          &larr; Back to KT Docs &amp; Videos
        </Link>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      </div>
    );
  }

  if (!article) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="text-sm font-medium text-blue-600 hover:underline">
          &larr; Back to KT Docs &amp; Videos
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing((prev) => !prev)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {editing ? 'Cancel Edit' : 'Edit Article'}
            </button>
          )}
          {portal === 'manager' && article.status !== 'PUBLISHED' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleLifecycle('publish')}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Publish
            </button>
          )}
          {portal === 'manager' && article.status !== 'ARCHIVED' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleLifecycle('archive')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Archive
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {editing ? (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as KbArticleCategory)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="kb-edit-type" className="mb-1 block text-xs font-medium text-slate-600">
                Type
              </label>
              <select
                id="kb-edit-type"
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as KbResourceType)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="KT_DOC">KT Document</option>
                <option value="RECORDING_VIDEO">Recording Video</option>
                <option value="NOTES">Handoff Notes</option>
              </select>
            </div>
            <div>
              <label htmlFor="kb-edit-video" className="mb-1 block text-xs font-medium text-slate-600">
                Recording Video Link (optional)
              </label>
              <input
                id="kb-edit-video"
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-dashed border-blue-300 bg-blue-50/40 p-4">
            <p className="mb-2 block text-xs font-bold text-blue-900">
              Upload Document or Video from Computer (PDF, Word, Slides, TXT, MP4, WebM, MOV, up to 1 GB)
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="kb-edit-files"
                name="files"
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.png,.jpg,.jpeg,.mp4,.webm,.mov"
                onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
                className="sr-only"
              />
              <label
                htmlFor="kb-edit-files"
                className="cursor-pointer rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Choose File(s)
              </label>
              <span className="text-xs text-slate-500">
                {selectedFiles.length === 0
                  ? 'No new files selected'
                  : `${selectedFiles.length} new file${selectedFiles.length === 1 ? '' : 's'} selected`}
              </span>
              {selectedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedFiles([])}
                  className="text-xs font-medium text-rose-600 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            {selectedFiles.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-slate-700">
                {selectedFiles.map((f) => (
                  <li
                    key={`${f.name}-${f.size}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200"
                  >
                    <span className="truncate font-medium">{f.name}</span>
                    <span className="shrink-0 text-slate-400">
                      {(f.size / (1024 * 1024)).toFixed(2)} MB
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {existingAttachments.length > 0 && (
              <div className="mt-3 border-t border-blue-200/70 pt-2.5">
                <p className="mb-1.5 text-[11px] font-semibold text-slate-600">
                  Already Attached ({existingAttachments.length})
                </p>
                <ul className="space-y-1 text-xs">
                  {existingAttachments.map((att) => (
                    <li
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200"
                    >
                      <span className="truncate text-slate-800">
                        {att.mime.startsWith('video/') ? '🎬' : '📄'} {att.name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExistingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        className="shrink-0 text-[11px] font-medium text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Summary</label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Content *</label>
            <textarea
              rows={10}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      ) : (
        <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
              {TYPE_LABEL[(article.resourceType ?? 'KT_DOC') as KbResourceType]}
            </span>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
              {article.category}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                article.status === 'PUBLISHED'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : article.status === 'ARCHIVED'
                    ? 'bg-slate-100 text-slate-600'
                    : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
              }`}
            >
              {article.status}
            </span>
            {article.project && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                {article.project.projectKey} — {article.project.name}
              </span>
            )}
            <span className="text-xs text-slate-400">/{article.slug}</span>
          </div>

          <h1 className="mt-3 text-2xl font-bold text-slate-900">{article.title}</h1>
          <p className="mt-1 text-xs text-slate-500">
            By{' '}
            {article.authorMembership?.displayName ||
              article.authorMembership?.user?.email ||
              'Team Member'}
            {article.articlePublishedAt
              ? ` • Published ${new Date(article.articlePublishedAt).toLocaleDateString()}`
              : ''}
          </p>

          {(article.resourceType === 'RECORDING_VIDEO' ||
            Boolean(article.videoUrl) ||
            (article.attachments ?? []).some((f) => f.mime.startsWith('video/'))) && (
            <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
              <p className="text-xs font-semibold text-rose-800">Project Walkthrough Recording</p>
              <button
                type="button"
                onClick={() => setVideoOpen(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                ▶ Watch Recording Video
              </button>
            </div>
          )}

          {Array.isArray(article.attachments) && article.attachments.length > 0 && (
            <div className="mt-4 space-y-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <p className="text-xs font-bold text-blue-900">
                Attached KT Files ({article.attachments.length})
              </p>
              <div className="space-y-3">
                {article.attachments.map((file) => {
                  const fullUrl = resolveFileUrl(file.url);
                  const isVideo = file.mime.startsWith('video/');
                  return (
                    <div key={file.id} className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {isVideo ? '🎬' : '📄'} {file.name}
                        </span>
                        <a
                          href={fullUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-700"
                        >
                          Open / Download ↗
                        </a>
                      </div>
                      {isVideo && (
                        <video
                          controls
                          src={fullUrl}
                          className="mt-3 max-h-[360px] w-full rounded-lg bg-black"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {article.summary && (
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-700">
              {article.summary}
            </p>
          )}

          <div className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
            {article.content}
          </div>

          {article.tags.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-1.5 border-t border-slate-100 pt-4">
              {article.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </article>
      )}

      {videoOpen && (
        <KtVideoModal article={article} onClose={() => setVideoOpen(false)} />
      )}
    </div>
  );
}
