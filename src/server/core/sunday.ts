import { reddit, redis } from '@devvit/web/server';
import type { BoardTile, ToolKind } from '../../shared/optics';
import { getPreviousCycleStartDate } from '../../shared/schedule';
import { communityCycleKey, loadPuzzle } from './store';

export type SundayBlueprintCandidate = {
  postId: string;
  title: string;
  author: string;
  par: number;
  optimalWatts: number;
  board: readonly BoardTile[];
  allowedTools: readonly ToolKind[];
  score: number;
};

function toPostThingId(id: string): `t3_${string}` {
  return id.startsWith('t3_') ? (`t3_${id.slice(3)}`) : (`t3_${id}`);
}

/**
 * Selects the highest-upvoted non-deleted Community Challenge from the ending
 * Sun–Sat submission cycle to feature as Sunday's Community Blueprint.
 */
export async function selectSundayBlueprint(
  sundayDateKey: string
): Promise<SundayBlueprintCandidate | null> {
  const prevCycle = getPreviousCycleStartDate(sundayDateKey);
  const members = await redis.zRange(communityCycleKey(prevCycle), 0, -1);

  let winner: SundayBlueprintCandidate | null = null;

  for (const entry of members) {
    const candidateId = entry.member;
    const stored = await loadPuzzle(candidateId);
    if (!stored || !stored.isCommunity) {
      continue;
    }

    try {
      const post = await reddit.getPostById(toPostThingId(candidateId));
      if (post.removed || post.removedByCategory === 'deleted') {
        continue;
      }

      const candidate: SundayBlueprintCandidate = {
        postId: candidateId,
        title: stored.title,
        author: stored.author ?? 'architect',
        par: stored.par,
        optimalWatts: stored.optimalWatts,
        board: stored.board,
        allowedTools: stored.allowedTools,
        score: post.score,
      };

      if (!winner || candidate.score > winner.score) {
        winner = candidate;
      }
    } catch {
      // Post may have been deleted or unavailable; skip cleanly.
    }
  }

  return winner;
}
