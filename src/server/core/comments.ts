import { reddit, redis } from '@devvit/web/server';
import { scorecardThreadKey } from './store';

function toCommentThingId(id: string): `t1_${string}` {
  return id.startsWith('t1_') ? `t1_${id.slice(3)}` : `t1_${id}`;
}

const SCORECARD_THREAD_PROMPT =
  '⚡ **wattline Scorecards** — Tap **Share to Comments** after solving to post your spoiler-free result as a reply here!';

/**
 * Creates (or returns) the pinned top-level scorecard comment on a LUMEN post
 * so all shared player scorecards are nested neatly as replies.
 */
export async function ensureScorecardThreadComment(
  postId: `t3_${string}`
): Promise<`t1_${string}`> {
  const existing = await redis.get(scorecardThreadKey(postId));
  if (existing) {
    return toCommentThingId(existing);
  }

  const comment = await reddit.submitComment({
    id: postId,
    text: SCORECARD_THREAD_PROMPT,
    runAs: 'APP',
  });

  try {
    await comment.distinguish(true);
  } catch (err) {
    console.warn('Could not distinguish/sticky scorecard thread comment:', err);
  }

  await redis.set(scorecardThreadKey(postId), comment.id);
  return comment.id;
}

/**
 * Creates the top-level scorecard comment safely during post creation without
 * failing post submission if commenting is temporarily unavailable.
 */
export async function createScorecardThreadSafe(
  postId: `t3_${string}`
): Promise<void> {
  try {
    await ensureScorecardThreadComment(postId);
  } catch (err) {
    console.warn('Failed to create top-level scorecard comment:', err);
  }
}
