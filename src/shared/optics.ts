import type { PrismTint, TargetColor } from './colors.ts';

export const GRID_SIZE = 7;
export const TILE_COUNT = GRID_SIZE * GRID_SIZE;

export type CardinalDir = 'N' | 'E' | 'S' | 'W';
export type DirIndex = 0 | 1 | 2 | 3;

export type Coord = {
  x: number;
  y: number;
};

export type MirrorOrientation = 'SLASH' | 'BACKSLASH';

export type ToolKind = 'mirror' | 'splitter' | 'prism';

export type BoardTile =
  | { kind: 'empty' }
  | { kind: 'wall' }
  | { kind: 'one_way_glass'; passDir: CardinalDir }
  | { kind: 'emitter'; emitDir: CardinalDir }
  | { kind: 'crystal'; targetColor: TargetColor };

export type PlacedTool =
  | { x: number; y: number; kind: 'mirror'; orientation: MirrorOrientation }
  | { x: number; y: number; kind: 'splitter' }
  | { x: number; y: number; kind: 'prism'; tint: PrismTint };

export const TOOL_WATTS: Record<ToolKind, number> = {
  mirror: 1,
  splitter: 2,
  prism: 3,
};

export const CARDINAL_DIRS: readonly CardinalDir[] = ['N', 'E', 'S', 'W'];

export const DIR_VECTORS: readonly { dx: number; dy: number }[] = [
  { dx: 0, dy: -1 }, // N = 0
  { dx: 1, dy: 0 }, // E = 1
  { dx: 0, dy: 1 }, // S = 2
  { dx: -1, dy: 0 }, // W = 3
];

const COL_LABELS = 'ABCDEFG';

/** Converts a CardinalDir to its numeric index (0..3). */
export function dirToIndex(dir: CardinalDir): DirIndex {
  switch (dir) {
    case 'N':
      return 0;
    case 'E':
      return 1;
    case 'S':
      return 2;
    case 'W':
      return 3;
  }
}

/** Converts a numeric direction index (0..3) to a CardinalDir. */
export function indexToDir(idx: DirIndex): CardinalDir {
  switch (idx) {
    case 0:
      return 'N';
    case 1:
      return 'E';
    case 2:
      return 'S';
    case 3:
      return 'W';
  }
}

/** Returns true if (x, y) lies within the 7x7 board. */
export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE;
}

/** Converts (x, y) coordinates to a row-major tile index (0..48). */
export function toIndex(x: number, y: number): number {
  return y * GRID_SIZE + x;
}

/** Converts a row-major tile index (0..48) back to (x, y) coordinates. */
export function fromIndex(idx: number): Coord {
  return {
    x: idx % GRID_SIZE,
    y: Math.floor(idx / GRID_SIZE),
  };
}

/** Formats (x, y) as an architectural coordinate ("A1".."G7"). */
export function toCoord(x: number, y: number): string {
  const col = COL_LABELS.charAt(x);
  return `${col}${y + 1}`;
}

/** Parses an architectural coordinate ("A1".."G7") into (x, y), or returns null if invalid. */
export function fromCoord(coord: string): Coord | null {
  if (coord.length !== 2) {
    return null;
  }
  const col = COL_LABELS.indexOf(coord.charAt(0).toUpperCase());
  const row = Number.parseInt(coord.charAt(1), 10) - 1;
  if (!inBounds(col, row)) {
    return null;
  }
  return { x: col, y: row };
}

/** Creates a blank 49-tile board filled with empty tiles. */
export function createEmptyBoard(): BoardTile[] {
  const tiles: BoardTile[] = [];
  for (let i = 0; i < TILE_COUNT; i += 1) {
    tiles.push({ kind: 'empty' });
  }
  return tiles;
}

/** Safely reads a tile at (x, y). */
export function getTile(
  board: readonly BoardTile[],
  x: number,
  y: number
): BoardTile | undefined {
  if (!inBounds(x, y)) {
    return undefined;
  }
  return board[toIndex(x, y)];
}

/** Returns a shallow-cloned board with the tile at (x, y) replaced. */
export function withTile(
  board: readonly BoardTile[],
  x: number,
  y: number,
  tile: BoardTile
): BoardTile[] {
  const next = board.slice();
  if (inBounds(x, y)) {
    next[toIndex(x, y)] = tile;
  }
  return next;
}

/** Reflects a direction index across a '/' (SLASH) or '\' (BACKSLASH) mirror. */
export function reflectMirror(
  dir: DirIndex,
  orientation: MirrorOrientation
): DirIndex {
  if (orientation === 'SLASH') {
    switch (dir) {
      case 0:
        return 1; // N -> E
      case 1:
        return 0; // E -> N
      case 2:
        return 3; // S -> W
      case 3:
        return 2; // W -> S
    }
  }
  switch (dir) {
    case 0:
      return 3; // N -> W
    case 3:
      return 0; // W -> N
    case 1:
      return 2; // E -> S
    case 2:
      return 1; // S -> E
  }
}

/** Splits an incoming direction into two perpendicular outgoing directions. */
export function splitPerpendicular(dir: DirIndex): readonly [DirIndex, DirIndex] {
  switch (dir) {
    case 0:
    case 2:
      return [3, 1]; // W, E
    case 1:
    case 3:
      return [0, 2]; // N, S
  }
}

/** Computes the total wattage cost of a list of placed tools. */
export function computeWattage(placedTools: readonly PlacedTool[]): number {
  let watts = 0;
  for (const tool of placedTools) {
    watts += TOOL_WATTS[tool.kind];
  }
  return watts;
}
