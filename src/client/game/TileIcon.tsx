import { targetColorToHex } from '../../shared/colors';
import type { BoardTile, CardinalDir, PlacedTool } from '../../shared/optics';
import type { CrystalState } from '../../shared/raycast';

export type TileIconProps = {
  tile: BoardTile;
  placedTool: PlacedTool | undefined;
  crystalState: CrystalState | undefined;
  /** 4-bit N/E/S/W incoming ray mask on this tile for directional tool highlights. */
  incomingDirMask?: number | undefined;
};

function dirRotationDeg(dir: CardinalDir): number {
  switch (dir) {
    case 'N':
      return -90;
    case 'E':
      return 0;
    case 'S':
      return 90;
    case 'W':
      return 180;
  }
}

/** Renders crisp architectural SVGs for fixed board tiles and player-placed optics. */
export const TileIcon = ({
  tile,
  placedTool,
  crystalState,
  incomingDirMask = 0,
}: TileIconProps) => {
  if (tile.kind === 'wall') {
    return (
      <div className="blueprint-wall h-[84%] w-[84%] rounded-sm border border-slate-600/80" />
    );
  }

  if (tile.kind === 'one_way_glass') {
    const rot = dirRotationDeg(tile.passDir);
    return (
      <div className="relative flex h-[84%] w-[84%] items-center justify-center">
        <svg
          viewBox="0 0 36 36"
          className="h-full w-full"
          style={{ transform: `rotate(${rot}deg)` }}
          aria-hidden="true"
        >
          {/* Solid architectural frame on top, bottom, and blocked back */}
          <rect
            x="3"
            y="3"
            width="30"
            height="30"
            rx="3"
            fill="rgba(34, 211, 238, 0.08)"
          />
          <polyline
            points="33,3 3,3 3,33 33,33"
            fill="none"
            stroke="#475569"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Thinner dashed passable border on the exit side */}
          <line
            x1="33"
            y1="5"
            x2="33"
            y2="31"
            stroke="#22D3EE"
            strokeWidth="1.4"
            strokeDasharray="3 2.5"
            strokeOpacity="0.8"
          />
          {/* Inner optical gate plane + directional chevron */}
          <line
            x1="12"
            y1="7"
            x2="12"
            y2="29"
            stroke="#22D3EE"
            strokeWidth="1.5"
            strokeDasharray="2.5 2.5"
            strokeOpacity="0.55"
          />
          <polyline
            points="17,11 26,18 17,25"
            fill="none"
            stroke="#67E8F9"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (tile.kind === 'emitter') {
    const rot = dirRotationDeg(tile.emitDir);
    return (
      <div className="relative flex h-[84%] w-[84%] items-center justify-center">
        <svg
          viewBox="0 0 36 36"
          className="h-full w-full drop-shadow-[0_0_8px_rgba(251,191,36,0.55)]"
          style={{ transform: `rotate(${rot}deg)` }}
          aria-hidden="true"
        >
          <polygon
            points="8,10 22,10 30,18 22,26 8,26"
            fill="#1E293B"
            stroke="#F59E0B"
            strokeWidth="2.2"
          />
          <circle cx="17" cy="18" r="4.5" fill="#FEF3C7" />
          <line
            x1="23"
            y1="18"
            x2="32"
            y2="18"
            stroke="#FEF9C3"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  if (tile.kind === 'crystal') {
    const hex = targetColorToHex(tile.targetColor);
    const isLit = crystalState?.isLit ?? false;
    const hasWrongBeam =
      !isLit && (crystalState?.receivedMask ?? 0) !== 0;

    return (
      <div
        className={`relative flex h-[84%] w-[84%] items-center justify-center transition-transform duration-200 ${
          isLit ? 'animate-crystal-ignite scale-105' : ''
        }`}
        style={{
          filter: isLit ? `drop-shadow(0 0 9px ${hex})` : undefined,
        }}
      >
        <svg viewBox="0 0 36 36" className="h-full w-full" aria-hidden="true">
          {/* Outer soft halo ring when lit */}
          {isLit ? (
            <circle
              cx="18"
              cy="18"
              r="15.5"
              fill="none"
              stroke={hex}
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
          ) : null}

          {/* Translucent cut-gem outer pentagon so pass-through laser stays visible */}
          <polygon
            points="18,4 31,14 26,30 10,30 5,14"
            fill={hex}
            fillOpacity={isLit ? 0.34 : 0.08}
            stroke={hex}
            strokeWidth={isLit ? '2.2' : '1.9'}
            strokeLinejoin="round"
          />

          {/* Inner gem table facet */}
          <polygon
            points="18,10 25,15.5 22,25 14,25 11,15.5"
            fill={isLit ? '#FFFFFF' : hex}
            fillOpacity={isLit ? 0.24 : 0.14}
            stroke={hex}
            strokeOpacity={isLit ? 0.85 : 0.55}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />

          {/* Cut-gem radial facet lines */}
          <g
            stroke={isLit ? '#FFFFFF' : hex}
            strokeOpacity={isLit ? 0.72 : 0.45}
            strokeWidth="1"
          >
            <line x1="18" y1="4" x2="18" y2="10" />
            <line x1="31" y1="14" x2="25" y2="15.5" />
            <line x1="26" y1="30" x2="22" y2="25" />
            <line x1="10" y1="30" x2="14" y2="25" />
            <line x1="5" y1="14" x2="11" y2="15.5" />
          </g>

          {hasWrongBeam ? (
            <circle
              cx="18"
              cy="19"
              r="2.4"
              fill="#F87171"
              stroke="#0F172A"
              strokeWidth="1"
            />
          ) : null}
        </svg>
      </div>
    );
  }

  if (!placedTool) {
    return null;
  }

  if (placedTool.kind === 'mirror') {
    const rotDeg = placedTool.orientation === 'SLASH' ? -45 : 45;
    return (
      <svg
        viewBox="0 0 36 36"
        className="h-[82%] w-[82%] transition-transform duration-150 drop-shadow-[0_0_5px_rgba(226,232,240,0.4)]"
        style={{ transform: `rotate(${rotDeg}deg)` }}
        aria-hidden="true"
      >
        {/* Metallic optical mount bar */}
        <line
          x1="5"
          y1="19.5"
          x2="31"
          y2="19.5"
          stroke="#475569"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        {/* Reflective glass surface */}
        <line
          x1="5"
          y1="17.5"
          x2="31"
          y2="17.5"
          stroke="#F8FAFC"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (placedTool.kind === 'splitter') {
    // Show active T-junction exit chevrons when hit by a beam; keep idle chevrons very subtle.
    const hitNS = (incomingDirMask & 0b0101) !== 0; // N(0) or S(2) -> exits E/W
    const hitEW = (incomingDirMask & 0b1010) !== 0; // E(1) or W(3) -> exits N/S
    const isHit = hitNS || hitEW;

    return (
      <svg
        viewBox="0 0 36 36"
        className="h-[82%] w-[82%] drop-shadow-[0_0_6px_rgba(56,189,248,0.45)]"
        aria-hidden="true"
      >
        {/* Beveled glass optical splitter cube */}
        <rect
          x="8"
          y="8"
          width="20"
          height="20"
          rx="3"
          fill="rgba(14, 165, 233, 0.14)"
          stroke="#38BDF8"
          strokeWidth="1.8"
        />
        {/* Half-silvered 45° internal splitter plane */}
        <line
          x1="10"
          y1="26"
          x2="26"
          y2="10"
          stroke="#BAE6FD"
          strokeWidth="1.8"
          strokeDasharray="3 2"
        />
        {/* Only light up active perpendicular exits when hit; subtle 0.25 cue when idle */}
        {!isHit || hitNS ? (
          <g
            fill="none"
            stroke={hitNS ? '#F0F9FF' : '#7DD3FC'}
            strokeOpacity={hitNS ? 0.95 : 0.25}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="6,15 3,18 6,21" />
            <polyline points="30,15 33,18 30,21" />
          </g>
        ) : null}
        {!isHit || hitEW ? (
          <g
            fill="none"
            stroke={hitEW ? '#F0F9FF' : '#7DD3FC'}
            strokeOpacity={hitEW ? 0.95 : 0.25}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="15,6 18,3 21,6" />
            <polyline points="15,30 18,33 21,30" />
          </g>
        ) : null}
      </svg>
    );
  }

  const prismHex = targetColorToHex(placedTool.tint);
  return (
    <svg
      viewBox="0 0 36 36"
      className="h-[82%] w-[82%]"
      style={{ filter: `drop-shadow(0 0 7px ${prismHex})` }}
      aria-hidden="true"
    >
      <polygon
        points="18,5 31,29 5,29"
        fill={prismHex}
        fillOpacity="0.26"
        stroke={prismHex}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <polygon
        points="18,11 25,25 11,25"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="21" r="2.6" fill="#FFFFFF" fillOpacity="0.88" />
    </svg>
  );
};
