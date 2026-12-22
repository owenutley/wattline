import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyBoard, toIndex, type PlacedTool } from './optics.ts';
import {
  inspectStudioBoard,
  sanitizeAuthorSolution,
  sanitizeStudioBoard,
  validateStudioTitle,
  verifyStudioSubmission,
} from './studio.ts';

void test('validateStudioTitle enforces 3..40 trimmed characters', () => {
  assert.equal(validateStudioTitle('  ab  ').valid, false);
  assert.equal(validateStudioTitle('a'.repeat(41)).valid, false);
  assert.deepEqual(validateStudioTitle('  Glass\nHall  '), {
    valid: true,
    title: 'Glass Hall',
  });
});

void test('inspectStudioBoard and verifyStudioSubmission enforce structure and 0W rules', () => {
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(4, 3)] = { kind: 'crystal', targetColor: 'WHITE' }; // Pre-lit at 0W!
  board[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
  board[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'WHITE' };

  const counts = inspectStudioBoard(board);
  assert.equal(counts.emitterCount, 1);
  assert.equal(counts.crystalCount, 3);
  assert.equal(counts.preLitCrystalCount, 1);
  assert.equal(counts.isStructurallyValid, false);

  const rejected = verifyStudioSubmission(board);
  assert.equal(rejected.valid, false);
});

void test('verifyStudioSubmission rejects trivial < 3W levels and accepts >= 3W solvable levels', () => {
  // 2W trivial level (1 splitter lights all 3 crystals)
  const trivial = createEmptyBoard();
  trivial[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  trivial[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
  trivial[toIndex(3, 2)] = { kind: 'crystal', targetColor: 'WHITE' };
  trivial[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'WHITE' };
  assert.equal(verifyStudioSubmission(trivial).valid, false);

  // 4W valid level: Splitter (3,3) -> (3,1), (3,5) + mirrors (3,6)->(5,6)->(5,5)
  const validBoard = createEmptyBoard();
  validBoard[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  validBoard[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
  validBoard[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'WHITE' };
  validBoard[toIndex(5, 5)] = { kind: 'crystal', targetColor: 'WHITE' };
  validBoard[toIndex(5, 1)] = { kind: 'wall' };

  const res = verifyStudioSubmission(validBoard);
  assert.equal(res.valid, true);
  if (res.valid) {
    assert.equal(res.par, 3);
    assert.equal(res.optimalWatts, 3);
  }
});

void test('verifyStudioSubmission falls back to valid authorSolution on complex >16W levels', () => {
  // Build a valid 11W stained-glass puzzle and pass an explicit authorSolution
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'CYAN' };
  board[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'YELLOW' };
  board[toIndex(4, 5)] = { kind: 'crystal', targetColor: 'GREEN' };
  board[toIndex(4, 3)] = { kind: 'one_way_glass', passDir: 'S' };

  const authorSolution: PlacedTool[] = [
    { x: 2, y: 3, kind: 'splitter' },
    { x: 2, y: 2, kind: 'prism', tint: 'CYAN' },
    { x: 2, y: 1, kind: 'mirror', orientation: 'SLASH' },
    { x: 4, y: 1, kind: 'mirror', orientation: 'BACKSLASH' },
    { x: 2, y: 4, kind: 'prism', tint: 'YELLOW' },
    { x: 2, y: 5, kind: 'mirror', orientation: 'BACKSLASH' },
  ];

  const cleanBoard = sanitizeStudioBoard(board);
  assert.ok(cleanBoard !== null);
  const cleanSol = sanitizeAuthorSolution(authorSolution, cleanBoard);
  assert.ok(cleanSol !== null);

  const res = verifyStudioSubmission(cleanBoard, cleanSol);
  assert.equal(res.valid, true);
  if (res.valid) {
    assert.equal(res.par, 11);
  }
});
