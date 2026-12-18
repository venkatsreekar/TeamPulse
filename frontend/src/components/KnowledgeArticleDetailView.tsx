'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { KbArticleCategory, KbArticleSummary } from '@/types/teampulse';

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

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<KbArticleCategory>('OTHER');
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

      const res = await fetch(`/api/v2/knowledge-articles/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          summary: summary.trim() || null,
          content,
          category,
          tags,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to update article'));
      }
      setArticle(json.data);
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
        <Link href={backHref} className="text-sm font-medium text-indigo-600 hover:underline">
          &larr; Back to Knowledge Base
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
        <Link href={backHref} className="text-sm font-medium text-indigo-600 hover:underline">
          &larr; Back to Knowledge Base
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
    </div>
  );
}
