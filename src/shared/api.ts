import type { BoardTile, PlacedTool, ToolKind } from './optics.ts';
import type { DayMode } from './schedule.ts';

export type PuzzlePayload = {
  postId: string;
  puzzleNumber?: number;
  dateKey?: string;
  title: string;
  mode: DayMode;
  modeLabel: string;
  allowedTools: readonly ToolKind[];
  par: number;
  optimalWatts: number;
  board: readonly BoardTile[];
  isDaily: boolean;
  isCommunity: boolean;
  author?: string;
};

export type StreakInfo = {
  currentStreak: number;
  maxStreak: number;
  lastClearDate?: string;
  totalSolves: number;
  underParCount: number;
};

export type HeatmapData = {
  tileCounts: readonly number[];
  solveCount: number;
};

export type UserSolveState = {
  solved: boolean;
  bestWatts?: number;
  firstClearMs?: number;
  bestSolution?: readonly PlacedTool[];
  streak: StreakInfo;
  shared?: boolean;
  sharedWatts?: number;
};

export type GetPuzzleResponse = {
  puzzle: PuzzlePayload;
  userState: UserSolveState;
  solveCount: number;
  heatmap?: HeatmapData;
  efficiencyPct?: number;
  uniquenessCallout?: string;
};

export type SolveRequest = {
  placedTools: readonly PlacedTool[];
  elapsedMs: number;
};

export type SolveResponse = {
  isNewBest: boolean;
  bestWatts: number;
  firstClearMs: number;
  parDelta: number;
  heatmap: HeatmapData;
  efficiencyPct: number;
  uniquenessCallout: string;
  streak: StreakInfo;
};

export type ShareResponse = {
  commentId: string;
  scorecardText: string;
  updated: boolean;
  sharedWatts: number;
};

export type StudioPublishRequest = {
  title: string;
  board: readonly BoardTile[];
  authorSolution?: readonly PlacedTool[];
};

export type StudioPublishResponse = {
  postId: string;
  postUrl: string;
  par: number;
};

export type ApiErrorResponse = {
  status: 'error';
  message: string;
};
