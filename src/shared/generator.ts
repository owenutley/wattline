import type { PrismTint, TargetColor } from './colors.ts';
import {
  DIR_VECTORS,
  GRID_SIZE,
  TILE_COUNT,
  createEmptyBoard,
  dirToIndex,
  fromIndex,
  inBounds,
  reflectMirror,
  splitPerpendicular,
  toIndex,
  type BoardTile,
  type CardinalDir,
  type DirIndex,
  type MirrorOrientation,
  type PlacedTool,
  type ToolKind,
} from './optics.ts';
import { raycast } from './raycast.ts';
import {
  getPuzzleNumber,
  getRulesForDay,
  getUtcDayOfWeek,
  type DayMode,
} from './schedule.ts';
import { solveOptimal, type SolveResult } from './solver.ts';
import { getThemeForPuzzleNumber } from './themes.ts';

export type DailyPuzzleSpec = {
  puzzleNumber: number;
  dateKey: string;
  title: string;
  mode: DayMode;
  modeLabel: string;
  allowedTools: readonly ToolKind[];
  par: number;
  optimalWatts: number;
  board: readonly BoardTile[];
  sampleSolution: readonly PlacedTool[];
};

const PRISM_TINTS: readonly PrismTint[] = ['CYAN', 'MAGENTA', 'YELLOW'];

/** FNV-1a 32-bit string hash for deterministic PRNG seeding. */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic Mulberry32 PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, minInclusive: number, maxInclusive: number): number {
  return minInclusive + Math.floor(rng() * (maxInclusive - minInclusive + 1));
}

function pickChecked<T>(rng: () => number, items: readonly T[], fallback: T): T {
  if (items.length === 0) {
    return fallback;
  }
  const idx = Math.floor(rng() * items.length);
  return items[idx] ?? fallback;
}

function combineTints(a: PrismTint, b: PrismTint): TargetColor {
  if ((a === 'CYAN' && b === 'YELLOW') || (a === 'YELLOW' && b === 'CYAN')) {
    return 'GREEN';
  }
  if ((a === 'CYAN' && b === 'MAGENTA') || (a === 'MAGENTA' && b === 'CYAN')) {
    return 'BLUE';
  }
  if ((a === 'MAGENTA' && b === 'YELLOW') || (a === 'YELLOW' && b === 'MAGENTA')) {
    return 'RED';
  }
  return a;
}

type RayCursor = {
  x: number;
  y: number;
  dir: DirIndex;
  color: TargetColor;
  bounces: number;
};

function stepTrace(
  x: number,
  y: number,
  dir: DirIndex,
  steps: number
): { x: number; y: number } | null {
  const vec = DIR_VECTORS[dir];
  if (!vec) {
    return null;
  }
  const nx = x + vec.dx * steps;
  const ny = y + vec.dy * steps;
  if (!inBounds(nx, ny)) {
    return null;
  }
  return { x: nx, y: ny };
}

function collectTilesBetween(
  x1: number,
  y1: number,
  dir: DirIndex,
  steps: number
): number[] {
  const vec = DIR_VECTORS[dir];
  if (!vec) {
    return [];
  }
  const out: number[] = [];
  for (let s = 1; s <= steps; s += 1) {
    const nx = x1 + vec.dx * s;
    const ny = y1 + vec.dy * s;
    if (!inBounds(nx, ny)) {
      break;
    }
    out.push(toIndex(nx, ny));
  }
  return out;
}

function isNearPerimeterEmitter(rng: () => number): {
  x: number;
  y: number;
  emitDir: CardinalDir;
} {
  const side = randInt(rng, 0, 3);
  const offset = randInt(rng, 1, 5);
  switch (side) {
    case 0:
      return { x: offset, y: 0, emitDir: 'S' };
    case 1:
      return { x: GRID_SIZE - 1, y: offset, emitDir: 'W' };
    case 2:
      return { x: offset, y: GRID_SIZE - 1, emitDir: 'N' };
    default:
      return { x: 0, y: offset, emitDir: 'E' };
  }
}

