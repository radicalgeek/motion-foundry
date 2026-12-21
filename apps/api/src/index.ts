import express from 'express';
import cors from 'cors';
import path from 'node:path';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {brands,components,createProject,cloneProject,getBrand,getPreset,migrateSocialV1,patchProject,presets,registerBrand,renderContactSheet,renderFrameSvg,renderStill,RENDER_ENGINE_VERSION,sceneFrameRange,templates,validateProject,type BrandPack} from '@motion-foundry/core';
import {Store} from './store.js';
import {RenderQueue} from './queue.js';

const workspace=process.env.INIT_CWD||process.cwd();const port=Number(process.env.PORT||4310),root=process.env.MOTION_HOME||path.resolve(workspace,'.motion-foundry');const store=new Store(root);await store.init();const queue=new RenderQueue(store);await queue.resume();const app=express();app.use(cors());app.use(express.json({limit:'25mb'}));
const asyncRoute=(fn:any)=>(req:any,res:any,next:any)=>Promise.resolve(fn(req,res,next)).catch(next);
app.get('/api/health',(_q,r)=>r.json({ok:true,service:'Motion Foundry',version:'1.0.0',engineVersion:RENDER_ENGINE_VERSION,renderer:'svg-ffmpeg'}));
app.get('/api/brands',(_q,r)=>r.json(brands));app.get('/api/brands/:id',(q,r)=>{const b=getBrand(q.params.id);b?r.json(b):r.status(404).json({error:'Brand not found'})});
app.post('/api/brands/init',asyncRoute(async(q:any,r:any)=>{const id=String(q.body.id||'').toLowerCase().replace(/[^a-z0-9-]/g,'');if(!id)return r.status(400).json({error:'id required'});const base=getBrand(q.body.base||'neutral')!;const pack:BrandPack={...structuredClone(base),...q.body,id,version:q.body.version||'1.0.0',name:q.body.name||id,products:q.body.products||[id]};await store.saveBrand(pack);r.status(201).json(pack)}));
app.get('/api/templates',(q,r)=>r.json(templates.filter(t=>!q.query.ratio||t.ratios.includes(String(q.query.ratio)))));app.get('/api/templates/:id',(q,r)=>{const t=templates.find(x=>x.id===q.params.id);t?r.json(t):r.status(404).json({error:'Template not found'})});app.get('/api/components',(_q,r)=>r.json(components));app.get('/api/components/:id',(q,r)=>{const c=components.find(x=>x.id===q.params.id);c?r.json(c):r.status(404).json({error:'Component not found'})});app.get('/api/presets',(_q,r)=>r.json(presets));
app.get('/api/projects',asyncRoute(async(_q:any,r:any)=>r.json(await store.listProjects())));app.post('/api/projects',asyncRoute(async(q:any,r:any)=>{const p=q.body.schemaVersion?q.body:createProject(q.body);const d=validateProject(p);if(d.some(x=>x.severity==='error'))return r.status(422).json({diagnostics:d});await store.saveProject(p);r.status(201).json(p)}));app.get('/api/projects/:id',asyncRoute(async(q:any,r:any)=>r.json(await store.getProject(q.params.id))));
app.patch('/api/projects/:id',asyncRoute(async(q:any,r:any)=>{const old=await store.getProject(q.params.id);const next=patchProject(old,q.body.patch??q.body,q.body.expectedVersion);const d=validateProject(next);await store.saveProject(next);r.json({project:next,diagnostics:d})}));
app.post('/api/projects/:id/clone',asyncRoute(async(q:any,r:any)=>{const p=cloneProject(await store.getProject(q.params.id),q.body);await store.saveProject(p);r.status(201).json(p)}));
app.post('/api/validate',(q,r)=>r.json({diagnostics:validateProject(q.body)}));app.get('/api/projects/:id/inspect',asyncRoute(async(q:any,r:any)=>{const p=await store.getProject(q.params.id);let start=0;const timeline=p.scenes.map(s=>{const x={id:s.id,start,end:start+s.duration,duration:s.duration,template:s.template};start+=s.duration;return x});r.json({projectId:p.id,diagnostics:validateProject(p),timeline,frames:Math.ceil(p.duration*p.fps),brand:getBrand(p.brand.id),preset:getPreset(p.preset)})}));
app.get('/api/projects/:id/frame.svg',asyncRoute(async(q:any,r:any)=>{const p=await store.getProject(q.params.id);const frame=q.query.frame?Number(q.query.frame):Math.floor(Number(q.query.time||0)*p.fps);r.type('image/svg+xml').send(renderFrameSvg(p,frame,{preset:String(q.query.preset||p.preset),showSafeArea:q.query.safe==='true'}))}));
app.get('/api/projects/:id/frame.png',asyncRoute(async(q:any,r:any)=>{const p=await store.getProject(q.params.id);const frame=q.query.frame?Number(q.query.frame):Math.floor(Number(q.query.time||0)*p.fps);const png=await sharp(Buffer.from(renderFrameSvg(p,frame,{preset:String(q.query.preset||p.preset),showSafeArea:q.query.safe==='true'}))).png().toBuffer();r.type('png').send(png)}));
app.post('/api/projects/:id/still',asyncRoute(async(q:any,r:any)=>{const p=await store.getProject(q.params.id),file=path.join(store.renders,`${p.id}-${q.body.time||0}.png`);await renderStill(p,file,Number(q.body.time||0),q.body.preset,q.body.safe);r.json({output:file,url:`/outputs/${path.basename(file)}`})}));
app.post('/api/projects/:id/contact-sheet',asyncRoute(async(q:any,r:any)=>{const p=await store.getProject(q.params.id),file=path.join(store.renders,`${p.id}-contact-sheet.jpg`);await renderContactSheet(p,file,{preset:q.body.preset,frames:q.body.frames});r.json({output:file,url:`/outputs/${path.basename(file)}`})}));
app.post('/api/projects/:id/render',asyncRoute(async(q:any,r:any)=>{const p=await store.getProject(q.params.id);const d=validateProject(p);if(d.some(x=>x.severity==='error'))return r.status(422).json({diagnostics:d});const preset=getPreset(q.body.preset || p.preset);if(!preset || preset.stillOnly)return r.status(422).json({error:'A video output preset is required'});r.status(202).json(await queue.enqueue(p,preset.id,q.body.idempotencyKey))}));app.get('/api/renders',asyncRoute(async(_q:any,r:any)=>r.json(await store.listJobs())));app.get('/api/renders/:id',asyncRoute(async(q:any,r:any)=>r.json(await store.getJob(q.params.id))));
app.post('/api/projects/:id/render-scene', asyncRoute(async (q: any, r: any) => {
  const project = await store.getProject(q.params.id);
  const range = sceneFrameRange(project.scenes, project.fps, q.body.sceneId);
  if (!range) return r.status(404).json({error: 'Scene not found'});
  const diagnostics = validateProject(project);
  if (diagnostics.some(d => d.severity === 'error')) return r.status(422).json({diagnostics});
  const {startFrame, endFrame} = range;
  const posterFrame = q.body.posterFrame ?? endFrame - 1;
  if (!Number.isInteger(posterFrame) || posterFrame < startFrame || posterFrame >= endFrame) {
    return r.status(422).json({error: 'Choose a poster frame within the scene on the project timeline'});
  }
  const preset = getPreset(q.body.preset || project.preset);
  if (!preset || preset.stillOnly) return r.status(422).json({error: 'A video output preset is required'});
  const clip = {sceneId: q.body.sceneId, range, posterFrame};
  r.status(202).json(await queue.enqueue(project, preset.id, q.body.idempotencyKey, clip));
}));
app.post('/api/projects/:id/variants',asyncRoute(async(q:any,r:any)=>{const p=await store.getProject(q.params.id);const out=[];for(const b of q.body.brands||[p.brand.id])for(const preset of q.body.presets||[p.preset]){if(b===p.brand.id&&preset===p.preset)continue;const v=cloneProject(p,{brand:b,preset,title:`${p.title} — ${b} / ${preset}`});await store.saveProject(v);out.push(v)}r.status(201).json(out)}));
app.post('/api/migrate/social-v1',asyncRoute(async(q:any,r:any)=>{const p=migrateSocialV1(q.body);await store.saveProject(p);r.status(201).json({project:p,diagnostics:validateProject(p)})}));
app.get('/api/assets',asyncRoute(async(q:any,r:any)=>{const files=await import('node:fs/promises').then(m=>m.readdir(store.assets));r.json(files.filter(f=>!q.query.q||f.toLowerCase().includes(String(q.query.q).toLowerCase())).map(name=>({id:name,name,url:`/assets/${name}`})))}));app.post('/api/assets/register',asyncRoute(async(q:any,r:any)=>{const id=path.basename(q.body.id||randomUUID());await writeFile(path.join(store.assets,id),Buffer.from(q.body.data,'base64'));r.status(201).json({id,url:`/assets/${id}`,provenance:q.body.provenance})}));
app.use('/outputs',express.static(store.renders));app.use('/assets',express.static(store.assets));const studio=path.resolve(workspace,'apps/studio/dist');app.use(express.static(studio));app.get('/{*splat}',(q,r,next)=>q.path.startsWith('/api')?next():r.sendFile(path.join(studio,'index.html')));
app.use((e:any,_q:any,r:any,_n:any)=>{const status=e?.code==='ENOENT'?404:e?.message?.startsWith('VERSION_CONFLICT')?409:500;r.status(status).json({error:e?.message||String(e)})});app.listen(port,()=>console.log(`Motion Foundry API listening on http://localhost:${port}`));
