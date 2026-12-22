import { redis } from '@devvit/web/server';
import type { HeatmapData, PuzzlePayload, StreakInfo } from '../../shared/api';
import { TILE_COUNT, fromIndex, toCoord, type PlacedTool } from '../../shared/optics';
import type { ToolCounts } from '../../shared/raycast';
import { formatUtcDate, parseUtcDate } from '../../shared/schedule';

export type StoredPuzzle = PuzzlePayload;

export type SolverRecord = {
  bestWatts: number;
  firstClearMs: number;
  toolCounts: ToolCounts;
  bestSolution: readonly PlacedTool[];
  creditedUnderPar: boolean;
  solvedAt: number;
};

export const DAILY_LATEST_KEY = 'lumen:daily:latest';

export function puzzleKey(postId: string): string {
  return `lumen:puzzle:${postId}`;
}

export function dailyPostKey(dateKey: string): string {
  return `lumen:daily:${dateKey}`;
}

export function solversKey(postId: string): string {
  return `lumen:solvers:${postId}`;
}

export function heatmapKey(postId: string): string {
  return `lumen:heatmap:${postId}`;
}

export function wattsHistKey(postId: string): string {
  return `lumen:watts_hist:${postId}`;
}

export function streakKey(userId: string): string {
  return `lumen:user:${userId}:streak`;
}

export function sharedKey(postId: string): string {
  return `lumen:shared:${postId}`;
}

export function scorecardThreadKey(postId: string): string {
  return `lumen:scorecard_thread:${postId}`;
}

export function communityCycleKey(cycleStartDate: string): string {
  return `lumen:community:cycle:${cycleStartDate}`;
}

export function communityPostCycleKey(postId: string): string {
  return `lumen:community:post_cycle:${postId}`;
}

export function studioRateLimitKey(userId: string, dateKey: string): string {
  return `lumen:studio:ratelimit:${userId}:${dateKey}`;
}

export async function savePuzzle(puzzle: StoredPuzzle): Promise<void> {
  await redis.set(puzzleKey(puzzle.postId), JSON.stringify(puzzle));
}