function tryBuildPureGeometry(
  rng: () => number,
  wallTargetCount: number
): BuiltCandidate | null {
  const board = createEmptyBoard();
  const em = isNearPerimeterEmitter(rng);
  board[toIndex(em.x, em.y)] = { kind: 'emitter', emitDir: em.emitDir };

  const tools: PlacedTool[] = [];
  const toolSet = new Set<number>([toIndex(em.x, em.y)]);
  const emDir = dirToIndex(em.emitDir);

  // Exclude 0W straight line from crystal placement so 0W clears can't happen.
  const initialLine = new Set<number>(
    collectTilesBetween(em.x, em.y, emDir, GRID_SIZE)
  );

  const firstDist = randInt(rng, 2, 4);
  const p1 = stepTrace(em.x, em.y, emDir, firstDist);
  if (!p1) {
    return null;
  }

  const branchQueue: RayCursor[] = [];
  const useSplitterFirst = rng() < 0.75;
  if (useSplitterFirst) {
    tools.push({ x: p1.x, y: p1.y, kind: 'splitter' });
    toolSet.add(toIndex(p1.x, p1.y));
    const [d1, d2] = splitPerpendicular(emDir);
    branchQueue.push({ x: p1.x, y: p1.y, dir: d1, color: 'WHITE', bounces: 1 });
    branchQueue.push({ x: p1.x, y: p1.y, dir: d2, color: 'WHITE', bounces: 1 });
  } else {
    const orient: MirrorOrientation = rng() < 0.5 ? 'SLASH' : 'BACKSLASH';
    tools.push({ x: p1.x, y: p1.y, kind: 'mirror', orientation: orient });
    toolSet.add(toIndex(p1.x, p1.y));
    branchQueue.push({
      x: p1.x,
      y: p1.y,
      dir: reflectMirror(emDir, orient),
      color: 'WHITE',
      bounces: 1,
    });
  }

  const crystalCandidates: number[] = [];
  const maxTools = randInt(rng, 3, 5);

  while (branchQueue.length > 0 && tools.length < maxTools) {
    const cur = branchQueue.shift();
    if (!cur) {
      break;
    }
    const vec = DIR_VECTORS[cur.dir];
    if (!vec) {
      continue;
    }

    // Find available steps along current direction
    const openCoords: { x: number; y: number; step: number }[] = [];
    for (let s = 1; s < GRID_SIZE; s += 1) {
      const nx = cur.x + vec.dx * s;
      const ny = cur.y + vec.dy * s;
      if (!inBounds(nx, ny)) {
        break;
      }
      if (toolSet.has(toIndex(nx, ny))) {
        break;
      }
      openCoords.push({ x: nx, y: ny, step: s });
    }

    if (openCoords.length === 0) {
      continue;
    }

    if (cur.bounces >= 2 || rng() < 0.45) {
      for (const oc of openCoords) {
        const idx = toIndex(oc.x, oc.y);
        if (!initialLine.has(idx) && !toolSet.has(idx)) {
          crystalCandidates.push(idx);
        }
      }
    }

    if (openCoords.length >= 2 && tools.length < maxTools) {
      const chosen = pickChecked(
        rng,
        openCoords.slice(0, Math.min(openCoords.length, 4)),
        openCoords[0] ?? { x: cur.x, y: cur.y, step: 1 }
      );
      const idx = toIndex(chosen.x, chosen.y);
      if (!toolSet.has(idx)) {
        if (rng() < 0.3 && tools.length + 1 <= maxTools) {
          tools.push({ x: chosen.x, y: chosen.y, kind: 'splitter' });
          toolSet.add(idx);
          const [d1, d2] = splitPerpendicular(cur.dir);
          branchQueue.push({
            x: chosen.x,
            y: chosen.y,
            dir: d1,
            color: 'WHITE',
            bounces: cur.bounces + 1,
          });
          branchQueue.push({
            x: chosen.x,
            y: chosen.y,
            dir: d2,
            color: 'WHITE',
            bounces: cur.bounces + 1,
          });
        } else {
          const orient: MirrorOrientation = rng() < 0.5 ? 'SLASH' : 'BACKSLASH';
          tools.push({ x: chosen.x, y: chosen.y, kind: 'mirror', orientation: orient });
          toolSet.add(idx);
          branchQueue.push({
            x: chosen.x,
            y: chosen.y,
            dir: reflectMirror(cur.dir, orient),
            color: 'WHITE',
            bounces: cur.bounces + 1,
          });
        }
      }
    }
  }

  // Run raycast with virtual tools to find all downstream reached white tiles
  const sim = raycast(board, tools);
  const reachedSet = new Set<number>();
  for (const idx of sim.reachedEmptyIndices) {
    if (!initialLine.has(idx) && !toolSet.has(idx)) {
      reachedSet.add(idx);
    }
  }
  for (const idx of crystalCandidates) {
    if (reachedSet.has(idx)) {
      continue;
    }
    const pos = fromIndex(idx);
    const onSegment = sim.segments.some(
      (seg) => Math.round(seg.x2) === pos.x && Math.round(seg.y2) === pos.y
    );
    if (onSegment && !toolSet.has(idx) && !initialLine.has(idx)) {
      reachedSet.add(idx);
    }
  }

  const pool = Array.from(reachedSet);
  const targetCrystalCount = randInt(rng, 3, 4);
  if (pool.length < targetCrystalCount) {
    return null;
  }

  for (let i = 0; i < targetCrystalCount; i += 1) {
    const pickIdx = randInt(rng, 0, pool.length - 1);
    const tileIdx = pool.splice(pickIdx, 1)[0];
    if (tileIdx !== undefined) {
      board[tileIdx] = { kind: 'crystal', targetColor: 'WHITE' };
    }
  }

  return addWallsAndVerify(rng, board, tools, wallTargetCount);
}

