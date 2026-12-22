import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  ApiErrorResponse,
  GetPuzzleResponse,
  ShareResponse,
  SolveRequest,
  SolveResponse,
  StreakInfo,
  StudioPublishRequest,
  StudioPublishResponse,
} from '../../shared/api';
import {
  inBounds,
  toIndex,
  type BoardTile,
  type PlacedTool,
  type ToolKind,
} from '../../shared/optics';
import { raycast } from '../../shared/raycast';
import { formatUtcDate, getCycleStartDate } from '../../shared/schedule';
import {
  STUDIO_ALLOWED_TOOLS,
  STUDIO_DAILY_LIMIT,
  sanitizeAuthorSolution,
  sanitizeStudioBoard,
  validateStudioTitle,
  verifyStudioSubmission,
} from '../../shared/studio';
import { ensureScorecardThreadComment, createScorecardThreadSafe } from '../core/comments';
import { ensurePuzzleForPost } from '../core/daily';
import { updateUserFlairSafe } from '../core/flair';
import {
  communityCycleKey,
  communityPostCycleKey,
  computeEfficiencyPct,
  computeUniquenessCallout,
  creditUnderParUpgrade,
  getHeatmapData,
  getUserStreak,
  heatmapKey,
  loadSolverRecord,
  recordDailyClearStreak,
  savePuzzle,
  saveSolverRecord,
  scorecardThreadKey,
  sharedKey,
  solversKey,
  studioRateLimitKey,
  wattsHistKey,
  type SolverRecord,
} from '../core/store';

export const api = new Hono();

const EMPTY_STREAK: StreakInfo = {
  currentStreak: 0,
  maxStreak: 0,
  totalSolves: 0,
  underParCount: 0,
};

function sanitizePlacedTools(
  rawTools: unknown,
  board: readonly BoardTile[],
  allowedTools: readonly ToolKind[]
): PlacedTool[] | null {
  if (!Array.isArray(rawTools) || rawTools.length > 49) {
    return null;
  }

  const seenIndices = new Set<number>();
  const clean: PlacedTool[] = [];

  for (const item of rawTools) {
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
    if (seenIndices.has(idx) || board[idx]?.kind !== 'empty') {
      return null;
    }
    seenIndices.add(idx);

    if (kind === 'mirror') {
      if (!allowedTools.includes('mirror')) return null;
      const orientation = rec.orientation;
      if (orientation !== 'SLASH' && orientation !== 'BACKSLASH') {
        return null;
      }
      clean.push({ x, y, kind: 'mirror', orientation });
    } else if (kind === 'splitter') {
      if (!allowedTools.includes('splitter')) return null;
      clean.push({ x, y, kind: 'splitter' });
    } else if (kind === 'prism') {
      if (!allowedTools.includes('prism')) return null;
      const tint = rec.tint;
      if (tint !== 'CYAN' && tint !== 'MAGENTA' && tint !== 'YELLOW') {
        return null;
      }
      clean.push({ x, y, kind: 'prism', tint });
    } else {
      return null;
    }
  }

  return clean;
}

type SharedRecord = {
  commentId: string;
  sharedWatts?: number;
};

