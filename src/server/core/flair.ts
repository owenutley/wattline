import { context, reddit } from '@devvit/web/server';
import type { StreakInfo } from '../../shared/api';

function getRankTitle(streak: StreakInfo): string {
  if (streak.totalSolves >= 30 || streak.underParCount >= 15) {
    return 'Prism Architect';
  }
  if (streak.totalSolves >= 14 || streak.underParCount >= 7) {
    return 'Master Optician';
  }
  if (streak.totalSolves >= 5 || streak.underParCount >= 2) {
    return 'Optician';
  }
  return 'Apprentice';
}

export function formatUserFlairText(streak: StreakInfo): string {
  const rank = getRankTitle(streak);
  if (streak.currentStreak > 0) {
    return `🔥 ${streak.currentStreak} | 💡 ${rank}`;
  }
  return `💡 ${rank}`;
}

/**
 * Updates the player's subreddit flair after a Daily clear or Par upgrade.
 * Wrapped in try/catch so missing mod permissions never fail the solve response.
 */
export async function updateUserFlairSafe(streak: StreakInfo): Promise<void> {
  const subredditName = context.subredditName;
  if (!subredditName) {
    return;
  }
  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return;
    }
    const text = formatUserFlairText(streak);
    await reddit.setUserFlair({
      subredditName,
      username,
      text,
    });
  } catch (err) {
    console.warn('Skipping auto-flair update:', err);
  }
}