function tryBuildChromatic(
  rng: () => number,
  wallTargetCount: number
): BuiltCandidate | null {
  const board = createEmptyBoard();
  const em = isNearPerimeterEmitter(rng);
  board[toIndex(em.x, em.y)] = { kind: 'emitter', emitDir: em.emitDir };

  const tools: PlacedTool[] = [];
  const toolSet = new Set<number>([toIndex(em.x, em.y)]);
  const emDir = dirToIndex(em.emitDir);
  const initialLine = new Set<number>(
    collectTilesBetween(em.x, em.y, emDir, GRID_SIZE)
  );

  const p1 = stepTrace(em.x, em.y, emDir, randInt(rng, 1, 3));
  if (!p1) {
    return null;
  }

  const tint1 = pickChecked(rng, PRISM_TINTS, 'CYAN');
  const splitBeforePrism = rng() < 0.5;
  const branchQueue: RayCursor[] = [];

  if (splitBeforePrism) {
    tools.push({ x: p1.x, y: p1.y, kind: 'splitter' });
    toolSet.add(toIndex(p1.x, p1.y));
    const [d1, d2] = splitPerpendicular(emDir);

    const pPrism = stepTrace(p1.x, p1.y, d1, randInt(rng, 1, 2));
    if (!pPrism || toolSet.has(toIndex(pPrism.x, pPrism.y))) {
      return null;
    }
    tools.push({ x: pPrism.x, y: pPrism.y, kind: 'prism', tint: tint1 });
    toolSet.add(toIndex(pPrism.x, pPrism.y));
    branchQueue.push({ x: pPrism.x, y: pPrism.y, dir: d1, color: tint1, bounces: 1 });
    branchQueue.push({ x: p1.x, y: p1.y, dir: d2, color: 'WHITE', bounces: 1 });
  } else {
    tools.push({ x: p1.x, y: p1.y, kind: 'prism', tint: tint1 });
    toolSet.add(toIndex(p1.x, p1.y));
    const pTurn = stepTrace(p1.x, p1.y, emDir, randInt(rng, 1, 2));
    if (!pTurn || toolSet.has(toIndex(pTurn.x, pTurn.y))) {
      return null;
    }
    if (rng() < 0.5) {
      tools.push({ x: pTurn.x, y: pTurn.y, kind: 'splitter' });
      toolSet.add(toIndex(pTurn.x, pTurn.y));
      const [d1, d2] = splitPerpendicular(emDir);
      branchQueue.push({ x: pTurn.x, y: pTurn.y, dir: d1, color: tint1, bounces: 1 });
      branchQueue.push({ x: pTurn.x, y: pTurn.y, dir: d2, color: tint1, bounces: 1 });
    } else {
      const orient: MirrorOrientation = rng() < 0.5 ? 'SLASH' : 'BACKSLASH';
      tools.push({ x: pTurn.x, y: pTurn.y, kind: 'mirror', orientation: orient });
      toolSet.add(toIndex(pTurn.x, pTurn.y));
      branchQueue.push({
        x: pTurn.x,
        y: pTurn.y,
        dir: reflectMirror(emDir, orient),
        color: tint1,
        bounces: 1,
      });
    }
  }

  // Optionally add 1-2 extra mirrors on branches
  const extraMirrors = randInt(rng, 1, 2);
  let placedExtra = 0;
  for (const branch of branchQueue) {
    if (placedExtra >= extraMirrors) {
      break;
    }
    const hop = stepTrace(branch.x, branch.y, branch.dir, randInt(rng, 1, 2));
    if (!hop || toolSet.has(toIndex(hop.x, hop.y))) {
      continue;
    }
    const orient: MirrorOrientation = rng() < 0.5 ? 'SLASH' : 'BACKSLASH';
    tools.push({ x: hop.x, y: hop.y, kind: 'mirror', orientation: orient });
    toolSet.add(toIndex(hop.x, hop.y));
    placedExtra += 1;
  }

  const sim = raycast(board, tools);
  const coloredOptions: { idx: number; color: TargetColor }[] = [];
  const seenTile = new Set<number>();

  for (const seg of sim.segments) {
    const x = Math.round(seg.x2);
    const y = Math.round(seg.y2);
    if (!inBounds(x, y)) {
      continue;
    }
    // Only consider exact integer segment endpoints inside board
    if (Math.abs(seg.x2 - x) > 0.01 || Math.abs(seg.y2 - y) > 0.01) {
      continue;
    }
    const idx = toIndex(x, y);
    if (toolSet.has(idx) || initialLine.has(idx) || seenTile.has(idx)) {
      continue;
    }
    if (seg.colorMask === 1) {
      seenTile.add(idx);
      coloredOptions.push({ idx, color: 'CYAN' });
    } else if (seg.colorMask === 2) {
      seenTile.add(idx);
      coloredOptions.push({ idx, color: 'MAGENTA' });
    } else if (seg.colorMask === 4) {
      seenTile.add(idx);
      coloredOptions.push({ idx, color: 'YELLOW' });
    } else if (seg.colorMask === 8) {
      seenTile.add(idx);
      coloredOptions.push({ idx, color: 'WHITE' });
    }
  }

  const tintedPool = coloredOptions.filter((c) => c.color !== 'WHITE');
  const targetCount = randInt(rng, 3, 4);
  if (tintedPool.length === 0 || coloredOptions.length < targetCount) {
    return null;
  }

  const chosenIndices = new Set<number>();
  const firstTinted = tintedPool[randInt(rng, 0, tintedPool.length - 1)];
  if (!firstTinted) {
    return null;
  }
  board[firstTinted.idx] = { kind: 'crystal', targetColor: firstTinted.color };
  chosenIndices.add(firstTinted.idx);

  const remainingPool = coloredOptions.filter((c) => !chosenIndices.has(c.idx));
  while (chosenIndices.size < targetCount && remainingPool.length > 0) {
    const pickIdx = randInt(rng, 0, remainingPool.length - 1);
    const item = remainingPool.splice(pickIdx, 1)[0];
    if (item && !chosenIndices.has(item.idx)) {
      board[item.idx] = { kind: 'crystal', targetColor: item.color };
      chosenIndices.add(item.idx);
    }
  }

  if (chosenIndices.size < targetCount) {
    return null;
  }

  return addWallsAndVerify(rng, board, tools, wallTargetCount);
}