function parseSharedRecord(raw: string | undefined): SharedRecord | null {
  if (!raw) {
    return null;
  }
  if (raw.startsWith('t1_')) {
    return { commentId: raw };
  }
  try {
    const parsed: SharedRecord = JSON.parse(raw);
    if (typeof parsed.commentId === 'string' && parsed.commentId.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function toCommentThingId(id: string): `t1_${string}` {
  return id.startsWith('t1_') ? `t1_${id.slice(3)}` : `t1_${id}`;
}

function formatScorecardText(opts: {
  isCommunity: boolean;
  puzzleNumber?: number | undefined;
  title: string;
  bestWatts: number;
  par: number;
  mirror: number;
  splitter: number;
  prism: number;
  firstClearMs: number;
  solveCount: number;
  efficiencyPct: number;
}): string {
  const header =
    opts.isCommunity || !opts.puzzleNumber
      ? `WATTLINE Blueprint: "${opts.title}" ⚡ **${opts.bestWatts}W** ${formatParPhrase(
          opts.par,
          opts.bestWatts
        )}`
      : `WATTLINE #${opts.puzzleNumber} ⚡ **${opts.bestWatts}W** ${formatParPhrase(
          opts.par,
          opts.bestWatts
        )}`;

  const toolParts: string[] = [];
  if (opts.mirror > 0) toolParts.push(`🪞×${opts.mirror}`);
  if (opts.splitter > 0) toolParts.push(`🔀×${opts.splitter}`);
  if (opts.prism > 0) toolParts.push(`🔺×${opts.prism}`);
  const toolsSummary =
    toolParts.length > 0 ? toolParts.join('  ') : '✨ 0 Tools';

  const timeStr = formatTimeMmSs(opts.firstClearMs);
  const rankBadge =
    opts.solveCount < 10
      ? '🌟 Pioneer'
      : `🌟 Top ${opts.efficiencyPct}% Efficiency`;

  return `${header}\n${toolsSummary} | ⏱️ ${timeStr} | ${rankBadge}`;
}

function formatTimeMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = String(totalSec % 60).padStart(2, '0');
  return `${min}:${sec}`;
}

function formatParPhrase(par: number, watts: number): string {
  const diff = par - watts;
  if (diff > 0) {
    return `(${diff} Under Par!)`;
  }
  if (diff === 0) {
    return '(On Par!)';
  }
  return `(Par ${par}W)`;
}

api.get('/puzzle', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'postId is required in context' },
      400
    );
  }

  try {
    const puzzle = await ensurePuzzleForPost(postId);
    const solveCount = await redis.hLen(solversKey(postId));

    if (!userId) {
      return c.json<GetPuzzleResponse>({
        puzzle,
        userState: {
          solved: false,
          streak: EMPTY_STREAK,
        },
        solveCount,
      });
    }

    const [solverRecord, streak, sharedCommentId] = await Promise.all([
      loadSolverRecord(postId, userId),
      getUserStreak(userId),
      redis.hGet(sharedKey(postId), userId),
    ]);

    if (!solverRecord) {
      return c.json<GetPuzzleResponse>({
        puzzle,
        userState: {
          solved: false,
          streak,
        },
        solveCount,
      });
    }

    const [heatmap, efficiencyPct] = await Promise.all([
      getHeatmapData(postId, solveCount),
      computeEfficiencyPct(postId, solverRecord.bestWatts, solveCount),
    ]);
    const uniquenessCallout = computeUniquenessCallout(
      solverRecord.bestSolution,
      heatmap
    );

    const sharedInfo = parseSharedRecord(sharedCommentId);

    return c.json<GetPuzzleResponse>({
      puzzle,
      userState: {
        solved: true,
        bestWatts: solverRecord.bestWatts,
        firstClearMs: solverRecord.firstClearMs,
        bestSolution: solverRecord.bestSolution,
        streak,
        shared: Boolean(sharedInfo),
        ...(sharedInfo?.sharedWatts !== undefined
          ? { sharedWatts: sharedInfo.sharedWatts }
          : {}),
      },
      solveCount,
      heatmap,
      efficiencyPct,
      uniquenessCallout,
    });
  } catch (error) {
    console.error('GET /api/puzzle failed:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Failed to load puzzle' },
      500
    );
  }
});

