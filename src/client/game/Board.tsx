import { useState, type CSSProperties } from 'react';
import type { HeatmapData } from '../../shared/api';
import {
  GRID_SIZE,
  dirToIndex,
  fromIndex,
  inBounds,
  toCoord,
  toIndex,
  type BoardTile,
  type PlacedTool,
  type ToolKind,
} from '../../shared/optics';
import type { CrystalState, RaycastResult } from '../../shared/raycast';
import { BeamCanvas } from './BeamCanvas';
import { TileIcon } from './TileIcon';

export type BoardProps = {
  board: readonly BoardTile[];
  placedTools: readonly PlacedTool[];
  raycastResult: RaycastResult;
  onTileTap: (x: number, y: number) => void;
  solveWaveId: number;
  showHeatmap: boolean;
  heatmap?: HeatmapData | undefined;
  /** When true (Studio authoring mode), all 49 tiles are interactive. */
  allowAllTiles?: boolean | undefined;
  /** Currently selected optical tool for desktop hover ghost preview. */
  activeToolPreview?: ToolKind | 'erase' | null | undefined;
};

const COL_LABELS: readonly string[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
const ROW_LABELS: readonly string[] = ['1', '2', '3', '4', '5', '6', '7'];

/**
 * Interactive 7x7 architectural blueprint grid with A1-G7 coordinate margins,
 * additive Canvas beam layer, optional Community Heatmap overlay, and
 * staggered gold power-on wave on solve.
 */
export const Board = ({
  board,
  placedTools,
  raycastResult,
  onTileTap,
  solveWaveId,
  showHeatmap,
  heatmap,
  allowAllTiles = false,
  activeToolPreview = null,
}: BoardProps) => {
  const [tapRipple, setTapRipple] = useState<{
    coord: string;
    id: number;
  } | null>(null);
  const toolByIndex = new Map<number, PlacedTool>();
  for (const t of placedTools) {
    toolByIndex.set(toIndex(t.x, t.y), t);
  }

  const crystalByIndex = new Map<number, CrystalState>();
  for (const cs of raycastResult.crystalStates) {
    crystalByIndex.set(toIndex(cs.x, cs.y), cs);
  }

  const incomingDirByIndex = new Map<number, number>();
  for (const seg of raycastResult.segments) {
    const rx = Math.round(seg.x2);
    const ry = Math.round(seg.y2);
    if (
      inBounds(rx, ry) &&
      Math.abs(seg.x2 - rx) < 0.01 &&
      Math.abs(seg.y2 - ry) < 0.01
    ) {
      const idx = toIndex(rx, ry);
      const prev = incomingDirByIndex.get(idx) ?? 0;
      incomingDirByIndex.set(idx, prev | (1 << dirToIndex(seg.dir)));
    }
  }

  let emitterCoord: { x: number; y: number } | null = null;
  for (let i = 0; i < board.length; i += 1) {
    if (board[i]?.kind === 'emitter') {
      emitterCoord = fromIndex(i);
      break;
    }
  }

  return (
    <div className="flex w-full max-w-[min(92vw,52dvh,420px)] flex-col select-none">
      {/* Top column labels (A..G) */}
      <div className="mb-0.5 grid grid-cols-[16px_1fr] items-center">
        <div />
        <div className="grid grid-cols-7 text-center font-mono text-[10px] tracking-wider text-slate-500">
          {COL_LABELS.map((col) => (
            <span key={col}>{col}</span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[16px_1fr] items-stretch">
        {/* Left row labels (1..7) */}
        <div className="grid grid-rows-7 items-center pr-1 text-right font-mono text-[10px] text-slate-500">
          {ROW_LABELS.map((row) => (
            <span key={row}>{row}</span>
          ))}
        </div>

        {/* Square 7x7 Blueprint Surface */}
        <div
          className={`relative aspect-square w-full overflow-hidden rounded-md border bg-[#0B1222] transition-shadow duration-500 ${
            raycastResult.solved
              ? 'border-amber-400/50 shadow-[0_0_28px_rgba(245,158,11,0.2)]'
              : 'border-[#1E293B] shadow-[0_0_30px_rgba(15,23,42,0.9)]'
          }`}
        >
          {/* Architectural corner registration marks */}
          <span className="pointer-events-none absolute top-0.5 left-0.5 z-10 h-2 w-2 border-t border-l border-slate-500/60" />
          <span className="pointer-events-none absolute top-0.5 right-0.5 z-10 h-2 w-2 border-t border-r border-slate-500/60" />
          <span className="pointer-events-none absolute bottom-0.5 left-0.5 z-10 h-2 w-2 border-b border-l border-slate-500/60" />
          <span className="pointer-events-none absolute right-0.5 bottom-0.5 z-10 h-2 w-2 border-r border-b border-slate-500/60" />
          {/* Layer 1: Grid backgrounds + heatmap + solve wave */}
          <div className="grid h-full w-full grid-cols-7 grid-rows-7">
            {board.map((tile, idx) => {
              const pos = fromIndex(idx);
              const coord = toCoord(pos.x, pos.y);
              const dist = emitterCoord
                ? Math.abs(pos.x - emitterCoord.x) +
                  Math.abs(pos.y - emitterCoord.y)
                : pos.x + pos.y;
              const waveDelayMs = dist * 45;
              const waveStyle: CSSProperties & Record<string, string> = {
                '--wave-delay': `${waveDelayMs}ms`,
              };

              const heatCount = heatmap?.tileCounts[idx] ?? 0;
              const solveTotal = heatmap?.solveCount ?? 0;
              const heatPct =
                solveTotal > 0 ? Math.round((heatCount / solveTotal) * 100) : 0;
              const isEmpty = tile.kind === 'empty';

              return (
                <div
                  key={`${coord}:${solveWaveId}`}
                  style={solveWaveId > 0 ? waveStyle : undefined}
                  className={`relative border-[0.5px] border-[#1E293B] ${
                    solveWaveId > 0 ? 'animate-lumen-wave' : ''
                  }`}
                >
                  {showHeatmap && isEmpty && heatPct > 0 ? (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        backgroundColor: `rgba(245, 158, 11, ${Math.min(
                          0.52,
                          0.08 + (heatPct / 100) * 0.44
                        )})`,
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Layer 2: Additive-blended glowing beam canvas */}
          <BeamCanvas
            segments={raycastResult.segments}
            intersections={raycastResult.intersections}
            solveWaveId={solveWaveId}
            emitterCoord={emitterCoord}
          />

          {/* Layer 3: Interactive cells & crisp SVG tile icons */}
          <div className="absolute inset-0 grid grid-cols-7 grid-rows-7">
            {board.map((tile, idx) => {
              const pos = fromIndex(idx);
              const coord = toCoord(pos.x, pos.y);
              const placed = toolByIndex.get(idx);
              const crystalState = crystalByIndex.get(idx);
              const isPlaceable = allowAllTiles || tile.kind === 'empty';
              const heatCount = heatmap?.tileCounts[idx] ?? 0;
              const solveTotal = heatmap?.solveCount ?? 0;
              const heatPct =
                solveTotal > 0 ? Math.round((heatCount / solveTotal) * 100) : 0;

              const ghostTool: PlacedTool | undefined =
                !placed &&
                tile.kind === 'empty' &&
                activeToolPreview &&
                activeToolPreview !== 'erase'
                  ? activeToolPreview === 'mirror'
                    ? {
                        x: pos.x,
                        y: pos.y,
                        kind: 'mirror',
                        orientation: 'SLASH',
                      }
                    : activeToolPreview === 'splitter'
                      ? { x: pos.x, y: pos.y, kind: 'splitter' }
                      : { x: pos.x, y: pos.y, kind: 'prism', tint: 'CYAN' }
                  : undefined;

              const showEraseHover =
                activeToolPreview === 'erase' && placed !== undefined;

              return (
                <button
                  key={coord}
                  type="button"
                  data-coord={coord}
                  disabled={!isPlaceable}
                  onClick={() => {
                    setTapRipple((prev) => ({
                      coord,
                      id: (prev?.id ?? 0) + 1,
                    }));
                    onTileTap(pos.x, pos.y);
                  }}
                  aria-label={
                    placed
                      ? `${coord}: ${placed.kind}`
                      : `${coord}: ${tile.kind}`
                  }
                  className={`group relative flex items-center justify-center focus:outline-none ${
                    isPlaceable
                      ? showEraseHover
                        ? 'cursor-pointer hover:bg-rose-500/15 active:bg-rose-500/25'
                        : 'cursor-pointer hover:bg-slate-800/25 active:bg-slate-800/45'
                      : 'cursor-default'
                  }`}
                >
                  {tapRipple && tapRipple.coord === coord ? (
                    <span
                      key={tapRipple.id}
                      className="animate-tap-ripple pointer-events-none absolute inset-1 rounded-full border border-cyan-300/65"
                    />
                  ) : null}

                  {ghostTool ? (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-100 group-hover:opacity-35">
                      <TileIcon
                        tile={tile}
                        placedTool={ghostTool}
                        crystalState={undefined}
                      />
                    </div>
                  ) : null}

                  <TileIcon
                    tile={tile}
                    placedTool={placed}
                    crystalState={crystalState}
                    incomingDirMask={incomingDirByIndex.get(idx)}
                  />

                  {showHeatmap && isPlaceable && solveTotal > 0 && heatPct > 0 ? (
                    <span className="pointer-events-none absolute right-0.5 bottom-0.5 rounded bg-slate-950/85 px-1 font-mono text-[9px] font-semibold text-amber-300">
                      {heatPct}%
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export const BOARD_SIZE = GRID_SIZE;
