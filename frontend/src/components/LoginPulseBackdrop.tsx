'use client';

import React, { useEffect, useRef } from 'react';

interface LoginPulseBackdropProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
}

const LINE_COUNT = 32;

/**
 * Renders a smooth, continuous silk ribbon of layered cyan-to-navy wave lines
 * across the /login background, with subtle cursor reactivity and zero React re-renders.
 */
export default function LoginPulseBackdrop({ containerRef }: LoginPulseBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasFinePointer = window.matchMedia('(pointer: fine)').matches;

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    let targetCursorX = width * 0.5;
    let targetCursorY = height * 0.6;
    let cursorX = targetCursorX;
    let cursorY = targetCursorY;
    let targetActive = 0;
    let active = 0;
    let phase = 0;
    let lastTime = performance.now();
    let rafId: number | null = null;

    const drawFrame = (currentPhase: number) => {
      ctx.clearRect(0, 0, width, height);

      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, '#38BDF8');
      gradient.addColorStop(0.45, '#2563EB');
      gradient.addColorStop(1, '#1E3A8A');

      const baseY = height * 0.61;
      const stepX = Math.max(4, Math.round(width / 180));

      for (let i = 0; i < LINE_COUNT; i++) {
        const t = i / (LINE_COUNT - 1);
        const alpha = 0.68 * Math.pow(1 - t * 0.94, 1.55);
        if (alpha < 0.01) continue;

        ctx.beginPath();
        ctx.strokeStyle = gradient;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = t < 0.25 ? 1.05 : 0.85;

        for (let x = 0; x <= width + stepX; x += stepX) {
          const clampedX = Math.min(x, width);
          const nx = clampedX / Math.max(width, 1);

          // Main sweeping S-curve crest & trough matching the silk wave ribbon
          const primaryWave =
            Math.sin(nx * Math.PI * 2.1 - currentPhase * 0.55 + 0.45) * (height * 0.115);

          // Pinch-and-fan envelope creating the organic crossing ribbon depth
          const fanEnvelope =
            0.52 + 0.48 * Math.sin(nx * Math.PI * 2.4 + currentPhase * 0.35 + 1.15);
          const spreadOffset = (t - 0.14) * (height * 0.25) * fanEnvelope;

          // Subtle phase twist across lines for smooth 3D silk overlap
          const twistWave =
            Math.sin(nx * Math.PI * 2.75 - currentPhase * 0.5 + t * 1.45) *
            (height * 0.036) *
            (0.35 + t);

          // Gentle cursor swell when hovering over the background
          let cursorOffset = 0;
          if (active > 0.005) {
            const dx = clampedX - cursorX;
            const sigma = 170;
            const gaussian = Math.exp(-(dx * dx) / (2 * sigma * sigma));
            const pull = Math.max(-1, Math.min(1, (cursorY - baseY) / (height * 0.35)));
            cursorOffset = gaussian * active * pull * (height * 0.045) * (1 - t * 0.45);
          }

          const y = baseY + primaryWave + spreadOffset + twistWave + cursorOffset;

          if (x === 0) {
            ctx.moveTo(clampedX, y);
          } else {
            ctx.lineTo(clampedX, y);
          }
        }

        ctx.stroke();
      }

      ctx.globalAlpha = 1;
    };

    if (prefersReducedMotion) {
      drawFrame(0);
    } else {
      const renderLoop = (now: number) => {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        phase += dt * 0.75;
        cursorX += (targetCursorX - cursorX) * 0.1;
        cursorY += (targetCursorY - cursorY) * 0.1;
        active += (targetActive - active) * 0.08;

        drawFrame(phase);
        rafId = window.requestAnimationFrame(renderLoop);
      };

      rafId = window.requestAnimationFrame(renderLoop);
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (!hasFinePointer || event.pointerType !== 'mouse') return;
      const rect = container.getBoundingClientRect();
      targetCursorX = event.clientX - rect.left;
      targetCursorY = event.clientY - rect.top;
      targetActive = 1;
    };

    const handlePointerLeave = () => {
      targetActive = 0;
    };

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (prefersReducedMotion) {
        drawFrame(0);
      }
    });
    resizeObserver.observe(container);

    if (hasFinePointer && !prefersReducedMotion) {
      container.addEventListener('pointermove', handlePointerMove, { passive: true });
      container.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    }

    return () => {
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [containerRef]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-white"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
