import { context, reddit, redis } from '@devvit/web/server';
import { generateDailyPuzzle } from '../../shared/generator';
import {
  formatUtcDate,
  getPuzzleNumber,
  getUtcDayOfWeek,
} from '../../shared/schedule';
import {
  DAILY_LATEST_KEY,
  dailyPostKey,
  loadPuzzle,
  savePuzzle,
  type StoredPuzzle,
} from './store';
import { createScorecardThreadSafe } from './comments';
import { selectSundayBlueprint } from './sunday';

export type PublishDailyOptions = {
  dateKey?: string;
  forceNewPost?: boolean;
  overrideDayOfWeek?: number;
};

export type PublishDailyResult = {
  postId: string;
  postUrl: string;
  alreadyExisted: boolean;
  puzzle: StoredPuzzle;
};

function buildPostUrl(subredditName: string | undefined, postId: string): string {
  const bareId = postId.replace(/^t3_/, '');
  return subredditName
    ? `https://reddit.com/r/${subredditName}/comments/${bareId}`
    : `https://reddit.com/comments/${bareId}`;
}

/**
 * Generates (or selects on Sunday) and publishes a daily LUMEN custom post,
 * unpinning the previous daily post and pinning the new one inside try/catch.
 */
export async function publishDailyPuzzle(
  options?: PublishDailyOptions
): Promise<PublishDailyResult> {
  const dateKey = options?.dateKey ?? formatUtcDate(new Date());
  const forceNewPost = options?.forceNewPost ?? false;

  if (!forceNewPost) {
    const existingPostId = await redis.get(dailyPostKey(dateKey));
    if (existingPostId) {
      const existingPuzzle = await loadPuzzle(existingPostId);
      if (existingPuzzle) {
        return {
          postId: existingPostId,
          postUrl: buildPostUrl(context.subredditName, existingPostId),
          alreadyExisted: true,
          puzzle: existingPuzzle,
        };
      }
    }
  }

  const puzzleNumber = getPuzzleNumber(dateKey);
  const effectiveDay =
    options?.overrideDayOfWeek ?? getUtcDayOfWeek(dateKey);

  let postTitle: string;
  let puzzleDraft: Omit<StoredPuzzle, 'postId'>;

  if (effectiveDay === 0) {
    const winner = await selectSundayBlueprint(dateKey);
    if (winner) {
      postTitle = `WATTLINE #${puzzleNumber} — "${winner.title}" by u/${winner.author} | Par: ${winner.par}W`;
      puzzleDraft = {
        puzzleNumber,
        dateKey,
        title: winner.title,
        mode: 'community_blueprint',
        modeLabel: 'Community Blueprint',
        allowedTools: winner.allowedTools,
        par: winner.par,
        optimalWatts: winner.optimalWatts,
        board: winner.board,
        isDaily: !forceNewPost,
        isCommunity: false,
        author: winner.author,
      };
    } else {
      const fallback = generateDailyPuzzle(dateKey, 5);
      postTitle = `WATTLINE #${puzzleNumber} — "${fallback.title}" | Par: ${fallback.par}W`;
      puzzleDraft = {
        puzzleNumber,
        dateKey,
        title: fallback.title,
        mode: fallback.mode,
        modeLabel: 'Community Blueprint',
        allowedTools: fallback.allowedTools,
        par: fallback.par,
        optimalWatts: fallback.optimalWatts,
        board: fallback.board,
        isDaily: !forceNewPost,
        isCommunity: false,
      };
    }
  } else {
    const generated = generateDailyPuzzle(dateKey, options?.overrideDayOfWeek);
    postTitle = `WATTLINE #${puzzleNumber} — "${generated.title}" | Par: ${generated.par}W`;
    puzzleDraft = {
      puzzleNumber,
      dateKey,
      title: generated.title,
      mode: generated.mode,
      modeLabel: generated.modeLabel,
      allowedTools: generated.allowedTools,
      par: generated.par,
      optimalWatts: generated.optimalWatts,
      board: generated.board,
      isDaily: !forceNewPost,
      isCommunity: false,
    };
  }

  if (!forceNewPost) {
    const prevLatestId = await redis.get(DAILY_LATEST_KEY);
    if (prevLatestId) {
      try {
        const thingId: `t3_${string}` = prevLatestId.startsWith('t3_')
          ? `t3_${prevLatestId.slice(3)}`
          : `t3_${prevLatestId}`;
        const prevPost = await reddit.getPostById(thingId);
        await prevPost.unsticky();
      } catch (err) {
        console.warn('Could not unsticky previous daily post:', err);
      }
    }
  }

  const subredditName = context.subredditName;
  if (!subredditName) {
    throw new Error('subredditName missing from Devvit context');
  }

  const post = await reddit.submitCustomPost({
    subredditName,
    title: postTitle,
  });

  if (!forceNewPost) {
    try {
      await post.sticky(1);
    } catch (err) {
      console.warn('Could not sticky daily post:', err);
    }
  }

  const stored: StoredPuzzle = {
    ...puzzleDraft,
    postId: post.id,
  };

  await savePuzzle(stored);
  await createScorecardThreadSafe(post.id);
  if (!forceNewPost) {
    await redis.set(dailyPostKey(dateKey), post.id);
    await redis.set(DAILY_LATEST_KEY, post.id);
  }

  const postUrl = post.permalink.startsWith('http')
    ? post.permalink
    : `https://reddit.com${post.permalink}`;

  return {
    postId: post.id,
    postUrl,
    alreadyExisted: false,
    puzzle: stored,
  };
}

/**
 * Loads the puzzle attached to `postId`, or initializes a deterministic daily
 * puzzle for it if the post predates storage (e.g. dev playtest post).
 */
export async function ensurePuzzleForPost(
  postId: string
): Promise<StoredPuzzle> {
  const existing = await loadPuzzle(postId);
  if (existing) {
    return existing;
  }

  const dateKey = formatUtcDate(new Date());
  const daily = generateDailyPuzzle(dateKey);
  const created: StoredPuzzle = {
    postId,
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
  };
  await savePuzzle(created);
  const thingId: `t3_${string}` = postId.startsWith('t3_')
    ? `t3_${postId.slice(3)}`
    : `t3_${postId}`;
  await createScorecardThreadSafe(thingId);
  return created;
}
