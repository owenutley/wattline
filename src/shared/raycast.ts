import {
  COLOR_NONE,
  COLOR_WHITE,
  applyPrismTint,
  isCmyMask,
  mixColorMasks,
  targetColorToMask,
  type TargetColor,
} from './colors.ts';
import {
  DIR_VECTORS,
  GRID_SIZE,
  TILE_COUNT,
  TOOL_WATTS,
  dirToIndex,
  fromIndex,
  inBounds,
  indexToDir,
  reflectMirror,
  splitPerpendicular,
  toIndex,
  type BoardTile,
  type CardinalDir,
  type DirIndex,
  type PlacedTool,
} from './optics.ts';

export type BeamSegment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dir: CardinalDir;
  colorMask: number;
};

export type BeamIntersection = {
  x: number;
  y: number;
  mixedMask: number;
};

export type CrystalState = {
  x: number;
  y: number;
  targetColor: TargetColor;
  receivedMask: number;
  isLit: boolean;
};

export type ToolCounts = {
  mirror: number;
  splitter: number;
  prism: number;
};

export type RaycastResult = {
  segments: readonly BeamSegment[];
  intersections: readonly BeamIntersection[];
  crystalStates: readonly CrystalState[];
  solved: boolean;
  wattage: number;
  toolCounts: ToolCounts;
  /** Empty tile indices (0..48) currently traversed by at least one beam and unoccupied. */
  reachedEmptyIndices: readonly number[];
  /** Empty tile indices (0..48) currently traversed by a WHITE beam and unoccupied. */
  reachedWhiteEmptyIndices: readonly number[];
};

type RayNode = {
  x: number;
  y: number;
  dir: DirIndex;
  colorMask: number;
};

// State space: 49 tiles * 4 directions * 16 color masks = 3136 states.
const VISITED_STATE_COUNT = TILE_COUNT * 4 * 16;

function stateKey(idx: number, dir: DirIndex, colorMask: number): number {
  return (idx << 6) | (dir << 4) | (colorMask & 0b1111);
}

/**
 * Runs a deterministic, loop-safe optical simulation over a 7x7 board and placed tools.
 * Tools placed on out-of-bounds, non-empty, or duplicate tiles are ignored.
 */