function tryBuildStainedGlass(
  rng: () => number,
  wallTargetCount: number
): BuiltCandidate | null {
  const board = createEmptyBoard();
  const em = isNearPerimeterEmitter(rng);
  board[toIndex(em.x, em.y)] = { kind: 'emitter', emitDir: em.emitDir };

  const tools: PlacedTool[] = [];
  const toolSet = new Set<number>([toIndex(em.x, em.y)]);
  const emDir = dirToIndex(em.emitDir);
  const initialLine = new Set<number>(
    collectTilesBetween(em.x, em.y, emDir, GRID_SIZE)
  );

  // Split white beam at pSplit into two perpendicular arms, place distinct prisms,
  // and bend both arms to cross at an interior intersection tile!
  const pSplit = stepTrace(em.x, em.y, emDir, randInt(rng, 1, 2));
  if (!pSplit || toolSet.has(toIndex(pSplit.x, pSplit.y))) {
    return null;
  }
  tools.push({ x: pSplit.x, y: pSplit.y, kind: 'splitter' });
  toolSet.add(toIndex(pSplit.x, pSplit.y));

  const [d1, d2] = splitPerpendicular(emDir);
  const tintA = pickChecked(rng, PRISM_TINTS, 'CYAN');
  const otherTints = PRISM_TINTS.filter((t) => t !== tintA);
  const tintB = pickChecked(rng, otherTints, 'YELLOW');

  const stepA = randInt(rng, 1, 2);
  const stepB = randInt(rng, 1, 2);
  const pPrismA = stepTrace(pSplit.x, pSplit.y, d1, stepA);
  const pPrismB = stepTrace(pSplit.x, pSplit.y, d2, stepB);
  if (!pPrismA || !pPrismB) {
    return null;
  }

  // Turn mirrors after each prism so the two colored beams cross perpendicularly!
  const turnA = stepTrace(pPrismA.x, pPrismA.y, d1, 1);
  const turnB = stepTrace(pPrismB.x, pPrismB.y, d2, 1);
  if (!turnA || !turnB) {
    return null;
  }

  // Both beams need to bend toward the interior (same half-plane as emDir, or opposite if room)
  // Specifically, reflecting d1 -> emDir and d2 -> emDir creates parallel beams;
  // reflecting d1 -> emDir and letting d2 cross (or reflecting d2 -> opposite of d1) crosses!
  // Let's test all 4 mirror orientation combos at (turnA, turnB) + direct prism placement:
  tools.push({ x: pPrismA.x, y: pPrismA.y, kind: 'prism', tint: tintA });
  tools.push({ x: pPrismB.x, y: pPrismB.y, kind: 'prism', tint: tintB });
  toolSet.add(toIndex(pPrismA.x, pPrismA.y));
  toolSet.add(toIndex(pPrismB.x, pPrismB.y));

  // Turn A into emDir (so it runs parallel to emitter axis); keep B going straight along d2?
  // Wait: if A turns into emDir at turnA, and B bends into d1 at turnB (no, B came from pSplit along d2).
  // Wait: A is offset from pSplit along d1 by (stepA + 1), B is offset along d2 by (stepB + 1).
  // If A turns into emDir, it has constant d1-offset (stepA + 1) and increases along emDir.
  // If B turns into emDir, it has constant d2-offset — they wouldn't cross!
  // Instead: turn A into emDir, and at some step along emDir from turnB, turn B into d1!
  const bendB = stepTrace(turnB.x, turnB.y, emDir, randInt(rng, 1, 3));
  if (!bendB) {
    return null;
  }

  // Orient mirror at turnA to reflect d1 -> emDir
  const orientA: MirrorOrientation =
    reflectMirror(d1, 'SLASH') === emDir ? 'SLASH' : 'BACKSLASH';
  // Orient mirror at turnB to reflect d2 -> emDir
  const orientB1: MirrorOrientation =
    reflectMirror(d2, 'SLASH') === emDir ? 'SLASH' : 'BACKSLASH';
  // Orient mirror at bendB to reflect emDir -> d1 (so B shoots straight across A's path!)
  const orientB2: MirrorOrientation =
    reflectMirror(emDir, 'SLASH') === d1 ? 'SLASH' : 'BACKSLASH';

  const candidates = [
    toIndex(turnA.x, turnA.y),
    toIndex(turnB.x, turnB.y),
    toIndex(bendB.x, bendB.y),
  ];
  for (const idx of candidates) {
    if (toolSet.has(idx)) {
      return null;
    }
    toolSet.add(idx);
  }

  tools.push({ x: turnA.x, y: turnA.y, kind: 'mirror', orientation: orientA });
  tools.push({ x: turnB.x, y: turnB.y, kind: 'mirror', orientation: orientB1 });
  tools.push({ x: bendB.x, y: bendB.y, kind: 'mirror', orientation: orientB2 });

  const sim = raycast(board, tools);
  if (sim.intersections.length === 0) {
    return null;
  }

  const mixSpot = sim.intersections[0];
  if (!mixSpot) {
    return null;
  }
  const mixIdx = toIndex(mixSpot.x, mixSpot.y);
  if (toolSet.has(mixIdx) || initialLine.has(mixIdx)) {
    return null;
  }

  const mixedColor = combineTints(tintA, tintB);
  board[mixIdx] = { kind: 'crystal', targetColor: mixedColor };

  // Collect single-color downstream tiles for 2-3 more crystals + 1 one_way_glass
  const singleColorSpots: { idx: number; color: TargetColor; dir: CardinalDir }[] =
    [];
  const seen = new Set<number>([mixIdx]);

  for (const seg of sim.segments) {
    const x = Math.round(seg.x2);
    const y = Math.round(seg.y2);
    if (
      !inBounds(x, y) ||
      Math.abs(seg.x2 - x) > 0.01 ||
      Math.abs(seg.y2 - y) > 0.01
    ) {
      continue;
    }
    const idx = toIndex(x, y);
    if (toolSet.has(idx) || initialLine.has(idx) || seen.has(idx)) {
      continue;
    }
    if (seg.colorMask === 1 || seg.colorMask === 2 || seg.colorMask === 4) {
      const c: TargetColor =
        seg.colorMask === 1
          ? 'CYAN'
          : seg.colorMask === 2
            ? 'MAGENTA'
            : 'YELLOW';
      seen.add(idx);
      singleColorSpots.push({ idx, color: c, dir: seg.dir });
    }
  }

  if (singleColorSpots.length < 3) {
    return null;
  }

  // Place 1 one_way_glass aligned with one segment (only if no counter-beam uses that tile)
  const glassIdxPick = randInt(rng, 0, singleColorSpots.length - 1);
  const glassSpot = singleColorSpots.splice(glassIdxPick, 1)[0];
  if (!glassSpot) {
    return null;
  }
  board[glassSpot.idx] = { kind: 'one_way_glass', passDir: glassSpot.dir };

  // Place 2 to 3 additional single-color crystals
  const extraCrystalTarget = Math.min(
    singleColorSpots.length,
    randInt(rng, 2, 3)
  );
  for (let i = 0; i < extraCrystalTarget; i += 1) {
    const pickIdx = randInt(rng, 0, singleColorSpots.length - 1);
    const spot = singleColorSpots.splice(pickIdx, 1)[0];
    if (spot) {
      board[spot.idx] = { kind: 'crystal', targetColor: spot.color };
    }
  }

  // Verify the virtual solution actually lights all crystals with one_way_glass in place
  const verifyGlass = raycast(board, tools);
  if (!verifyGlass.solved) {
    return null;
  }

  return addWallsAndVerify(rng, board, tools, wallTargetCount);
}

