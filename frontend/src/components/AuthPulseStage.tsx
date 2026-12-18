'use client';

import React from 'react';

interface AuthPulseStageProps {
  mode: 'login' | 'signup';
  variant: 'manager' | 'resource';
}

const PULSE_PATH =
  'M 10 58 L 82 58 L 104 58 L 120 34 L 138 78 L 158 18 L 178 72 L 194 46 L 210 58 L 310 58';

export default function AuthPulseStage({ mode, variant }: AuthPulseStageProps) {
  const isManager = variant === 'manager';
  const caption =
    mode === 'signup'
      ? isManager
        ? 'Initialize your company pulse'
        : 'Join your team workspace'
      : isManager
        ? 'Teams, capacity & delivery in sync'
        : 'Daily focus & clear momentum';

  return (
    <div
      aria-hidden="true"
      className="flex h-full w-full flex-col items-center justify-center px-4"
    >
      <svg
        viewBox="0 0 320 96"
        fill="none"
        className="w-full max-w-[300px] overflow-visible"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="tp-minimal-stroke" x1="10" y1="0" x2="310" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#93c5fd" stopOpacity="0" />
            <stop offset="22%" stopColor="#3b82f6" stopOpacity="0.65" />
            <stop offset="52%" stopColor="#2563eb" stopOpacity="1" />
            <stop offset="80%" stopColor="#6366f1" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#93c5fd" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="tp-dot-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Faint base track */}
        <path
          d={PULSE_PATH}
          stroke="#cbd5e1"
          strokeOpacity="0.55"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Flowing animated pulse stroke */}
        <path
          d={PULSE_PATH}
          stroke="url(#tp-minimal-stroke)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="110 260"
        >
          <animate
            attributeName="stroke-dashoffset"
            from="370"
            to="0"
            dur="3.2s"
            repeatCount="indefinite"
          />
        </path>

        {/* Subtle breathing ring at the main peak */}
        <circle cx="158" cy="18" r="5" stroke="#3b82f6" strokeWidth="1.2" opacity="0.4">
          <animate attributeName="r" values="4;13;4" dur="3.2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.55;0;0.55" dur="3.2s" repeatCount="indefinite" />
        </circle>

        {/* Gliding light node along the pulse curve */}
        <g>
          <circle r="11" fill="url(#tp-dot-halo)" />
          <circle r="3.5" fill="#2563eb" />
          <animateMotion dur="3.2s" repeatCount="indefinite" path={PULSE_PATH} />
        </g>
      </svg>

      <p className="mt-2 text-center text-xs font-medium tracking-wide text-slate-500">
        {caption}
      </p>
    </div>
  );
}
