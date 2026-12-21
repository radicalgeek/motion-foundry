import {afterEach, describe, expect, it} from 'vitest';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createProject, renderVideo} from '@motion-foundry/core';

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(d => rm(d, {recursive: true, force: true}))); });

describe('native presenter cut boundaries', () => {
  it.each([1.075, 1.14166666666667])('retains every declared output frame through audio mux at duration %s', async duration => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'motion-presenter-final-frame-'));
    directories.push(directory);
    const source = path.join(directory, 'source.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=64x64:r=16:d=1.5',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.5', '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source]);
    const project = createProject({title: 'Fractional final frame regression', brand: 'neutral'});
    project.duration = duration;
    project.fps = 30;
    project.preset = 'course-hd';
    project.scenes = [{...project.scenes[0], duration, templateGraphics: false, layers: [], captions: []}];
    project.render = {graphics: false, chrome: false};
    project.tracks = [
      {id: 'presenter', type: 'presenter', asset: source, start: 0, duration,
        composite: {fit: 'fill', includeAudio: false}},
      {id: 'voice', type: 'narration', asset: source, start: 0, duration}
    ];
    const output = path.join(directory, 'output.mp4');
    await renderVideo(project, output, {baseDir: directory});
    const expected = Math.ceil(Number((duration * 30).toFixed(8)));
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=nb_frames', '-of', 'json', output], {encoding: 'utf8'}));
    expect(Number(probe.streams[0].nb_frames)).toBe(expected);
    const last = execFileSync('ffmpeg', ['-v', 'error', '-i', output,
      '-vf', `select=eq(n\\,${expected - 1}),scale=1:1`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
    expect(last.length).toBe(3);
    expect(last[2]).toBeGreaterThan(180);
  }, 60000);

  it.each([0, .325, .60833333333335])('retains the last native picture until the cut at offset %s', async start => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'motion-presenter-cut-'));
    directories.push(directory);
    const source = path.join(directory, 'source.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=64x64:r=16:d=0.5',
      '-f', 'lavfi', '-i', 'color=blue:s=64x64:r=16:d=0.625', '-filter_complex',
      '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source]);
    const project = createProject({title: 'Presenter cut regression', brand: 'neutral'});
    project.duration = 2;
    project.fps = 30;
    project.preset = 'course-hd';
    project.scenes = [{...project.scenes[0], duration: 2, templateGraphics: false, layers: [], captions: []}];
    project.render = {graphics: false, chrome: false};
    project.tracks = [{id: 'presenter', type: 'presenter', asset: source, start, duration: 1.125,
      composite: {fit: 'fill', includeAudio: false}}];
    const output = path.join(directory, 'output.mp4');
    await renderVideo(project, output, {baseDir: directory});
    const last = Math.ceil(Number(((start + 1.125) * 30).toFixed(8))) - 1;
    const rgb = (frame: number) => execFileSync('ffmpeg', ['-v', 'error', '-i', output,
      '-vf', `select=eq(n\\,${frame}),scale=1:1`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
    const before = rgb(last), after = rgb(last + 1);
    expect(before.length).toBe(3);
    expect(before[2]).toBeGreaterThan(180); // Last source picture is blue.
    expect(before[0]).toBeLessThan(60); // A white EOF flash fails here.
    expect(after[0]).toBeGreaterThan(150); // Presenter cannot bleed past its cut.
    expect(after[1]).toBeGreaterThan(150);
  }, 60000);
});