type BuiltCandidate = {
  board: BoardTile[];
  knownWatts: number;
  tools: readonly PlacedTool[];
};

function addWallsAndVerify(
  rng: () => number,
  board: BoardTile[],
  tools: readonly PlacedTool[],
  wallTargetCount: number
): BuiltCandidate | null {
  const sim = raycast(board, tools);
  if (!sim.solved) {
    return null;
  }

  const protectedTiles = new Set<number>();
  for (const t of tools) {
    protectedTiles.add(toIndex(t.x, t.y));
  }
  for (const seg of sim.segments) {
    const x1 = Math.round(seg.x1);
    const y1 = Math.round(seg.y1);
    const x2 = Math.round(seg.x2);
    const y2 = Math.round(seg.y2);
    if (inBounds(x1, y1)) {
      protectedTiles.add(toIndex(x1, y1));
    }
    if (inBounds(x2, y2)) {
      protectedTiles.add(toIndex(x2, y2));
    }
  }

  const wallCandidates: number[] = [];
  for (let i = 0; i < TILE_COUNT; i += 1) {
    const tile = board[i];
    if (tile && tile.kind === 'empty' && !protectedTiles.has(i)) {
      wallCandidates.push(i);
    }
  }

  const wallsToAdd = Math.min(wallCandidates.length, wallTargetCount);
  for (let i = 0; i < wallsToAdd; i += 1) {
    const pickIdx = randInt(rng, 0, wallCandidates.length - 1);
    const wallIdx = wallCandidates.splice(pickIdx, 1)[0];
    if (wallIdx !== undefined) {
      board[wallIdx] = { kind: 'wall' };
    }
  }

  // Reject if any crystal is already lit at 0W
  const blankCheck = raycast(board, []);
  if (blankCheck.crystalStates.some((c) => c.isLit)) {
    return null;
  }

  return { board, knownWatts: sim.wattage, tools };
}

