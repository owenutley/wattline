import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import type { GetPuzzleResponse } from '../shared/api';
import { getAmbientGlowForTitle } from '../shared/themes';
import { FlameIcon } from './components/Icons';
import { drawBlueprintPreview } from './lib/previewCanvas';

export const Splash = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [data, setData] = useState<GetPuzzleResponse | null>(null);

  useEffect(() => {
    if (canvasRef.current) {
      drawBlueprintPreview(canvasRef.current);
    }

    let cancelled = false;
    void fetch('/api/puzzle')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: GetPuzzleResponse = await res.json();
        return json;
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
        }
      })
      .catch(() => {
        // Leave clean skeleton grid when backend route is not mounted yet.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!canvasRef.current) {
      return;
    }
    drawBlueprintPreview(canvasRef.current, {
      ...(data ? { board: data.puzzle.board } : {}),
      ...(data?.userState.bestSolution
        ? { bestSolution: data.userState.bestSolution }
        : {}),
    });
  }, [data]);

  const puzzle = data?.puzzle;
  const userState = data?.userState;
  const isSolved = userState?.solved ?? false;
  const streakCount = userState?.streak.currentStreak ?? 0;
  const backdropStyle: CSSProperties & Record<string, string> = {
    '--lumen-ambient': getAmbientGlowForTitle(puzzle?.title),
  };

  const ctaLabel =
    isSolved && userState?.bestWatts !== undefined
      ? `Optimize (${userState.bestWatts}W)`
      : 'Illuminate';

  return (
    <div
      style={backdropStyle}
      className="lumen-splash-backdrop relative flex h-full min-h-screen w-full flex-col items-center justify-center px-4 pt-3 pb-4 text-slate-100"
    >
      {/* Architectural corner registration marks anchored to full embed frame */}
      <span className="pointer-events-none absolute top-2.5 left-2.5 h-3 w-3 border-t border-l border-slate-500/60" />
      <span className="pointer-events-none absolute top-2.5 right-2.5 h-3 w-3 border-t border-r border-slate-500/60" />
      <span className="pointer-events-none absolute bottom-2.5 left-2.5 h-3 w-3 border-b border-l border-slate-500/60" />
      <span className="pointer-events-none absolute right-2.5 bottom-2.5 h-3 w-3 border-r border-b border-slate-500/60" />

      {/* Mobile: tight aligned vertical stack | Desktop (md+): balanced 2-column split */}
      <div className="flex w-full max-w-[300px] flex-col items-center gap-3 md:max-w-[600px] md:flex-row md:items-center md:justify-center md:gap-7">
        {/* Mobile Header (shown above preview on < md) */}
        <div className="flex w-full flex-col gap-1 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-amber-300">
                {puzzle?.puzzleNumber
                  ? `WATTLINE #${puzzle.puzzleNumber}`
                  : 'WATTLINE'}
              </span>
              <span className="rounded border border-slate-700/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                {puzzle ? puzzle.modeLabel : 'Daily Blueprint'}
              </span>
            </div>
            <span className="font-mono text-xs font-semibold text-cyan-300">
              {puzzle ? `Par: ${puzzle.par}W` : '7×7 Optics'}
            </span>
          </div>
          <h1 className="truncate text-base font-bold text-slate-100">
            {puzzle ? puzzle.title : 'Architectural Light-Routing Puzzle'}
            {puzzle?.author ? (
              <span className="ml-1.5 text-xs font-normal text-slate-400">
                by u/{puzzle.author}
              </span>
            ) : null}
          </h1>
        </div>

        {/* Left / Center: 7x7 Blueprint Preview Canvas */}
        <div
          className={`relative aspect-square w-full shrink-0 overflow-hidden rounded-lg border bg-[#0B1222] md:w-[270px] ${
            isSolved
              ? 'border-emerald-500/45 shadow-[0_0_24px_rgba(16,185,129,0.2)]'
              : 'border-[#1E293B] shadow-[0_0_24px_rgba(34,211,238,0.12)]'
          }`}
        >
          <canvas ref={canvasRef} className="block h-full w-full" />

          {isSolved && userState?.bestWatts !== undefined ? (
            <div className="absolute right-1.5 bottom-1.5 left-1.5 flex items-center justify-between rounded-md border border-emerald-500/40 bg-slate-950/90 px-2 py-1 font-mono text-[10px]">
              <span className="font-semibold text-emerald-300">
                CLEARED • {userState.bestWatts}W
              </span>
              {streakCount > 0 ? (
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <FlameIcon className="h-3 w-3" />
                  {streakCount}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Right Column on Desktop (md+): Info + CTA | Bottom on Mobile: CTA */}
        <div className="flex w-full flex-col gap-3 md:w-[260px]">
          <div className="hidden flex-col gap-1.5 md:flex">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-amber-300">
                {puzzle?.puzzleNumber
                  ? `WATTLINE #${puzzle.puzzleNumber}`
                  : 'WATTLINE'}
              </span>
              <span className="rounded border border-slate-700/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                {puzzle ? puzzle.modeLabel : 'Daily Blueprint'}
              </span>
            </div>

            <h1 className="text-lg leading-snug font-bold text-slate-100">
              {puzzle ? puzzle.title : 'Architectural Light-Routing Puzzle'}
            </h1>
            {puzzle?.author ? (
              <p className="text-xs text-slate-400">by u/{puzzle.author}</p>
            ) : null}

            <div className="mt-0.5 flex items-center gap-2 font-mono text-xs">
              <span className="rounded border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 font-semibold text-cyan-300">
                {puzzle ? `Par: ${puzzle.par}W` : '7×7 Optics'}
              </span>
              {streakCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                  <FlameIcon className="h-3 w-3" />
                  {streakCount} day streak
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
            className="w-full cursor-pointer rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.3)] transition-colors hover:bg-amber-400"
          >
            {ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
