import {mkdir,readFile,rm,writeFile,access,mkdtemp,copyFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import sharp from 'sharp';
import {firstFrameAt} from './animation.js';
import {renderFrameSvg} from './render-svg.js';
import {getBrand,getPreset} from './catalogue.js';
import {hashObject} from './project.js';
import type {FrameRange, MediaTrack, MotionProject, RenderManifest, VideoComposite} from './types.js';

export const RENDER_ENGINE_VERSION = '1.3.4';
export type Progress=(progress:number,stage:string)=>void;
const run=(cmd:string,args:string[])=>new Promise<void>((resolve,reject)=>{const cp=spawn(cmd,args,{stdio:['ignore','ignore','pipe']});let err='';cp.stderr.on('data',d=>err+=d);cp.on('error',reject);cp.on('close',code=>code===0?resolve():reject(new Error(`${cmd} exited ${code}: ${err.slice(-1200)}`)))});
const exists=async(p:string)=>{try{await access(p);return true}catch{return false}};
export async function renderStill(project:MotionProject,output:string,time=0,presetId?:string,showSafeArea=false){const frame=Math.max(0,Math.min(Math.floor(time*project.fps),Math.ceil(project.duration*project.fps)-1));const svg=renderFrameSvg(project,frame,{preset:presetId,showSafeArea});await mkdir(path.dirname(output),{recursive:true});await sharp(Buffer.from(svg)).png().toFile(output);return output}
export async function renderContactSheet(project:MotionProject,output:string,opts?:{preset?:string;columns?:number;frames?:number}){const count=opts?.frames||Math.min(12,Math.max(4,project.scenes.length*2));const cols=opts?.columns||4,thumbW=400;const preset=getPreset(opts?.preset||project.preset)!;const thumbH=Math.round(thumbW*preset.height/preset.width);const tiles=[];for(let i=0;i<count;i++){const t=count===1?0:(project.duration-.001)*i/(count-1);const svg=renderFrameSvg(project,Math.floor(t*project.fps),{preset:opts?.preset});const png=await sharp(Buffer.from(svg)).resize(thumbW,thumbH,{fit:'fill'}).png().toBuffer();tiles.push({input:png,left:(i%cols)*thumbW,top:Math.floor(i/cols)*thumbH})}const rows=Math.ceil(count/cols);await mkdir(path.dirname(output),{recursive:true});await sharp({create:{width:cols*thumbW,height:rows*thumbH,channels:3,background:'#111111'}}).composite(tiles).jpeg({quality:90}).toFile(output);return output}
function collectAssetProvenance(project:MotionProject){const out:RenderManifest['assetProvenance']={};for(const scene of project.scenes)for(const layer of scene.layers||[])if(layer.asset&&layer.provenance)out[layer.asset]=layer.provenance;for(const track of project.tracks||[]){if(track.asset&&track.provenance)out[track.asset]=track.provenance;const mask=track.composite?.mask;if(mask?.asset&&mask.provenance)out[mask.asset]=mask.provenance}return out}
export function createManifest(project:MotionProject,presetId?:string):RenderManifest{const preset=getPreset(presetId||project.preset)!;return {projectId:project.id,projectVersion:project.version,specHash:hashObject(project),brand:project.brand.id,brandVersion:getBrand(project.brand.id)?.version||project.brand.version,engineVersion:RENDER_ENGINE_VERSION,preset,fps:project.fps,duration:project.duration,frames:firstFrameAt(project.duration, project.fps),assetHashes:{},assetProvenance:collectAssetProvenance(project),createdAt:new Date().toISOString(),renderer:'motion-foundry-svg-ffmpeg'} }
async function hashProjectAssets(project:MotionProject,baseDir:string){const names=new Set<string>();for(const scene of project.scenes){if(scene.content.image)names.add(scene.content.image);if(scene.narration?.asset)names.add(scene.narration.asset);for(const layer of scene.layers||[])if(layer.asset)names.add(layer.asset)}for(const track of project.tracks||[]){if(track.asset)names.add(track.asset);if(track.composite?.mask?.asset)names.add(track.composite.mask.asset)}const out:Record<string,string>={};for(const name of names){const file=path.resolve(baseDir,name);if(await exists(file))out[name]=createHash('sha256').update(await readFile(file)).digest('hex')}return out}

type ResolvedVisual={track:MediaTrack;asset:string;maskAsset?:string;input:number;maskInput?:number};
const visualTypes=new Set(['video','presenter','demo']);
const ffColour=(colour:string)=>colour.startsWith('#')?`0x${colour.slice(1)}`:colour;
function scaledVideo(label:string,out:string,c:VideoComposite,width:number,height:number){
  const w=Math.round(c.width||width),h=Math.round(c.height||height),fit=c.fit||'contain';
  let chain=c.crop?`crop=${c.crop.width}:${c.crop.height}:${c.crop.x}:${c.crop.y},`:'';
  if(fit==='cover')chain+=`scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},`;
  else if(fit==='fill')chain+=`scale=${w}:${h},`;
  else chain+=`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black@0,`;
  return `${label}${chain}setsar=1,format=rgba[${out}]`;
}
function buildVisualFilters(tracks:ResolvedVisual[],width:number,height:number,duration:number,fps:number){
  let filters='',base='[0:v]';
  tracks.forEach((v,i)=>{
    const c=v.track.composite||{},clipDuration=v.track.duration||duration-v.track.start,trimStart=c.trimStart||0;
    filters+=`[${v.input}:v]trim=start=${trimStart}:duration=${clipDuration},setpts=PTS-STARTPTS[src${i}];`;
    filters+=scaledVideo(`[src${i}]`,`scaled${i}`,c,width,height)+';';
    let foreground=`[scaled${i}]`;
    if(c.key){const name=c.key.type==='chroma'?'chromakey':'colorkey';filters+=`${foreground}${name}=${ffColour(c.key.colour)}:${c.key.similarity??.1}:${c.key.blend??.05},format=rgba[keyed${i}];`;foreground=`[keyed${i}]`;if((c.key.despill??0)>0){filters+=`${foreground}despill=type=${c.key.screen||'green'}:mix=${c.key.despill}:expand=${c.key.despillExpand??0},format=rgba[despilled${i}];`;foreground=`[despilled${i}]`}}
    if(c.mask&&v.maskInput!==undefined){const maskChannel=c.mask.mode==='alpha'?',alphaextract':',format=gray',feather=(c.mask.feather??0)>0?`,gblur=sigma=${c.mask.feather}`:'';filters+=`[${v.maskInput}:v]trim=duration=${clipDuration},setpts=PTS-STARTPTS,scale=${Math.round(c.width||width)}:${Math.round(c.height||height)}${maskChannel}${feather}${c.mask.invert?',negate':''}[mask${i}];${foreground}[mask${i}]alphamerge[masked${i}];`;foreground=`[masked${i}]`}
    const mode=c.blendMode||'normal',opacity=c.opacity??1,start=v.track.start,end=start+clipDuration;
    filters+=`${foreground}setpts=PTS+${start}/TB[timed${i}];`;
    if(mode==='normal'){
      let timed=`[timed${i}]`;
      if(opacity<1){filters+=`${timed}colorchannelmixer=aa=${opacity}[opacity${i}];`;timed=`[opacity${i}]`}
      // A native presenter frame remains visible until the next frame boundary.
      // EOF can arrive before that interval ends when source and output rates differ.
      // Use the same integer frame window as scene graphics, including arithmetic-noise snapping.
      // This prevents a fractional-second rounding error from leaking into the next scene.
      const presenter=v.track.type==='presenter';
      const eof=presenter?'repeat:repeatlast=1':'pass:repeatlast=0';
      const window=presenter?`gte(n,${firstFrameAt(start,fps)})*lt(n,${firstFrameAt(end,fps)})`:`between(t,${start},${end})`;
      filters+=`${base}${timed}overlay=x=${c.x??0}:y=${c.y??0}:eof_action=${eof}:format=yuv420:enable='${window}'[base${i}];`;
    }else{
      filters+=`${base}[timed${i}]blend=all_mode=${mode}:all_opacity=${opacity}:enable='between(t,${start},${end})'[base${i}];`;
    }
    base=`[base${i}]`;
  });
  return {filters,base};
}

interface VideoRenderOptions {
  preset?: string;
  progress?: Progress;
  keepFrames?: boolean;
  baseDir?: string;
  range?: FrameRange;
}

export async function renderVideo(project: MotionProject, output: string, opts: VideoRenderOptions = {}) {
  const preset = getPreset(opts.preset || project.preset);
  if (!preset || preset.stillOnly) throw new Error('A video output preset is required');
  const total = firstFrameAt(project.duration, project.fps);
  const {startFrame, endFrame} = opts.range || {startFrame: 0, endFrame: total};
  if (!Number.isInteger(startFrame) || !Number.isInteger(endFrame) || startFrame < 0 || endFrame > total || startFrame >= endFrame) {
    throw new Error('Render range must contain whole frames within the project');
  }
  const baseDir = opts.baseDir || process.cwd();
  const frameCount = endFrame - startFrame;
  const startTime = startFrame / project.fps;
  // Export the complete declared frame interval. A decimal project end may
  // lie within the last frame; FFmpeg otherwise rounds that picture away.
  const duration = frameCount / project.fps;
  const candidates = (project.tracks || []).filter(t => visualTypes.has(t.type) && t.asset)
    .map((track, index) => ({track, index}))
    .sort((a, b) => (a.track.composite?.zIndex ?? a.index) - (b.track.composite?.zIndex ?? b.index));
  const visualTracks: ResolvedVisual[] = [];
  let nextInput = 1;
  for (const {track} of candidates) {
    const asset = path.resolve(baseDir, track.asset!);
    if (!await exists(asset)) continue;
    const resolved: ResolvedVisual = {track, asset, input: nextInput++};
    if (track.composite?.mask) {
      const maskAsset = path.resolve(baseDir, track.composite.mask.asset);
      if (await exists(maskAsset)) {
        resolved.maskAsset = maskAsset;
        resolved.maskInput = nextInput++;
      }
    }
    visualTracks.push(resolved);
  }

  const temp = await mkdtemp(path.join(os.tmpdir(), 'motion-foundry-'));
  try {
    await mkdir(path.dirname(output), {recursive: true});
    opts.progress?.(0, 'frames');
    const framesPath = path.join(temp, 'frame-%06d.png');
    // Composite on the original clock so footage, masks and captions agree with a full export.
    const graphicsCount = frameCount;
    const batch = 6;
    for (let offset = 0; offset < graphicsCount; offset += batch) {
      const length = Math.min(batch, graphicsCount - offset);
      await Promise.all(Array.from({length}, async (_, index) => {
        const frame = offset + index;
        const file = path.join(temp, `frame-${String(frame).padStart(6, '0')}.png`);
        const buffer = project.render?.graphics === false
          ? sharp({create: {width: preset.width, height: preset.height, channels: 4, background: {r: 0, g: 0, b: 0, alpha: 0}}})
          : sharp(Buffer.from(renderFrameSvg(project, startFrame + frame, {preset: preset.id, transparent: visualTracks.length > 0})));
        await buffer.png().toFile(file);
      }));
      opts.progress?.((offset + length) / graphicsCount * 0.82, 'frames');
    }

    const raw = path.join(temp, preset.alpha ? 'video.webm' : 'video.mp4');
    opts.progress?.(0.84, visualTracks.length ? 'compositing' : 'encoding');
    if (visualTracks.length) {
      const args = ['-y', '-f', 'lavfi', '-i', `color=c=${getBrand(project.brand.id)?.colours.canvas || '#000000'}:s=${preset.width}x${preset.height}:r=${project.fps}:d=${endFrame / project.fps}`];
      for (const visual of visualTracks) {
        if (visual.track.composite?.loop) args.push('-stream_loop', '-1');
        args.push('-i', visual.asset);
        if (visual.maskAsset) {
          if (visual.track.composite?.loop) args.push('-stream_loop', '-1');
          args.push('-i', visual.maskAsset);
        }
      }
      args.push('-framerate', String(project.fps), '-i', framesPath);
      const built = buildVisualFilters(visualTracks, preset.width, preset.height, project.duration, project.fps);
      const trim = opts.range ? `,trim=start_frame=${startFrame}:end_frame=${endFrame},setpts=PTS-STARTPTS` : '';
      const graphicsOffset = startFrame ? `,settb=expr=1/${project.fps},setpts=PTS+${startFrame}` : '';
      const filters = `${built.filters}[${nextInput}:v]format=rgba${graphicsOffset}[g];${built.base}[g]overlay=0:0:format=yuv420${trim}[vout]`;
      args.push('-filter_complex', filters, '-map', '[vout]', '-t', String(duration), '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', raw);
      await run('ffmpeg', args);
    } else if (preset.alpha) {
      await run('ffmpeg', ['-y', '-framerate', String(project.fps), '-i', framesPath, '-c:v', 'libvpx-vp9', '-lossless', '1', '-pix_fmt', 'yuva420p', raw]);
    } else {
      const crf = Math.round(30 - (project.render?.quality || 80) * 0.18);
      await run('ffmpeg', ['-y', '-framerate', String(project.fps), '-i', framesPath, '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', raw]);
    }

    const available = [] as Array<{asset: string; volume: number; start: number; duration: number; trimStart: number}>;
    for (const track of project.tracks || []) {
      const hasAudio = track.type === 'narration' || track.type === 'music' || track.type === 'sfx' || (visualTypes.has(track.type) && track.composite?.includeAudio);
      if (!hasAudio || !track.asset) continue;
      const asset = path.resolve(baseDir, track.asset);
      if (await exists(asset)) available.push({asset, volume: track.volume ?? 1, start: track.start, duration: track.duration || project.duration - track.start, trimStart: track.composite?.trimStart || 0});
    }
    if (available.length && !preset.alpha) {
      opts.progress?.(0.94, 'audio');
      const args = ['-y', '-i', raw];
      for (const audio of available) args.push('-i', audio.asset);
      const inputs = available.map((a, i) => `[${i + 1}:a]atrim=start=${a.trimStart}:duration=${a.duration},asetpts=PTS-STARTPTS,volume=${a.volume},adelay=${Math.round(a.start * 1000)}:all=1[a${i}]`).join(';');
      const mix = available.map((_, i) => `[a${i}]`).join('');
      const trim = `apad,atrim=start=${startTime}:duration=${duration}`;
      const filters = `${inputs};${mix}amix=inputs=${available.length}:duration=longest:normalize=0,${trim},asetpts=PTS-STARTPTS[aout]`;
      await run('ffmpeg', [...args, '-filter_complex', filters, '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', String(duration), '-movflags', '+faststart', output]);
    } else {
      await copyFile(raw, output);
    }

    const manifest = createManifest(project, preset.id);
    Object.assign(manifest, {duration, frames: frameCount});
    if (opts.range) Object.assign(manifest, {sourceRange: opts.range});
    manifest.assetHashes = await hashProjectAssets(project, baseDir);
    await writeFile(output + '.manifest.json', JSON.stringify(manifest, null, 2));
    if (project.scenes.some(s => s.captions?.length) || project.tracks?.some(t => t.type === 'captions')) {
      await writeCaptions(project, output.replace(/\.(mp4|webm)$/i, '.srt'), opts.range ? {start: startTime, end: startTime + duration} : undefined);
    }
    opts.progress?.(1, 'complete');
    return {output, manifest};
  } finally {
    if (!opts.keepFrames) await rm(temp, {recursive: true, force: true});
  }
}

export async function renderClipPoster(video: string, output: string, frame: number) {
  await run('ffmpeg', ['-y', '-i', video, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', '-update', '1', output]);
  await access(output);
}

export async function writeCaptions(project:MotionProject,output:string,range?: {start: number; end: number}){let sceneStart=0,index=1;const cues:Array<{n:number,start:number,end:number,text:string}>=[];for(const s of project.scenes){for(const c of s.captions||[])cues.push({n:index++,start:sceneStart+c.start,end:sceneStart+c.end,text:c.text});sceneStart+=s.duration}for(const t of project.tracks||[])if(t.type==='captions')for(const c of t.cues||[])cues.push({n:index++,start:t.start+c.start,end:t.start+c.end,text:c.text});const fmt=(v:number)=>{const ms=Math.round(v*1000),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000),x=ms%1000;return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(x).padStart(3,'0')}`};await writeFile(output,cues.filter(c=>!range||(c.start<range.end&&c.end>range.start)).sort((a,b)=>a.start-b.start).map((c,i)=>`${range?i+1:c.n}\n${fmt(range?Math.max(c.start,range.start)-range.start:c.start)} --> ${fmt(range?Math.min(c.end,range.end)-range.start:c.end)}\n${c.text}\n`).join('\n'));return output}
