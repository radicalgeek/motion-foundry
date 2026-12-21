import {describe, expect, it} from 'vitest';
import {cubicMotion, springTrack} from '@motion-foundry/core';

describe('authored choreography', () => {
  it('samples cubic paths into matching, stable keyframes with exact endpoints', () => {
    const path = cubicMotion([[0,0],[.2,0],[.8,1],[1,1]], 1, 3, 4);
    expect(path.x?.map(f => f.at)).toEqual([1,1.5,2,2.5,3]);
    expect(path.x?.[0].value).toBe(0);
    expect(path.x?.at(-1)?.value).toBe(1);
    expect(path.y?.[2].value).toBe(.5);
    expect(cubicMotion([[0,0],[.2,0],[.8,1],[1,1]], 1, 3, 4)).toEqual(path);
  });
  it('settles exactly and rejects invalid ranges', () => {
    expect(springTrack(0, 1, .5, 1).at(-1)?.value).toBe(1);
    expect(() => springTrack(1, 1, 0, 1)).toThrow();
    expect(() => cubicMotion([[0,0]], 0, 1)).toThrow();
  });
});