export async function loadPuzzle(postId: string): Promise<StoredPuzzle | null> {
  const raw = await redis.get(puzzleKey(postId));
  if (!raw) {
    return null;
  }
  try {
    const parsed: StoredPuzzle = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.board)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function loadSolverRecord(
  postId: string,
  userId: string
): Promise<SolverRecord | null> {
  const raw = await redis.hGet(solversKey(postId), userId);
  if (!raw) {
    return null;
  }
  try {
    const parsed: SolverRecord = JSON.parse(raw);
    return parsed ?? null;
  } catch {
    return null;
  }
}

export async function saveSolverRecord(
  postId: string,
  userId: string,
  record: SolverRecord
): Promise<void> {
  await redis.hSet(solversKey(postId), {
    [userId]: JSON.stringify(record),
  });
}

export async function getUserStreak(userId: string): Promise<StreakInfo> {
  const raw = await redis.hGetAll(streakKey(userId));
  const currentStreak = Number.parseInt(raw.currentStreak ?? '0', 10) || 0;
  const maxStreak = Number.parseInt(raw.maxStreak ?? '0', 10) || 0;
  const totalSolves = Number.parseInt(raw.totalSolves ?? '0', 10) || 0;
  const underParCount = Number.parseInt(raw.underParCount ?? '0', 10) || 0;
  const lastClearDate = raw.lastClearDate || undefined;

  return lastClearDate
    ? { currentStreak, maxStreak, lastClearDate, totalSolves, underParCount }
    : { currentStreak, maxStreak, totalSolves, underParCount };
}

/** Updates a user's daily streak and solve counters upon their first daily clear. */
export async function recordDailyClearStreak(
  userId: string,
  dateKey: string,
  isUnderOrAtPar: boolean
): Promise<StreakInfo> {
  const existing = await getUserStreak(userId);
  let nextStreak = existing.currentStreak;

  if (existing.lastClearDate !== dateKey) {
    const todayMs = parseUtcDate(dateKey).getTime();
    const yesterdayKey = formatUtcDate(new Date(todayMs - 86_400_000));
    nextStreak =
      existing.lastClearDate === yesterdayKey ? existing.currentStreak + 1 : 1;
  } else if (nextStreak === 0) {
    nextStreak = 1;
  }

  const nextMax = Math.max(existing.maxStreak, nextStreak);
  const nextTotal = existing.totalSolves + 1;
  const nextUnderPar = existing.underParCount + (isUnderOrAtPar ? 1 : 0);

  await redis.hSet(streakKey(userId), {
    currentStreak: String(nextStreak),
    maxStreak: String(nextMax),
    lastClearDate: dateKey,
    totalSolves: String(nextTotal),
    underParCount: String(nextUnderPar),
  });

  return {
    currentStreak: nextStreak,
    maxStreak: nextMax,
    lastClearDate: dateKey,
    totalSolves: nextTotal,
    underParCount: nextUnderPar,
  };
}

/** Increments underParCount when a player optimizes a previously over-par daily solve to <= Par. */
export async function creditUnderParUpgrade(
  userId: string
): Promise<StreakInfo> {
  const newCount = await redis.hIncrBy(streakKey(userId), 'underParCount', 1);
  const streak = await getUserStreak(userId);
  return {
    ...streak,
    underParCount: newCount,
  };
}

export async function getHeatmapData(
  postId: string,
  solveCount: number
): Promise<HeatmapData> {
  const raw = await redis.hGetAll(heatmapKey(postId));
  const tileCounts = new Array<number>(TILE_COUNT).fill(0);
  for (const [field, val] of Object.entries(raw)) {
    const idx = Number.parseInt(field, 10);
    const count = Number.parseInt(val, 10);
    if (idx >= 0 && idx < TILE_COUNT && Number.isFinite(count) && count > 0) {
      tileCounts[idx] = count;
    }
  }
  return { tileCounts, solveCount };
}

export async function computeEfficiencyPct(
  postId: string,
  userWatts: number,
  solveCount: number
): Promise<number> {
  if (solveCount <= 1) {
    return 1;
  }
  const hist = await redis.hGetAll(wattsHistKey(postId));
  let atOrBetterCount = 0;
  for (const [wattsStr, countStr] of Object.entries(hist)) {
    const watts = Number.parseInt(wattsStr, 10);
    const count = Number.parseInt(countStr, 10);
    if (Number.isFinite(watts) && Number.isFinite(count) && watts <= userWatts) {
      atOrBetterCount += count;
    }
  }
  if (atOrBetterCount <= 0) {
    return 1;
  }
  return Math.max(1, Math.min(100, Math.round((atOrBetterCount / solveCount) * 100)));
}

/** Computes a spoiler-safe Uniqueness Score callout comparing user tiles against the community heatmap. */
export function computeUniquenessCallout(
  userTools: readonly PlacedTool[],
  heatmap: HeatmapData
): string {
  if (heatmap.solveCount < 5) {
    return 'Pioneer: Among the first architects to solve this blueprint';
  }
  if (userTools.length === 0) {
    return 'Purist: Solved without placing a single optical tool!';
  }

  let rarestTilePct = 101;
  let rarestCoord = '';
  const rowCounts = new Array<number>(7).fill(0);
  const userRows = new Set<number>();

  for (let i = 0; i < TILE_COUNT; i += 1) {
    const row = fromIndex(i).y;
    const prev = rowCounts[row] ?? 0;
    rowCounts[row] = prev + (heatmap.tileCounts[i] ?? 0);
  }

  for (const tool of userTools) {
    const idx = tool.y * 7 + tool.x;
    const count = heatmap.tileCounts[idx] ?? 1;
    const pct = Math.max(1, Math.round((count / heatmap.solveCount) * 100));
    if (pct < rarestTilePct) {
      rarestTilePct = pct;
      rarestCoord = toCoord(tool.x, tool.y);
    }
    userRows.add(tool.y);
  }

  if (rarestTilePct <= 25 && rarestCoord) {
    return `Architect: Only ${rarestTilePct}% of players routed through ${rarestCoord}`;
  }

  let bestRowPct = 101;
  let bestRowNum = 1;
  for (const row of userRows) {
    const approxUsers = Math.min(heatmap.solveCount, rowCounts[row] ?? 0);
    const pct = Math.max(1, Math.round((approxUsers / heatmap.solveCount) * 100));
    if (pct < bestRowPct) {
      bestRowPct = pct;
      bestRowNum = row + 1;
    }
  }

  if (bestRowPct <= 50) {
    return `Architect: Only ${bestRowPct}% of players routed through Row ${bestRowNum}`;
  }

  return `Architect: Routed ${userTools.length} optical pieces through ${rarestCoord || 'the grid'}`;
}
