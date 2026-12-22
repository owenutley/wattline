import type { TargetColor } from './colors.ts';
import type { ToolKind } from './optics.ts';

/** Fixed UTC epoch date for deterministic sequential LUMEN puzzle numbering. */
export const EPOCH_DATE_UTC = '2026-12-01';

export type DayMode =
  | 'pure_geometry'
  | 'chromatic'
  | 'stained_glass'
  | 'community_blueprint';

export type DayRules = {
  dayOfWeek: number;
  mode: DayMode;
  modeLabel: string;
  allowedTools: readonly ToolKind[];
  targetColors: readonly TargetColor[];
  allowOneWayGlass: boolean;
  crystalRange: readonly [number, number];
  parOffset: number;
};

const MS_PER_DAY = 86_400_000;

/** Formats a Date object as a UTC YYYY-MM-DD key. */
export function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parses a YYYY-MM-DD UTC date key into a midnight UTC Date. */
export function parseUtcDate(dateKey: string): Date {
  const parts = dateKey.split('-');
  const year = Number.parseInt(parts[0] ?? '2026', 10);
  const month = Number.parseInt(parts[1] ?? '1', 10) - 1;
  const day = Number.parseInt(parts[2] ?? '1', 10);
  return new Date(Date.UTC(year, month, day));
}

/** Returns the UTC day of week (0 = Sunday .. 6 = Saturday) for a YYYY-MM-DD key. */
export function getUtcDayOfWeek(dateKey: string): number {
  return parseUtcDate(dateKey).getUTCDay();
}

/** Computes the sequential daily puzzle number (>= 1) from EPOCH_DATE_UTC. */
export function getPuzzleNumber(dateKey: string): number {
  const epochMs = parseUtcDate(EPOCH_DATE_UTC).getTime();
  const currentMs = parseUtcDate(dateKey).getTime();
  const diffDays = Math.floor((currentMs - epochMs) / MS_PER_DAY);
  return Math.max(1, diffDays + 1);
}

/**
 * Returns the Sunday 00:00 UTC start date (YYYY-MM-DD) of the Sun–Sat
 * Community Challenge cycle containing `dateKey`.
 */
export function getCycleStartDate(dateKey: string): string {
  const d = parseUtcDate(dateKey);
  const day = d.getUTCDay();
  const startMs = d.getTime() - day * MS_PER_DAY;
  return formatUtcDate(new Date(startMs));
}

/**
 * Returns the previous Sun–Sat cycle start date (7 days earlier), used on
 * Sunday 00:00 UTC to select the highest-upvoted puzzle from the ending week.
 */
export function getPreviousCycleStartDate(dateKey: string): string {
  const cycleStart = parseUtcDate(getCycleStartDate(dateKey));
  return formatUtcDate(new Date(cycleStart.getTime() - 7 * MS_PER_DAY));
}

/** Maps UTC day-of-week (0..6) to the weekly difficulty rules. */
export function getRulesForDay(dayOfWeek: number): DayRules {
  const normalized = ((dayOfWeek % 7) + 7) % 7;

  // Mon (1) - Tue (2): Pure Geometry
  if (normalized === 1 || normalized === 2) {
    return {
      dayOfWeek: normalized,
      mode: 'pure_geometry',
      modeLabel: 'Pure Geometry',
      allowedTools: ['mirror', 'splitter'],
      targetColors: ['WHITE'],
      allowOneWayGlass: false,
      crystalRange: [3, 4],
      parOffset: 0,
    };
  }

  // Wed (3) - Thu (4): Chromatic
  if (normalized === 3 || normalized === 4) {
    return {
      dayOfWeek: normalized,
      mode: 'chromatic',
      modeLabel: 'Chromatic',
      allowedTools: ['mirror', 'splitter', 'prism'],
      targetColors: ['CYAN', 'MAGENTA', 'YELLOW', 'WHITE'],
      allowOneWayGlass: false,
      crystalRange: [3, 4],
      parOffset: 1,
    };
  }

  // Fri (5) - Sat (6): Stained Glass
  if (normalized === 5 || normalized === 6) {
    return {
      dayOfWeek: normalized,
      mode: 'stained_glass',
      modeLabel: 'Stained Glass',
      allowedTools: ['mirror', 'splitter', 'prism'],
      targetColors: ['RED', 'GREEN', 'BLUE', 'CYAN', 'MAGENTA', 'YELLOW'],
      allowOneWayGlass: true,
      crystalRange: [3, 5],
      parOffset: 1,
    };
  }

  // Sun (0): Community Blueprint (with Stained Glass generator fallback)
  return {
    dayOfWeek: 0,
    mode: 'community_blueprint',
    modeLabel: 'Community Blueprint',
    allowedTools: ['mirror', 'splitter', 'prism'],
    targetColors: [
      'WHITE',
      'CYAN',
      'MAGENTA',
      'YELLOW',
      'RED',
      'GREEN',
      'BLUE',
    ],
    allowOneWayGlass: true,
    crystalRange: [3, 5],
    parOffset: 1,
  };
}