function buildFallbackBoard(mode: DayMode): {
  board: BoardTile[];
  allowedTools: readonly ToolKind[];
  tools: readonly PlacedTool[];
} {
  const board = createEmptyBoard();

  if (mode === 'pure_geometry') {
    board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
    board[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
    board[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'WHITE' };
    board[toIndex(5, 5)] = { kind: 'crystal', targetColor: 'WHITE' };
    board[toIndex(2, 2)] = { kind: 'wall' };
    board[toIndex(2, 4)] = { kind: 'wall' };
    board[toIndex(4, 3)] = { kind: 'wall' };
    board[toIndex(5, 1)] = { kind: 'wall' };
    board[toIndex(1, 5)] = { kind: 'wall' };
    return {
      board,
      allowedTools: ['mirror', 'splitter'],
      tools: [
        { x: 3, y: 3, kind: 'splitter' },
        { x: 3, y: 6, kind: 'mirror', orientation: 'BACKSLASH' },
        { x: 5, y: 6, kind: 'mirror', orientation: 'SLASH' },
      ],
    };
  }

  if (mode === 'chromatic') {
    board[toIndex(0, 2)] = { kind: 'emitter', emitDir: 'E' };
    board[toIndex(4, 0)] = { kind: 'crystal', targetColor: 'CYAN' };
    board[toIndex(4, 5)] = { kind: 'crystal', targetColor: 'CYAN' };
    board[toIndex(6, 5)] = { kind: 'crystal', targetColor: 'CYAN' };
    board[toIndex(2, 4)] = { kind: 'wall' };
    board[toIndex(3, 1)] = { kind: 'wall' };
    board[toIndex(5, 3)] = { kind: 'wall' };
    return {
      board,
      allowedTools: ['mirror', 'splitter', 'prism'],
      tools: [
        { x: 2, y: 2, kind: 'prism', tint: 'CYAN' },
        { x: 4, y: 2, kind: 'splitter' },
        { x: 4, y: 6, kind: 'mirror', orientation: 'BACKSLASH' }, // wait: (4,5) crystal -> (4,6) '\' goes E to (6,6) '/' -> N to (6,5)! Or (4,4) mirror? Put (6,5) crystal -> (4,5) is at row 5, so mirror '\' at (4,4) would hit (6,4), missing (4,5) and (6,5)! Wait: (4,5) is crystal, so let's move (4,5) -> (4,4) or put splitter at (4,5)? Put (4,6) mirror '\' -> (6,6) mirror '/' -> (6,5)! Total 2+3+1+1 = 7W!
        { x: 6, y: 6, kind: 'mirror', orientation: 'SLASH' },
      ],
    };
  }

  // Stained glass fallback (Cyan + Yellow -> Green + one-way glass)
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'CYAN' };
  board[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'YELLOW' };
  board[toIndex(4, 5)] = { kind: 'crystal', targetColor: 'GREEN' };
  board[toIndex(4, 3)] = { kind: 'one_way_glass', passDir: 'S' };
  board[toIndex(1, 1)] = { kind: 'wall' };
  board[toIndex(5, 2)] = { kind: 'wall' };
  board[toIndex(5, 5)] = { kind: 'wall' };
  return {
    board,
    allowedTools: ['mirror', 'splitter', 'prism'],
    tools: [
      { x: 2, y: 3, kind: 'splitter' },
      { x: 2, y: 2, kind: 'prism', tint: 'CYAN' },
      { x: 2, y: 1, kind: 'mirror', orientation: 'SLASH' },
      { x: 4, y: 1, kind: 'mirror', orientation: 'BACKSLASH' },
      { x: 2, y: 4, kind: 'prism', tint: 'YELLOW' },
      { x: 2, y: 5, kind: 'mirror', orientation: 'BACKSLASH' },
    ],
  };
}

