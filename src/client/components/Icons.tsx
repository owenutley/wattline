type IconProps = {
  className?: string;
};

/** Architectural lightning bolt for wattage indicators. */
export const BoltIcon = ({ className = 'h-3.5 w-3.5' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" />
  </svg>
);

/** Faceted stained-glass gem icon matching Target Crystals. */
export const CrystalIcon = ({ className = 'h-3.5 w-3.5' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polygon points="12 2 21 9 17.5 21 6.5 21 3 9" />
    <polygon points="12 6.5 16.5 10.5 14.5 17 9.5 17 7.5 10.5" strokeOpacity="0.65" />
  </svg>
);

/** Precision stopwatch icon for solve timer. */
export const TimerIcon = ({ className = 'h-3.5 w-3.5' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <line x1="10" y1="2" x2="14" y2="2" />
    <line x1="12" y1="14" x2="15" y2="11" />
    <circle cx="12" cy="14" r="8" />
  </svg>
);

/** Sleek flame icon for daily streak counter. */
export const FlameIcon = ({ className = 'h-3.5 w-3.5' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 2c1.5 3.5 5 5.5 5 10a5 5 0 1 1-10 0c0-2.5 1.2-4.7 2.8-6.4.4 1.6 1.4 2.4 2.2 2.4 0-2.5 0-4.2 0-6Z" />
  </svg>
);

/** 4-point optical starburst for efficiency percentile callouts. */
export const StarSparkIcon = ({ className = 'h-3.5 w-3.5' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 2 14.6 9.4 22 12 14.6 14.6 12 22 9.4 14.6 2 12 9.4 9.4Z" />
  </svg>
);

/** Speaker active icon for Web Audio synth toggle. */
export const SpeakerOnIcon = ({ className = 'h-4 w-4' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
  </svg>
);

/** Speaker muted icon for Web Audio synth toggle. */
export const SpeakerMutedIcon = ({ className = 'h-4 w-4' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <line x1="22" y1="9" x2="16" y2="15" />
    <line x1="16" y1="9" x2="22" y2="15" />
  </svg>
);
