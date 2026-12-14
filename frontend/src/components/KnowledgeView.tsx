'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatTimestamp, getUserDisplayName, getUserInitials } from '@/lib/format';
import type {
  BlockerItem,
  KnowledgeArticleItem,
  KnowledgeCategory,
  PaginationMeta,
  SanitizedUser,
} from '@/types/teampulse';
import {
  BlockerSeverityBadge,
  BlockerStatusBadge,
  InactiveBadge,
  KnowledgeCategoryBadge,
} from './Badges';
import { CloseIcon, PlusIcon, RefreshIcon, SearchIcon } from './Icons';

interface KnowledgeViewProps {
  user: SanitizedUser;
  initialArticleDocId?: string;
  initialQuery?: string;
}

const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  'Frontend',
  'Backend',
  'Database',
  'DevOps',
  'Other',
];

interface ArticleFormState {
  title: string;
  summary: string;
  content: string;
  category: KnowledgeCategory;
  sourceUrl: string;
  sourceBlocker: string;
}

const EMPTY_FORM: ArticleFormState = {
  title: '',
  summary: '',
  content: '',
  category: 'Backend',
  sourceUrl: '',
  sourceBlocker: '',
};

function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export default function KnowledgeView({
  user,
  initialArticleDocId,
  initialQuery = '',
}: KnowledgeViewProps) {
  const router = useRouter();
  const isAdmin = user.role?.name === 'Admin';
  const isTeamLead = user.role?.name === 'Team Lead';

  const [articles, setArticles] = useState<KnowledgeArticleItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 15,
    pageCount: 1,
    total: 0,
  });
  const [convertibleBlockers, setConvertibleBlockers] = useState<BlockerItem[]>([]);

  // Filters
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [appliedSearch, setAppliedSearch] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modals
  const [selectedArticle, setSelectedArticle] = useState<KnowledgeArticleItem | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingArticle, setEditingArticle] = useState<KnowledgeArticleItem | null>(null);
  const [form, setForm] = useState<ArticleFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', '15');
    if (categoryFilter) params.set('category', categoryFilter);
    if (appliedSearch) params.set('q', appliedSearch);
    return params.toString();
  }, [page, categoryFilter, appliedSearch]);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/knowledge-articles?${buildQuery()}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load knowledge articles.');
        return;
      }
      setArticles(Array.isArray(json.data) ? json.data : []);
      if (json.meta?.pagination) {
        setPagination(json.meta.pagination);
      }
    } catch {
      setError('Unable to reach server while fetching knowledge articles.');
    } finally {
      setLoading(false);
    }
  }, [buildQuery, router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/knowledge-articles?${buildQuery()}`, {
          cache: 'no-store',
        });
        if (cancelled) return;
        if (res.status === 401) {
          router.replace('/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || 'Failed to load knowledge articles.');
          return;
        }
        setError(null);
        setArticles(Array.isArray(json.data) ? json.data : []);
        if (json.meta?.pagination) {
          setPagination(json.meta.pagination);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to reach server while fetching knowledge articles.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [buildQuery, router]);

  // If navigated with ?article=<documentId>, fetch and open that article
  useEffect(() => {
    if (!initialArticleDocId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/knowledge-articles/${encodeURIComponent(initialArticleDocId)}`,
          { cache: 'no-store' }
        );
        if (!cancelled && res.ok) {
          const json = await res.json().catch(() => ({}));
          if (!cancelled && json.data) {
            setSelectedArticle(json.data as KnowledgeArticleItem);
          }
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialArticleDocId]);

  const loadConvertibleBlockers = useCallback(async () => {
    try {
      const res = await fetch('/api/blockers?status=Resolved&pageSize=100', {
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        const list = Array.isArray(json.data) ? (json.data as BlockerItem[]) : [];
        setConvertibleBlockers(list.filter((b) => !b.hasKnowledgeArticle));
      }
    } catch {
      // Non-fatal
    }
  }, []);

  function openCreateModal() {
    setFormMode('create');
    setEditingArticle(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    void loadConvertibleBlockers();
  }

  function openEditModal(article: KnowledgeArticleItem) {
    setFormMode('edit');
    setEditingArticle(article);
    setForm({
      title: article.title,
      summary: article.summary,
      content: article.content,
      category: article.category,
      sourceUrl: article.sourceUrl ?? '',
      sourceBlocker: article.sourceBlocker?.documentId ?? '',
    });
    setFormError(null);
  }

  function closeModal() {
    setFormMode(null);
    setEditingArticle(null);
    setFormError(null);
  }

  function handleBlockerSelect(blockerDocId: string) {
    setForm((prev) => {
      const match = convertibleBlockers.find((b) => b.documentId === blockerDocId);
      if (!match) {
        return { ...prev, sourceBlocker: blockerDocId };
      }
      return {
        ...prev,
        sourceBlocker: blockerDocId,
        title: prev.title.trim() ? prev.title : match.title,
        summary: prev.summary.trim()
          ? prev.summary
          : match.resolutionNotes || match.description,
        content: prev.content.trim()
          ? prev.content
          : `Problem:\n${match.description}\n\nResolution:\n${match.resolutionNotes || ''}`,
      };
    });
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const title = form.title.trim();
    const summary = form.summary.trim();
    const content = form.content.trim();
    const sourceUrl = form.sourceUrl.trim();

    if (title.length < 2) {
      setFormError('Article title must be at least 2 characters.');
      return;
    }
    if (!summary) {
      setFormError('Summary is required.');
      return;
    }
    if (!content) {
      setFormError('Detailed content is required.');
      return;
    }
    if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
      setFormError('Source URL must be a valid http:// or https:// URL.');
      return;
    }

    const dataPayload: Record<string, string | null> = {
      title,
      summary,
      content,
      category: form.category,
      sourceUrl: sourceUrl || null,
    };

    if (formMode === 'create' && form.sourceBlocker) {
      dataPayload.sourceBlocker = form.sourceBlocker;
    }

    setSubmitting(true);
    try {
      const url =
        formMode === 'create'
          ? '/api/knowledge-articles'
          : `/api/knowledge-articles/${encodeURIComponent(editingArticle!.documentId)}`;
      const method = formMode === 'create' ? 'POST' : 'PUT';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: dataPayload }),
      });

      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setFormError(
          json.error || 'A knowledge article already exists for the selected blocker.'
        );
        void loadConvertibleBlockers();
        return;
      }
      if (!res.ok) {
        setFormError(json.error || 'Failed to save knowledge article.');
        return;
      }

      const saved = json.data as KnowledgeArticleItem;
      closeModal();
      setFeedback(
        formMode === 'create'
          ? `Published "${saved.title}" to Knowledge Library.`
          : `Updated "${saved.title}".`
      );
      if (selectedArticle && selectedArticle.documentId === saved.documentId) {
        setSelectedArticle(saved);
      }
      await loadArticles();
    } catch {
      setFormError('Unable to reach server while saving article.');
    } finally {
      setSubmitting(false);
    }
  }

  function canEditArticle(article: KnowledgeArticleItem): boolean {
    if (isAdmin) return false;
    return isTeamLead || Number(article.author?.id) === Number(user.id);
  }

  const hasFilters = Boolean(appliedSearch || categoryFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Knowledge Library</h2>
          <p className="text-xs text-slate-500">
            Searchable technical solutions, architecture notes, and documented blocker fixes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadArticles}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <PlusIcon className="h-4 w-4" />
            New Article
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadArticles}
            className="text-xs font-semibold text-rose-800 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setAppliedSearch(searchInput.trim());
            }}
            className="flex flex-1 items-center gap-2"
          >
            <div className="relative flex-1 max-w-md">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by title, summary, or content..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Categories</option>
              {KNOWLEDGE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setAppliedSearch('');
                  setCategoryFilter('');
                  setPage(1);
                }}
                className="rounded-xl px-2.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Articles Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-2xl border border-slate-200/70 bg-white p-5"
            />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-12 text-center shadow-xs">
          <p className="text-base font-semibold text-slate-800">No knowledge articles found</p>
          <p className="mt-1 text-sm text-slate-500">
            {hasFilters
              ? 'Try another search query or category filter.'
              : 'Create the first technical article or save a resolved blocker solution.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {articles.map((article) => (
            <article
              key={article.documentId}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <KnowledgeCategoryBadge category={article.category} />
                  {article.sourceBlocker && (
                    <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                      From Blocker
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedArticle(article)}
                  className="mt-3 block text-left text-base font-semibold text-slate-900 hover:text-blue-600"
                >
                  {article.title}
                </button>
                <p className="mt-1.5 line-clamp-3 text-sm text-slate-600">{article.summary}</p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-semibold text-blue-700">
                    {getUserInitials(article.author)}
                  </div>
                  <div className="text-xs">
                    <div className="flex items-center gap-1.5 font-medium text-slate-800">
                      <span>{getUserDisplayName(article.author)}</span>
                      {article.author?.blocked && <InactiveBadge />}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {formatTimestamp(article.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedArticle(article)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Read
                  </button>
                  {canEditArticle(article) && (
                    <button
                      type="button"
                      onClick={() => openEditModal(article)}
                      className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {pagination.pageCount > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-5 py-3 text-xs text-slate-500">
          <span>
            Page {pagination.page} of {pagination.pageCount} ({pagination.total} articles)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.pageCount}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Article Detail Modal */}
      {selectedArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <KnowledgeCategoryBadge category={selectedArticle.category} />
                <h3 className="mt-2.5 text-xl font-semibold text-slate-900">
                  {selectedArticle.title}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>By {getUserDisplayName(selectedArticle.author)}</span>
                  {selectedArticle.author?.blocked && <InactiveBadge />}
                  <span>· Published {formatTimestamp(selectedArticle.createdAt)}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close article details"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-blue-50/50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">
                Summary
              </p>
              <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap">
                {selectedArticle.summary}
              </p>
            </div>

            <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Solution Details
              </p>
              <div className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                {selectedArticle.content}
              </div>
            </div>

            {isSafeHttpUrl(selectedArticle.sourceUrl) && (
              <div className="mt-4 text-xs">
                <span className="font-semibold text-slate-600">Reference Link: </span>
                <a
                  href={selectedArticle.sourceUrl!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 underline hover:text-blue-700 break-all"
                >
                  {selectedArticle.sourceUrl}
                </a>
              </div>
            )}

            {/* Linked Source Blocker (shown ONLY when returned & permitted by backend) */}
            {selectedArticle.sourceBlocker && (
              <div className="mt-4 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                    Original Resolved Blocker
                  </p>
                  <div className="flex items-center gap-2">
                    <BlockerSeverityBadge severity={selectedArticle.sourceBlocker.severity} />
                    <BlockerStatusBadge status={selectedArticle.sourceBlocker.status} />
                  </div>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">
                  {selectedArticle.sourceBlocker.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Resolved at: {formatTimestamp(selectedArticle.sourceBlocker.resolvedAt)}
                </p>
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              {canEditArticle(selectedArticle) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedArticle;
                    setSelectedArticle(null);
                    openEditModal(target);
                  }}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Edit Article
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Knowledge Article Modal */}
      {formMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {formMode === 'create' ? 'New Knowledge Article' : 'Edit Knowledge Article'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              {formMode === 'create' && (
                <div>
                  <label
                    htmlFor="ka-source-blocker"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Link to Resolved Blocker (Optional)
                  </label>
                  <select
                    id="ka-source-blocker"
                    value={form.sourceBlocker}
                    onChange={(e) => handleBlockerSelect(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Standalone Article (No linked blocker)</option>
                    {convertibleBlockers.map((blocker) => (
                      <option key={blocker.documentId} value={blocker.documentId}>
                        {blocker.title} ({blocker.severity})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="ka-title" className="mb-1 block text-xs font-semibold text-slate-700">
                  Title *
                </label>
                <input
                  id="ka-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Concurrency-safe uniqueness in Strapi 5 + PostgreSQL"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ka-category"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Category *
                  </label>
                  <select
                    id="ka-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as KnowledgeCategory }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    {KNOWLEDGE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ka-url"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Source URL (Optional)
                  </label>
                  <input
                    id="ka-url"
                    type="url"
                    value={form.sourceUrl}
                    onChange={(e) => setForm((f) => ({ ...f, sourceUrl: e.target.value }))}
                    placeholder="https://docs.example.com/..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ka-summary"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Summary *
                </label>
                <textarea
                  id="ka-summary"
                  rows={2}
                  required
                  value={form.summary}
                  onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
                  placeholder="Concise summary of the technical solution..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ka-content"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Detailed Content *
                </label>
                <textarea
                  id="ka-content"
                  rows={6}
                  required
                  value={form.content}
                  onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                  placeholder="Step-by-step fix, root cause, commands, and verification notes..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400"
                >
                  {submitting
                    ? 'Saving...'
                    : formMode === 'create'
                      ? 'Publish Article'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
