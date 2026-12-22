import { maskToHex, targetColorToHex } from '../../shared/colors';
import {
  DIR_VECTORS,
  GRID_SIZE,
  dirToIndex,
  fromIndex,
  inBounds,
  toIndex,
  type BoardTile,
  type CardinalDir,
  type PlacedTool,
} from '../../shared/optics';
import { raycast, type BeamSegment } from '../../shared/raycast';

export type PreviewRenderOptions = {
  board?: readonly BoardTile[];
  bestSolution?: readonly PlacedTool[];
};

type MergedPreviewBeam = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dir: BeamSegment['dir'];
  colorMask: number;
  endsAtBorder: boolean;
  endsAtObstacle: boolean;
};

function isBorderExit(x: number, y: number): boolean {
  return x < -0.05 || x > GRID_SIZE - 0.95 || y < -0.05 || y > GRID_SIZE - 0.95;
}

function isObstacleStop(x: number, y: number): boolean {
  if (isBorderExit(x, y)) {
    return false;
  }
  return (
    Math.abs(x - Math.round(x)) > 0.05 ||
    Math.abs(y - Math.round(y)) > 0.05
  );
}

function mergeSegments(segments: readonly BeamSegment[]): MergedPreviewBeam[] {
  const merged: MergedPreviewBeam[] = [];
  for (const seg of segments) {
    const match = merged.find(
      (m) =>
        m.dir === seg.dir &&
        m.colorMask === seg.colorMask &&
        Math.abs(m.x2 - seg.x1) < 0.01 &&
        Math.abs(m.y2 - seg.y1) < 0.01
    );
    if (match) {
      match.x2 = seg.x2;
      match.y2 = seg.y2;
      match.endsAtBorder = isBorderExit(seg.x2, seg.y2);
      match.endsAtObstacle = isObstacleStop(seg.x2, seg.y2);
    } else {
      merged.push({
        x1: seg.x1,
        y1: seg.y1,
        x2: seg.x2,
        y2: seg.y2,
        dir: seg.dir,
        colorMask: seg.colorMask,
        endsAtBorder: isBorderExit(seg.x2, seg.y2),
        endsAtObstacle: isObstacleStop(seg.x2, seg.y2),
      });
    }
  }
  return merged;
}

function dirAngleRad(dir: CardinalDir): number {
  switch (dir) {
    case 'N':
      return -Math.PI / 2;
    case 'E':
      return 0;
    case 'S':
      return Math.PI / 2;
    case 'W':
      return Math.PI;
  }
}

function drawPentagonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
): void {
  // Matches TileIcon.tsx crystal pentagon vertices (scaled around center)
  const pts: readonly [number, number][] = [
    [0, -0.88],
    [0.82, -0.25],
    [0.5, 0.78],
    [-0.5, 0.78],
    [-0.82, -0.25],
  ];
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 1) {
    const pt = pts[i];
    if (!pt) continue;
    const px = cx + pt[0] * r;
    const py = cy + pt[1] * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Renders a crisp 7x7 architectural blueprint preview (or skeleton grid when
 * board is omitted) onto an HTML5 Canvas synced with the live game's
 * continuous beams, faceted translucent crystals, and architectural tiles.
 */
export function drawBlueprintPreview(
  canvas: HTMLCanvasElement,
  options?: PreviewRenderOptions
): void {
  const rect = canvas.getBoundingClientRect();
  const cssSize = Math.max(120, Math.floor(Math.min(rect.width, rect.height) || 240));
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  if (canvas.width !== cssSize * dpr || canvas.height !== cssSize * dpr) {
    canvas.width = cssSize * dpr;
    canvas.height = cssSize * dpr;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  // Blueprint deep slate-navy background
  ctx.fillStyle = '#0B1222';
  ctx.fillRect(0, 0, cssSize, cssSize);

  const cell = cssSize / GRID_SIZE;

  // Grid lines
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 1;
  for (let i = 0; i <= GRID_SIZE; i += 1) {
    const pos = Math.round(i * cell) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, cssSize);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(cssSize, pos);
    ctx.stroke();
  }

  const board = options?.board;
  if (!board || board.length !== GRID_SIZE * GRID_SIZE) {
    ctx.restore();
    return;
  }

  // Draw walls & one-way glass first
  for (let i = 0; i < board.length; i += 1) {
    const tile = board[i];
    if (!tile) {
      continue;
    }
    const { x, y } = fromIndex(i);
    const x0 = x * cell;
    const y0 = y * cell;

    if (tile.kind === 'wall') {
      const pad = cell * 0.08;
      ctx.fillStyle = '#162033';
      ctx.fillRect(x0 + pad, y0 + pad, cell - pad * 2, cell - pad * 2);
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.75)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + pad, y0 + pad, cell - pad * 2, cell - pad * 2);
    } else if (tile.kind === 'one_way_glass') {
      ctx.save();
      ctx.translate(x0 + cell / 2, y0 + cell / 2);
      ctx.rotate(dirAngleRad(tile.passDir));
      const half = cell * 0.36;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
      ctx.fillRect(-half, -half, half * 2, half * 2);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(half, -half);
      ctx.lineTo(-half, -half);
      ctx.lineTo(-half, half);
      ctx.lineTo(half, half);
      ctx.stroke();

      ctx.strokeStyle = '#67E8F9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-half * 0.1, -half * 0.45);
      ctx.lineTo(half * 0.45, 0);
      ctx.lineTo(-half * 0.1, half * 0.45);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Draw continuous merged beams when solved, or subtle emitter stub when unsolved
  const bestSolution = options?.bestSolution;
  const solvedSim =
    bestSolution && bestSolution.length > 0 ? raycast(board, bestSolution) : null;

  if (solvedSim && solvedSim.solved) {
    const beams = mergeSegments(solvedSim.segments);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (const beam of beams) {
      const hex = maskToHex(beam.colorMask);
      const sx1 = (beam.x1 + 0.5) * cell;
      const sy1 = (beam.y1 + 0.5) * cell;
      const sx2 = (beam.x2 + 0.5) * cell;
      const sy2 = (beam.y2 + 0.5) * cell;

      if (beam.endsAtBorder) {
        const grad = ctx.createLinearGradient(sx1, sy1, sx2, sy2);
        const len = Math.hypot(sx2 - sx1, sy2 - sy1);
        const fadeStart = len > 1 ? Math.max(0.35, 1 - (cell * 0.45) / len) : 0.4;
        grad.addColorStop(0, hex);
        grad.addColorStop(fadeStart, hex);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.strokeStyle = grad;
      } else {
        ctx.strokeStyle = hex;
      }

      ctx.globalAlpha = 0.36;
      ctx.shadowColor = hex;
      ctx.shadowBlur = Math.max(8, cell * 0.25);
      ctx.lineWidth = Math.max(4, cell * 0.22);
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
    }

    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#FFFFFF';
    ctx.shadowColor = '#FFFFFF';
    ctx.shadowBlur = 2;
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = Math.max(1.5, cell * 0.055);
    ctx.beginPath();
    for (const beam of beams) {
      if (beam.endsAtBorder) continue;
      ctx.moveTo((beam.x1 + 0.5) * cell, (beam.y1 + 0.5) * cell);
      ctx.lineTo((beam.x2 + 0.5) * cell, (beam.y2 + 0.5) * cell);
    }
    ctx.stroke();

    for (const beam of beams) {
      if (beam.endsAtBorder) {
        const sx1 = (beam.x1 + 0.5) * cell;
        const sy1 = (beam.y1 + 0.5) * cell;
        const sx2 = (beam.x2 + 0.5) * cell;
        const sy2 = (beam.y2 + 0.5) * cell;
        const grad = ctx.createLinearGradient(sx1, sy1, sx2, sy2);
        const len = Math.hypot(sx2 - sx1, sy2 - sy1);
        const fadeStart = len > 1 ? Math.max(0.35, 1 - (cell * 0.48) / len) : 0.4;
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(fadeStart, '#FFFFFF');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
      } else if (beam.endsAtObstacle) {
        const ix = (beam.x2 + 0.5) * cell;
        const iy = (beam.y2 + 0.5) * cell;
        const hex = maskToHex(beam.colorMask);
        const r = cell * 0.2;
        const grad = ctx.createRadialGradient(ix, iy, 0.5, ix, iy, r);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.35, hex);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.globalAlpha = 0.7;
        ctx.shadowBlur = 0;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ix, iy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else {
    for (let i = 0; i < board.length; i += 1) {
      const tile = board[i];
      if (!tile || tile.kind !== 'emitter') {
        continue;
      }
      const { x, y } = fromIndex(i);
      const vec = DIR_VECTORS[dirToIndex(tile.emitDir)];
      if (!vec) {
        continue;
      }
      const nx = x + vec.dx;
      const ny = y + vec.dy;
      const blocked =
        !inBounds(nx, ny) ||
        board[toIndex(nx, ny)]?.kind === 'wall';
      const reach = blocked ? 0.5 : 1.45;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#F8FAFC';
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = Math.max(2.5, cell * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo((x + 0.5) * cell, (y + 0.5) * cell);
      ctx.lineTo(
        (x + 0.5 + vec.dx * reach) * cell,
        (y + 0.5 + vec.dy * reach) * cell
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  // Draw placed optical tools when solved
  if (solvedSim?.solved && bestSolution) {
    for (const tool of bestSolution) {
      const cx = (tool.x + 0.5) * cell;
      const cy = (tool.y + 0.5) * cell;

      if (tool.kind === 'mirror') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tool.orientation === 'SLASH' ? -Math.PI / 4 : Math.PI / 4);
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = Math.max(1.8, cell * 0.08);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-cell * 0.32, 0);
        ctx.lineTo(cell * 0.32, 0);
        ctx.stroke();
        ctx.restore();
      } else if (tool.kind === 'splitter') {
        const half = cell * 0.24;
        ctx.save();
        ctx.fillStyle = 'rgba(14, 165, 233, 0.18)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(cx - half, cy - half, half * 2, half * 2);
        ctx.fillRect(cx - half, cy - half, half * 2, half * 2);
        ctx.strokeStyle = '#BAE6FD';
        ctx.beginPath();
        ctx.moveTo(cx - half * 0.7, cy + half * 0.7);
        ctx.lineTo(cx + half * 0.7, cy - half * 0.7);
        ctx.stroke();
        ctx.restore();
      } else {
        const hex = targetColorToHex(tool.tint);
        const r = cell * 0.3;
        ctx.save();
        ctx.fillStyle = hex;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r * 0.9, cy + r * 0.75);
        ctx.lineTo(cx - r * 0.9, cy + r * 0.75);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = hex;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Draw emitters and translucent faceted target crystals on top
  for (let i = 0; i < board.length; i += 1) {
    const tile = board[i];
    if (!tile) {
      continue;
    }
    const { x, y } = fromIndex(i);
    const cx = (x + 0.5) * cell;
    const cy = (y + 0.5) * cell;

    if (tile.kind === 'emitter') {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(dirAngleRad(tile.emitDir));
      const r = cell * 0.28;
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r, -r * 0.65);
      ctx.lineTo(r * 0.35, -r * 0.65);
      ctx.lineTo(r, 0);
      ctx.lineTo(r * 0.35, r * 0.65);
      ctx.lineTo(-r, r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.arc(-r * 0.1, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (tile.kind === 'crystal') {
      const hex = targetColorToHex(tile.targetColor);
      const isLit = solvedSim?.solved ?? false;
      const r = cell * 0.34;

      ctx.save();
      if (isLit) {
        ctx.strokeStyle = hex;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Translucent outer pentagon
      drawPentagonPath(ctx, cx, cy, r);
      ctx.globalAlpha = isLit ? 0.32 : 0.08;
      ctx.fillStyle = hex;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = hex;
      ctx.lineWidth = 1.6;
      if (isLit) {
        ctx.shadowColor = hex;
        ctx.shadowBlur = 8;
      }
      ctx.stroke();

      // Inner table facet & cut lines
      ctx.shadowBlur = 0;
      drawPentagonPath(ctx, cx, cy, r * 0.5);
      ctx.globalAlpha = isLit ? 0.22 : 0.12;
      ctx.fillStyle = isLit ? '#FFFFFF' : hex;
      ctx.fill();
      ctx.globalAlpha = isLit ? 0.8 : 0.45;
      ctx.strokeStyle = isLit ? '#FFFFFF' : hex;
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.restore();
    }
  }

  ctx.restore();
}
