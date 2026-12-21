import type {LayerAnimation, LayerKeyframe} from './types.js';

/** Sample a cubic Bézier into ordinary, portable Motion Foundry keyframes.
 * Coordinates are offsets as fractions of canvas width and height. */
export function cubicMotion(points: readonly [number, number][], start: number, end: number, steps = 16): Pick<LayerAnimation, 'x' | 'y'> {
  if (points.length !== 4 || !points.every(p => p.length === 2 && p.every(Number.isFinite)) || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || !Number.isInteger(steps) || steps < 2 || steps > 240) throw new Error('Invalid cubic motion parameters');
  const x: LayerKeyframe[] = [], y: LayerKeyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t, at = start + (end - start) * t;
    const sample = (axis: 0 | 1) => u ** 3 * points[0][axis] + 3 * u ** 2 * t * points[1][axis] + 3 * u * t ** 2 * points[2][axis] + t ** 3 * points[3][axis];
    x.push({at, value: sample(0), easing: 'linear'}); y.push({at, value: sample(1), easing: 'linear'});
  }
  return {x, y};
}

/** Generate a deterministic damped overshoot followed by an exact rest. */
export function springTrack(start: number, end: number, from: number, to: number, steps = 18): LayerKeyframe[] {
  if (![start, end, from, to].every(Number.isFinite) || start < 0 || end <= start || !Number.isInteger(steps) || steps < 2 || steps > 240) throw new Error('Invalid spring parameters');
  const frames: LayerKeyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const value = i === steps ? to : to + (from - to) * Math.exp(-6 * t) * Math.cos(9 * t);
    frames.push({at: start + (end - start) * t, value, easing: 'linear'});
  }
  return frames;
}
