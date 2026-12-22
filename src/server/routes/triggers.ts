import { Hono } from 'hono';
import type {
  OnAppInstallRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { publishDailyPuzzle } from '../core/daily';
import {
  communityCycleKey,
  communityPostCycleKey,
  heatmapKey,
  puzzleKey,
  scorecardThreadKey,
  sharedKey,
  solversKey,
  wattsHistKey,
} from '../core/store';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const result = await publishDailyPuzzle({ forceNewPost: false });

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Daily WATTLINE #${result.puzzle.puzzleNumber} ready in r/${context.subredditName} (${result.postId}, trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error('on-app-install failed:', error);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to initialize wattline daily post',
      },
      400
    );
  }
});

triggers.post('/on-post-delete', async (c) => {
  try {
    const input = await c.req.json<OnPostDeleteRequest>();
    const postId = input.postId;
    if (postId) {
      const cycleDate = await redis.get(communityPostCycleKey(postId));
      if (cycleDate) {
        await redis.zRem(communityCycleKey(cycleDate), [postId]);
        await redis.del(communityPostCycleKey(postId));
      }
      await redis.del(
        puzzleKey(postId),
        solversKey(postId),
        heatmapKey(postId),
        wattsHistKey(postId),
        sharedKey(postId),
        scorecardThreadKey(postId)
      );
    }

    return c.json<TriggerResponse>({ status: 'success' }, 200);
  } catch (error) {
    console.error('on-post-delete failed:', error);
    return c.json<TriggerResponse>({ status: 'error' }, 400);
  }
});
