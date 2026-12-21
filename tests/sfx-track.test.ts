import {describe,expect,it} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {createProject,renderVideo,validateProject} from '@motion-foundry/core';

describe('sound effect tracks',()=>{
 it('places a sound effect on the project clock and retains silent lead-in',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'motion-sfx-'));
  try{
   const source=path.join(dir,'tone.wav'), output=path.join(dir,'film.mp4');
   execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=0.25','-c:a','pcm_s16le',source]);
   const project=createProject({title:'Sound effect clock',brand:'neutral'});
   project.duration=1;project.fps=12;project.scenes=[{...project.scenes[0],duration:1,templateGraphics:false,layers:[]}];project.render={graphics:false,chrome:false};
   project.tracks=[{id:'cue',type:'sfx',asset:source,start:.5,duration:.25}];
   expect(validateProject(project).filter(d=>d.severity==='error')).toEqual([]);
   await renderVideo(project,output,{baseDir:dir});
   const raw=execFileSync('ffmpeg',['-v','error','-i',output,'-vn','-ac','1','-ar','48000','-f','f32le','-']);
   const samples=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
   const peak=(a:number,b:number)=>Math.max(...samples.slice(a*48000,b*48000).map(Math.abs));
   expect(peak(.1,.3)).toBeLessThan(.002);expect(peak(.55,.7)).toBeGreaterThan(.04);
  } finally {await rm(dir,{recursive:true,force:true})}
 },60000);
});