api.post('/solve', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'postId is required in context' },
      400
    );
  }

  let body: SolveRequest;
  try {
    body = await c.req.json<SolveRequest>();
  } catch {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Invalid JSON request body' },
      400
    );
  }

  const puzzle = await ensurePuzzleForPost(postId);
  const placedTools = sanitizePlacedTools(
    body.placedTools,
    puzzle.board,
    puzzle.allowedTools
  );
  if (!placedTools) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Invalid or disallowed tool placement' },
      400
    );
  }

  const sim = raycast(puzzle.board, placedTools);
  if (!sim.solved) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Submitted board does not solve the puzzle' },
      400
    );
  }

  const elapsedMs =
    typeof body.elapsedMs === 'number' && Number.isFinite(body.elapsedMs)
      ? Math.max(0, Math.min(3_600_000, Math.floor(body.elapsedMs)))
      : 0;

  if (!userId) {
    const solveCount = await redis.hLen(solversKey(postId));
    const heatmap = await getHeatmapData(postId, Math.max(1, solveCount));
    return c.json<SolveResponse>({
      isNewBest: true,
      bestWatts: sim.wattage,
      firstClearMs: elapsedMs,
      parDelta: puzzle.par - sim.wattage,
      heatmap,
      efficiencyPct: 1,
      uniquenessCallout: computeUniquenessCallout(placedTools, heatmap),
      streak: EMPTY_STREAK,
    });
  }

  const existing = await loadSolverRecord(postId, userId);
  const isFirstSolve = existing === null;
  const isImproved = existing !== null && sim.wattage < existing.bestWatts;
  const isNewBest = isFirstSolve || isImproved;

  let activeSolution: readonly PlacedTool[] = placedTools;
  let bestWatts = sim.wattage;
  let firstClearMs = elapsedMs;
  let streak = await getUserStreak(userId);
  const isUnderOrAtPar = sim.wattage <= puzzle.par;

  if (isFirstSolve) {
    const record: SolverRecord = {
      bestWatts: sim.wattage,
      firstClearMs: elapsedMs,
      toolCounts: sim.toolCounts,
      bestSolution: placedTools,
      creditedUnderPar: isUnderOrAtPar,
      solvedAt: Date.now(),
    };
    await saveSolverRecord(postId, userId, record);

    for (const tool of placedTools) {
      await redis.hIncrBy(heatmapKey(postId), String(toIndex(tool.x, tool.y)), 1);
    }
    await redis.hIncrBy(wattsHistKey(postId), String(sim.wattage), 1);

    if (puzzle.isDaily) {
      const dateKey = puzzle.dateKey ?? formatUtcDate(new Date());
      streak = await recordDailyClearStreak(userId, dateKey, isUnderOrAtPar);
      await updateUserFlairSafe(streak);
    }
  } else if (isImproved && existing) {
    for (const oldTool of existing.bestSolution) {
      await redis.hIncrBy(
        heatmapKey(postId),
        String(toIndex(oldTool.x, oldTool.y)),
        -1
      );
    }
    for (const newTool of placedTools) {
      await redis.hIncrBy(
        heatmapKey(postId),
        String(toIndex(newTool.x, newTool.y)),
        1
      );
    }
    await redis.hIncrBy(wattsHistKey(postId), String(existing.bestWatts), -1);
    await redis.hIncrBy(wattsHistKey(postId), String(sim.wattage), 1);

    const upgradedToPar =
      puzzle.isDaily && !existing.creditedUnderPar && isUnderOrAtPar;

    const updatedRecord: SolverRecord = {
      bestWatts: sim.wattage,
      firstClearMs: existing.firstClearMs,
      toolCounts: sim.toolCounts,
      bestSolution: placedTools,
      creditedUnderPar: existing.creditedUnderPar || isUnderOrAtPar,
      solvedAt: existing.solvedAt,
    };
    await saveSolverRecord(postId, userId, updatedRecord);

    if (upgradedToPar) {
      streak = await creditUnderParUpgrade(userId);
      await updateUserFlairSafe(streak);
    }
  } else if (existing) {
    bestWatts = existing.bestWatts;
    firstClearMs = existing.firstClearMs;
    activeSolution = existing.bestSolution;
  }

  const solveCount = Math.max(1, await redis.hLen(solversKey(postId)));
  const [heatmap, efficiencyPct] = await Promise.all([
    getHeatmapData(postId, solveCount),
    computeEfficiencyPct(postId, bestWatts, solveCount),
  ]);
  const uniquenessCallout = computeUniquenessCallout(activeSolution, heatmap);

  return c.json<SolveResponse>({
    isNewBest,
    bestWatts,
    firstClearMs,
    parDelta: puzzle.par - bestWatts,
    heatmap,
    efficiencyPct,
    uniquenessCallout,
    streak,
  });
});

api.post('/share', async (c) => {
  const { postId, userId } = context;
  if (!postId || !userId) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Authentication required to share score' },
      401
    );
  }

  const existingShare = parseSharedRecord(
    await redis.hGet(sharedKey(postId), userId)
  );

  const [puzzle, solverRecord] = await Promise.all([
    ensurePuzzleForPost(postId),
    loadSolverRecord(postId, userId),
  ]);

  if (!solverRecord) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Solve the puzzle before sharing.' },
      400
    );
  }

  if (
    existingShare &&
    existingShare.sharedWatts !== undefined &&
    solverRecord.bestWatts >= existingShare.sharedWatts
  ) {
    return c.json<ApiErrorResponse>(
      {
        status: 'error',
        message: 'Already shared! Beat your best wattage to update your comment.',
      },
      409
    );
  }

  const solveCount = Math.max(1, await redis.hLen(solversKey(postId)));
  const efficiencyPct = await computeEfficiencyPct(
    postId,
    solverRecord.bestWatts,
    solveCount
  );

  const { mirror, splitter, prism } = solverRecord.toolCounts;
  const scorecardText = formatScorecardText({
    isCommunity: puzzle.isCommunity,
    puzzleNumber: puzzle.puzzleNumber,
    title: puzzle.title,
    bestWatts: solverRecord.bestWatts,
    par: puzzle.par,
    mirror,
    splitter,
    prism,
    firstClearMs: solverRecord.firstClearMs,
    solveCount,
    efficiencyPct,
  });

  // If user already posted a scorecard comment, edit it in-place with the improved score
  if (existingShare) {
    try {
      const existingComment = await reddit.getCommentById(
        toCommentThingId(existingShare.commentId)
      );
      await existingComment.edit({ text: scorecardText });
      const updatedRecord: SharedRecord = {
        commentId: existingComment.id,
        sharedWatts: solverRecord.bestWatts,
      };
      await redis.hSet(sharedKey(postId), {
        [userId]: JSON.stringify(updatedRecord),
      });
      return c.json<ShareResponse>({
        commentId: existingComment.id,
        scorecardText,
        updated: true,
        sharedWatts: solverRecord.bestWatts,
      });
    } catch {
      // Comment may have been deleted; fall through to posting a fresh reply.
    }
  }

  try {
    let parentCommentId = await ensureScorecardThreadComment(postId);
    let comment;
    try {
      comment = await reddit.submitComment({
        id: parentCommentId,
        text: scorecardText,
        runAs: 'USER',
      });
    } catch {
      // If cached parent comment was deleted, recreate the top-level scorecard thread and retry once.
      await redis.del(scorecardThreadKey(postId));
      parentCommentId = await ensureScorecardThreadComment(postId);
      comment = await reddit.submitComment({
        id: parentCommentId,
        text: scorecardText,
        runAs: 'USER',
      });
    }
    const savedRecord: SharedRecord = {
      commentId: comment.id,
      sharedWatts: solverRecord.bestWatts,
    };
    await redis.hSet(sharedKey(postId), {
      [userId]: JSON.stringify(savedRecord),
    });
    return c.json<ShareResponse>({
      commentId: comment.id,
      scorecardText,
      updated: false,
      sharedWatts: solverRecord.bestWatts,
    });
  } catch (error) {
    console.error('POST /api/share failed:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Failed to submit scorecard reply.' },
      500
    );
  }
});

