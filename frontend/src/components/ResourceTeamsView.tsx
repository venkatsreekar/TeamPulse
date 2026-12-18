'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TeamSummary } from '@/types/teampulse';

export default function ResourceTeamsView() {
  const router = useRouter();
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/teams?pageSize=100', { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace('/resource/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || 'Failed to load your teams');
        } else {
          setTeams(Array.isArray(json.data) ? json.data : []);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load your teams');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">My Teams</h2>
        <p className="text-xs text-slate-500">
          Teams you are currently assigned to within your company.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl border border-white/80 bg-white/80 p-6 text-sm text-slate-500">
          Loading your teams...
        </div>
      ) : teams.length === 0 ? (
        <div className="rounded-3xl border border-white/80 bg-white/80 p-8 text-center text-sm text-slate-500">
          You have not been assigned to any teams yet.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((t) => (
            <div
              key={t.documentId}
              className="rounded-3xl border border-white/80 bg-white/85 p-5 shadow-sm backdrop-blur-md"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">{t.name}</h3>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  {t.status}
                </span>
              </div>
              {t.description && <p className="mt-1.5 text-xs text-slate-600">{t.description}</p>}
              <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <p>
                  <span className="font-semibold text-slate-700">Managers:</span>{' '}
                  {t.managers.map((m) => m.displayName).join(', ') || '—'}
                </p>
                <p className="mt-1">
                  <span className="font-semibold text-slate-700">Members:</span> {t.members.length}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
