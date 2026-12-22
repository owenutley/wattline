import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { publishDailyPuzzle } from '../core/daily';

type TestPuzzleFormValues = {
  dayOfWeek?: string[] | string;
};

export const forms = new Hono();

forms.post('/test-puzzle', async (c) => {
  try {
    const body = await c.req.json<TestPuzzleFormValues>();
    const rawDay = Array.isArray(body.dayOfWeek)
      ? body.dayOfWeek[0]
      : body.dayOfWeek;
    const parsedDay = Number.parseInt(rawDay ?? '1', 10);
    const overrideDayOfWeek =
      Number.isInteger(parsedDay) && parsedDay >= 0 && parsedDay <= 6
        ? parsedDay
        : 1;

    const result = await publishDailyPuzzle({
      forceNewPost: true,
      overrideDayOfWeek,
    });

    return c.json<UiResponse>(
      {
        showToast: `Created test puzzle (${result.puzzle.modeLabel})`,
        navigateTo: result.postUrl,
      },
      200
    );
  } catch (error) {
    console.error('Form test-puzzle failed:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create test puzzle.',
      },
      400
    );
  }
});