api.post('/studio/publish', async (c) => {
  const { userId, subredditName } = context;
  if (!userId || !subredditName) {
    return c.json<ApiErrorResponse>(
      {
        status: 'error',
        message: 'Sign in inside Reddit to publish a Community Challenge.',
      },
      401
    );
  }

  let body: StudioPublishRequest;
  try {
    body = await c.req.json<StudioPublishRequest>();
  } catch {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Invalid JSON request body' },
      400
    );
  }

  const titleCheck = validateStudioTitle(body.title);
  if (!titleCheck.valid) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: titleCheck.reason },
      400
    );
  }

  const board = sanitizeStudioBoard(body.board);
  if (!board) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Invalid 7x7 board structure.' },
      400
    );
  }

  const authorSolution =
    body.authorSolution !== undefined
      ? sanitizeAuthorSolution(body.authorSolution, board)
      : undefined;
  if (body.authorSolution !== undefined && !authorSolution) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Invalid author test-play solution.' },
      400
    );
  }

  const dateKey = formatUtcDate(new Date());
  const rlKey = studioRateLimitKey(userId, dateKey);
  const usedToday = Number.parseInt((await redis.get(rlKey)) ?? '0', 10) || 0;
  if (usedToday >= STUDIO_DAILY_LIMIT) {
    return c.json<ApiErrorResponse>(
      {
        status: 'error',
        message: `Daily Studio limit reached (${STUDIO_DAILY_LIMIT} Community Challenges per UTC day).`,
      },
      429
    );
  }

  const verification = verifyStudioSubmission(
    board,
    authorSolution ?? undefined
  );
  if (!verification.valid) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: verification.reason },
      400
    );
  }

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'architect';
    const postTitle = `[Community Blueprint] "${titleCheck.title}" by u/${username} | Par: ${verification.par}W`;

    const post = await reddit.submitCustomPost({
      subredditName,
      title: postTitle,
      runAs: 'USER',
      userGeneratedContent: {
        text: `${titleCheck.title} — Player-created 7x7 wattline optical puzzle (Par: ${verification.par}W)`,
      },
    });

    await redis.incrBy(rlKey, 1);
    await redis.expire(rlKey, 172_800);

    const cycleStart = getCycleStartDate(dateKey);
    await Promise.all([
      savePuzzle({
        postId: post.id,
        title: titleCheck.title,
        mode: 'community_blueprint',
        modeLabel: 'Community Blueprint',
        allowedTools: STUDIO_ALLOWED_TOOLS,
        par: verification.par,
        optimalWatts: verification.optimalWatts,
        board,
        isDaily: false,
        isCommunity: true,
        author: username,
      }),
      redis.zAdd(communityCycleKey(cycleStart), {
        member: post.id,
        score: Date.now(),
      }),
      redis.set(communityPostCycleKey(post.id), cycleStart),
      createScorecardThreadSafe(post.id),
    ]);

    const postUrl = post.permalink.startsWith('http')
      ? post.permalink
      : `https://reddit.com${post.permalink}`;

    return c.json<StudioPublishResponse>({
      postId: post.id,
      postUrl,
      par: verification.par,
    });
  } catch (error) {
    console.error('POST /api/studio/publish failed:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Failed to publish Community Challenge.' },
      500
    );
  }
});
