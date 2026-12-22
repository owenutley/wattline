import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLOR_BLUE,
  COLOR_CYAN,
  COLOR_GREEN,
  COLOR_MAGENTA,
  COLOR_OVERMIX,
  COLOR_RED,
  COLOR_WHITE,
  COLOR_YELLOW,
  applyPrismTint,
  maskToDisplayColor,
  mixColorMasks,
} from './colors.ts';
import {
  createEmptyBoard,
  dirToIndex,
  fromCoord,
  reflectMirror,
  toCoord,
  toIndex,
  type PlacedTool,
} from './optics.ts';
import { raycast } from './raycast.ts';
import { solveOptimal } from './solver.ts';

void test('coordinate helpers round-trip A1..G7', () => {
  assert.equal(toCoord(0, 0), 'A1');
  assert.equal(toCoord(6, 6), 'G7');
  assert.deepEqual(fromCoord('B3'), { x: 1, y: 2 });
  assert.equal(fromCoord('H1'), null);
  assert.equal(fromCoord('A8'), null);
});

void test('mirror SLASH and BACKSLASH reflect all four cardinal directions', () => {
  const N = dirToIndex('N');
  const E = dirToIndex('E');
  const S = dirToIndex('S');
  const W = dirToIndex('W');

  assert.equal(reflectMirror(N, 'SLASH'), E);
  assert.equal(reflectMirror(E, 'SLASH'), N);
  assert.equal(reflectMirror(S, 'SLASH'), W);
  assert.equal(reflectMirror(W, 'SLASH'), S);

  assert.equal(reflectMirror(N, 'BACKSLASH'), W);
  assert.equal(reflectMirror(W, 'BACKSLASH'), N);
  assert.equal(reflectMirror(S, 'BACKSLASH'), E);
  assert.equal(reflectMirror(E, 'BACKSLASH'), S);
});

void test('infinite 4-mirror rectangle terminates cleanly without hanging', () => {
  const board = createEmptyBoard();
  board[toIndex(0, 2)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(6, 2)] = { kind: 'crystal', targetColor: 'WHITE' };

  // Splitter at (2,2) feeds a 4-mirror closed rectangle (4,2)-(4,4)-(2,4)-(2,2)
  const tools: PlacedTool[] = [
    { x: 2, y: 2, kind: 'splitter' },
    { x: 4, y: 2, kind: 'mirror', orientation: 'BACKSLASH' }, // N/S -> E/W: S -> E? No, N->W, E->S
    { x: 4, y: 4, kind: 'mirror', orientation: 'SLASH' }, // S -> W
    { x: 2, y: 4, kind: 'mirror', orientation: 'BACKSLASH' }, // W -> N
  ];

  const res = raycast(board, tools);
  assert.equal(res.solved, false);
  assert.ok(res.segments.length > 0 && res.segments.length < 100);
});

void test('splitter branches perpendicularly and counts 2W', () => {
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
  board[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'WHITE' };

  const res = raycast(board, [{ x: 3, y: 3, kind: 'splitter' }]);
  assert.equal(res.solved, true);
  assert.equal(res.wattage, 2);
  assert.deepEqual(res.toolCounts, { mirror: 0, splitter: 1, prism: 0 });
});

void test('prism tints WHITE beam and passes already-colored beams unchanged', () => {
  assert.equal(applyPrismTint(COLOR_WHITE, 'CYAN'), COLOR_CYAN);
  assert.equal(applyPrismTint(COLOR_YELLOW, 'CYAN'), COLOR_YELLOW);

  assert.equal(maskToDisplayColor(mixColorMasks(COLOR_CYAN, COLOR_YELLOW)), 'GREEN');
  assert.equal(maskToDisplayColor(mixColorMasks(COLOR_CYAN, COLOR_MAGENTA)), 'BLUE');
  assert.equal(maskToDisplayColor(mixColorMasks(COLOR_MAGENTA, COLOR_YELLOW)), 'RED');
  assert.equal(
    maskToDisplayColor(mixColorMasks(COLOR_GREEN, COLOR_MAGENTA)),
    'OVERMIX'
  );
  assert.equal(COLOR_GREEN, COLOR_CYAN | COLOR_YELLOW);
  assert.equal(COLOR_BLUE, COLOR_CYAN | COLOR_MAGENTA);
  assert.equal(COLOR_RED, COLOR_MAGENTA | COLOR_YELLOW);
  assert.equal(COLOR_OVERMIX, 7);
});

