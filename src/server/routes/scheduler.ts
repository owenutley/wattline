import { Hono } from 'hono';
import { publishDailyPuzzle } from '../core/daily';

export const scheduler = new Hono();

scheduler.post('/daily-post', async (c) => {
  try {
    const result = await publishDailyPuzzle({ forceNewPost: false });
    return c.json(
      {
        status: 'ok',
        postId: result.postId,
        alreadyExisted: result.alreadyExisted,
        puzzleNumber: result.puzzle.puzzleNumber,
      },
      200
    );
  } catch (error) {
    console.error('Scheduler daily-post failed:', error);
    return c.json(
      {
        status: 'error',
        message: 'Failed to publish daily puzzle',
      },
      500
    );
  }
});
