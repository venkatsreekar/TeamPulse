'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { formatTimestamp } from '@/lib/format';
import type {
  KbArticleCategory,
  KbArticleSummary,
  KbAttachment,
  KbResourceType,
} from '@/types/teampulse';
import KtVideoModal from './KtVideoModal';

interface ProjectKtResourcesSectionProps {
  projectDocumentId: string;
  projectName: string;
  canManage: boolean;
}

const CATEGORIES: KbArticleCategory[] = [
  'DOCUMENTATION',
  'BACKEND',
  'FRONTEND',
  'DATABASE',
  'DEVOPS',
  'TESTING',
  'DESIGN',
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

function formatFileSize(kb: number): string {
  if (!kb || kb <= 0) return '';
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${Math.round(kb)} KB`;
}

function isPreviewableDocument(att: KbAttachment): boolean {
  const mime = (att.mime || '').toLowerCase();
  const ext = (att.ext || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    mime.startsWith('image/') ||
    ext === '.pdf' ||
    ext === '.txt'
  );
}

export default function ProjectKtResourcesSection({
  projectDocumentId,
  projectName,
  canManage,
}: ProjectKtResourcesSectionProps) {
  const [items, setItems] = useState<KbArticleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<null | 'KT_DOC' | 'RECORDING_VIDEO'>(null);
  const [editingItem, setEditingItem] = useState<KbArticleSummary | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<KbArticleCategory>('DOCUMENTATION');
  const [videoUrl, setVideoUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [existingAttachments, setExistingAttachments] = useState<KbAttachment[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [activeVideoArticle, setActiveVideoArticle] = useState<KbArticleSummary | null>(null);

  const reloadResources = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v2/knowledge-articles?project=${encodeURIComponent(projectDocumentId)}&pageSize=100`,
        { cache: 'no-store' }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to load KT resources'));
      }
      const list = Array.isArray(json.data) ? (json.data as KbArticleSummary[]) : [];
      setItems(list.filter((item) => item.project?.documentId === projectDocumentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load KT resources');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch(
      `/api/v2/knowledge-articles?project=${encodeURIComponent(projectDocumentId)}&pageSize=100`,
      { cache: 'no-store' }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(getErrorMessage(json, 'Failed to load KT resources'));
        }
        return json;
      })
      .then((json) => {
        if (!active) return;
        const list = Array.isArray(json.data) ? (json.data as KbArticleSummary[]) : [];
        setItems(list.filter((item) => item.project?.documentId === projectDocumentId));
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load KT resources');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectDocumentId]);

  const documents = useMemo(
    () =>
      items.filter(
        (item) =>
          item.resourceType !== 'RECORDING_VIDEO' &&
          !item.videoUrl &&
          !(item.attachments || []).some((a) => (a.mime || '').startsWith('video/'))
      ),
    [items]
  );

  const videos = useMemo(
    () =>
      items.filter(
        (item) =>
          item.resourceType === 'RECORDING_VIDEO' ||
          Boolean(item.videoUrl) ||
          (item.attachments || []).some((a) => (a.mime || '').startsWith('video/'))
      ),
    [items]
  );

  const resetForm = () => {
    setFormMode(null);
    setEditingItem(null);
    setTitle('');
    setDescription('');
    setCategory('DOCUMENTATION');
    setVideoUrl('');
    setSelectedFile(null);
    setExistingAttachments([]);
  };

  const openCreateForm = (kind: 'KT_DOC' | 'RECORDING_VIDEO') => {
    resetForm();
    setFormMode(kind);
    setFeedback(null);
  };

  const openEditForm = (item: KbArticleSummary, kind: 'KT_DOC' | 'RECORDING_VIDEO') => {
    setEditingItem(item);
    setFormMode(kind);
    setTitle(item.title);
    setDescription(item.summary || item.content || '');
    setCategory(item.category || 'DOCUMENTATION');
    setVideoUrl(item.videoUrl || '');
    setSelectedFile(null);
    setExistingAttachments(item.attachments || []);
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formMode) return;

    setSaving(true);
    setError(null);
    setFeedback(null);

    try {
      let attachmentIds: number[] = existingAttachments.map((a) => a.id).filter((id) => id > 0);

      if (selectedFile) {
        const formData = new FormData();
        formData.append('files', selectedFile);
        const uploadRes = await fetch('/api/v2/knowledge-articles/upload', {
          method: 'POST',
          body: formData,
        });
        const uploadJson = await uploadRes.json();
        if (!uploadRes.ok) {
          throw new Error(getErrorMessage(uploadJson, 'Failed to upload file'));
        }
        const uploaded = Array.isArray(uploadJson.data) ? uploadJson.data : [];
        const newIds = uploaded.map((f: { id?: number }) => Number(f.id)).filter((id: number) => id > 0);
        if (newIds.length === 0) {
          throw new Error('File upload did not return an attachment ID');
        }
        attachmentIds = newIds;
      }

      if (formMode === 'KT_DOC' && attachmentIds.length === 0 && !editingItem) {
        throw new Error('Please choose a document file (PDF, DOC/DOCX, PPT/PPTX, etc.) to upload.');
      }

      if (formMode === 'RECORDING_VIDEO' && !videoUrl.trim() && attachmentIds.length === 0) {
        throw new Error('Please provide a video link or upload a video file.');
      }

      const payload: Record<string, unknown> = {
        title: title.trim(),
        summary: description.trim() || null,
        content: description.trim() || title.trim(),
        category,
        resourceType: formMode as KbResourceType,
        videoUrl: formMode === 'RECORDING_VIDEO' ? videoUrl.trim() || null : null,
        attachmentIds,
        status: 'PUBLISHED',
        projectDocumentId,
      };

      const url = editingItem
        ? `/api/v2/knowledge-articles/${encodeURIComponent(editingItem.documentId)}`
        : '/api/v2/knowledge-articles';
      const method = editingItem ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to save KT resource'));
      }

      setFeedback(
        editingItem
          ? `Updated ${formMode === 'RECORDING_VIDEO' ? 'KT video' : 'KT document'} "${title.trim()}".`
          : `Added ${formMode === 'RECORDING_VIDEO' ? 'KT video' : 'KT document'} "${title.trim()}".`
      );
      resetForm();
      await reloadResources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save KT resource');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: KbArticleSummary) => {
    setDeletingId(item.documentId);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/v2/knowledge-articles/${encodeURIComponent(item.documentId)}`,
        { method: 'DELETE' }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to remove KT resource'));
      }
      setFeedback(`Removed "${item.title}".`);
      await reloadResources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove KT resource');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      id="kt-resources"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            KT Resources — {projectName}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Project-specific Knowledge Transfer documents and training/walkthrough videos.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openCreateForm('KT_DOC')}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              + Add Document
            </button>
            <button
              type="button"
              onClick={() => openCreateForm('RECORDING_VIDEO')}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              + Add Video
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
          {feedback}
        </div>
      )}

      {canManage && formMode && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {editingItem
                ? `Edit ${formMode === 'RECORDING_VIDEO' ? 'KT Video' : 'KT Document'}`
                : `Add ${formMode === 'RECORDING_VIDEO' ? 'KT Video' : 'KT Document'}`}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="kt-title" className="mb-1 block text-xs font-medium text-slate-700">
                Title *
              </label>
              <input
                id="kt-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  formMode === 'RECORDING_VIDEO'
                    ? 'e.g. Architecture Walkthrough Recording'
                    : 'e.g. API Integration Specification'
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="kt-category" className="mb-1 block text-xs font-medium text-slate-700">
                Category
              </label>
              <select
                id="kt-category"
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

          <div>
            <label htmlFor="kt-description" className="mb-1 block text-xs font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="kt-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of what this KT resource covers..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {formMode === 'RECORDING_VIDEO' && (
            <div>
              <label htmlFor="kt-video-url" className="mb-1 block text-xs font-medium text-slate-700">
                Video Link (YouTube, Vimeo, Loom, Google Drive, or MP4 URL)
              </label>
              <input
                id="kt-video-url"
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          )}

          <div>
            <label htmlFor="kt-file" className="mb-1 block text-xs font-medium text-slate-700">
              {formMode === 'KT_DOC'
                ? 'Upload Document (PDF, DOC/DOCX, PPT/PPTX, TXT, CSV)'
                : 'Or Upload Video File (MP4, WebM, MOV)'}
            </label>
            <input
              id="kt-file"
              type="file"
              accept={
                formMode === 'KT_DOC'
                  ? '.pdf,.doc,.docx,.ppt,.pptx,.txt,.csv,.xlsx,.xls'
                  : 'video/mp4,video/webm,video/quicktime'
              }
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-50"
            />
            {existingAttachments.length > 0 && !selectedFile && (
              <p className="mt-1 text-[11px] text-slate-500">
                Current file: {existingAttachments.map((a) => a.name).join(', ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingItem ? 'Save Changes' : 'Save & Publish'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-500">Loading KT resources...</div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* 1. Documents */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                1. Documents ({documents.length})
              </h3>
              <span className="text-[11px] text-slate-500">PDF, DOC/DOCX, PPT/PPTX</span>
            </div>

            {documents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
                No KT documents uploaded for this project yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {documents.map((doc) => {
                  const primaryFile = doc.attachments?.[0];
                  const uploader =
                    doc.authorMembership?.displayName ||
                    doc.authorMembership?.user?.email ||
                    'Manager';
                  const uploadDate = doc.articlePublishedAt || doc.createdAt;

                  return (
                    <div
                      key={doc.documentId}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-bold text-slate-900">{doc.title}</h4>
                          {(doc.summary || doc.content) && (
                            <p className="mt-1 line-clamp-2 text-slate-600">
                              {doc.summary || doc.content}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {doc.category}
                        </span>
                      </div>

                      {primaryFile && (
                        <p className="mt-2 truncate font-mono text-[11px] text-indigo-700">
                          File: {primaryFile.name}
                          {primaryFile.size ? ` (${formatFileSize(primaryFile.size)})` : ''}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                        <span>
                          Uploaded by {uploader}
                          {uploadDate ? ` • ${formatTimestamp(uploadDate)}` : ''}
                        </span>

                        <div className="flex items-center gap-2">
                          {primaryFile && (
                            <>
                              {isPreviewableDocument(primaryFile) && (
                                <a
                                  href={primaryFile.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-indigo-600 hover:text-indigo-800"
                                >
                                  Preview
                                </a>
                              )}
                              <a
                                href={primaryFile.url}
                                download={primaryFile.name}
                                className="rounded-md border border-slate-200 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Download
                              </a>
                            </>
                          )}
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(doc, 'KT_DOC')}
                                className="font-semibold text-slate-600 hover:text-slate-900"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === doc.documentId}
                                onClick={() => void handleDelete(doc)}
                                className="font-semibold text-rose-600 hover:text-rose-800 disabled:opacity-50"
                              >
                                {deletingId === doc.documentId ? '...' : 'Remove'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Videos */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">2. Videos ({videos.length})</h3>
              <span className="text-[11px] text-slate-500">KT Recordings &amp; Walkthroughs</span>
            </div>

            {videos.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
                No KT videos added for this project yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {videos.map((vid) => {
                  const primaryVideoFile = vid.attachments?.[0];
                  const playbackUrl = vid.videoUrl || primaryVideoFile?.url || '';
                  const addedBy =
                    vid.authorMembership?.displayName ||
                    vid.authorMembership?.user?.email ||
                    'Manager';
                  const addedDate = vid.articlePublishedAt || vid.createdAt;

                  return (
                    <div
                      key={vid.documentId}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-bold text-slate-900">{vid.title}</h4>
                          {(vid.summary || vid.content) && (
                            <p className="mt-1 line-clamp-2 text-slate-600">
                              {vid.summary || vid.content}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                          {vid.category}
                        </span>
                      </div>

                      {playbackUrl && (
                        <p className="mt-2 truncate font-mono text-[11px] text-slate-500">
                          {vid.videoUrl ? vid.videoUrl : `Uploaded video: ${primaryVideoFile?.name}`}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                        <span>
                          Added by {addedBy}
                          {addedDate ? ` • ${formatTimestamp(addedDate)}` : ''}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveVideoArticle(vid)}
                            className="rounded-md bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                          >
                            Watch
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(vid, 'RECORDING_VIDEO')}
                                className="font-semibold text-slate-600 hover:text-slate-900"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === vid.documentId}
                                onClick={() => void handleDelete(vid)}
                                className="font-semibold text-rose-600 hover:text-rose-800 disabled:opacity-50"
                              >
                                {deletingId === vid.documentId ? '...' : 'Remove'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeVideoArticle && (
        <KtVideoModal
          article={activeVideoArticle}
          onClose={() => setActiveVideoArticle(null)}
        />
      )}
    </section>
  );
}
