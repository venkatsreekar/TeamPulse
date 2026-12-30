'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type {
  KbArticleCategory,
  KbArticleStatus,
  KbArticleSummary,
  KbAttachment,
  KbResourceType,
  ProjectAllocationSummary,
  ProjectStatus,
  ProjectSummary,
} from '@/types/teampulse';
import KtVideoModal from './KtVideoModal';

function resolveFileUrl(url: string): string {
  if (!url) return '#';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const base =
    typeof window !== 'undefined' && window.location.hostname === 'localhost'
      ? 'http://localhost:1337'
      : '';
  return `${base}${url}`;
}

function formatFileSize(kb: number): string {
  if (!kb || kb <= 0) return '';
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

const CATEGORIES: KbArticleCategory[] = [
  'DOCUMENTATION',
  'FRONTEND',
  'BACKEND',
  'DATABASE',
  'DEVOPS',
  'TESTING',
  'DESIGN',
  'OTHER',
];

const TYPE_LABEL: Record<KbResourceType, string> = {
  KT_DOC: 'KT Document',
  RECORDING_VIDEO: 'Recording Video',
  NOTES: 'Handoff Notes',
};

const TYPE_BADGE: Record<KbResourceType, string> = {
  KT_DOC: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  RECORDING_VIDEO: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  NOTES: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
};

type ProjectPhase = 'ALL' | 'ONGOING' | 'PAST' | 'UPCOMING' | 'GENERAL';

function getProjectPhase(status?: ProjectStatus | null): Exclude<ProjectPhase, 'ALL'> {
  if (!status) return 'GENERAL';
  if (status === 'COMPLETED' || status === 'ARCHIVED') return 'PAST';
  if (status === 'PLANNING') return 'UPCOMING';
  return 'ONGOING';
}

const PHASE_BADGE: Record<Exclude<ProjectPhase, 'ALL'>, { label: string; cls: string }> = {
  ONGOING: { label: 'Ongoing Project', cls: 'bg-emerald-50 text-emerald-700' },
  PAST: { label: 'Past Project', cls: 'bg-slate-100 text-slate-600' },
  UPCOMING: { label: 'Upcoming Project', cls: 'bg-sky-50 text-sky-700' },
  GENERAL: { label: 'All Projects', cls: 'bg-slate-100 text-slate-600' },
};

function getErrorMessage(json: unknown, fallback: string): string {
  const data = json as { error?: string | { message?: string } } | null;
  if (typeof data?.error === 'string' && data.error) return data.error;
  if (data?.error && typeof data.error === 'object' && typeof data.error.message === 'string' && data.error.message) {
    return data.error.message;
  }
  return fallback;
}

export default function KnowledgeBaseView({ portal }: { portal: 'manager' | 'resource' }) {
  const [articles, setArticles] = useState<KbArticleSummary[]>([]);
  const [projects, setProjects] = useState<
    Array<{ documentId: string; name: string; projectKey: string; status?: ProjectStatus }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [phaseFilter, setPhaseFilter] = useState<ProjectPhase>('ALL');
  const [typeFilter, setTypeFilter] = useState<'' | KbResourceType>('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'' | KbArticleCategory>('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | KbArticleStatus>('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<KbArticleCategory>('DOCUMENTATION');
  const [resourceType, setResourceType] = useState<KbResourceType>('KT_DOC');
  const [videoUrl, setVideoUrl] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [tagsText, setTagsText] = useState('');
  const [projectDocumentId, setProjectDocumentId] = useState('');
  const [createStatus, setCreateStatus] = useState<'DRAFT' | 'PUBLISHED'>(
    portal === 'manager' ? 'PUBLISHED' : 'DRAFT'
  );
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeVideo, setActiveVideo] = useState<KbArticleSummary | null>(null);

  const loadProjects = useCallback(async () => {
    try {
      if (portal === 'manager') {
        const res = await fetch('/api/projects?pageSize=100');
        if (res.ok) {
          const json = await res.json();
          const items: ProjectSummary[] = Array.isArray(json.data) ? json.data : [];
          return items.map((p) => ({
            documentId: p.documentId,
            name: p.name,
            projectKey: p.projectKey,
            status: p.status,
          }));
        }
      } else {
        const res = await fetch('/api/project-allocations?pageSize=100');
        if (res.ok) {
          const json = await res.json();
          const items: ProjectAllocationSummary[] = Array.isArray(json.data) ? json.data : [];
          return Array.from(
            new Map(
              items
                .filter((a) => a.project)
                .map((a) => [
                  a.project!.documentId,
                  {
                    documentId: a.project!.documentId,
                    name: a.project!.name,
                    projectKey: a.project!.projectKey,
                    status: a.project!.status,
                  },
                ])
            ).values()
          );
        }
      }
    } catch {
      // Non-fatal
    }
    return [];
  }, [portal]);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ pageSize: '100' });
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      if (projectFilter) params.set('project', projectFilter);
      if (statusFilter) params.set('status', statusFilter);

      const res = await fetch(`/api/v2/knowledge-articles?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to load KT docs & videos'));
      }
      setArticles(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load KT docs & videos');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, projectFilter, statusFilter]);

  useEffect(() => {
    let active = true;
    loadProjects().then((items) => {
      if (active) setProjects(items);
    });
    return () => {
      active = false;
    };
  }, [loadProjects]);

  useEffect(() => {
    void Promise.resolve().then(() => loadArticles());
  }, [loadArticles]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      let attachmentIds: number[] = [];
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
        attachmentIds = uploadedItems.map((u) => u.id).filter((id) => id > 0);
      }

      const res = await fetch('/api/v2/knowledge-articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          summary: summary.trim() || null,
          content: content.trim(),
          category,
          resourceType,
          videoUrl: videoUrl.trim() || null,
          attachmentIds,
          tags,
          status: portal === 'manager' ? createStatus : 'DRAFT',
          projectDocumentId: projectDocumentId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to save KT item'));
      }
      setTitle('');
      setSummary('');
      setContent('');
      setVideoUrl('');
      setSelectedFiles([]);
      setResourceType('KT_DOC');
      setTagsText('');
      setProjectDocumentId('');
      setShowCreate(false);
      await loadArticles();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save KT item');
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (documentId: string, action: 'publish' | 'archive') => {
    setError(null);
    try {
      const res = await fetch(`/api/v2/knowledge-articles/${documentId}/${action}`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, `Failed to ${action} item`));
      }
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} item`);
    }
  };

  const filteredArticles = articles.filter((a) => {
    const rType = (a.resourceType ?? 'KT_DOC') as KbResourceType;
    if (typeFilter && rType !== typeFilter) return false;
    if (phaseFilter !== 'ALL' && getProjectPhase(a.project?.status) !== phaseFilter) return false;
    return true;
  });

  const baseHref = portal === 'manager' ? '/manager/knowledge' : '/resource/knowledge';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">KT Docs &amp; Recording Videos</h1>
          <p className="text-sm text-slate-600">
            Knowledge transfer documents and walkthrough videos for past, ongoing, and upcoming projects — so anyone switching projects can ramp up fast.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          {showCreate ? 'Close Form' : '+ Add KT Doc / Video'}
        </button>
      </div>

      {/* Project Phase Quick Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['ALL', 'All Projects'],
            ['ONGOING', 'Ongoing'],
            ['PAST', 'Past / Completed'],
            ['UPCOMING', 'Upcoming'],
            ['GENERAL', 'General KT'],
          ] as Array<[ProjectPhase, string]>
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setPhaseFilter(val)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              phaseFilter === val
                ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-4 rounded-2xl border border-blue-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900">
            {portal === 'manager' ? 'Add KT Document or Recording Video' : 'Submit KT Draft'}
          </h2>
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="kb-create-title" className="mb-1 block text-xs font-semibold text-slate-700">
                Title *
              </label>
              <input
                id="kb-create-title"
                name="title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Customer Portal Architecture Walkthrough"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="kb-create-type" className="mb-1 block text-xs font-semibold text-slate-700">
                Type
              </label>
              <select
                id="kb-create-type"
                name="resourceType"
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as KbResourceType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="KT_DOC">KT Document</option>
                <option value="RECORDING_VIDEO">Recording Video</option>
                <option value="NOTES">Handoff Notes</option>
              </select>
            </div>

            <div>
              <label htmlFor="kb-create-project" className="mb-1 block text-xs font-semibold text-slate-700">
                Project (Past / Ongoing / Upcoming)
              </label>
              <select
                id="kb-create-project"
                name="projectDocumentId"
                value={projectDocumentId}
                onChange={(e) => setProjectDocumentId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">General / All Projects</option>
                {projects.map((p) => (
                  <option key={p.documentId} value={p.documentId}>
                    {p.projectKey} — {p.name} ({p.status || 'ACTIVE'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="kb-create-category" className="mb-1 block text-xs font-semibold text-slate-700">
                Topic
              </label>
              <select
                id="kb-create-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as KbArticleCategory)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-dashed border-blue-300 bg-blue-50/40 p-4">
            <p className="mb-2 block text-xs font-bold text-blue-900">
              Upload Document or Video from Computer (optional — PDF, Word, Slides, TXT, MP4, WebM, MOV, up to 1 GB)
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="kb-create-files"
                name="files"
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.png,.jpg,.jpeg,.mp4,.webm,.mov"
                onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
                className="sr-only"
              />
              <label
                htmlFor="kb-create-files"
                className="cursor-pointer rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Choose File(s)
              </label>
              <span className="text-xs text-slate-500">
                {selectedFiles.length === 0
                  ? 'No files selected'
                  : `${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'} selected`}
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
                  <li key={`${f.name}-${f.size}`} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
                    <span className="truncate font-medium">{f.name}</span>
                    <span className="shrink-0 text-slate-400">{(f.size / (1024 * 1024)).toFixed(2)} MB</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label htmlFor="kb-create-video-url" className="mb-1 block text-xs font-semibold text-slate-700">
              Or Paste Google Drive / Recording Video Link (optional — Drive, Loom, YouTube, SharePoint, Teams)
            </label>
            <input
              id="kb-create-video-url"
              name="videoUrl"
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://drive.google.com/... or https://www.loom.com/share/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="kb-create-summary" className="mb-1 block text-xs font-semibold text-slate-700">
                Short Summary
              </label>
              <input
                id="kb-create-summary"
                name="summary"
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="What will someone learn from this KT?"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="kb-create-tags" className="mb-1 block text-xs font-semibold text-slate-700">
                Tags (comma-separated)
              </label>
              <input
                id="kb-create-tags"
                name="tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="setup, architecture, handoff"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="kb-create-content" className="mb-1 block text-xs font-semibold text-slate-700">
              Written Notes (optional if you uploaded a file or video link)
            </label>
            <textarea
              id="kb-create-content"
              name="content"
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Optional: write setup steps, key points, or handoff notes..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {portal === 'manager' && (
            <div>
              <label htmlFor="kb-create-status" className="mb-1 block text-xs font-semibold text-slate-700">
                Visibility
              </label>
              <select
                id="kb-create-status"
                name="status"
                value={createStatus}
                onChange={(e) => setCreateStatus(e.target.value as 'DRAFT' | 'PUBLISHED')}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="PUBLISHED">Published (visible to everyone)</option>
                <option value="DRAFT">Draft (only Manager)</option>
              </select>
            </div>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {creating ? 'Saving...' : portal === 'manager' ? 'Save KT Item' : 'Save Draft'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label htmlFor="kb-filter-search" className="mb-1 block text-xs font-medium text-slate-600">
            Search
          </label>
          <input
            id="kb-filter-search"
            name="search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Title, summary, or notes..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <div>
          <label htmlFor="kb-filter-type" className="mb-1 block text-xs font-medium text-slate-600">
            Type
          </label>
          <select
            id="kb-filter-type"
            name="typeFilter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as '' | KbResourceType)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Types</option>
            <option value="KT_DOC">KT Documents</option>
            <option value="RECORDING_VIDEO">Recording Videos</option>
            <option value="NOTES">Handoff Notes</option>
          </select>
        </div>

        <div>
          <label htmlFor="kb-filter-project" className="mb-1 block text-xs font-medium text-slate-600">
            Project
          </label>
          <select
            id="kb-filter-project"
            name="projectFilter"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.documentId} value={p.documentId}>
                {p.projectKey} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="kb-filter-category" className="mb-1 block text-xs font-medium text-slate-600">
            Topic
          </label>
          <select
            id="kb-filter-category"
            name="categoryFilter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as '' | KbArticleCategory)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Topics</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="kb-filter-status" className="mb-1 block text-xs font-medium text-slate-600">
            Visibility
          </label>
          <select
            id="kb-filter-status"
            name="statusFilter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | KbArticleStatus)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Active</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            {portal === 'manager' && <option value="ARCHIVED">Archived</option>}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading KT documents &amp; videos...
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">No KT docs or videos found</p>
          <p className="mt-1 text-xs text-slate-500">
            Add your first project walkthrough video or KT document so team members can switch projects easily.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredArticles.map((article) => {
            const rType = (article.resourceType ?? 'KT_DOC') as KbResourceType;
            const phase = getProjectPhase(article.project?.status);
            return (
              <div
                key={article.documentId}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TYPE_BADGE[rType]}`}>
                      {TYPE_LABEL[rType]}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${PHASE_BADGE[phase].cls}`}>
                      {PHASE_BADGE[phase].label}
                    </span>
                    {article.project && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {article.project.projectKey}
                      </span>
                    )}
                    {article.status !== 'PUBLISHED' && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200">
                        {article.status}
                      </span>
                    )}
                  </div>

                  <Link
                    href={`${baseHref}/${article.documentId}`}
                    className="mt-2.5 block text-lg font-bold text-slate-900 hover:text-blue-600"
                  >
                    {article.title}
                  </Link>

                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                    {article.summary || article.content}
                  </p>

                  {(rType === 'RECORDING_VIDEO' ||
                    Boolean(article.videoUrl) ||
                    (article.attachments ?? []).some((f) => f.mime.startsWith('video/'))) && (
                    <button
                      type="button"
                      onClick={() => setActiveVideo(article)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100"
                    >
                      ▶ Watch Recording Video
                    </button>
                  )}

                  {Array.isArray(article.attachments) && article.attachments.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {article.attachments.map((file) => {
                        const isVideo = file.mime.startsWith('video/');
                        return (
                          <a
                            key={file.id}
                            href={resolveFileUrl(file.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 ring-1 ring-slate-200 transition hover:bg-blue-50 hover:text-blue-700"
                          >
                            <span>{isVideo ? '🎬' : '📄'}</span>
                            <span className="max-w-[180px] truncate">{file.name}</span>
                            {file.size > 0 && (
                              <span className="text-[10px] font-normal text-slate-500">
                                ({formatFileSize(file.size)})
                              </span>
                            )}
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-xs text-slate-500">
                    By {article.authorMembership?.displayName || 'Team Member'}
                  </span>

                  <div className="flex items-center gap-2">
                    {portal === 'manager' && article.status === 'DRAFT' && (
                      <button
                        type="button"
                        onClick={() => void handleAction(article.documentId, 'publish')}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Publish
                      </button>
                    )}
                    {portal === 'manager' && article.status !== 'ARCHIVED' && (
                      <button
                        type="button"
                        onClick={() => void handleAction(article.documentId, 'archive')}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Archive
                      </button>
                    )}
                    <Link
                      href={`${baseHref}/${article.documentId}`}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Open
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeVideo && (
        <KtVideoModal article={activeVideo} onClose={() => setActiveVideo(null)} />
      )}
    </div>
  );
}
