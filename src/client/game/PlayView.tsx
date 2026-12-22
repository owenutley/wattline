import { showToast } from '@devvit/web/client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ApiErrorResponse,
  HeatmapData,
  PuzzlePayload,
  ShareResponse,
  SolveRequest,
  SolveResponse,
  StreakInfo,
  UserSolveState,
} from '../../shared/api';
import type { PrismTint } from '../../shared/colors';
import {
  type PlacedTool,
  type ToolKind,
} from '../../shared/optics';
import { raycast } from '../../shared/raycast';
import {
  BoltIcon,
  CrystalIcon,
  FlameIcon,
  SpeakerMutedIcon,
  SpeakerOnIcon,
  StarSparkIcon,
  TimerIcon,
} from '../components/Icons';
import {
  isAudioMuted,
  playCrystalChime,
  playShutterClick,
  playSolveFanfare,
  setAudioMuted,
} from '../lib/audio';
import { Board } from './Board';
import { ToolBar, type PaletteSelection } from './ToolBar';

export type PlayViewProps = {
  puzzle: PuzzlePayload;
  initialUserState: UserSolveState;
  initialHeatmap?: HeatmapData | undefined;
  initialEfficiencyPct?: number | undefined;
  initialUniqueness?: string | undefined;
  initialSolveCount: number;
  isOfflinePreview: boolean;
};


function nextPrismTint(tint: PrismTint): PrismTint | null {
  if (tint === 'CYAN') return 'MAGENTA';
  if (tint === 'MAGENTA') return 'YELLOW';
  return null;
}

function createDefaultTool(
  x: number,
  y: number,
  kind: ToolKind
): PlacedTool {
  if (kind === 'mirror') {
    return { x, y, kind: 'mirror', orientation: 'SLASH' };
  }
  if (kind === 'splitter') {
    return { x, y, kind: 'splitter' };
  }
  return { x, y, kind: 'prism', tint: 'CYAN' };
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = String(totalSec % 60).padStart(2, '0');
  return `${min}:${sec}`;
}

