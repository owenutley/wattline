import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { publishDailyPuzzle } from '../core/daily';

export const menu = new Hono();

menu.post('/post-daily', async (c) => {
  try {
    const result = await publishDailyPuzzle({ forceNewPost: false });
    if (result.alreadyExisted) {
      return c.json<UiResponse>(
        {
          showToast: `Today's WATTLINE #${result.puzzle.puzzleNumber} is already posted!`,
          navigateTo: result.postUrl,
        },
        200
      );
    }
    return c.json<UiResponse>(
      {
        navigateTo: result.postUrl,
      },
      200
    );
  } catch (error) {
    console.error('Menu post-daily failed:', error);
    return c.json<UiResponse>(
      {
        showToast: "Failed to post today's wattline puzzle.",
      },
      400
    );
  }
});

menu.post('/post-test', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'testPuzzleForm',
        form: {
          title: 'wattline: Post Test Puzzle',
          fields: [
            {
              name: 'dayOfWeek',
              label: 'Difficulty Mode',
              type: 'select',
              defaultValue: ['1'],
              options: [
                { label: 'Mon–Tue (Pure Geometry)', value: '1' },
                { label: 'Wed–Thu (Chromatic)', value: '3' },
                { label: 'Fri–Sat (Stained Glass)', value: '5' },
                { label: 'Sunday (Community Blueprint / Fallback)', value: '0' },
              ],
            },
          ],
        },
      },
    },
    200
  );
});
