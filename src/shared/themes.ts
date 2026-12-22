export type ArchitecturalTheme = {
  id: string;
  name: string;
  wallTargetCount: number;
  ambientGlow: string;
};

export const ARCHITECTURAL_THEMES: readonly ArchitecturalTheme[] = [
  {
    id: 'botanical-vault',
    name: 'The Botanical Vault',
    wallTargetCount: 8,
    ambientGlow: 'rgba(16, 185, 129, 0.16)',
  },
  {
    id: 'observatory-b',
    name: 'Observatory Wing B',
    wallTargetCount: 9,
    ambientGlow: 'rgba(56, 189, 248, 0.16)',
  },
  {
    id: 'mirror-atrium',
    name: 'Atrium of Mirrors',
    wallTargetCount: 7,
    ambientGlow: 'rgba(148, 163, 184, 0.15)',
  },
  {
    id: 'sunken-conservatory',
    name: 'The Sunken Conservatory',
    wallTargetCount: 9,
    ambientGlow: 'rgba(20, 184, 166, 0.16)',
  },
  {
    id: 'east-gallery',
    name: 'East Gallery',
    wallTargetCount: 8,
    ambientGlow: 'rgba(59, 130, 246, 0.16)',
  },
  {
    id: 'glassblowers-annex',
    name: "Glassblower's Annex",
    wallTargetCount: 10,
    ambientGlow: 'rgba(232, 121, 249, 0.14)',
  },
  {
    id: 'clocktower-loft',
    name: 'Clocktower Loft',
    wallTargetCount: 8,
    ambientGlow: 'rgba(245, 158, 11, 0.15)',
  },
  {
    id: 'celestial-rotunda',
    name: 'Celestial Rotunda',
    wallTargetCount: 7,
    ambientGlow: 'rgba(99, 102, 241, 0.18)',
  },
  {
    id: 'amber-solarium',
    name: 'Amber Solarium',
    wallTargetCount: 9,
    ambientGlow: 'rgba(251, 191, 36, 0.15)',
  },
  {
    id: 'north-archivists-hall',
    name: "North Archivist's Hall",
    wallTargetCount: 10,
    ambientGlow: 'rgba(96, 165, 250, 0.15)',
  },
  {
    id: 'prism-cloister',
    name: 'The Prism Cloister',
    wallTargetCount: 8,
    ambientGlow: 'rgba(168, 85, 247, 0.15)',
  },
  {
    id: 'lantern-courtyard',
    name: 'Lantern Courtyard',
    wallTargetCount: 7,
    ambientGlow: 'rgba(45, 212, 191, 0.15)',
  },
  {
    id: 'stained-nave',
    name: 'The Stained Nave',
    wallTargetCount: 9,
    ambientGlow: 'rgba(244, 63, 94, 0.14)',
  },
  {
    id: 'draughtsmans-study',
    name: "Draughtsman's Study",
    wallTargetCount: 8,
    ambientGlow: 'rgba(56, 189, 248, 0.15)',
  },
];

const FALLBACK_GLOWS: readonly string[] = [
  'rgba(56, 189, 248, 0.16)',
  'rgba(99, 102, 241, 0.17)',
  'rgba(16, 185, 129, 0.15)',
  'rgba(168, 85, 247, 0.14)',
  'rgba(245, 158, 11, 0.14)',
];

/** Deterministically selects an architectural theme for a sequential puzzle number. */
export function getThemeForPuzzleNumber(
  puzzleNumber: number
): ArchitecturalTheme {
  const idx =
    ((puzzleNumber - 1) % ARCHITECTURAL_THEMES.length +
      ARCHITECTURAL_THEMES.length) %
    ARCHITECTURAL_THEMES.length;
  return (
    ARCHITECTURAL_THEMES[idx] ?? {
      id: 'botanical-vault',
      name: 'The Botanical Vault',
      wallTargetCount: 8,
      ambientGlow: 'rgba(16, 185, 129, 0.16)',
    }
  );
}

/** Resolves a subtle ambient radial glow color matching a puzzle title. */
export function getAmbientGlowForTitle(title?: string): string {
  if (!title) {
    return 'rgba(56, 189, 248, 0.15)';
  }
  const exact = ARCHITECTURAL_THEMES.find((t) => t.name === title);
  if (exact) {
    return exact.ambientGlow;
  }
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_GLOWS[hash % FALLBACK_GLOWS.length] ?? 'rgba(56, 189, 248, 0.15)';
}
