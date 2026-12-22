import {
  CMY_BITS_MASK,
  COLOR_CYAN,
  COLOR_MAGENTA,
  COLOR_YELLOW,
  prismTintToMask,
  targetColorToMask,
  type PrismTint,
} from './colors.ts';
import {
  DIR_VECTORS,
  TILE_COUNT,
  TOOL_WATTS,
  fromIndex,
  inBounds,
  reflectMirror,
  splitPerpendicular,
  toIndex,
  type BoardTile,
  type DirIndex,
  type MirrorOrientation,
  type PlacedTool,
  type ToolKind,
} from './optics.ts';
import { raycast, type RaycastResult } from './raycast.ts';

export type SolveResult =
  | {
      status: 'solved';
      optimalWatts: number;
      solution: readonly PlacedTool[];
      nodesExpanded: number;
    }
  | {
      status: 'unsolvable';
      nodesExpanded: number;
    }
  | {
      status: 'timeout';
      nodesExpanded: number;
    };

export type SolveOptions = {
  allowedTools?: readonly ToolKind[];
  maxBudget?: number;
  maxNodes?: number;
  maxMs?: number;
};

const DEFAULT_ALLOWED_TOOLS: readonly ToolKind[] = [
  'mirror',
  'splitter',
  'prism',
];
const MIRROR_ORIENTATIONS: readonly MirrorOrientation[] = ['SLASH', 'BACKSLASH'];
const PRISM_TINTS: readonly PrismTint[] = ['CYAN', 'MAGENTA', 'YELLOW'];

function encodeTool(tool: PlacedTool): string {
  const idx = toIndex(tool.x, tool.y);
  if (tool.kind === 'mirror') {
    return `${idx}:${tool.orientation === 'SLASH' ? 'S' : 'B'}`;
  }
  if (tool.kind === 'splitter') {
    return `${idx}:T`;
  }
  return `${idx}:${tool.tint.charAt(0)}`;
}

function encodeBoardKey(tools: readonly PlacedTool[]): string {
  if (tools.length === 0) {
    return '';
  }
  const parts = tools.map(encodeTool);
  parts.sort();
  return parts.join('|');
}

function popCount3(mask: number): number {
  let count = 0;
  if ((mask & COLOR_CYAN) !== 0) count += 1;
  if ((mask & COLOR_MAGENTA) !== 0) count += 1;
  if ((mask & COLOR_YELLOW) !== 0) count += 1;
  return count;
}

/**
 * Finds the minimum-wattage solution for a 7x7 board via Iterative Deepening
 * Branch-and-Bound, bounded by node count and wall-clock time.
 */
