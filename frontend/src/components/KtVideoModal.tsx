'use client';

import React, { useEffect, useState } from 'react';
import type { KbArticleSummary } from '@/types/teampulse';

interface Slide {
  badge: string;
  title: string;
  bullets: string[];
  accent: string;
}

function buildProjectSlides(article: KbArticleSummary): Slide[] {
  const projectName = article.project?.name || 'Project KT';
  const projectKey = article.project?.projectKey || 'KT';
  const rawLines = (article.content || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const keyPoints =
    rawLines.length > 0
      ? rawLines.slice(0, 4)
      : [
          `Project: ${projectName} (${projectKey})`,
          article.summary || 'Walkthrough of the project structure, setup, and key flows.',
          'Review attached documents and reach out to the assigned team for access.',
        ];

  return [
    {
      badge: `${projectKey} • Part 1 of 4`,
      title: article.title,
      bullets: [
        `Project: ${projectName}`,
        `Topic: ${article.category}`,
        article.summary || 'Knowledge transfer walkthrough recording.',
      ],
      accent: 'from-blue-600 to-indigo-700',
    },
    {
      badge: `${projectKey} • Part 2 of 4`,
      title: 'Key Architecture & Flow',
      bullets: keyPoints,
      accent: 'from-indigo-600 to-violet-700',
    },
    {
      badge: `${projectKey} • Part 3 of 4`,
      title: 'Setup & Ramp-Up Checklist',
      bullets: [
        'Get repository and staging environment access from your Manager.',
        'Run the project locally and verify the main user flows.',
        'Check existing KT notes and any reported issues on the project page.',
      ],
      accent: 'from-emerald-600 to-teal-700',
    },
    {
      badge: `${projectKey} • Part 4 of 4`,
      title: 'Handoff & Next Steps',
      bullets: [
        `Uploaded by ${article.authorMembership?.displayName || 'Team Member'}.`,
        'Use Daily Updates to share progress as you ramp up.',
        'Use Report a Problem if you hit any blocker or missing access.',
      ],
      accent: 'from-slate-700 to-slate-900',
    },
  ];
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

export default function KtVideoModal({
  article,
  onClose,
}: {
  article: KbArticleSummary;
  onClose: () => void;
}) {
  const uploadedVideo = (article.attachments ?? []).find((f) => f.mime.startsWith('video/'));
  const slides = buildProjectSlides(article);
  const totalSeconds = slides.length * 8; // 8s per slide = 32s walkthrough

  const [playing, setPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (uploadedVideo || !playing) return;
    const id = window.setInterval(() => {
      setElapsed((prev) => {
        if (prev + 1 >= totalSeconds) {
          setPlaying(false);
          return totalSeconds;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [uploadedVideo, playing, totalSeconds]);

  const slideIndex = Math.min(slides.length - 1, Math.floor(elapsed / 8));
  const currentSlide = slides[slideIndex];
  const progressPct = Math.min(100, (elapsed / totalSeconds) * 100);
  const fmt = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`KT Video Player: ${article.title}`}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-3xl bg-slate-900 text-white shadow-2xl ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{article.title}</p>
            <p className="truncate text-[11px] text-slate-400">
              {article.project ? `${article.project.projectKey} — ${article.project.name}` : 'General KT'} • Recording Walkthrough
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video player"
            className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20"
          >
            ✕ Close
          </button>
        </div>

        {/* Real Uploaded Video OR Project Walkthrough Player */}
        {uploadedVideo ? (
          <div className="bg-black">
            <video
              controls
              autoPlay
              src={resolveFileUrl(uploadedVideo.url)}
              className="max-h-[460px] w-full"
            />
          </div>
        ) : (
          <div className="relative">
            <div
              className={`flex min-h-[340px] flex-col justify-between bg-gradient-to-br ${currentSlide.accent} p-8 transition-all duration-300`}
            >
              <div>
                <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                  {currentSlide.badge}
                </span>
                <h2 className="mt-4 text-2xl font-bold leading-snug text-white sm:text-3xl">
                  {currentSlide.title}
                </h2>
                <ul className="mt-5 space-y-2.5 text-sm text-white/95">
                  {currentSlide.bullets.map((b, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-white/85" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6 flex items-center justify-between text-[11px] text-white/75">
                <span>Team Pulse • Project KT Walkthrough</span>
                <span>Slide {slideIndex + 1} / {slides.length}</span>
              </div>
            </div>

            {/* Player Controls */}
            <div className="space-y-2.5 bg-slate-950 px-5 py-3.5">
              <div
                className="h-1.5 w-full cursor-pointer overflow-hidden rounded-full bg-white/15"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  setElapsed(Math.round(ratio * totalSeconds));
                }}
              >
                <div
                  className="h-full rounded-full bg-blue-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (elapsed >= totalSeconds) {
                        setElapsed(0);
                        setPlaying(true);
                      } else {
                        setPlaying((p) => !p);
                      }
                    }}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
                  >
                    {elapsed >= totalSeconds ? '↻ Replay' : playing ? '❚❚ Pause' : '▶ Play'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setElapsed(Math.max(0, (slideIndex - 1) * 8))}
                    className="rounded-lg bg-white/10 px-2.5 py-1.5 font-medium text-white hover:bg-white/20"
                  >
                    ‹ Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => setElapsed(Math.min((slides.length - 1) * 8, (slideIndex + 1) * 8))}
                    className="rounded-lg bg-white/10 px-2.5 py-1.5 font-medium text-white hover:bg-white/20"
                  >
                    Next ›
                  </button>
                  <span className="ml-1 font-mono text-[11px] text-slate-400">
                    {fmt(elapsed)} / {fmt(totalSeconds)}
                  </span>
                </div>

                {article.videoUrl && (
                  <a
                    href={article.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-medium text-blue-300 hover:underline"
                  >
                    Open external Drive link ↗
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
