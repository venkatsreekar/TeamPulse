'use client';

import React, { memo, useEffect, useRef } from 'react';

const LINE_COUNT = 26;

/**
 * Renders a smooth, continuous silk ribbon of layered cyan-to-navy wave lines
 * on a lightweight 2D canvas driven by monotonic wall-clock time.
 */
function LoginPulseBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasFinePointer = window.matchMedia('(pointer: fine)').matches;

    let width = canvas.clientWidth || window.innerWidth;
    let height = canvas.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let cachedGradient: CanvasGradient | null = null;
    let cols = 0;
    let xs = new Float32Array(0);
    let nxs = new Float32Array(0);
    let primaryWaves = new Float32Array(0);
    let spreadScales = new Float32Array(0);
    let cursorOffsets = new Float32Array(0);

    const buildColumnBuffers = () => {
      const targetCols = Math.max(44, Math.min(96, Math.round(width / 14)));
      cols = targetCols + 1;
      xs = new Float32Array(cols);
      nxs = new Float32Array(cols);
      primaryWaves = new Float32Array(cols);
      spreadScales = new Float32Array(cols);
      cursorOffsets = new Float32Array(cols);

      for (let c = 0; c < cols; c++) {
        const nx = c / targetCols;
        nxs[c] = nx;
        xs[c] = nx * width;
      }
    };

    const resize = () => {
      const nextWidth = canvas.clientWidth || window.innerWidth;
      const nextHeight = canvas.clientHeight || window.innerHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.5);

      if (nextWidth === width && nextHeight === height && nextDpr === dpr && cachedGradient) {
        return;
      }

      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, '#38BDF8');
      gradient.addColorStop(0.45, '#2563EB');
      gradient.addColorStop(1, '#1E3A8A');
      cachedGradient = gradient;

      buildColumnBuffers();
    };

    resize();

    let targetCursorX = width * 0.5;
    let targetCursorY = height * 0.6;
    let cursorX = targetCursorX;
    let cursorY = targetCursorY;
    let targetActive = 0;
    let active = 0;
    const startTime = performance.now();
    let rafId: number | null = null;

    const drawFrame = (currentPhase: number) => {
      if (!cachedGradient || cols < 2) return;

      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = cachedGradient;

      const baseY = height * 0.61;
      const primaryAmp = height * 0.11;
      const spreadAmp = height * 0.24;
      const twistAmp = height * 0.032;
      const hasCursorGlow = active > 0.004;
      const cursorPull = hasCursorGlow
        ? Math.max(-1, Math.min(1, (cursorY - baseY) / Math.max(height * 0.35, 1))) *
          active *
          (height * 0.045)
        : 0;

      for (let c = 0; c < cols; c++) {
        const nx = nxs[c];
        primaryWaves[c] =
          Math.sin(nx * Math.PI * 2.1 - currentPhase * 0.55 + 0.45) * primaryAmp;

        const fanEnvelope =
          0.54 + 0.46 * Math.sin(nx * Math.PI * 2.35 - currentPhase * 0.42 + 1.15);
        spreadScales[c] = spreadAmp * fanEnvelope;

        if (hasCursorGlow) {
          const dx = xs[c] - cursorX;
          cursorOffsets[c] = Math.exp(-(dx * dx) / (2 * 170 * 170)) * cursorPull;
        } else {
          cursorOffsets[c] = 0;
        }
      }

      for (let i = 0; i < LINE_COUNT; i++) {
        const t = i / (LINE_COUNT - 1);
        const alpha = 0.68 * Math.pow(1 - t * 0.94, 1.55);
        if (alpha < 0.01) continue;

        const tMinus = t - 0.14;
        const twistScale = twistAmp * (0.35 + t);
        const twistPhase = -currentPhase * 0.52 + t * 1.45;
        const cursorFactor = 1 - t * 0.45;

        ctx.beginPath();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = t < 0.25 ? 1.1 : 0.9;

        let prevX = xs[0];
        let prevY =
          baseY +
          primaryWaves[0] +
          tMinus * spreadScales[0] +
          Math.sin(nxs[0] * Math.PI * 2.75 + twistPhase) * twistScale +
          cursorOffsets[0] * cursorFactor;
        ctx.moveTo(prevX, prevY);

        for (let c = 1; c < cols; c++) {
          const x = xs[c];
          const y =
            baseY +
            primaryWaves[c] +
            tMinus * spreadScales[c] +
            Math.sin(nxs[c] * Math.PI * 2.75 + twistPhase) * twistScale +
            cursorOffsets[c] * cursorFactor;

          const midX = (prevX + x) * 0.5;
          const midY = (prevY + y) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
          prevX = x;
          prevY = y;
        }

        ctx.lineTo(prevX, prevY);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
    };

    if (prefersReducedMotion) {
      drawFrame(0);
    } else {
      const renderLoop = (now: number) => {
        const phase = (now - startTime) * 0.0008;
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
      const rect = canvas.getBoundingClientRect();
      targetCursorX = event.clientX - rect.left;
      targetCursorY = event.clientY - rect.top;
      targetActive = 1;
    };

    const handlePointerLeave = () => {
      targetActive = 0;
    };

    const handleResize = () => {
      resize();
      if (prefersReducedMotion) {
        drawFrame(0);
      }
    };

    window.addEventListener('resize', handleResize, { passive: true });
    if (hasFinePointer && !prefersReducedMotion) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      document.addEventListener('mouseleave', handlePointerLeave, { passive: true });
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-gradient-to-br from-[#EEF3FB] via-[#E4ECF8] to-[#DAE5F6]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

export default memo(LoginPulseBackdrop);
