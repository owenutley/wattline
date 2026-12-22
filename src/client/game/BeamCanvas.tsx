import { useEffect, useRef } from 'react';
import { maskToHex } from '../../shared/colors';
import { GRID_SIZE } from '../../shared/optics';
import type { BeamIntersection, BeamSegment } from '../../shared/raycast';

export type BeamCanvasProps = {
  segments: readonly BeamSegment[];
  intersections: readonly BeamIntersection[];
  solveWaveId: number;
  emitterCoord: { x: number; y: number } | null;
};

type MergedBeam = {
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

/** Merges collinear contiguous 1-tile segments into uninterrupted beam spans. */
function mergeSegments(segments: readonly BeamSegment[]): MergedBeam[] {
  const merged: MergedBeam[] = [];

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

/**
 * HiDPI Canvas overlay rendering continuous additive-blended ('lighter')
 * laser beams, soft border fade-outs, wall impact flares, pulsing color
 * intersections, and the power-on gold wavefront.
 */
export const BeamCanvas = ({
  segments,
  intersections,
  solveWaveId,
  emitterCoord,
}: BeamCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (solveWaveId > 0) {
      waveStartRef.current = performance.now();
    }
  }, [solveWaveId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const beams = mergeSegments(segments);
    let rafId = 0;
    let disposed = false;

    const drawFrame = (now: number) => {
      if (disposed) {
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const size = Math.max(1, Math.floor(Math.min(rect.width, rect.height)));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetPx = Math.floor(size * dpr);

      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cell = size / GRID_SIZE;

      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      // Pass 1: Continuous colored halos (with soft fade-out at board border)
      for (const beam of beams) {
        const hex = maskToHex(beam.colorMask);
        const x1 = (beam.x1 + 0.5) * cell;
        const y1 = (beam.y1 + 0.5) * cell;
        const x2 = (beam.x2 + 0.5) * cell;
        const y2 = (beam.y2 + 0.5) * cell;

        if (beam.endsAtBorder) {
          const grad = ctx.createLinearGradient(x1, y1, x2, y2);
          const len = Math.hypot(x2 - x1, y2 - y1);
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
        ctx.shadowBlur = Math.max(10, cell * 0.28);
        ctx.lineWidth = Math.max(5.5, cell * 0.22);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Pass 2: Smooth continuous white inner core (butt caps + batched non-border paths)
      ctx.lineCap = 'butt';
      ctx.shadowColor = '#FFFFFF';
      ctx.shadowBlur = 3;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = Math.max(1.8, cell * 0.055);
      ctx.strokeStyle = '#FFFFFF';
      ctx.beginPath();
      for (const beam of beams) {
        if (beam.endsAtBorder) {
          continue;
        }
        ctx.moveTo((beam.x1 + 0.5) * cell, (beam.y1 + 0.5) * cell);
        ctx.lineTo((beam.x2 + 0.5) * cell, (beam.y2 + 0.5) * cell);
      }
      ctx.stroke();

      // White core fade-out for border-exiting beams
      for (const beam of beams) {
        if (!beam.endsAtBorder) {
          continue;
        }
        const x1 = (beam.x1 + 0.5) * cell;
        const y1 = (beam.y1 + 0.5) * cell;
        const x2 = (beam.x2 + 0.5) * cell;
        const y2 = (beam.y2 + 0.5) * cell;
        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        const len = Math.hypot(x2 - x1, y2 - y1);
        const fadeStart = len > 1 ? Math.max(0.35, 1 - (cell * 0.48) / len) : 0.4;
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(fadeStart, '#FFFFFF');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Pass 3: Soft impact flares against walls & blocked one-way glass
      for (const beam of beams) {
        if (!beam.endsAtObstacle) {
          continue;
        }
        const ix = (beam.x2 + 0.5) * cell;
        const iy = (beam.y2 + 0.5) * cell;
        const hex = maskToHex(beam.colorMask);
        const r = cell * 0.22;
        const grad = ctx.createRadialGradient(ix, iy, 0.5, ix, iy, r);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.35, hex);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.globalAlpha = 0.72;
        ctx.shadowBlur = 0;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ix, iy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pass 4: Pulsing radial glow at color-mixing intersections
      if (intersections.length > 0) {
        const pulse = 0.5 + 0.5 * Math.sin((now / 1000) * Math.PI * 2.6);
        for (const inter of intersections) {
          const cx = (inter.x + 0.5) * cell;
          const cy = (inter.y + 0.5) * cell;
          const hex = maskToHex(inter.mixedMask);
          const radius = cell * (0.28 + 0.14 * pulse);

          const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.38, hex);
          grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

          ctx.globalAlpha = 0.6 + 0.3 * pulse;
          ctx.shadowBlur = 0;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Pass 5: Power-on gold wavefront expanding from Emitter on solve
      let waveActive = false;
      if (waveStartRef.current !== null && emitterCoord) {
        const elapsed = now - waveStartRef.current;
        if (elapsed < 720) {
          waveActive = true;
          const progress = elapsed / 720;
          const ex = (emitterCoord.x + 0.5) * cell;
          const ey = (emitterCoord.y + 0.5) * cell;
          const maxRadius = size * 1.45;
          const r = Math.max(4, progress * maxRadius);

          ctx.globalAlpha = (1 - progress) * 0.55;
          ctx.strokeStyle = '#FBBF24';
          ctx.shadowColor = '#F59E0B';
          ctx.shadowBlur = 16;
          ctx.lineWidth = Math.max(3, cell * 0.12);
          ctx.beginPath();
          ctx.arc(ex, ey, r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          waveStartRef.current = null;
        }
      }

      ctx.restore();

      if (intersections.length > 0 || waveActive) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(drawFrame);
    });
    observer.observe(canvas);
    rafId = requestAnimationFrame(drawFrame);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [segments, intersections, solveWaveId, emitterCoord]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};
