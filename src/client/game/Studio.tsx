import { navigateTo, showToast } from '@devvit/web/client';
import { useMemo, useState } from 'react';
import type {
  ApiErrorResponse,
  StudioPublishRequest,
  StudioPublishResponse,
} from '../../shared/api';
import type { PrismTint, TargetColor } from '../../shared/colors';
import {
  CARDINAL_DIRS,
  createEmptyBoard,
  toIndex,
  type BoardTile,
  type CardinalDir,
  type PlacedTool,
  type ToolKind,
} from '../../shared/optics';
import { raycast } from '../../shared/raycast';
import {
  MAX_STUDIO_TITLE_LEN,
  MIN_STUDIO_TITLE_LEN,
  STUDIO_ALLOWED_TOOLS,
  inspectStudioBoard,
  validateStudioTitle,
  verifyStudioSubmission,
} from '../../shared/studio';
import { BoltIcon } from '../components/Icons';
import { playCrystalChime, playShutterClick, playSolveFanfare } from '../lib/audio';
import { Board } from './Board';
import { ToolBar, type PaletteSelection } from './ToolBar';

export type StudioProps = {
  isOfflinePreview: boolean;
};

type AuthorTool = 'wall' | 'one_way_glass' | 'emitter' | 'crystal' | 'erase';

const CRYSTAL_CYCLE: readonly TargetColor[] = [
  'WHITE',
  'CYAN',
  'MAGENTA',
  'YELLOW',
  'RED',
  'GREEN',
  'BLUE',
];

function createStarterStudioBoard(): BoardTile[] {
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
  board[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'WHITE' };
  board[toIndex(5, 5)] = { kind: 'crystal', targetColor: 'WHITE' };
  return board;
}

function nextDir(dir: CardinalDir): CardinalDir {
  const idx = CARDINAL_DIRS.indexOf(dir);
  return CARDINAL_DIRS[(idx + 1) % CARDINAL_DIRS.length] ?? 'N';
}

function nextCrystalColor(color: TargetColor): TargetColor | null {
  const idx = CRYSTAL_CYCLE.indexOf(color);
  if (idx < 0 || idx === CRYSTAL_CYCLE.length - 1) {
    return null;
  }
  return CRYSTAL_CYCLE[idx + 1] ?? null;
}

function nextPrismTint(tint: PrismTint): PrismTint | null {
  if (tint === 'CYAN') return 'MAGENTA';
  if (tint === 'MAGENTA') return 'YELLOW';
  return null;
}

function createPlayTool(x: number, y: number, kind: ToolKind): PlacedTool {
  if (kind === 'mirror') {
    return { x, y, kind: 'mirror', orientation: 'SLASH' };
  }
  if (kind === 'splitter') {
    return { x, y, kind: 'splitter' };
  }
  return { x, y, kind: 'prism', tint: 'CYAN' };
}

/**
 * Built-in Level Studio: 7x7 architectural editor, live Test Play with optical
 * tools, on-demand bounded Par verification, and Community Challenge publishing.
 */