export function raycast(
  board: readonly BoardTile[],
  placedTools: readonly PlacedTool[]
): RaycastResult {
  const toolByIndex = new Array<PlacedTool | undefined>(TILE_COUNT);
  const toolCounts: ToolCounts = { mirror: 0, splitter: 0, prism: 0 };
  let wattage = 0;

  for (const tool of placedTools) {
    if (!inBounds(tool.x, tool.y)) {
      continue;
    }
    const idx = toIndex(tool.x, tool.y);
    const tile = board[idx];
    if (!tile || tile.kind !== 'empty' || toolByIndex[idx] !== undefined) {
      continue;
    }
    toolByIndex[idx] = tool;
    toolCounts[tool.kind] += 1;
    wattage += TOOL_WATTS[tool.kind];
  }

  const crystalIndices: number[] = [];
  const crystalReceived = new Uint8Array(TILE_COUNT);
  const emitters: { x: number; y: number; dir: DirIndex }[] = [];

  for (let i = 0; i < TILE_COUNT; i += 1) {
    const tile = board[i];
    if (!tile) {
      continue;
    }
    if (tile.kind === 'emitter') {
      const pos = fromIndex(i);
      emitters.push({ x: pos.x, y: pos.y, dir: dirToIndex(tile.emitDir) });
    } else if (tile.kind === 'crystal') {
      crystalIndices.push(i);
    }
  }

  const visited = new Uint8Array(VISITED_STATE_COUNT);
  const queue: RayNode[] = [];
  const segments: BeamSegment[] = [];

  const tileFirstCmy = new Uint8Array(TILE_COUNT);
  const tileMixedCmy = new Uint8Array(TILE_COUNT);
  const tileMultiCmy = new Uint8Array(TILE_COUNT);

  const reachedEmptyFlags = new Uint8Array(TILE_COUNT);
  const reachedWhiteFlags = new Uint8Array(TILE_COUNT);

  const enqueue = (x: number, y: number, dir: DirIndex, colorMask: number): void => {
    const idx = toIndex(x, y);
    const key = stateKey(idx, dir, colorMask);
    if (visited[key] === 1) {
      return;
    }
    visited[key] = 1;
    queue.push({ x, y, dir, colorMask });
  };

  for (const em of emitters) {
    enqueue(em.x, em.y, em.dir, COLOR_WHITE);
  }

  let head = 0;
  while (head < queue.length) {
    const ray = queue[head];
    head += 1;
    if (!ray) {
      continue;
    }

    const vec = DIR_VECTORS[ray.dir];
    if (!vec) {
      continue;
    }
    const nx = ray.x + vec.dx;
    const ny = ray.y + vec.dy;
    const cardinal = indexToDir(ray.dir);

    if (!inBounds(nx, ny)) {
      segments.push({
        x1: ray.x,
        y1: ray.y,
        x2: ray.x + vec.dx * 0.5,
        y2: ray.y + vec.dy * 0.5,
        dir: cardinal,
        colorMask: ray.colorMask,
      });
      continue;
    }

    const nIdx = toIndex(nx, ny);
    const tile = board[nIdx];
    if (!tile) {
      continue;
    }

    if (tile.kind === 'wall' || tile.kind === 'emitter') {
      segments.push({
        x1: ray.x,
        y1: ray.y,
        x2: nx - vec.dx * 0.38,
        y2: ny - vec.dy * 0.38,
        dir: cardinal,
        colorMask: ray.colorMask,
      });
      continue;
    }

    if (tile.kind === 'one_way_glass') {
      if (ray.dir !== dirToIndex(tile.passDir)) {
        segments.push({
          x1: ray.x,
          y1: ray.y,
          x2: nx - vec.dx * 0.38,
          y2: ny - vec.dy * 0.38,
          dir: cardinal,
          colorMask: ray.colorMask,
        });
        continue;
      }
      segments.push({
        x1: ray.x,
        y1: ray.y,
        x2: nx,
        y2: ny,
        dir: cardinal,
        colorMask: ray.colorMask,
      });
      enqueue(nx, ny, ray.dir, ray.colorMask);
      continue;
    }

    if (tile.kind === 'crystal') {
      segments.push({
        x1: ray.x,
        y1: ray.y,
        x2: nx,
        y2: ny,
        dir: cardinal,
        colorMask: ray.colorMask,
      });
      const prevMask = crystalReceived[nIdx] ?? COLOR_NONE;
      crystalReceived[nIdx] = mixColorMasks(prevMask, ray.colorMask);
      enqueue(nx, ny, ray.dir, ray.colorMask);
      continue;
    }

    // Empty tile
    segments.push({
      x1: ray.x,
      y1: ray.y,
      x2: nx,
      y2: ny,
      dir: cardinal,
      colorMask: ray.colorMask,
    });

    if (isCmyMask(ray.colorMask)) {
      const first = tileFirstCmy[nIdx] ?? COLOR_NONE;
      if (first === COLOR_NONE) {
        tileFirstCmy[nIdx] = ray.colorMask;
        tileMixedCmy[nIdx] = ray.colorMask;
      } else {
        if (first !== ray.colorMask) {
          tileMultiCmy[nIdx] = 1;
        }
        tileMixedCmy[nIdx] = mixColorMasks(
          tileMixedCmy[nIdx] ?? COLOR_NONE,
          ray.colorMask
        );
      }
    }

    const tool = toolByIndex[nIdx];
    if (!tool) {
      reachedEmptyFlags[nIdx] = 1;
      if (ray.colorMask === COLOR_WHITE) {
        reachedWhiteFlags[nIdx] = 1;
      }
      enqueue(nx, ny, ray.dir, ray.colorMask);
      continue;
    }

    if (tool.kind === 'mirror') {
      const outDir = reflectMirror(ray.dir, tool.orientation);
      enqueue(nx, ny, outDir, ray.colorMask);
    } else if (tool.kind === 'splitter') {
      const [d1, d2] = splitPerpendicular(ray.dir);
      enqueue(nx, ny, d1, ray.colorMask);
      enqueue(nx, ny, d2, ray.colorMask);
    } else {
      const outColor = applyPrismTint(ray.colorMask, tool.tint);
      enqueue(nx, ny, ray.dir, outColor);
    }
  }

  const intersections: BeamIntersection[] = [];
  const reachedEmptyIndices: number[] = [];
  const reachedWhiteEmptyIndices: number[] = [];

  for (let i = 0; i < TILE_COUNT; i += 1) {
    if (tileMultiCmy[i] === 1) {
      const pos = fromIndex(i);
      intersections.push({
        x: pos.x,
        y: pos.y,
        mixedMask: tileMixedCmy[i] ?? COLOR_NONE,
      });
    }
    if (reachedEmptyFlags[i] === 1) {
      reachedEmptyIndices.push(i);
    }
    if (reachedWhiteFlags[i] === 1) {
      reachedWhiteEmptyIndices.push(i);
    }
  }

  const crystalStates: CrystalState[] = [];
  let allLit = crystalIndices.length > 0;
  for (const idx of crystalIndices) {
    const tile = board[idx];
    if (!tile || tile.kind !== 'crystal') {
      continue;
    }
    const pos = fromIndex(idx);
    const receivedMask = crystalReceived[idx] ?? COLOR_NONE;
    const isLit = receivedMask === targetColorToMask(tile.targetColor);
    if (!isLit) {
      allLit = false;
    }
    crystalStates.push({
      x: pos.x,
      y: pos.y,
      targetColor: tile.targetColor,
      receivedMask,
      isLit,
    });
  }

  // Ensure grid invariant isn't broken by empty board with 0 crystals
  if (board.length !== GRID_SIZE * GRID_SIZE) {
    allLit = false;
  }

  return {
    segments,
    intersections,
    crystalStates,
    solved: allLit,
    wattage,
    toolCounts,
    reachedEmptyIndices,
    reachedWhiteEmptyIndices,
  };
}