void test('crossing colored beams preserve their own paths while recording mixGlow and lighting mixed crystal', () => {
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(4, 5)] = { kind: 'crystal', targetColor: 'GREEN' };
  board[toIndex(6, 3)] = { kind: 'crystal', targetColor: 'CYAN' };
  board[toIndex(4, 6)] = { kind: 'crystal', targetColor: 'YELLOW' };

  // Split at (1,3):
  // - N to (1,1) mirror '/' -> E -> (4,1) prism YELLOW -> mirror '\' at (4,1)? No, use (4,0) or keep crystal at (4,5)
  // Let's make East arm go straight through (2,3) Prism CYAN -> passes (4,3) -> hits (6,3) CYAN!
  // Actually let's mix at (4,5): East arm bends South at (4,3) via splitter or let's cross at (4,3) and put GREEN crystal at (4,3)!
  const crossBoard = createEmptyBoard();
  crossBoard[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  crossBoard[toIndex(6, 3)] = { kind: 'crystal', targetColor: 'CYAN' };
  crossBoard[toIndex(4, 6)] = { kind: 'crystal', targetColor: 'YELLOW' };
  crossBoard[toIndex(4, 3)] = { kind: 'crystal', targetColor: 'GREEN' };

  const tools: PlacedTool[] = [
    { x: 1, y: 3, kind: 'splitter' }, // N & S from (1,3) — wait: splitter goes N and S, not E!
  ];
  assert.equal(raycast(crossBoard, tools).solved, false);

  // Use (1,3) splitter -> N goes to (1,1) mirror '/' -> E along row 1 -> (4,1) mirror '\' -> S through (4,3) to (4,6)
  // And S from (1,3) -> (1,5) mirror '\' -> E along row 5 -> (3,5)? Wait: we want Cyan along row 3 to (6,3)!
  // Let's put splitter at (1,3): N -> (1,1) '/' -> E -> (4,1) '\' -> S (Yellow) through (4,3) to (4,6)
  // And S from (1,3) -> (1,5) '\' -> E -> (2,5) mirror '/'? Wait: easier to split at (1,1) after mirror at (1,3)!
  const cleanBoard = createEmptyBoard();
  cleanBoard[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  cleanBoard[toIndex(6, 3)] = { kind: 'crystal', targetColor: 'CYAN' };
  cleanBoard[toIndex(4, 6)] = { kind: 'crystal', targetColor: 'YELLOW' };
  cleanBoard[toIndex(4, 3)] = { kind: 'crystal', targetColor: 'GREEN' };

  // Mirror '\' at (1,3) -> S? No, '/' at (1,3) -> N to (1,1) splitter -> W/E!
  // Let's test empty tile intersection + crystal transparency cleanly:
  // Emitter at (0,3) E -> (1,3) '/' -> N to (1,1) splitter (W & E)
  // Wait: splitter at (1,3) gives N and S. Mirror at (2,3) wouldn't be reached.
  // Let's place crystal GREEN at (4,5), CYAN at (6,5), YELLOW at (4,6), and empty crossing at (4,5) -> wait crystal is at (4,5), let's ALSO check an empty crossing at (4,3)!
  const mixBoard = createEmptyBoard();
  mixBoard[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  mixBoard[toIndex(6, 5)] = { kind: 'crystal', targetColor: 'CYAN' };
  mixBoard[toIndex(4, 6)] = { kind: 'crystal', targetColor: 'YELLOW' };
  mixBoard[toIndex(4, 5)] = { kind: 'crystal', targetColor: 'GREEN' };

  const mixTools: PlacedTool[] = [
    { x: 1, y: 3, kind: 'splitter' }, // N and S
    { x: 1, y: 1, kind: 'mirror', orientation: 'SLASH' }, // N -> E along row 1
    { x: 4, y: 1, kind: 'prism', tint: 'YELLOW' }, // E (Yellow)
    { x: 5, y: 1, kind: 'mirror', orientation: 'BACKSLASH' }, // wait: put mirror at (4,1) and prism at (3,1)!
  ];
  void mixTools;

  const validMixTools: PlacedTool[] = [
    { x: 1, y: 3, kind: 'splitter' }, // N and S
    { x: 1, y: 1, kind: 'mirror', orientation: 'SLASH' }, // N -> E along row 1
    { x: 3, y: 1, kind: 'prism', tint: 'YELLOW' }, // E -> Yellow
    { x: 4, y: 1, kind: 'mirror', orientation: 'BACKSLASH' }, // E -> S along col 4 (passes (4,5) and (4,6))
    { x: 1, y: 5, kind: 'mirror', orientation: 'BACKSLASH' }, // S -> E along row 5
    { x: 2, y: 5, kind: 'prism', tint: 'CYAN' }, // E -> Cyan (passes (4,5) and (6,5))
  ];

  const mixRes = raycast(mixBoard, validMixTools);
  assert.equal(mixRes.solved, true);
  assert.equal(mixRes.wattage, 11);

  // Also verify empty-tile intersection pulse when two colored beams cross on an empty tile
  const emptyCrossBoard = createEmptyBoard();
  emptyCrossBoard[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  emptyCrossBoard[toIndex(6, 5)] = { kind: 'crystal', targetColor: 'CYAN' };
  emptyCrossBoard[toIndex(4, 6)] = { kind: 'crystal', targetColor: 'YELLOW' };

  const emptyCrossRes = raycast(emptyCrossBoard, validMixTools);
  assert.equal(emptyCrossRes.solved, true);
  assert.deepEqual(emptyCrossRes.intersections, [
    { x: 4, y: 5, mixedMask: COLOR_GREEN },
  ]);
});

void test('WHITE beam contaminating a colored crystal does not satisfy it', () => {
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(4, 3)] = { kind: 'crystal', targetColor: 'CYAN' };

  // Straight WHITE beam hits CYAN crystal -> not lit!
  const res = raycast(board, []);
  assert.equal(res.solved, false);
  assert.equal(res.crystalStates[0]?.receivedMask, COLOR_WHITE);
  assert.equal(res.crystalStates[0]?.isLit, false);
});

void test('one-way glass allows passDir and blocks other directions', () => {
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(2, 3)] = { kind: 'one_way_glass', passDir: 'N' };
  board[toIndex(4, 3)] = { kind: 'crystal', targetColor: 'WHITE' };

  // Blocked from W -> E
  assert.equal(raycast(board, []).solved, false);

  // Allowed when entering from S -> N
  const allowBoard = createEmptyBoard();
  allowBoard[toIndex(2, 6)] = { kind: 'emitter', emitDir: 'N' };
  allowBoard[toIndex(2, 3)] = { kind: 'one_way_glass', passDir: 'N' };
  allowBoard[toIndex(2, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
  assert.equal(raycast(allowBoard, []).solved, true);
});

void test('optimal solver finds exact minimum Par on curated 7x7 test board', () => {
  // Emitter (0,3) E -> Crystal at (3,1) and (3,5):
  // Optimal is 1 Splitter at (3,3) = 2W (vs 2 mirrors + extra splitter = more watts).
  const board = createEmptyBoard();
  board[toIndex(0, 3)] = { kind: 'emitter', emitDir: 'E' };
  board[toIndex(3, 1)] = { kind: 'crystal', targetColor: 'WHITE' };
  board[toIndex(3, 5)] = { kind: 'crystal', targetColor: 'WHITE' };

  const solved = solveOptimal(board, { allowedTools: ['mirror', 'splitter'] });
  assert.equal(solved.status, 'solved');
  if (solved.status === 'solved') {
    assert.equal(solved.optimalWatts, 2);
    assert.equal(raycast(board, solved.solution).solved, true);
  }
});