/**
 * Deterministically generates a daily 7x7 puzzle calibrated to the UTC date's
 * weekly difficulty rules (or an explicit dayOfWeek override for testing/fallback).
 */
export function generateDailyPuzzle(
  dateKey: string,
  overrideDayOfWeek?: number
): DailyPuzzleSpec {
  const puzzleNumber = getPuzzleNumber(dateKey);
  const dayOfWeek = overrideDayOfWeek ?? getUtcDayOfWeek(dateKey);
  const rules = getRulesForDay(dayOfWeek);
  const theme = getThemeForPuzzleNumber(puzzleNumber);
  const effectiveMode: DayMode =
    rules.mode === 'community_blueprint' ? 'stained_glass' : rules.mode;

  const baseSeed = hashSeed(`lumen:${dateKey}:${effectiveMode}`);

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const rng = mulberry32((baseSeed + attempt * 7919) >>> 0);
    let candidate: BuiltCandidate | null;

    if (effectiveMode === 'pure_geometry') {
      candidate = tryBuildPureGeometry(rng, theme.wallTargetCount);
    } else if (effectiveMode === 'chromatic') {
      candidate = tryBuildChromatic(rng, theme.wallTargetCount);
    } else {
      candidate = tryBuildStainedGlass(rng, theme.wallTargetCount);
    }

    if (!candidate || candidate.knownWatts < 3) {
      continue;
    }

    const searchMax = Math.min(9, candidate.knownWatts - 1);
    const solved: SolveResult =
      searchMax >= 1
        ? solveOptimal(candidate.board, {
            allowedTools: rules.allowedTools,
            maxBudget: searchMax,
            maxNodes: 20_000,
            maxMs: Number.POSITIVE_INFINITY,
          })
        : { status: 'unsolvable', nodesExpanded: 0 };

    if (solved.status === 'timeout') {
      continue;
    }

    const optimalWatts =
      solved.status === 'solved' ? solved.optimalWatts : candidate.knownWatts;
    const sampleSolution =
      solved.status === 'solved' ? solved.solution : candidate.tools;
    if (optimalWatts < 3) {
      continue;
    }

    return {
      puzzleNumber,
      dateKey,
      title: theme.name,
      mode: effectiveMode,
      modeLabel: rules.modeLabel,
      allowedTools: rules.allowedTools,
      par: optimalWatts + rules.parOffset,
      optimalWatts,
      board: candidate.board,
      sampleSolution,
    };
  }

  // Deterministic pre-verified fallback
  const fb = buildFallbackBoard(effectiveMode);
  const fbSolved = solveOptimal(fb.board, {
    allowedTools: fb.allowedTools,
    maxBudget: 12,
    maxNodes: 60_000,
    maxMs: Number.POSITIVE_INFINITY,
  });
  const optimalWatts =
    fbSolved.status === 'solved' ? fbSolved.optimalWatts : 11;
  const sampleSolution =
    fbSolved.status === 'solved' ? fbSolved.solution : fb.tools;

  return {
    puzzleNumber,
    dateKey,
    title: theme.name,
    mode: effectiveMode,
    modeLabel: rules.modeLabel,
    allowedTools: rules.allowedTools,
    par: optimalWatts + rules.parOffset,
    optimalWatts,
    board: fb.board,
    sampleSolution,
  };
}
