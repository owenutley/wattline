/** 4-bit color mask constants for subtractive/additive light routing. */
export const COLOR_NONE = 0;
export const COLOR_CYAN = 1;
export const COLOR_MAGENTA = 2;
export const COLOR_YELLOW = 4;
export const COLOR_WHITE = 8;

export const COLOR_BLUE = COLOR_CYAN | COLOR_MAGENTA; // 3
export const COLOR_GREEN = COLOR_CYAN | COLOR_YELLOW; // 5
export const COLOR_RED = COLOR_MAGENTA | COLOR_YELLOW; // 6
export const COLOR_OVERMIX = COLOR_CYAN | COLOR_MAGENTA | COLOR_YELLOW; // 7

export const CMY_BITS_MASK = COLOR_CYAN | COLOR_MAGENTA | COLOR_YELLOW;

export type PrismTint = 'CYAN' | 'MAGENTA' | 'YELLOW';

export type TargetColor =
  | 'WHITE'
  | 'CYAN'
  | 'MAGENTA'
  | 'YELLOW'
  | 'RED'
  | 'GREEN'
  | 'BLUE';

export type DisplayColor = TargetColor | 'OVERMIX' | 'NONE';

const TARGET_COLOR_TO_MASK: Record<TargetColor, number> = {
  WHITE: COLOR_WHITE,
  CYAN: COLOR_CYAN,
  MAGENTA: COLOR_MAGENTA,
  YELLOW: COLOR_YELLOW,
  RED: COLOR_RED,
  GREEN: COLOR_GREEN,
  BLUE: COLOR_BLUE,
};

const PRISM_TINT_TO_MASK: Record<PrismTint, number> = {
  CYAN: COLOR_CYAN,
  MAGENTA: COLOR_MAGENTA,
  YELLOW: COLOR_YELLOW,
};

const COLOR_HEX_MAP: Record<TargetColor | 'OVERMIX', string> = {
  WHITE: '#F8FAFC',
  CYAN: '#22D3EE',
  MAGENTA: '#E879F9',
  YELLOW: '#FACC15',
  RED: '#EF4444',
  GREEN: '#22C55E',
  BLUE: '#3B82F6',
  OVERMIX: '#CBD5E1',
};

/** Converts a named target color to its 4-bit mask. */
export function targetColorToMask(color: TargetColor): number {
  return TARGET_COLOR_TO_MASK[color];
}

/** Converts a prism tint name to its 4-bit mask. */
export function prismTintToMask(tint: PrismTint): number {
  return PRISM_TINT_TO_MASK[tint];
}

/** Maps a 4-bit mask to a display color name (returns OVERMIX if white+CMY or 3-way CMY). */
export function maskToDisplayColor(mask: number): DisplayColor {
  switch (mask) {
    case COLOR_NONE:
      return 'NONE';
    case COLOR_WHITE:
      return 'WHITE';
    case COLOR_CYAN:
      return 'CYAN';
    case COLOR_MAGENTA:
      return 'MAGENTA';
    case COLOR_YELLOW:
      return 'YELLOW';
    case COLOR_BLUE:
      return 'BLUE';
    case COLOR_GREEN:
      return 'GREEN';
    case COLOR_RED:
      return 'RED';
    default:
      return 'OVERMIX';
  }
}

/** Returns true if the mask contains only CMY bits (no WHITE bit) and is non-zero. */
export function isCmyMask(mask: number): boolean {
  return (mask & COLOR_WHITE) === 0 && (mask & CMY_BITS_MASK) !== 0;
}

/** Combines two color masks via bitwise OR. */
export function mixColorMasks(a: number, b: number): number {
  return a | b;
}

/** Tints a WHITE beam into the prism's CMY color; passes already-colored beams unchanged. */
export function applyPrismTint(incomingMask: number, tint: PrismTint): number {
  if (incomingMask === COLOR_WHITE) {
    return PRISM_TINT_TO_MASK[tint];
  }
  return incomingMask;
}

/** Returns the hex color string for a given color mask. */
export function maskToHex(mask: number): string {
  const name = maskToDisplayColor(mask);
  if (name === 'NONE') {
    return '#475569';
  }
  return COLOR_HEX_MAP[name];
}

/** Returns the hex color string for a named target color. */
export function targetColorToHex(color: TargetColor): string {
  return COLOR_HEX_MAP[color];
}
