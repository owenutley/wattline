import './index.css';

import { StrictMode, useEffect, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import type { GetPuzzleResponse } from '../shared/api';
import { generateDailyPuzzle } from '../shared/generator';
import { formatUtcDate } from '../shared/schedule';
import { getAmbientGlowForTitle } from '../shared/themes';
import { PlayView } from './game/PlayView';
import { Studio } from './game/Studio';

type AppTab = 'play' | 'studio';

function buildLocalFallbackResponse(): GetPuzzleResponse {
  const dateKey = formatUtcDate(new Date());
  const daily = generateDailyPuzzle(dateKey);
  return {
    puzzle: {
      postId: 'local-preview',
      puzzleNumber: daily.puzzleNumber,
      dateKey: daily.dateKey,
      title: daily.title,
      mode: daily.mode,
      modeLabel: daily.modeLabel,
      allowedTools: daily.allowedTools,
      par: daily.par,
      optimalWatts: daily.optimalWatts,
      board: daily.board,
      isDaily: true,
      isCommunity: false,
    },
    userState: {
      solved: false,
      streak: {
        currentStreak: 0,
        maxStreak: 0,
        totalSolves: 0,
        underParCount: 0,
      },
    },
    solveCount: 0,
  };
}

export const App = () => {
  const [tab, setTab] = useState<AppTab>('play');
  const [puzzleData, setPuzzleData] = useState<GetPuzzleResponse | null>(null);
  const [isOfflinePreview, setIsOfflinePreview] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/puzzle')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data: GetPuzzleResponse = await res.json();
        return data;
      })
      .then((data) => {
        if (!cancelled) {
          setPuzzleData(data);
          setIsOfflinePreview(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPuzzleData(buildLocalFallbackResponse());
          setIsOfflinePreview(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const ambientGlow =
    tab === 'studio'
      ? 'rgba(34, 211, 238, 0.14)'
      : getAmbientGlowForTitle(puzzleData?.puzzle.title);
  const backdropStyle: CSSProperties & Record<string, string> = {
    '--lumen-ambient': ambientGlow,
  };

  return (
    <div
      style={backdropStyle}
      className="lumen-backdrop flex h-[100dvh] w-full flex-col overflow-hidden text-slate-100"
    >
      {/* Compact Top Navigation Tabs */}
      <header className="flex w-full items-center justify-between border-b border-[#1E293B] bg-[#0B1222]/90 px-3 py-1.5 backdrop-blur-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold tracking-widest text-slate-100">
            WATTLINE
          </span>
          {isOfflinePreview ? (
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              LOCAL PREVIEW
            </span>
          ) : null}
        </div>

        <nav className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setTab('play')}
            className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              tab === 'play'
                ? 'bg-slate-800 text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Play
          </button>
          <button
            type="button"
            onClick={() => setTab('studio')}
            className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              tab === 'studio'
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Studio
          </button>
        </nav>
      </header>

      {/* Active Mode Body */}
      {tab === 'play' ? (
        puzzleData ? (
          <PlayView
            puzzle={puzzleData.puzzle}
            initialUserState={puzzleData.userState}
            initialHeatmap={puzzleData.heatmap}
            initialEfficiencyPct={puzzleData.efficiencyPct}
            initialUniqueness={puzzleData.uniquenessCallout}
            initialSolveCount={puzzleData.solveCount}
            isOfflinePreview={isOfflinePreview}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center font-mono text-xs text-slate-400">
            Illuminating blueprint...
          </div>
        )
      ) : (
        <Studio isOfflinePreview={isOfflinePreview} />
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
