import type {KeyframeEasing, Layer, LayerKeyframe, Scene} from './types.js';

const easing = {
  linear: (t: number) => t,
  'ease-in': (t: number) => t ** 3,
  'ease-out': (t: number) => 1 - (1 - t) ** 3,
  'ease-in-out': (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2,
  hold: () => 0,
} satisfies Record<KeyframeEasing, (t: number) => number>;

export function sampleKeyframes(frames: LayerKeyframe[] | undefined, time: number, fallback: number): number {
  if (!frames?.length) return fallback;
  if (time <= frames[0].at) return frames[0].value;
  for (let i = 1; i < frames.length; i++) {
    const left = frames[i - 1], right = frames[i];
    if (time < right.at) {
      const progress = easing[left.easing ?? 'linear']((time - left.at) / (right.at - left.at));
      return left.value + (right.value - left.value) * progress;
    }
  }
  return frames[frames.length - 1].value;
}

export function layerTransform(layer: Layer, time: number, width: number, height: number, x: number, y: number) {
  const a = layer.animation;
  if (!a || !(a.x || a.y || a.rotation || a.scaleX || a.scaleY)) return '';
  const dx = sampleKeyframes(a.x, time, 0) * width;
  const dy = sampleKeyframes(a.y, time, 0) * height;
  const angle = sampleKeyframes(a.rotation, time, 0);
  const sx = sampleKeyframes(a.scaleX, time, 1);
  const sy = sampleKeyframes(a.scaleY, time, 1);
  return `translate(${dx} ${dy}) translate(${x} ${y}) rotate(${angle}) scale(${sx} ${sy}) translate(${-x} ${-y})`;
}

// Scene times in imported specs are in seconds. Snap only arithmetic noise at an exact frame.
export function firstFrameAt(time: number, fps: number) {
  const frame = time * fps;
  const nearest = Math.round(frame);
  return Math.abs(frame - nearest) < 1e-8 ? nearest : Math.ceil(frame);
}

export function sceneFrameRange(scenes: Scene[], fps: number, sceneId: string) {
  let start = 0;
  for (const scene of scenes) {
    const end = start + scene.duration;
    if (scene.id === sceneId) return {startFrame: firstFrameAt(start, fps), endFrame: firstFrameAt(end, fps)};
    start = end;
  }
  return undefined;
}
