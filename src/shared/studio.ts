import type { TargetColor } from './colors.ts';
import {
  TILE_COUNT,
  inBounds,
  toIndex,
  type BoardTile,
  type CardinalDir,
  type PlacedTool,
  type ToolKind,
} from './optics.ts';
import { raycast } from './raycast.ts';
import { solveOptimal } from './solver.ts';

export const MIN_STUDIO_TITLE_LEN = 3;
export const MAX_STUDIO_TITLE_LEN = 40;
export const STUDIO_DAILY_LIMIT = 2;

export const STUDIO_ALLOWED_TOOLS: readonly ToolKind[] = [
  'mirror',
  'splitter',
  'prism',
];

const VALID_DIRS: readonly CardinalDir[] = ['N', 'E', 'S', 'W'];
const VALID_COLORS: readonly TargetColor[] = [
  'WHITE',
  'CYAN',
  'MAGENTA',
  'YELLOW',
  'RED',
  'GREEN',
  'BLUE',
];

export type StudioStructureCounts = {
  emitterCount: number;
  crystalCount: number;
  preLitCrystalCount: number;
  isStructurallyValid: boolean;
};

export type StudioVerifyResult =
  | {
      valid: true;
      par: number;
      optimalWatts: number;
      sampleSolution: readonly PlacedTool[];
    }
  | {
      valid: false;
      reason: string;
    };

function isCardinalDir(v: unknown): v is CardinalDir {
  return (
    typeof v === 'string' &&
    VALID_DIRS.some((dir) => dir === v)
  );
}

function isTargetColor(v: unknown): v is TargetColor {
  return (
    typeof v === 'string' &&
    VALID_COLORS.some((color) => color === v)
  );
}

/** Validates and normalizes a Community Blueprint title (3–40 chars). */
export function validateStudioTitle(
  rawTitle: unknown
): { valid: true; title: string } | { valid: false; reason: string } {
  if (typeof rawTitle !== 'string') {
    return { valid: false, reason: 'Title is required.' };
  }
  const cleaned = rawTitle.replace(/[\r\n\t]+/g, ' ').trim();
  if (cleaned.length < MIN_STUDIO_TITLE_LEN) {
    return {
      valid: false,
      reason: `Title must be at least ${MIN_STUDIO_TITLE_LEN} characters.`,
    };
  }
  if (cleaned.length > MAX_STUDIO_TITLE_LEN) {
    return {
      valid: false,
      reason: `Title must be at most ${MAX_STUDIO_TITLE_LEN} characters.`,
    };
  }
  return { valid: true, title: cleaned };
}

/** Parses and validates a raw 49-tile Studio board payload. */
export function sanitizeStudioBoard(rawBoard: unknown): BoardTile[] | null {
  if (!Array.isArray(rawBoard) || rawBoard.length !== TILE_COUNT) {
    return null;
  }

  const clean: BoardTile[] = [];
  for (const rawTile of rawBoard) {
    if (!rawTile || typeof rawTile !== 'object') {
      return null;
    }
    const rec: Record<string, unknown> = Object.fromEntries(
      Object.entries(rawTile)
    );
    const kind = rec.kind;

    if (kind === 'empty') {
      clean.push({ kind: 'empty' });
    } else if (kind === 'wall') {
      clean.push({ kind: 'wall' });
    } else if (kind === 'one_way_glass') {
      if (!isCardinalDir(rec.passDir)) return null;
      clean.push({ kind: 'one_way_glass', passDir: rec.passDir });
    } else if (kind === 'emitter') {
      if (!isCardinalDir(rec.emitDir)) return null;
      clean.push({ kind: 'emitter', emitDir: rec.emitDir });
    } else if (kind === 'crystal') {
      if (!isTargetColor(rec.targetColor)) return null;
      clean.push({ kind: 'crystal', targetColor: rec.targetColor });
    } else {
      return null;
    }
  }

  return clean;
}

