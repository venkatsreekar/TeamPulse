'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatCalendarDate } from '@/lib/format';
import type { ProjectSummary } from '@/types/teampulse';
import ProjectKtResourcesSection from './ProjectKtResourcesSection';

export default function ResourceProjectDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(documentId)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace('/resource/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json.data) {
          setError(
            (typeof json?.error === 'string' && json.error) ||
              json?.error?.message ||
              'You do not have access to this project'
          );
        } else {
          setProject(json.data as ProjectSummary);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load project details');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, router]);

  if (loading) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading project details...
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          {error || 'Project not found or not assigned to you.'}
        </div>
        <Link
          href="/resource/my-projects"
          className="inline-block rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Back to My Projects
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/resource/my-projects"
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Back to My Projects
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/resource/daily-updates"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Daily Updates
          </Link>
          <Link
            href={`/resource/issues?project=${encodeURIComponent(project.documentId)}`}
            className="rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
          >
            Report Issue
          </Link>
        </div>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
            {project.projectKey}
          </span>
          <h1 className="text-2xl font-bold text-slate-900">{project.name}</h1>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            {project.status}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {project.priority} Priority
          </span>
        </div>

        {project.description && (
          <p className="mt-3 max-w-3xl text-sm text-slate-600">{project.description}</p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2">
          <div>
            <span className="font-semibold text-slate-500">Planned Start</span>
            <p className="mt-0.5 font-medium text-slate-900">
              {project.plannedStartDate ? formatCalendarDate(project.plannedStartDate) : '—'}
            </p>
          </div>
          <div>
            <span className="font-semibold text-slate-500">Target End</span>
            <p className="mt-0.5 font-medium text-slate-900">
              {project.targetEndDate ? formatCalendarDate(project.targetEndDate) : '—'}
            </p>
          </div>
        </div>
      </section>

      <ProjectKtResourcesSection
        projectDocumentId={project.documentId}
        projectName={project.name}
        canManage={false}
      />
    </div>
  );
}
