#!/usr/bin/env node
import {Command} from 'commander';import {readFile} from 'node:fs/promises';
const program=new Command().name('motion').description('Agent-first client for Motion Foundry').version('1.0.0').option('--api <url>','Motion Foundry API',process.env.MOTION_API||'http://localhost:4310/api');
const call=async(path:string,method='GET',body?:unknown)=>{const base=program.opts().api;const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw new Error(JSON.stringify(data,null,2));return data};const out=(v:unknown)=>console.log(JSON.stringify(v,null,2));
program.command('brands').description('List available versioned brand packs').action(async()=>out(await call('/brands')));program.command('templates').option('--ratio <id>').description('List compatible templates').action(async o=>out(await call('/templates'+(o.ratio?`?ratio=${o.ratio}`:''))));program.command('components').description('List components and motion capabilities').action(async()=>out(await call('/components')));
program.command('create').argument('<title>').requiredOption('--brand <id>').option('--preset <id>','Output preset','course-hd').option('--template <id>','Initial template','foundation.title').action(async(title,o)=>out(await call('/projects','POST',{title,brand:o.brand,preset:o.preset,template:o.template})));
program.command('get').argument('<project>').action(async id=>out(await call(`/projects/${id}`)));program.command('validate').argument('<project-or-file>').action(async v=>{try{out(await call(`/projects/${v}/inspect`))}catch{out(await call('/validate','POST',JSON.parse(await readFile(v,'utf8'))))}});program.command('inspect').argument('<project>').action(async id=>out(await call(`/projects/${id}/inspect`)));
program.command('still').argument('<project>').option('--time <seconds>','Frame time','0').option('--preset <id>').option('--safe').action(async(id,o)=>out(await call(`/projects/${id}/still`,'POST',{time:Number(o.time),preset:o.preset,safe:o.safe})));
program.command('contact-sheet').argument('<project>').option('--preset <id>').option('--frames <count>','Sample count','12').action(async(id,o)=>out(await call(`/projects/${id}/contact-sheet`,'POST',{preset:o.preset,frames:Number(o.frames)})));
async function reportRender(job: {id: string; status: string; stage: string; progress: number}, wait: boolean) {
  if (wait) {
    while (['queued', 'running'].includes(job.status)) {
      process.stderr.write(`\r${job.stage} ${Math.round(job.progress * 100)}%`);
      await new Promise(resolve => setTimeout(resolve, 1000));
      job = await call(`/renders/${job.id}`);
    }
    process.stderr.write('\n');
    if (job.status !== 'complete') process.exitCode = 1;
  }
  out(job);
}
program.command('render').argument('<project>').option('--preset <id>').option('--key <idempotencyKey>').option('--wait')
  .action(async (id, o) => reportRender(await call(`/projects/${id}/render`, 'POST', {preset: o.preset, idempotencyKey: o.key}), o.wait));
program.command('render-scene').argument('<project>').requiredOption('--scene <id>').option('--preset <id>').option('--key <idempotencyKey>')
  .option('--poster-frame <frame>', 'Poster frame on the project timeline (defaults to the last scene frame)', Number)
  .option('--wait').description('Export one scene with a PNG poster')
  .action(async (id, o) => reportRender(await call(`/projects/${id}/render-scene`, 'POST', {
    sceneId: o.scene, preset: o.preset, idempotencyKey: o.key, posterFrame: o.posterFrame,
  }), o.wait));
program.command('variants').argument('<project>').requiredOption('--brands <ids>').requiredOption('--presets <ids>').action(async(id,o)=>out(await call(`/projects/${id}/variants`,'POST',{brands:o.brands.split(','),presets:o.presets.split(',')})));
program.command('migrate').argument('<legacy-json>').description('Import social renderer v1 JSON').action(async file=>out(await call('/migrate/social-v1','POST',JSON.parse(await readFile(file,'utf8')))));
const brand=program.command('brand');brand.command('init').argument('<slug>').option('--name <name>').option('--base <brand>','Pack to derive from','neutral').action(async(id,o)=>out(await call('/brands/init','POST',{id,name:o.name||id,base:o.base})));
program.command('preview').argument('<project>').action(id=>console.log(`${program.opts().api.replace(/\/api$/,'')}/?project=${encodeURIComponent(id)}`));
program.parseAsync().catch(e=>{console.error(e.message);process.exitCode=1});