/** Sanitizes an optional author test-play solution against a validated board. */
export function sanitizeAuthorSolution(
  rawSolution: unknown,
  board: readonly BoardTile[]
): PlacedTool[] | null {
  if (!Array.isArray(rawSolution) || rawSolution.length > TILE_COUNT) {
    return null;
  }

  const seen = new Set<number>();
  const clean: PlacedTool[] = [];

  for (const item of rawSolution) {
    if (!item || typeof item !== 'object') {
      return null;
    }
    const rec: Record<string, unknown> = Object.fromEntries(
      Object.entries(item)
    );
    const x = rec.x;
    const y = rec.y;
    const kind = rec.kind;

    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      !inBounds(x, y)
    ) {
      return null;
    }

    const idx = toIndex(x, y);
    if (seen.has(idx) || board[idx]?.kind !== 'empty') {
      return null;
    }
    seen.add(idx);

    if (kind === 'mirror') {
      if (rec.orientation !== 'SLASH' && rec.orientation !== 'BACKSLASH') {
        return null;
      }
      clean.push({ x, y, kind: 'mirror', orientation: rec.orientation });
    } else if (kind === 'splitter') {
      clean.push({ x, y, kind: 'splitter' });
    } else if (kind === 'prism') {
      if (
        rec.tint !== 'CYAN' &&
        rec.tint !== 'MAGENTA' &&
        rec.tint !== 'YELLOW'
      ) {
        return null;
      }
      clean.push({ x, y, kind: 'prism', tint: rec.tint });
    } else {
      return null;
    }
  }

  return clean;
}

/** Computes live structural counts & 0W pre-lit crystal status for a Studio board. */
export function inspectStudioBoard(
  board: readonly BoardTile[]
): StudioStructureCounts {
  let emitterCount = 0;
  let crystalCount = 0;

  for (const tile of board) {
    if (tile.kind === 'emitter') {
      emitterCount += 1;
    } else if (tile.kind === 'crystal') {
      crystalCount += 1;
    }
  }

  const blankRay = raycast(board, []);
  const preLitCrystalCount = blankRay.crystalStates.filter(
    (c) => c.isLit
  ).length;

  const isStructurallyValid =
    board.length === TILE_COUNT &&
    emitterCount === 1 &&
    crystalCount >= 3 &&
    crystalCount <= 5 &&
    preLitCrystalCount === 0;

  return {
    emitterCount,
    crystalCount,
    preLitCrystalCount,
    isStructurallyValid,
  };
}

/**
 * Verifies that a Studio board is structurally valid, non-trivial (>= 3W, no 0W
 * pre-lit crystals), and solvable — computing optimal Par or verifying an
 * author solution if the bounded solver times out.
 */
export function verifyStudioSubmission(
  board: readonly BoardTile[],
  authorSolution?: readonly PlacedTool[]
): StudioVerifyResult {
  const counts = inspectStudioBoard(board);
  if (counts.emitterCount !== 1) {
    return { valid: false, reason: 'Board must have exactly 1 Emitter.' };
  }
  if (counts.crystalCount < 3 || counts.crystalCount > 5) {
    return {
      valid: false,
      reason: 'Board must have between 3 and 5 Target Crystals.',
    };
  }
  if (counts.preLitCrystalCount > 0) {
    return {
      valid: false,
      reason:
        'At least one crystal is already lit at 0W. Block or re-aim the initial beam.',
    };
  }

  const solved = solveOptimal(board, {
    allowedTools: STUDIO_ALLOWED_TOOLS,
    maxBudget: 16,
    maxNodes: 150_000,
    maxMs: 500,
  });

  if (solved.status === 'solved') {
    if (solved.optimalWatts < 3) {
      return {
        valid: false,
        reason: `Puzzle is too trivial (${solved.optimalWatts}W). Minimum optimal cost is 3W.`,
      };
    }
    return {
      valid: true,
      par: solved.optimalWatts,
      optimalWatts: solved.optimalWatts,
      sampleSolution: solved.solution,
    };
  }

  if (solved.status === 'unsolvable') {
    if (authorSolution && authorSolution.length > 0) {
      const authorRay = raycast(board, authorSolution);
      if (authorRay.solved) {
        if (authorRay.wattage < 3) {
          return {
            valid: false,
            reason: 'Solution must cost at least 3W.',
          };
        }
        return {
          valid: true,
          par: authorRay.wattage,
          optimalWatts: authorRay.wattage,
          sampleSolution: authorSolution,
        };
      }
    }
    return {
      valid: false,
      reason: 'Puzzle is not solvable within 16W.',
    };
  }

  // Timeout fallback: accept only if authorSolution solves the board cleanly (>= 3W).
  if (authorSolution && authorSolution.length > 0) {
    const authorRay = raycast(board, authorSolution);
    if (authorRay.solved) {
      if (authorRay.wattage < 3) {
        return {
          valid: false,
          reason: 'Solution must cost at least 3W.',
        };
      }
      return {
        valid: true,
        par: authorRay.wattage,
        optimalWatts: authorRay.wattage,
        sampleSolution: authorSolution,
      };
    }
  }

  return {
    valid: false,
    reason:
      'Board is too complex to auto-verify. Solve it in Test Play first to certify solvability!',
  };
}
