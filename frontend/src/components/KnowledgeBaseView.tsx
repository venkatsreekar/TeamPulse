'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type {
  KbArticleCategory,
  KbArticleStatus,
  KbArticleSummary,
  ProjectAllocationSummary,
  ProjectSummary,
} from '@/types/teampulse';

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

export default function KnowledgeBaseView({ portal }: { portal: 'manager' | 'resource' }) {
  const [articles, setArticles] = useState<KbArticleSummary[]>([]);
  const [projects, setProjects] = useState<Array<{ documentId: string; name: string; projectKey: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'' | KbArticleCategory>('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | KbArticleStatus>('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<KbArticleCategory>('DOCUMENTATION');
  const [tagsText, setTagsText] = useState('');
  const [projectDocumentId, setProjectDocumentId] = useState('');
  const [createStatus, setCreateStatus] = useState<'DRAFT' | 'PUBLISHED'>(
    portal === 'manager' ? 'PUBLISHED' : 'DRAFT'
  );
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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
      const params = new URLSearchParams({ pageSize: '50' });
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      if (projectFilter) params.set('project', projectFilter);
      if (statusFilter) params.set('status', statusFilter);

      const res = await fetch(`/api/v2/knowledge-articles?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to load knowledge articles'));
      }
      setArticles(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load knowledge articles');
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
    let active = true;
    const params = new URLSearchParams({ pageSize: '50' });
    if (search.trim()) params.set('search', search.trim());
    if (categoryFilter) params.set('category', categoryFilter);
    if (projectFilter) params.set('project', projectFilter);
    if (statusFilter) params.set('status', statusFilter);

    fetch(`/api/v2/knowledge-articles?${params.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(getErrorMessage(json, 'Failed to load knowledge articles'));
        }
        return Array.isArray(json.data) ? (json.data as KbArticleSummary[]) : [];
      })
      .then((data) => {
        if (!active) return;
        setArticles(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load knowledge articles');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, categoryFilter, projectFilter, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await fetch('/api/v2/knowledge-articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          summary: summary.trim() || null,
          content,
          category,
          tags,
          status: portal === 'manager' ? createStatus : 'DRAFT',
          projectDocumentId: projectDocumentId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to create article'));
      }
      setTitle('');
      setSummary('');
      setContent('');
      setTagsText('');
      setProjectDocumentId('');
      setShowCreate(false);
      await loadArticles();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create article');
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
        throw new Error(getErrorMessage(json, `Failed to ${action} article`));
      }
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} article`);
    }
  };

  const baseHref = portal === 'manager' ? '/manager/knowledge' : '/resource/knowledge';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Knowledge Base</h1>
          <p className="text-sm text-slate-600">
            Company-wide engineering docs, runbooks, architecture notes, and lessons learned.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          {showCreate ? 'Close Editor' : portal === 'manager' ? 'New Article' : 'New Draft Article'}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-base font-semibold text-slate-900">
            {portal === 'manager' ? 'Create Knowledge Article' : 'Create Draft Knowledge Article'}
          </h2>
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Postgres Connection Pooling Guide"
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

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Project Context (optional)
              </label>
              <select
                value={projectDocumentId}
                onChange={(e) => setProjectDocumentId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">Company-wide / General</option>
                {projects.map((p) => (
                  <option key={p.documentId} value={p.documentId}>
                    {p.projectKey} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="postgres, runbook, onboarding"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Summary</label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Short 1-2 line overview"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Content *</label>
            <textarea
              rows={6}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write article content..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {portal === 'manager' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Initial Status</label>
              <select
                value={createStatus}
                onChange={(e) => setCreateStatus(e.target.value as 'DRAFT' | 'PUBLISHED')}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="PUBLISHED">Published (visible company-wide)</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {creating ? 'Saving...' : portal === 'manager' ? 'Save Article' : 'Save Draft'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Search</label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Title, summary, or content..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Category</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as '' | KbArticleCategory)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Project Context</label>
          <select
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
          <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | KbArticleStatus)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Active (Published &amp; Drafts)</option>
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
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading knowledge articles...
        </div>
      ) : articles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">No articles match your filters</p>
          <p className="mt-1 text-xs text-slate-500">
            Create a new knowledge article or broaden your search criteria.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {articles.map((article) => (
            <div
              key={article.documentId}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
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
                      {article.project.projectKey}
                    </span>
                  )}
                </div>

                <Link
                  href={`${baseHref}/${article.documentId}`}
                  className="mt-2 block text-lg font-semibold text-slate-900 hover:text-indigo-600"
                >
                  {article.title}
                </Link>

                <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                  {article.summary || article.content}
                </p>

                {article.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {article.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <span className="text-xs text-slate-500">
                  By{' '}
                  {article.authorMembership?.displayName ||
                    article.authorMembership?.user?.email ||
                    'Team Member'}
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
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Read
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