export function solveOptimal(
  board: readonly BoardTile[],
  options?: SolveOptions
): SolveResult {
  const allowedTools = options?.allowedTools ?? DEFAULT_ALLOWED_TOOLS;
  const maxBudget = options?.maxBudget ?? 16;
  const maxNodes = options?.maxNodes ?? 150_000;
  const maxMs = options?.maxMs ?? 500;

  const allowMirror = allowedTools.includes('mirror');
  const allowSplitter = allowedTools.includes('splitter');
  const allowPrism = allowedTools.includes('prism');

  // Precompute all CMY bits required by crystals in this puzzle.
  let requiredCmyMask = 0;
  let crystalCount = 0;
  for (let i = 0; i < TILE_COUNT; i += 1) {
    const tile = board[i];
    if (tile && tile.kind === 'crystal') {
      crystalCount += 1;
      requiredCmyMask |= targetColorToMask(tile.targetColor) & CMY_BITS_MASK;
    }
  }

  if (crystalCount === 0) {
    return { status: 'unsolvable', nodesExpanded: 0 };
  }

  const initialRay = raycast(board, []);
  if (initialRay.solved) {
    return {
      status: 'solved',
      optimalWatts: 0,
      solution: [],
      nodesExpanded: 1,
    };
  }

  if (requiredCmyMask !== 0 && !allowPrism) {
    return { status: 'unsolvable', nodesExpanded: 1 };
  }

  const usablePrismTints = PRISM_TINTS.filter(
    (tint) => (requiredCmyMask & prismTintToMask(tint)) !== 0
  );

  const startMs = Date.now();
  let nodesExpanded = 1;
  let aborted = false;

  // Map from canonical board state key to highest remaining budget already explored without solving.
  const failedMaxRem = new Map<string, number>();

  const requiredDistinctCmy = popCount3(requiredCmyMask);

  const minMandatoryWatts = (
    rayRes: RaycastResult,
    tools: readonly PlacedTool[]
  ): number => {
    let missingCmyMask = 0;
    for (const cs of rayRes.crystalStates) {
      if (!cs.isLit) {
        const targetMask = targetColorToMask(cs.targetColor);
        const missing = (targetMask & CMY_BITS_MASK) & ~cs.receivedMask;
        missingCmyMask |= missing;
      }
    }

    let placedPrismMask = 0;
    let hasSplitter = false;
    for (const t of tools) {
      if (t.kind === 'prism') {
        placedPrismMask |= prismTintToMask(t.tint);
      } else if (t.kind === 'splitter') {
        hasSplitter = true;
      }
    }

    const unproducedCmy = missingCmyMask & ~placedPrismMask;
    const minPrismWatts = popCount3(unproducedCmy) * TOOL_WATTS.prism;
    if (minPrismWatts > 0 && rayRes.reachedWhiteEmptyIndices.length === 0) {
      return Number.POSITIVE_INFINITY;
    }
    const minSplitterWatts =
      requiredDistinctCmy >= 2 && !hasSplitter ? TOOL_WATTS.splitter : 0;
    return minPrismWatts + minSplitterWatts;
  };

  // Precompute permanent blockage mask (4-bit N/E/S/W) for every tile on the board.
  const blockedDirMask = new Uint8Array(TILE_COUNT);
  for (let i = 0; i < TILE_COUNT; i += 1) {
    const pos = fromIndex(i);
    let mask = 0;
    for (let d = 0; d < 4; d += 1) {
      const vec = DIR_VECTORS[d];
      if (!vec) {
        continue;
      }
      const nx = pos.x + vec.dx;
      const ny = pos.y + vec.dy;
      if (!inBounds(nx, ny)) {
        mask |= 1 << d;
      } else {
        const neighbor = board[toIndex(nx, ny)];
        if (!neighbor || neighbor.kind === 'wall' || neighbor.kind === 'emitter') {
          mask |= 1 << d;
        }
      }
    }
    blockedDirMask[i] = mask;
  }

  const computeIncomingDirByTile = (rayRes: RaycastResult): Uint8Array => {
    const map = new Uint8Array(TILE_COUNT);
    for (const seg of rayRes.segments) {
      const rx = Math.round(seg.x2);
      const ry = Math.round(seg.y2);
      if (
        inBounds(rx, ry) &&
        Math.abs(seg.x2 - rx) < 0.01 &&
        Math.abs(seg.y2 - ry) < 0.01
      ) {
        const d: DirIndex =
          seg.dir === 'N' ? 0 : seg.dir === 'E' ? 1 : seg.dir === 'S' ? 2 : 3;
        const idx = toIndex(rx, ry);
        map[idx] = (map[idx] ?? 0) | (1 << d);
      }
    }
    return map;
  };

  const tryPlace = (
    tools: PlacedTool[],
    tool: PlacedTool,
    nextRem: number
  ): PlacedTool[] | null => {
    tools.push(tool);
    let nextKey = '';
    if (nextRem > 0) {
      nextKey = encodeBoardKey(tools);
      const prevRem = failedMaxRem.get(nextKey);
      if (prevRem !== undefined && prevRem >= nextRem) {
        tools.pop();
        return null;
      }
    }
    nodesExpanded += 1;
    const nextRay = raycast(board, tools);
    if (nextRay.solved) {
      const sol = tools.slice();
      tools.pop();
      return sol;
    }
    if (nextRem <= 0) {
      tools.pop();
      return null;
    }
    const found = search(tools, nextRem, nextRay, nextKey);
    tools.pop();
    return found;
  };

  const search = (
    tools: PlacedTool[],
    remBudget: number,
    currentRay: RaycastResult,
    boardKey: string
  ): PlacedTool[] | null => {
    if (aborted) {
      return null;
    }
    if (nodesExpanded >= maxNodes || Date.now() - startMs >= maxMs) {
      aborted = true;
      return null;
    }

    if (currentRay.solved) {
      return tools.slice();
    }

    if (remBudget <= 0) {
      return null;
    }

    const minMandatory = minMandatoryWatts(currentRay, tools);
    if (minMandatory > remBudget) {
      return null;
    }

    const prevRem = failedMaxRem.get(boardKey);
    if (prevRem !== undefined && prevRem >= remBudget) {
      return null;
    }

    const whiteSet = new Set<number>(currentRay.reachedWhiteEmptyIndices);
    const candidateIndices = currentRay.reachedEmptyIndices;
    const incomingDirByTile = computeIncomingDirByTile(currentRay);

    // When a splitter is still mandatory (2+ CMY colors required), try Splitters first.
    const hasSplitterPlaced = tools.some((t) => t.kind === 'splitter');
    const needSplitterNow = requiredDistinctCmy >= 2 && !hasSplitterPlaced;

    if (
      needSplitterNow &&
      allowSplitter &&
      remBudget >= minMandatory
    ) {
      for (const idx of candidateIndices) {
        const pos = fromIndex(idx);
        const inMask = incomingDirByTile[idx] ?? 0;
        const tileBlocked = blockedDirMask[idx] ?? 0;

        let usefulSplit = false;
        for (let d = 0; d < 4; d += 1) {
          if ((inMask & (1 << d)) !== 0) {
            const dirIdx: DirIndex = d === 0 ? 0 : d === 1 ? 1 : d === 2 ? 2 : 3;
            const [d1, d2] = splitPerpendicular(dirIdx);
            if (
              (tileBlocked & (1 << d1)) === 0 &&
              (tileBlocked & (1 << d2)) === 0
            ) {
              usefulSplit = true;
              break;
            }
          }
        }
        if (!usefulSplit) {
          continue;
        }

        const found = tryPlace(
          tools,
          { x: pos.x, y: pos.y, kind: 'splitter' },
          remBudget - TOOL_WATTS.splitter
        );
        if (found || aborted) {
          return found;
        }
      }
    }

    // When prisms are still mandatory (after splitter if needed), try placing prisms on white tiles first.
    if (
      allowPrism &&
      !needSplitterNow &&
      minMandatory > 0 &&
      remBudget >= TOOL_WATTS.prism &&
      usablePrismTints.length > 0
    ) {
      for (const idx of candidateIndices) {
        if (!whiteSet.has(idx)) {
          continue;
        }
        const pos = fromIndex(idx);
        for (const tint of usablePrismTints) {
          const found = tryPlace(
            tools,
            { x: pos.x, y: pos.y, kind: 'prism', tint },
            remBudget - TOOL_WATTS.prism
          );
          if (found || aborted) {
            return found;
          }
        }
      }
    }

    // Only branch on mirrors if remaining budget still accommodates mandatory prisms + splitter.
    if (allowMirror && remBudget - TOOL_WATTS.mirror >= minMandatory) {
      for (const idx of candidateIndices) {
        const pos = fromIndex(idx);
        const inMask = incomingDirByTile[idx] ?? 0;
        const tileBlocked = blockedDirMask[idx] ?? 0;

        for (const orientation of MIRROR_ORIENTATIONS) {
          // Prune mirror if every currently entering ray immediately bounces into a wall/OOB.
          let hasOpenExit = false;
          for (let d = 0; d < 4; d += 1) {
            if ((inMask & (1 << d)) !== 0) {
              const dirIdx: DirIndex = d === 0 ? 0 : d === 1 ? 1 : d === 2 ? 2 : 3;
              const outDir = reflectMirror(dirIdx, orientation);
              if ((tileBlocked & (1 << outDir)) === 0) {
                hasOpenExit = true;
                break;
              }
            }
          }
          if (!hasOpenExit) {
            continue;
          }

          const found = tryPlace(
            tools,
            { x: pos.x, y: pos.y, kind: 'mirror', orientation },
            remBudget - TOOL_WATTS.mirror
          );
          if (found || aborted) {
            return found;
          }
        }
      }
    }

    if (
      !needSplitterNow &&
      allowSplitter &&
      remBudget - TOOL_WATTS.splitter >= minMandatory
    ) {
      for (const idx of candidateIndices) {
        const pos = fromIndex(idx);
        const inMask = incomingDirByTile[idx] ?? 0;
        const tileBlocked = blockedDirMask[idx] ?? 0;

        // Prune splitter if every currently entering ray loses >= 1 arm immediately into a wall/OOB.
        let usefulSplit = false;
        for (let d = 0; d < 4; d += 1) {
          if ((inMask & (1 << d)) !== 0) {
            const dirIdx: DirIndex = d === 0 ? 0 : d === 1 ? 1 : d === 2 ? 2 : 3;
            const [d1, d2] = splitPerpendicular(dirIdx);
            if (
              (tileBlocked & (1 << d1)) === 0 &&
              (tileBlocked & (1 << d2)) === 0
            ) {
              usefulSplit = true;
              break;
            }
          }
        }
        if (!usefulSplit) {
          continue;
        }

        const found = tryPlace(
          tools,
          { x: pos.x, y: pos.y, kind: 'splitter' },
          remBudget - TOOL_WATTS.splitter
        );
        if (found || aborted) {
          return found;
        }
      }
    }

    if (
      allowPrism &&
      (needSplitterNow || minMandatory === 0) &&
      remBudget >= TOOL_WATTS.prism &&
      usablePrismTints.length > 0
    ) {
      for (const idx of candidateIndices) {
        if (!whiteSet.has(idx)) {
          continue;
        }
        const pos = fromIndex(idx);
        for (const tint of usablePrismTints) {
          const found = tryPlace(
            tools,
            { x: pos.x, y: pos.y, kind: 'prism', tint },
            remBudget - TOOL_WATTS.prism
          );
          if (found || aborted) {
            return found;
          }
        }
      }
    }

    failedMaxRem.set(boardKey, remBudget);
    return null;
  };

  for (let budget = 1; budget <= maxBudget; budget += 1) {
    const solution = search([], budget, initialRay, '');
    if (solution) {
      return {
        status: 'solved',
        optimalWatts: budget,
        solution,
        nodesExpanded,
      };
    }
    if (aborted) {
      return { status: 'timeout', nodesExpanded };
    }
  }

  return { status: 'unsolvable', nodesExpanded };
}
