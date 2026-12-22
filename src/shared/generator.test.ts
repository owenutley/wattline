import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDailyPuzzle } from './generator.ts';
import { raycast } from './raycast.ts';
import {
  getCycleStartDate,
  getPreviousCycleStartDate,
  getPuzzleNumber,
  getUtcDayOfWeek,
} from './schedule.ts';
import { solveOptimal } from './solver.ts';

void test('weekly cycle dates handle Sunday rollover cleanly', () => {
  // 2026-12-20 is Sunday, 2026-12-22 is Tuesday, 2026-12-27 is next Sunday
  assert.equal(getUtcDayOfWeek('2026-12-20'), 0);
  assert.equal(getUtcDayOfWeek('2026-12-22'), 2);
  assert.equal(getCycleStartDate('2026-12-20'), '2026-12-20');
  assert.equal(getCycleStartDate('2026-12-22'), '2026-12-20');
  assert.equal(getCycleStartDate('2026-12-26'), '2026-12-20');
  assert.equal(getPreviousCycleStartDate('2026-12-27'), '2026-12-20');
  assert.ok(getPuzzleNumber('2026-12-22') > getPuzzleNumber('2026-12-01'));
});

void test('generates valid, non-trivial puzzles for 7 consecutive days (Mon–Sun)', () => {
  // 2026-12-21 (Mon) through 2026-12-27 (Sun)
  const dates = [
    '2026-12-21', // Mon (Pure Geometry)
    '2026-12-22', // Tue (Pure Geometry)
    '2026-12-23', // Wed (Chromatic)
    '2026-12-24', // Thu (Chromatic)
    '2026-12-25', // Fri (Stained Glass)
    '2026-12-26', // Sat (Stained Glass)
    '2026-12-27', // Sun (Fallback Stained Glass)
  ];

  for (const dateKey of dates) {
    const start = Date.now();
    const puzzle = generateDailyPuzzle(dateKey);
    const elapsedMs = Date.now() - start;

    assert.ok(
      elapsedMs < 500,
      `Generation for ${dateKey} took ${elapsedMs}ms (expected < 500ms)`
    );
    assert.equal(puzzle.board.length, 49);
    assert.ok(puzzle.optimalWatts >= 3, `${dateKey} optimalWatts >= 3`);
    assert.ok(puzzle.par >= puzzle.optimalWatts);

    // Must not have any crystals lit at 0W
    const blank = raycast(puzzle.board, []);
    assert.equal(blank.solved, false);
    assert.ok(
      blank.crystalStates.every((c) => !c.isLit),
      `${dateKey} should have 0 crystals lit at 0W`
    );

    // Verify determinism
    const repeat = generateDailyPuzzle(dateKey);
    assert.deepEqual(repeat, puzzle);

    // Verify sampleSolution solves the board at optimalWatts
    const solutionRay = raycast(puzzle.board, puzzle.sampleSolution);
    assert.equal(solutionRay.solved, true);
    assert.equal(solutionRay.wattage, puzzle.optimalWatts);

    // Verify optimality via bounded solver (exact check up to 9W; full check when <= 9W)
    const verified = solveOptimal(puzzle.board, {
      allowedTools: puzzle.allowedTools,
      maxBudget: Math.min(9, puzzle.optimalWatts),
      maxNodes: 80_000,
      maxMs: 500,
    });
    if (puzzle.optimalWatts <= 9) {
      assert.equal(verified.status, 'solved');
    } else {
      assert.equal(verified.status, 'unsolvable');
    }

    const day = getUtcDayOfWeek(dateKey);
    if (day === 1 || day === 2) {
      assert.equal(puzzle.mode, 'pure_geometry');
      assert.deepEqual(puzzle.allowedTools, ['mirror', 'splitter']);
      assert.ok(
        puzzle.board.every((t) => t.kind !== 'one_way_glass'),
        'Mon-Tue must not include one-way glass'
      );
      assert.ok(
        blank.crystalStates.every((c) => c.targetColor === 'WHITE'),
        'Mon-Tue crystals must be WHITE'
      );
    } else if (day === 3 || day === 4) {
      assert.equal(puzzle.mode, 'chromatic');
      assert.ok(
        blank.crystalStates.some(
          (c) =>
            c.targetColor === 'CYAN' ||
            c.targetColor === 'MAGENTA' ||
            c.targetColor === 'YELLOW'
        ),
        'Wed-Thu must contain at least one CMY crystal'
      );
    } else {
      assert.equal(puzzle.mode, 'stained_glass');
      assert.ok(
        blank.crystalStates.some(
          (c) =>
            c.targetColor === 'RED' ||
            c.targetColor === 'GREEN' ||
            c.targetColor === 'BLUE'
        ),
        'Fri-Sun Stained Glass must contain at least one mixed RGB crystal'
      );
      assert.ok(
        puzzle.board.some((t) => t.kind === 'one_way_glass'),
        'Fri-Sun Stained Glass must contain one-way glass'
      );
    }
  }
});
