import {describe, expect, it} from 'vitest';
import {createProject, renderFrameSvg, sceneFrameRange, validateProject} from '@motion-foundry/core';

function animationProject() {
  const project = createProject({title: 'Choreography', brand: 'neutral'});
  project.scenes[0].templateGraphics = false;
  project.scenes[0].layers = [
    {id: 'card', type: 'group', x: 0.5, y: 0.5, animation: {
      x: [{at: 0, value: 0, easing: 'ease-in'}, {at: 2, value: 0.1}],
      rotation: [{at: 0, value: 0}, {at: 2, value: 20}],
      scaleX: [{at: 0, value: 1}, {at: 2, value: 1.1}],
    }},
    {id: 'child', type: 'text', parentId: 'card', content: 'Checks ', animation: {
      value: [{at: 0, value: 0, easing: 'hold'}, {at: 2, value: 3}],
      opacity: [{at: 0, value: 0}, {at: 2, value: 1}],
    }},
  ];
  return project;
}

describe('authored layer animation', () => {
  it('shares a parent transform while sampling sibling channels on the scene clock', () => {
    const project = animationProject();
    const intro = {...project.scenes[0], id: 'intro', duration: 2, layers: []};
    project.scenes.unshift(intro);
    project.duration += intro.duration;
    expect(validateProject(project).filter(d => d.severity === 'error')).toEqual([]);
    expect(sceneFrameRange(project.scenes, project.fps, 'scene-1')).toEqual({startFrame: 60, endFrame: 240});
    const before = renderFrameSvg(project, 90);
    expect(before).toMatch(/translate\(24 0\).*rotate\(10\) scale\(1.05 1\)[^>]*><text[^>]*opacity="0.5">Checks 0<\/text><\/g>/);
    expect(renderFrameSvg(project, 120)).toContain('>Checks 3<');
  });

  it('renders editable ellipses and outlined shapes using brand tokens', () => {
    const project = animationProject();
    project.scenes[0].layers = [
      {id: 'ring', type: 'shape', x: 0.1, y: 0.2, width: 0.1, height: 0.2, color: 'accent', data: {geometry: 'ellipse', outline: true, strokeWidth: 6}},
      {id: 'square', type: 'shape', color: 'accent', data: {radius: 0}},
    ];
    const svg = renderFrameSvg(project, 0);
    expect(svg).toMatch(/<ellipse[^>]*fill="none"[^>]*stroke-width="6"/);
    expect(svg).toMatch(/<rect[^>]*rx="0"/);
  });

  it('draws a brand-coloured editable path at the requested animation progress', () => {
    const project = animationProject();
    project.scenes[0].layers = [{id: 'path', type: 'shape', x: 0, y: 0, width: 1, height: 1,
      color: 'accent', data: {geometry: 'polyline', points: [[0, 0], [0.5, 0.5], [1, 0]], strokeWidth: 6},
      animation: {value: [{at: 0, value: 0}, {at: 2, value: 1}]}}];
    const svg = renderFrameSvg(project, 30);
    expect(svg).toContain('points="0,0 960,540 1920,0"');
    expect(svg).toMatch(/stroke-dashoffset="[0-9.]+"/);
    expect(validateProject(project).filter(d => d.severity === 'error')).toEqual([]);
  });

  it('rejects cycles, unknown parents and malformed keyframe tracks', () => {
    const project = animationProject();
    const [group, child] = project.scenes[0].layers!;
    group.parentId = group.id;
    child.parentId = 'missing';
    child.animation!.opacity!.push({at: 1, value: 2});
    expect(validateProject(project).map(d => d.code)).toEqual(expect.arrayContaining([
      'LAYER_PARENT_CYCLE', 'LAYER_PARENT_INVALID', 'KEYFRAME_TIME_INVALID', 'KEYFRAME_VALUE_INVALID',
    ]));
  });
});