/** Main interactive play screen with HUD, one-thumb toolbar, and post-solve tray. */
export const PlayView = ({
  puzzle,
  initialUserState,
  initialHeatmap,
  initialEfficiencyPct,
  initialUniqueness,
  initialSolveCount,
  isOfflinePreview,
}: PlayViewProps) => {
  const [placedTools, setPlacedTools] = useState<readonly PlacedTool[]>(
    () => initialUserState.bestSolution ?? []
  );
  const [history, setHistory] = useState<readonly (readonly PlacedTool[])[]>([]);
  const [selectedTool, setSelectedTool] = useState<PaletteSelection>('mirror');
  const [muted, setMuted] = useState<boolean>(() => isAudioMuted());

  const [solvedOnce, setSolvedOnce] = useState<boolean>(
    initialUserState.solved
  );
  const [bestWatts, setBestWatts] = useState<number | undefined>(
    initialUserState.bestWatts
  );
  const [trayExpanded, setTrayExpanded] = useState<boolean>(
    initialUserState.solved
  );
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [heatmap, setHeatmap] = useState<HeatmapData | undefined>(
    initialHeatmap
  );
  const [efficiencyPct, setEfficiencyPct] = useState<number | undefined>(
    initialEfficiencyPct
  );
  const [uniquenessCallout, setUniquenessCallout] = useState<
    string | undefined
  >(initialUniqueness);
  const [solveCount, setSolveCount] = useState<number>(initialSolveCount);
  const [streak, setStreak] = useState<StreakInfo>(initialUserState.streak);
  const [shared, setShared] = useState<boolean>(
    initialUserState.shared ?? false
  );
  const [sharedWatts, setSharedWatts] = useState<number | undefined>(
    initialUserState.sharedWatts
  );
  const [sharing, setSharing] = useState<boolean>(false);
  const [legendOpen, setLegendOpen] = useState<boolean>(false);
  const [solveWaveId, setSolveWaveId] = useState<number>(0);

  const startTimeRef = useRef<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(
    initialUserState.firstClearMs ?? 0
  );
  const [timerRunning, setTimerRunning] = useState<boolean>(
    !initialUserState.solved
  );
  const lastSubmittedWattsRef = useRef<number | undefined>(
    initialUserState.bestWatts
  );
  const prevLitCountRef = useRef<number | null>(null);
  const prevSolvedRef = useRef<boolean>(initialUserState.solved);

  useEffect(() => {
    if (startTimeRef.current === null) {
      startTimeRef.current = Date.now();
    }
    if (!timerRunning) {
      return;
    }
    const id = window.setInterval(() => {
      if (startTimeRef.current !== null) {
        setElapsedMs(Date.now() - startTimeRef.current);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const raycastResult = useMemo(
    () => raycast(puzzle.board, placedTools),
    [puzzle.board, placedTools]
  );

  const litCount = raycastResult.crystalStates.filter((c) => c.isLit).length;
  const totalCrystals = raycastResult.crystalStates.length;

  // Audio feedback + solve detection on raycast transitions
  useEffect(() => {
    const nowSolved = raycastResult.solved;
    const wasSolved = prevSolvedRef.current;
    const prevLit = prevLitCountRef.current;

    if (prevLit === null) {
      prevLitCountRef.current = litCount;
      prevSolvedRef.current = nowSolved;
      return;
    }

    if (nowSolved && (!wasSolved || (bestWatts !== undefined && raycastResult.wattage < bestWatts))) {
      setSolveWaveId((n) => n + 1);
      playSolveFanfare();
    } else if (litCount > prevLit) {
      playCrystalChime(litCount);
    }

    if (nowSolved && !wasSolved && timerRunning) {
      const clearMs =
        startTimeRef.current !== null ? Date.now() - startTimeRef.current : 0;
      setElapsedMs(clearMs);
      setTimerRunning(false);
    }

    prevLitCountRef.current = litCount;
    prevSolvedRef.current = nowSolved;
  }, [raycastResult.solved, raycastResult.wattage, litCount, bestWatts, timerRunning]);

  // Submit solve or lower-wattage optimization to server
  useEffect(() => {
    if (!raycastResult.solved) {
      return;
    }
    const currentWatts = raycastResult.wattage;
    const prevBest = lastSubmittedWattsRef.current;
    if (prevBest !== undefined && currentWatts >= prevBest) {
      return;
    }

    lastSubmittedWattsRef.current = currentWatts;
    const clearMs =
      startTimeRef.current !== null ? Date.now() - startTimeRef.current : 0;

    if (!solvedOnce) {
      setElapsedMs(clearMs);
      setTimerRunning(false);
    }
    setSolvedOnce(true);
    setBestWatts(currentWatts);
    setTrayExpanded(true);

    if (isOfflinePreview) {
      return;
    }

    const payload: SolveRequest = {
      placedTools,
      elapsedMs: clearMs,
    };

    let cancelled = false;
    void fetch('/api/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        if (!res.ok) {
          return null;
        }
        const data: SolveResponse = await res.json();
        return data;
      })
      .then((data) => {
        if (cancelled || !data) {
          return;
        }
        setBestWatts(data.bestWatts);
        if (!solvedOnce) {
          setElapsedMs(data.firstClearMs);
        }
        setHeatmap(data.heatmap);
        setSolveCount(data.heatmap.solveCount);
        setEfficiencyPct(data.efficiencyPct);
        setUniquenessCallout(data.uniquenessCallout);
        setStreak(data.streak);
      })
      .catch(() => {
        // Offline / preview mode fallback already updated local UI state.
      });

    return () => {
      cancelled = true;
    };
  }, [
    raycastResult.solved,
    raycastResult.wattage,
    placedTools,
    isOfflinePreview,
    solvedOnce,
  ]);

  const handleTileTap = (x: number, y: number): void => {
    const existingIdx = placedTools.findIndex((t) => t.x === x && t.y === y);
    const existing = existingIdx >= 0 ? placedTools[existingIdx] : undefined;

    if (!existing) {
      if (selectedTool === 'erase') {
        return;
      }
      setHistory((prev) => [...prev, placedTools]);
      setPlacedTools((prev) => [
        ...prev,
        createDefaultTool(x, y, selectedTool),
      ]);
      playShutterClick();
      return;
    }

    setHistory((prev) => [...prev, placedTools]);

    if (selectedTool === 'erase') {
      setPlacedTools((prev) => prev.filter((_, i) => i !== existingIdx));
      playShutterClick();
      return;
    }

    if (existing.kind !== selectedTool) {
      const replacement = createDefaultTool(x, y, selectedTool);
      setPlacedTools((prev) =>
        prev.map((item, i) => (i === existingIdx ? replacement : item))
      );
      playShutterClick();
      return;
    }

    if (existing.kind === 'mirror') {
      if (existing.orientation === 'SLASH') {
        setPlacedTools((prev) =>
          prev.map((item, i) =>
            i === existingIdx
              ? { x, y, kind: 'mirror', orientation: 'BACKSLASH' }
              : item
          )
        );
      } else {
        setPlacedTools((prev) => prev.filter((_, i) => i !== existingIdx));
      }
      playShutterClick();
      return;
    }

    if (existing.kind === 'splitter') {
      setPlacedTools((prev) => prev.filter((_, i) => i !== existingIdx));
      playShutterClick();
      return;
    }

    const nextTint = nextPrismTint(existing.tint);
    if (nextTint) {
      setPlacedTools((prev) =>
        prev.map((item, i) =>
          i === existingIdx ? { x, y, kind: 'prism', tint: nextTint } : item
        )
      );
    } else {
      setPlacedTools((prev) => prev.filter((_, i) => i !== existingIdx));
    }
    playShutterClick();
  };

  const handleUndo = (): void => {
    if (history.length === 0) {
      return;
    }
    const previous = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    if (previous) {
      setPlacedTools(previous);
      playShutterClick();
    }
  };

  const handleClear = (): void => {
    if (placedTools.length === 0) {
      return;
    }
    setHistory((prev) => [...prev, placedTools]);
    setPlacedTools([]);
    if (solvedOnce) {
      startTimeRef.current = Date.now();
      setElapsedMs(0);
      setTimerRunning(true);
    }
    playShutterClick();
  };

  const handleToggleMute = (): void => {
    const next = !muted;
    setAudioMuted(next);
    setMuted(next);
  };

  const canUpdateShare =
    shared &&
    bestWatts !== undefined &&
    (sharedWatts === undefined || bestWatts < sharedWatts);

  const handleShare = async (): Promise<void> => {
    if (sharing || (shared && !canUpdateShare)) {
      return;
    }
    if (isOfflinePreview) {
      showToast('Share to Comments is enabled when playing inside Reddit.');
      return;
    }
    setSharing(true);
    try {
      const res = await fetch('/api/share', { method: 'POST' });
      if (!res.ok) {
        let message = 'Could not post scorecard comment.';
        try {
          const err: ApiErrorResponse = await res.json();
          if (err.message) {
            message = err.message;
          }
        } catch {
          // Keep default error message.
        }
        showToast(message);
        return;
      }
      const data: ShareResponse = await res.json();
      setShared(true);
      setSharedWatts(data.sharedWatts);
      showToast(
        data.updated
          ? 'Scorecard comment updated!'
          : 'Scorecard posted to comments!'
      );
    } catch {
      showToast('Network error while posting scorecard.');
    } finally {
      setSharing(false);
    }
  };

  const activeWatts = raycastResult.wattage;
  const parDiff = puzzle.par - (bestWatts ?? activeWatts);
  const wattsBadgeClass =
    activeWatts === 0
      ? 'border-slate-700 bg-slate-800/80 text-slate-200'
      : activeWatts <= puzzle.par
        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
        : 'border-amber-500/50 bg-amber-500/15 text-amber-300';

  const solveHeadline = (() => {
    const w = bestWatts ?? activeWatts;
    const diff = puzzle.par - w;
    if (diff > 0) {
      return `SOLVED! ${w}W (${diff} Under Par!)`;
    }
    if (diff === 0) {
      return `PAR CLEARED! ${w}W`;
    }
    return `CLEARED! ${w}W — Par is ${puzzle.par}W`;
  })();

  return (
    <div className="flex flex-1 flex-col items-center justify-start gap-2 px-3 pt-3 pb-2">
      {/* Top HUD */}
      <div className="flex w-full max-w-[440px] flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-amber-300">
                {puzzle.puzzleNumber
                  ? `WATTLINE #${puzzle.puzzleNumber}`
                  : 'BLUEPRINT'}
              </span>
              <span className="rounded border border-slate-700/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                {puzzle.modeLabel}
              </span>
              {streak.currentStreak > 0 ? (
                <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-amber-400">
                  <FlameIcon className="h-3 w-3" />
                  {streak.currentStreak}
                </span>
              ) : null}
            </div>
            <h1 className="truncate text-sm font-semibold text-slate-100">
              {puzzle.title}
              {puzzle.author ? (
                <span className="ml-1.5 text-xs font-normal text-slate-400">
                  by u/{puzzle.author}
                </span>
              ) : null}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLegendOpen(true)}
              aria-label="Optical rules and color mixing legend"
              title="Rules & Color Mixing"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 font-mono text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              ?
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700"
            >
              {muted ? (
                <SpeakerMutedIcon className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <SpeakerOnIcon className="h-3.5 w-3.5 text-cyan-300" />
              )}
            </button>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="flex items-center justify-between gap-2 font-mono text-xs">
          <div
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-semibold tabular-nums ${wattsBadgeClass}`}
          >
            <BoltIcon className="h-3.5 w-3.5" />
            <span>
              {activeWatts}W{' '}
              <span className="font-normal opacity-80">/ Par {puzzle.par}W</span>
            </span>
          </div>

          <div className="flex items-center gap-2 text-slate-300">
            <span className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900 px-2 py-1 tabular-nums">
              <CrystalIcon className="h-3.5 w-3.5 text-cyan-300" />
              {litCount}/{totalCrystals}
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900 px-2 py-1 tabular-nums">
              <TimerIcon className="h-3.5 w-3.5 text-slate-400" />
              {formatDuration(elapsedMs)}
            </span>
          </div>
        </div>
      </div>

      {/* Center 7x7 Blueprint Board */}
      <div className="flex w-full items-center justify-center">
        <Board
          board={puzzle.board}
          placedTools={placedTools}
          raycastResult={raycastResult}
          onTileTap={handleTileTap}
          solveWaveId={solveWaveId}
          showHeatmap={showHeatmap}
          heatmap={heatmap}
          activeToolPreview={selectedTool}
        />
      </div>

      {/* Post-Solve Tray or Compact Bottom Toolbar */}
      {solvedOnce && trayExpanded ? (
        <div className="w-full max-w-[440px] rounded-xl border border-emerald-500/40 bg-slate-900/95 p-2.5 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-mono text-xs font-bold text-emerald-300">
                {solveHeadline}
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                {uniquenessCallout ??
                  (parDiff > 0
                    ? 'Optimal route discovered — inspect the Community Heatmap or share your score!'
                    : 'Try keeping your board active and shaving off extra Watts.')}
              </p>
              {efficiencyPct !== undefined && solveCount > 0 ? (
                <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-amber-300">
                  <StarSparkIcon className="h-3 w-3" />
                  <span>
                    {solveCount < 10
                      ? 'Pioneer'
                      : `Top ${efficiencyPct}% Efficiency`}{' '}
                    • {solveCount} {solveCount === 1 ? 'solve' : 'solves'}
                  </span>
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!heatmap}
              onClick={() => setShowHeatmap((v) => !v)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                showHeatmap
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {showHeatmap ? 'Hide Heatmap' : 'Heatmap'}
            </button>

            <button
              type="button"
              onClick={() => setTrayExpanded(false)}
              className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              Keep Tweaking
            </button>

            <button
              type="button"
              disabled={sharing || (shared && !canUpdateShare)}
              onClick={() => void handleShare()}
              title="Posts a spoiler-free scorecard comment as you"
              className="ml-auto cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sharing
                ? 'Posting...'
                : canUpdateShare
                  ? 'Update Scorecard'
                  : shared
                    ? 'Shared ✓'
                    : 'Share to Comments'}
            </button>
          </div>
          <p className="mt-1.5 text-[10px] text-slate-500">
            Sharing posts a spoiler-free scorecard comment under your Reddit account.
          </p>
        </div>
      ) : (
        <div className="flex w-full max-w-[440px] flex-col gap-1.5">
          {solvedOnce ? (
            <div className="flex items-center justify-between rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs">
              <span className="font-mono text-emerald-300">
                Best: {bestWatts}W (Par {puzzle.par}W)
              </span>
              <div className="flex items-center gap-2">
                {heatmap ? (
                  <button
                    type="button"
                    onClick={() => setShowHeatmap((v) => !v)}
                    className="cursor-pointer font-medium text-amber-300 hover:underline"
                  >
                    {showHeatmap ? 'Hide Heatmap' : 'Heatmap'}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setTrayExpanded(true)}
                  className="cursor-pointer font-semibold text-emerald-300 hover:underline"
                >
                  Results ↑
                </button>
              </div>
            </div>
          ) : null}

          <ToolBar
            allowedTools={puzzle.allowedTools}
            selectedTool={selectedTool}
            onSelectTool={setSelectedTool}
            canUndo={history.length > 0}
            canClear={placedTools.length > 0}
            onUndo={handleUndo}
            onClear={handleClear}
          />
        </div>
      )}

      {/* Optical Rules & Color Mixing Legend Modal */}
      {legendOpen ? (
        <div
          onClick={() => setLegendOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-xl border border-slate-700 bg-[#0B1222] p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-bold tracking-wider text-cyan-300">
                OPTICAL FIELD GUIDE
              </h2>
              <button
                type="button"
                onClick={() => setLegendOpen(false)}
                className="cursor-pointer rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 space-y-2.5 text-xs text-slate-300">
              <div className="space-y-1 border-b border-slate-800 pb-2">
                <div className="font-mono text-[10px] font-semibold text-slate-400">
                  TOOLS
                </div>
                <p>
                  <span className="font-semibold text-slate-100">Mirror (1W):</span>{' '}
                  Bounces beam 90°. Tap again to rotate.
                </p>
                <p>
                  <span className="font-semibold text-sky-300">Splitter (2W):</span>{' '}
                  Splits 1 beam into 2 perpendicular beams.
                </p>
                <p>
                  <span className="font-semibold text-fuchsia-300">Prism (3W):</span>{' '}
                  Tints White into Cyan, Magenta, or Yellow.
                </p>
              </div>

              <div className="space-y-1.5 border-b border-slate-800 pb-2">
                <div className="font-mono text-[10px] font-semibold text-slate-400">
                  COLOR MIXING
                </div>
                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE]" />
                  <span>Cyan +</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FACC15]" />
                  <span>Yellow =</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
                  <span className="font-semibold text-emerald-300">Green</span>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE]" />
                  <span>Cyan +</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#E879F9]" />
                  <span>Magenta =</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6]" />
                  <span className="font-semibold text-blue-300">Blue</span>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#E879F9]" />
                  <span>Magenta +</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FACC15]" />
                  <span>Yellow =</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
                  <span className="font-semibold text-red-300">Red</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="font-mono text-[10px] font-semibold text-slate-400">
                  ARCHITECTURE
                </div>
                <p>
                  <span className="font-semibold text-slate-100">Crystals:</span>{' '}
                  Translucent—light passes straight through.
                </p>
                <p>
                  <span className="font-semibold text-cyan-300">1-Way Glass:</span>{' '}
                  Passes light only in the arrow&apos;s direction.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setLegendOpen(false)}
              className="mt-3.5 w-full cursor-pointer rounded-lg bg-slate-800 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
            >
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