export const Studio = ({ isOfflinePreview }: StudioProps) => {
  const [board, setBoard] = useState<BoardTile[]>(() =>
    createStarterStudioBoard()
  );
  const [authorTool, setAuthorTool] = useState<AuthorTool>('wall');

  const [testMode, setTestMode] = useState<boolean>(false);
  const [playTool, setPlayTool] = useState<PaletteSelection>('mirror');
  const [testTools, setTestTools] = useState<readonly PlacedTool[]>([]);
  const [testHistory, setTestHistory] = useState<
    readonly (readonly PlacedTool[])[]
  >([]);
  const [solveWaveId, setSolveWaveId] = useState<number>(0);

  const [verifiedPar, setVerifiedPar] = useState<number | null>(null);
  const [verifiedSolution, setVerifiedSolution] = useState<
    readonly PlacedTool[] | undefined
  >(undefined);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);

  const [publishModalOpen, setPublishModalOpen] = useState<boolean>(false);
  const [levelTitle, setLevelTitle] = useState<string>('');
  const [publishing, setPublishing] = useState<boolean>(false);
  const [publishedResult, setPublishedResult] =
    useState<StudioPublishResponse | null>(null);

  const structure = useMemo(() => inspectStudioBoard(board), [board]);

  const activeRaycast = useMemo(
    () => raycast(board, testMode ? testTools : []),
    [board, testMode, testTools]
  );

  const invalidateVerification = (editedX?: number, editedY?: number): void => {
    setVerifiedPar(null);
    setVerifiedSolution(undefined);
    setVerifyMessage(null);
    setPublishedResult(null);
    if (editedX !== undefined && editedY !== undefined) {
      setTestTools((prev) =>
        prev.filter((t) => t.x !== editedX || t.y !== editedY)
      );
    }
  };

  const handleAuthorTap = (x: number, y: number): void => {
    const idx = toIndex(x, y);
    const current = board[idx];
    if (!current) {
      return;
    }

    const next = board.slice();

    if (authorTool === 'erase') {
      if (current.kind === 'empty') {
        return;
      }
      next[idx] = { kind: 'empty' };
      setBoard(next);
      invalidateVerification(x, y);
      playShutterClick();
      return;
    }

    if (authorTool === 'emitter') {
      if (current.kind === 'emitter') {
        next[idx] = { kind: 'emitter', emitDir: nextDir(current.emitDir) };
      } else {
        for (let i = 0; i < next.length; i += 1) {
          if (next[i]?.kind === 'emitter') {
            next[i] = { kind: 'empty' };
          }
        }
        next[idx] = { kind: 'emitter', emitDir: 'E' };
      }
      setBoard(next);
      invalidateVerification(x, y);
      playShutterClick();
      return;
    }

    if (authorTool === 'wall') {
      next[idx] =
        current.kind === 'wall' ? { kind: 'empty' } : { kind: 'wall' };
      setBoard(next);
      invalidateVerification(x, y);
      playShutterClick();
      return;
    }

    if (authorTool === 'one_way_glass') {
      if (current.kind === 'one_way_glass') {
        if (current.passDir === 'W') {
          next[idx] = { kind: 'empty' };
        } else {
          next[idx] = {
            kind: 'one_way_glass',
            passDir: nextDir(current.passDir),
          };
        }
      } else {
        next[idx] = { kind: 'one_way_glass', passDir: 'N' };
      }
      setBoard(next);
      invalidateVerification(x, y);
      playShutterClick();
      return;
    }

    // Crystal
    if (current.kind === 'crystal') {
      const nextColor = nextCrystalColor(current.targetColor);
      next[idx] = nextColor
        ? { kind: 'crystal', targetColor: nextColor }
        : { kind: 'empty' };
      setBoard(next);
      invalidateVerification(x, y);
      playShutterClick();
      return;
    }

    if (structure.crystalCount >= 5) {
      showToast('Maximum 5 Target Crystals allowed.');
      return;
    }

    next[idx] = { kind: 'crystal', targetColor: 'WHITE' };
    setBoard(next);
    invalidateVerification(x, y);
    playShutterClick();
  };

  const handleTestPlayTap = (x: number, y: number): void => {
    const existingIdx = testTools.findIndex((t) => t.x === x && t.y === y);
    const existing = existingIdx >= 0 ? testTools[existingIdx] : undefined;
    let nextTools: PlacedTool[];

    if (!existing) {
      if (playTool === 'erase') {
        return;
      }
      nextTools = [...testTools, createPlayTool(x, y, playTool)];
    } else if (playTool === 'erase') {
      nextTools = testTools.filter((_, i) => i !== existingIdx);
    } else if (existing.kind !== playTool) {
      const replacement = createPlayTool(x, y, playTool);
      nextTools = testTools.map((item, i) =>
        i === existingIdx ? replacement : item
      );
    } else if (existing.kind === 'mirror') {
      if (existing.orientation === 'SLASH') {
        nextTools = testTools.map((item, i) =>
          i === existingIdx
            ? { x, y, kind: 'mirror', orientation: 'BACKSLASH' }
            : item
        );
      } else {
        nextTools = testTools.filter((_, i) => i !== existingIdx);
      }
    } else if (existing.kind === 'splitter') {
      nextTools = testTools.filter((_, i) => i !== existingIdx);
    } else {
      const nextTint = nextPrismTint(existing.tint);
      if (nextTint) {
        nextTools = testTools.map((item, i) =>
          i === existingIdx ? { x, y, kind: 'prism', tint: nextTint } : item
        );
      } else {
        nextTools = testTools.filter((_, i) => i !== existingIdx);
      }
    }

    setTestHistory((prev) => [...prev, testTools]);
    setTestTools(nextTools);
    playShutterClick();

    const sim = raycast(board, nextTools);
    if (sim.solved) {
      setSolveWaveId((n) => n + 1);
      playSolveFanfare();
      if (sim.wattage >= 3) {
        if (verifiedPar === null || sim.wattage < verifiedPar) {
          setVerifiedSolution(nextTools);
          setVerifiedPar(sim.wattage);
        }
        setVerifyMessage(`Solved in Test Play (${sim.wattage}W)!`);
      } else {
        setVerifyMessage('Solved, but minimum Par is 3W.');
      }
    } else {
      const lit = sim.crystalStates.filter((c) => c.isLit).length;
      if (lit > 0) {
        playCrystalChime(lit);
      }
    }
  };

  const handleToggleTestMode = (): void => {
    if (!testMode && !structure.isStructurallyValid) {
      showToast('Place 1 Emitter, 3–5 Crystals, and avoid 0W pre-lit crystals first.');
      return;
    }
    setTestMode((v) => !v);
    playShutterClick();
  };

  const handleCheckSolvability = (): void => {
    const res = verifyStudioSubmission(board, verifiedSolution);
    if (res.valid) {
      setVerifiedPar(res.par);
      setVerifiedSolution(res.sampleSolution);
      setVerifyMessage(`Verified! Optimal Par: ${res.par}W`);
      showToast(`Verified! Par: ${res.par}W`);
    } else {
      setVerifiedPar(null);
      setVerifyMessage(res.reason);
      showToast(res.reason);
    }
  };

  const handleOpenPublish = (): void => {
    if (!structure.isStructurallyValid) {
      showToast('Fix the checklist items before publishing.');
      return;
    }
    const res = verifyStudioSubmission(board, verifiedSolution);
    if (!res.valid) {
      setVerifyMessage(res.reason);
      showToast(res.reason);
      return;
    }
    setVerifiedPar(res.par);
    setVerifiedSolution(res.sampleSolution);
    setVerifyMessage(`Verified! Par: ${res.par}W`);
    setPublishModalOpen(true);
  };

  const handlePublishSubmit = async (): Promise<void> => {
    const titleCheck = validateStudioTitle(levelTitle);
    if (!titleCheck.valid) {
      showToast(titleCheck.reason);
      return;
    }
    if (isOfflinePreview) {
      showToast('Publishing requires running inside Reddit.');
      return;
    }
    setPublishing(true);
    try {
      const payload: StudioPublishRequest = {
        title: titleCheck.title,
        board,
        ...(verifiedSolution ? { authorSolution: verifiedSolution } : {}),
      };
      const res = await fetch('/api/studio/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        let msg = 'Failed to publish Community Challenge.';
        try {
          const err: ApiErrorResponse = await res.json();
          if (err.message) msg = err.message;
        } catch {
          // Keep generic error message.
        }
        showToast(msg);
        return;
      }
      const data: StudioPublishResponse = await res.json();
      setPublishedResult(data);
      setPublishModalOpen(false);
      showToast(`Published "${titleCheck.title}" (Par: ${data.par}W)!`);
    } catch {
      showToast('Network error while publishing.');
    } finally {
      setPublishing(false);
    }
  };

  const authorPalette: readonly { id: AuthorTool; label: string; hint: string }[] = [
    { id: 'wall', label: 'Wall', hint: 'Block' },
    { id: 'one_way_glass', label: '1-Way', hint: 'Rotate' },
    { id: 'emitter', label: 'Emitter', hint: 'Rotate' },
    { id: 'crystal', label: 'Crystal', hint: 'Color' },
    { id: 'erase', label: 'Erase', hint: 'Clear' },
  ];

  return (
    <div className="relative flex flex-1 flex-col items-center justify-start gap-2 px-3 pt-3 pb-2">
      {/* Studio HUD & Checklist */}
      <div className="flex w-full max-w-[440px] flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                {testMode ? 'TEST PLAY' : 'AUTHORING'}
              </span>
              {verifiedPar !== null ? (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  VERIFIED PAR: {verifiedPar}W
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleTestMode}
              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                testMode
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {testMode ? '← Edit Layout' : 'Test Play ▶'}
            </button>

            <button
              type="button"
              onClick={handleOpenPublish}
              disabled={!structure.isStructurallyValid}
              className="cursor-pointer rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Verify & Publish
            </button>
          </div>
        </div>

        {/* Live Validation Checklist */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-1 font-mono text-[10px]">
          <span
            className={
              structure.emitterCount === 1
                ? 'text-emerald-300'
                : 'text-slate-400'
            }
          >
            {structure.emitterCount === 1 ? '✓' : '○'} 1 Emitter
          </span>
          <span
            className={
              structure.crystalCount >= 3 && structure.crystalCount <= 5
                ? 'text-emerald-300'
                : 'text-slate-400'
            }
          >
            {structure.crystalCount >= 3 && structure.crystalCount <= 5
              ? '✓'
              : '○'}{' '}
            3–5 Crystals ({structure.crystalCount}/5)
          </span>
          <span
            className={
              structure.preLitCrystalCount === 0
                ? 'text-emerald-300'
                : 'text-rose-400'
            }
          >
            {structure.preLitCrystalCount === 0 ? '✓' : '✕'} 0 Pre-Lit
          </span>
          {!testMode ? (
            <button
              type="button"
              onClick={handleCheckSolvability}
              disabled={!structure.isStructurallyValid}
              className="ml-auto cursor-pointer text-cyan-300 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              Check Solvability
            </button>
          ) : (
            <span className="ml-auto inline-flex items-center gap-1 text-amber-300">
              <BoltIcon className="h-3 w-3" />
              {activeRaycast.wattage}W
            </span>
          )}
        </div>

        {verifyMessage ? (
          <div className="truncate font-mono text-[11px] text-slate-300">
            {verifyMessage}
          </div>
        ) : null}

        {publishedResult ? (
          <div className="flex items-center justify-between rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs">
            <span className="font-medium text-emerald-200">
              Published! (Par: {publishedResult.par}W)
            </span>
            <button
              type="button"
              onClick={() => navigateTo(publishedResult.postUrl)}
              className="cursor-pointer rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
            >
              View Post ↗
            </button>
          </div>
        ) : null}
      </div>

      {/* Center 7x7 Blueprint Board */}
      <div className="flex w-full items-center justify-center">
        <Board
          board={board}
          placedTools={testMode ? testTools : []}
          raycastResult={activeRaycast}
          onTileTap={testMode ? handleTestPlayTap : handleAuthorTap}
          solveWaveId={solveWaveId}
          showHeatmap={false}
          allowAllTiles={!testMode}
          activeToolPreview={testMode ? playTool : null}
        />
      </div>

      {/* Bottom Toolbar: Authoring vs Test Play */}
      {testMode ? (
        <ToolBar
          allowedTools={STUDIO_ALLOWED_TOOLS}
          selectedTool={playTool}
          onSelectTool={setPlayTool}
          canUndo={testHistory.length > 0}
          canClear={testTools.length > 0}
          onUndo={() => {
            const prev = testHistory[testHistory.length - 1];
            setTestHistory((h) => h.slice(0, -1));
            if (prev) {
              setTestTools(prev);
              playShutterClick();
            }
          }}
          onClear={() => {
            setTestHistory((h) => [...h, testTools]);
            setTestTools([]);
            playShutterClick();
          }}
        />
      ) : (
        <div className="flex w-full max-w-[440px] items-center justify-between gap-1.5">
          <div className="flex flex-1 items-center gap-1">
            {authorPalette.map((btn) => {
              const active = authorTool === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setAuthorTool(btn.id)}
                  className={`flex flex-1 cursor-pointer flex-col items-center justify-center rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                      : 'border-slate-700/90 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span className="font-mono text-[9px] text-slate-400">
                    {btn.hint}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setBoard(createEmptyBoard());
              setTestTools([]);
              invalidateVerification();
              playShutterClick();
            }}
            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            Reset
          </button>
        </div>
      )}

      {/* Publish Modal */}
      {publishModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
            <h2 className="font-mono text-sm font-bold text-slate-100">
              Publish Community Blueprint
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Verified Par: <span className="text-emerald-300">{verifiedPar}W</span>.
              Publishing creates a playable Reddit post under your account and
              enters Sunday&apos;s Community Blueprint vote.
            </p>

            <label className="mt-3 block">
              <span className="font-mono text-[11px] text-slate-300">
                Blueprint Title ({MIN_STUDIO_TITLE_LEN}–{MAX_STUDIO_TITLE_LEN} chars)
              </span>
              <input
                type="text"
                maxLength={MAX_STUDIO_TITLE_LEN}
                value={levelTitle}
                onChange={(e) => setLevelTitle(e.target.value)}
                placeholder="e.g., The Prism Corridor"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={publishing}
                onClick={() => setPublishModalOpen(false)}
                className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublishSubmit()}
                className="cursor-pointer rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {publishing ? 'Publishing...' : 'Publish Post'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
