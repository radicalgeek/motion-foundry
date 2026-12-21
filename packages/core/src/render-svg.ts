import {createHash} from 'node:crypto';
import {brands,getBrand,getPreset,getTemplate} from './catalogue.js';
import {firstFrameAt, layerTransform, sampleKeyframes} from './animation.js';
import type {BrandPack, Layer, MotionProject, Scene} from './types.js';

const esc=(v:string='')=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ease=(v:number)=>1-Math.pow(1-clamp(v),3);
const alpha=(p:number,start:number,d=.12)=>ease((p-start)/d);
const split=(text:string,max:number)=>{const words=text.split(/\s+/);const lines:string[]=[];let line='';for(const w of words){if((line+' '+w).trim().length>max&&line){lines.push(line);line=w}else line=(line+' '+w).trim()}if(line)lines.push(line);return lines};
const seed=(s:string)=>parseInt(createHash('sha1').update(s).digest('hex').slice(0,8),16);
const prng=(n:number)=>{let x=n;return()=>((x=Math.imul(1664525,x)+1013904223>>>0)/4294967296)};

export function sceneAt(project: MotionProject, time: number, frame?: number) {
  let start = 0;
  for (const [index, scene] of project.scenes.entries()) {
    const end = start + scene.duration;
    const beforeEnd = frame === undefined ? time < end : frame < firstFrameAt(end, project.fps);
    if (beforeEnd || index === project.scenes.length - 1) {
      const local = clamp(time - start, 0, scene.duration);
      return {scene, index, start, local, progress: local / scene.duration};
    }
    start = end;
  }
  throw new Error('No scene');
}
const tspan=(lines:string[],x:number,y:number,size:number,lineHeight:number,anchor='start',weight=700,fill='currentColor')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-size="${size}" font-weight="${weight}">${lines.map((l,i)=>`<tspan x="${x}" dy="${i?lineHeight:0}">${esc(l)}</tspan>`).join('')}</text>`;

function background(project:MotionProject,brand:BrandPack,w:number,h:number,time:number,transparent:boolean,chrome:boolean){
  const rand=prng(seed(project.id+brand.id)); const nodes=Array.from({length:18},(_,i)=>({x:rand()*w,y:rand()*h,r:2+rand()*5,i}));
  const drift=time*brand.motion.drift*40;
  return `${transparent?'':`<rect width="${w}" height="${h}" fill="${brand.colours.canvas}"/>`}${chrome?`<g opacity=".24" transform="translate(${Math.sin(drift)*9} ${Math.cos(drift*.7)*7})">${nodes.slice(1).map((n,i)=>{const p=nodes[i];return `<line x1="${p.x}" y1="${p.y}" x2="${n.x}" y2="${n.y}" stroke="${brand.colours.line}" stroke-width="1"/>`}).join('')}${nodes.map(n=>`<circle cx="${n.x}" cy="${n.y}" r="${n.r}" fill="${n.i%4===0?brand.colours.accent:brand.colours.line}"/>`).join('')}</g>`:''}`;
}

function titleScene(scene:Scene,brand:BrandPack,w:number,h:number,p:number){const portrait=h>w;const max=portrait?20:32;const lines=split(scene.content.title,max);const x=portrait?w*.1:w*.09,y=portrait?h*.3:h*.32;const op=alpha(p,.03,.15),dy=(1-op)*45;return `<g opacity="${op}" transform="translate(0 ${dy})"><text x="${x}" y="${y-80}" fill="${brand.colours.accent}" font-size="${portrait?24:28}" font-weight="800" letter-spacing="4">${esc((scene.content.eyebrow||brand.name).toUpperCase())}</text>${tspan(lines,x,y,portrait?76:96,portrait?84:106,'start',820,brand.colours.text)}${scene.content.body?tspan(split(scene.content.body,portrait?38:70),x,y+lines.length*(portrait?84:106)+54,portrait?31:34,portrait?43:48,'start',430,brand.colours.muted):''}</g><circle cx="${w*.84}" cy="${h*.23}" r="${Math.min(w,h)*(.055+.012*Math.sin(p*9))}" fill="none" stroke="${brand.colours.accent}" stroke-width="4" opacity=".7"/><circle cx="${w*.84}" cy="${h*.23}" r="${Math.min(w,h)*.02}" fill="${brand.colours.accentAlt}"/>`;}

function processScene(scene:Scene,brand:BrandPack,w:number,h:number,p:number){const items=scene.content.items||scene.content.nodes?.map(n=>n.label)||[];const portrait=h>w;const pad=portrait?w*.08:w*.075;const titleY=portrait?h*.11:h*.15;const title=tspan(split(scene.content.title,portrait?25:48),pad,titleY,portrait?54:64,portrait?60:70,'start',820,brand.colours.text);let body='';
  if(portrait){const top=h*.27;const gap=(h*.61)/Math.max(items.length,1);items.forEach((item,i)=>{const arrive=alpha(p,.10+i*.105,.09);const y=top+i*gap;const active=clamp((p-(.10+i*.105))/.14);if(i<items.length-1)body+=`<line x1="${pad+30}" y1="${y+54}" x2="${pad+30}" y2="${y+gap-10}" stroke="${brand.colours.line}" stroke-width="5" stroke-dasharray="${gap}" stroke-dashoffset="${gap*(1-active)}"/>`;body+=`<g opacity="${arrive}" transform="translate(${(1-arrive)*38} 0)"><circle cx="${pad+30}" cy="${y}" r="28" fill="${i===items.length-1?brand.colours.accent:brand.colours.surfaceAlt}" stroke="${brand.colours.accentAlt}" stroke-width="3"/><text x="${pad+30}" y="${y+9}" text-anchor="middle" fill="${brand.colours.text}" font-size="22" font-weight="800">${i+1}</text><rect x="${pad+80}" y="${y-36}" width="${w-pad*2-80}" height="72" rx="20" fill="${brand.colours.surface}" stroke="${brand.colours.line}"/><text x="${pad+108}" y="${y+9}" fill="${brand.colours.text}" font-size="27" font-weight="700">${esc(item)}</text></g>`})}
  else {const top=h*.38;const gap=(w-pad*2)/(Math.max(items.length-1,1));items.forEach((item,i)=>{const arrive=alpha(p,.08+i*.11,.1);const x=pad+i*gap;if(i<items.length-1){const draw=clamp((p-(.10+i*.11))/.12);body+=`<line x1="${x+52}" y1="${top}" x2="${x+gap-52}" y2="${top}" stroke="${brand.colours.line}" stroke-width="5" stroke-dasharray="${gap}" stroke-dashoffset="${gap*(1-draw)}"/>`}body+=`<g opacity="${arrive}" transform="translate(0 ${(1-arrive)*28})"><circle cx="${x}" cy="${top}" r="48" fill="${i===items.length-1?brand.colours.accent:brand.colours.surfaceAlt}" stroke="${brand.colours.accentAlt}" stroke-width="3"/><text x="${x}" y="${top+9}" text-anchor="middle" fill="${brand.colours.text}" font-size="26" font-weight="800">${i+1}</text>${tspan(split(item,18),x,top+100,25,31,'middle',700,brand.colours.text)}</g>`})}
  return title+body;
}

function metricScene(scene:Scene,brand:BrandPack,w:number,h:number,p:number){const op=alpha(p,.08,.18),number=scene.content.metric||'100%';return `<g opacity="${op}" transform="scale(${.92+.08*op})" transform-origin="${w/2} ${h/2}">${tspan(split(scene.content.title,h>w?24:50),w/2,h*.22,h>w?52:66,h>w?58:72,'middle',780,brand.colours.text)}<text x="${w/2}" y="${h*.56}" text-anchor="middle" fill="${brand.colours.accent}" font-size="${Math.min(w,h)*.2}" font-weight="900">${esc(number)}</text><text x="${w/2}" y="${h*.67}" text-anchor="middle" fill="${brand.colours.muted}" font-size="32" font-weight="600">${esc(scene.content.metricLabel||scene.content.body||'')}</text></g>`}

function terminalScene(scene:Scene,brand:BrandPack,w:number,h:number,p:number){const code=scene.content.code||'$ motion validate project.motion.json\n✓ Project valid';const visible=Math.floor(code.length*clamp((p-.08)/.65));const lines=code.slice(0,visible).split('\n');return `<text x="${w*.08}" y="${h*.14}" fill="${brand.colours.text}" font-size="${h>w?46:64}" font-weight="800">${esc(scene.content.title)}</text><rect x="${w*.07}" y="${h*.22}" width="${w*.86}" height="${h*.62}" rx="22" fill="#0A0A0A" stroke="${brand.colours.line}" stroke-width="3"/><circle cx="${w*.1}" cy="${h*.26}" r="8" fill="#FF5F57"/><circle cx="${w*.125}" cy="${h*.26}" r="8" fill="#FEBC2E"/><circle cx="${w*.15}" cy="${h*.26}" r="8" fill="#28C840"/>${lines.map((l,i)=>`<text x="${w*.1}" y="${h*.34+i*42}" fill="${l.startsWith('✓')?brand.colours.success:'#E6E6E6'}" font-size="26" font-family="monospace">${esc(l)}</text>`).join('')}<rect x="${w*.1+(lines.at(-1)?.length||0)*15}" y="${h*.34+(lines.length-1)*42-25}" width="13" height="29" fill="${brand.colours.accent}" opacity="${Math.sin(p*60)>0?1:.15}"/>`;}

function genericScene(scene:Scene,brand:BrandPack,w:number,h:number,p:number){const items=scene.content.items||scene.content.nodes?.map(n=>n.label)||[];const portrait=h>w;const pad=w*.08;let out=tspan(split(scene.content.title,portrait?28:56),pad,h*.16,portrait?52:68,portrait?60:76,'start',820,brand.colours.text);const cols=portrait?1:Math.min(3,Math.max(1,items.length));const cardW=(w-pad*2-(cols-1)*24)/cols;items.forEach((it,i)=>{const op=alpha(p,.12+i*.08,.12);const col=i%cols,row=Math.floor(i/cols),x=pad+col*(cardW+24),y=h*.32+row*(portrait?150:180);out+=`<g opacity="${op}" transform="translate(0 ${(1-op)*28})"><rect x="${x}" y="${y}" width="${cardW}" height="${portrait?118:145}" rx="${brand.motion.radius}" fill="${brand.colours.surface}" stroke="${i===items.length-1?brand.colours.accent:brand.colours.line}" stroke-width="3"/><circle cx="${x+34}" cy="${y+36}" r="10" fill="${brand.colours.accent}"/>${tspan(split(it,portrait?24:28),x+30,y+76,portrait?27:30,34,'start',700,brand.colours.text)}</g>`});return out;}

function layerContent(layer: Layer, brand: BrandPack, x: number, y: number, width: number, height: number, time: number, opacity: number) {
  const color = brand.colours[layer.color || 'text'];
  if (layer.type === 'shape') {
    const data = layer.data || {};
    const stroke = data.outline === true ? color : 'none';
    const fill = data.outline === true ? 'none' : color;
    const strokeWidth = typeof data.strokeWidth === 'number' ? Math.max(1, Math.min(40, data.strokeWidth)) : 4;
    // Points are local to the shape bounds, so the whole path remains editable
    // and can share the usual parent, transform and keyframe controls.
    if ((data.geometry === 'polyline' || data.geometry === 'polygon') && Array.isArray(data.points)) {
      const coordinates = data.points.filter((point): point is [number, number] =>
        Array.isArray(point) && point.length === 2 && point.every(value => typeof value === 'number' && Number.isFinite(value)))
        .map(point => [x + point[0] * width, y + point[1] * height] as [number, number]);
      const points = coordinates.map(point => point.join(',')).join(' ');
      const length = coordinates.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - coordinates[i][0], point[1] - coordinates[i][1]), 0);
      const draw = Math.max(0, Math.min(1, sampleKeyframes(layer.animation?.value, time, 1)));
      if (data.geometry === 'polygon') return `<polygon points="${points}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" opacity="${opacity}"/>`;
      return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${length}" stroke-dashoffset="${length * (1-draw)}" opacity="${opacity}"/>`;
    }
    if (data.geometry === 'ellipse') return `<ellipse cx="${x + width / 2}" cy="${y + height / 2}" rx="${width / 2}" ry="${height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" opacity="${opacity}"/>`;
    const radius = typeof data.radius === 'number' ? Math.max(0, data.radius) : brand.motion.radius;
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" opacity="${opacity}"/>`;
  }
  if (layer.type === 'image' && layer.asset) return `<image href="${esc(layer.asset)}" x="${x}" y="${y}" width="${width}" height="${height}" opacity="${opacity}" preserveAspectRatio="xMidYMid meet"/>`;
  const data = layer.data || {};
  const requestedAnchor = typeof data.textAnchor === 'string' ? data.textAnchor : 'start';
  const anchor = ['start', 'middle', 'end'].includes(requestedAnchor) ? requestedAnchor : 'start';
  const fontSize = typeof data.fontSize === 'number' ? Math.max(10, data.fontSize) : Math.max(18, height * 0.6);
  const fontWeight = typeof data.fontWeight === 'number' ? clamp(data.fontWeight, 100, 900) : 400;
  const letterSpacing = typeof data.letterSpacing === 'number' ? data.letterSpacing : 0;
  const rotation = typeof data.rotation === 'number' ? clamp(data.rotation, -45, 45) : 0;
  const scaleX = typeof data.scaleX === 'number' ? clamp(data.scaleX, 0.25, 4) : 1;
  const scaleY = typeof data.scaleY === 'number' ? clamp(data.scaleY, 0.25, 4) : 1;
  const skewX = typeof data.skewX === 'number' ? clamp(data.skewX, -30, 30) : 0;
  const transformed = rotation !== 0 || scaleX !== 1 || scaleY !== 1 || skewX !== 0;
  const transform = transformed ? ` transform="translate(${x} ${y}) rotate(${rotation}) skewX(${skewX}) scale(${scaleX} ${scaleY}) translate(${-x} ${-y})"` : '';
  const value = layer.animation?.value;
  const content = value?.length ? `${layer.content ?? ''}${Math.round(sampleKeyframes(value, time, 0))}` : layer.content || '';
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-size="${fontSize}" font-weight="${fontWeight}" letter-spacing="${letterSpacing}" opacity="${opacity}"${transform}>${esc(content)}</text>`;
}

function renderLayers(scene: Scene, brand: BrandPack, width: number, height: number, time: number) {
  const children = new Map<string | undefined, Layer[]>();
  for (const layer of scene.layers || []) {
    const siblings = children.get(layer.parentId);
    if (siblings) siblings.push(layer);
    else children.set(layer.parentId, [layer]);
  }
  const render = (layer: Layer): string => {
    const x = (layer.x ?? 0.1) * width, y = (layer.y ?? 0.1) * height;
    const cue = layer.cue;
    const legacyOpacity = cue ? alpha(time / scene.duration, cue.at / scene.duration, cue.duration / scene.duration) : 1;
    const opacity = sampleKeyframes(layer.animation?.opacity, time, legacyOpacity);
    const transform = layerTransform(layer, time, width, height, x, y);
    const transformAttribute = transform ? ` transform="${transform}"` : '';
    if (layer.type === 'group') {
      return `<g opacity="${opacity}"${transformAttribute}>${(children.get(layer.id) || []).map(render).join('')}</g>`;
    }
    const content = layerContent(layer, brand, x, y, (layer.width ?? 0.3) * width, (layer.height ?? 0.1) * height, time, opacity);
    return transform ? `<g${transformAttribute}>${content}</g>` : content;
  };
  return (children.get(undefined) || []).map(render).join('');
}

function currentCaption(project:MotionProject,scene:Scene,local:number,time:number){const own=scene.captions?.find(c=>local>=c.start&&local<c.end);if(own)return own.text;for(const track of project.tracks||[])if(track.type==='captions')for(const c of track.cues||[])if(time>=track.start+c.start&&time<track.start+c.end)return c.text;return ''}

export function renderFrameSvg(project:MotionProject,frame:number,opts?:{preset?:string;scale?:number;showSafeArea?:boolean;transparent?:boolean}){
  const preset=getPreset(opts?.preset||project.preset);if(!preset)throw new Error(`Unknown preset ${opts?.preset||project.preset}`);const scale=opts?.scale||1,w=Math.round(preset.width*scale),h=Math.round(preset.height*scale);const time=frame/project.fps;const {scene,progress,local}=sceneAt(project,time,frame);const brand=getBrand(scene.brandOverride||project.brand.id)||brands[0];const template=getTemplate(scene.template);let visual='';
  if(scene.templateGraphics!==false){if(template?.component==='title'||template?.component==='closing'||template?.component==='presenter')visual=titleScene(scene,brand,w,h,progress);else if(template?.component==='process-flow'||template?.component==='timeline')visual=processScene(scene,brand,w,h,progress);else if(template?.component==='metric')visual=metricScene(scene,brand,w,h,progress);else if(template?.component==='terminal')visual=terminalScene(scene,brand,w,h,progress);else visual=genericScene(scene,brand,w,h,progress)}
  const caption=currentCaption(project,scene,local,time);const safe=project.qa?.safeArea??.06;const overlay=opts?.showSafeArea?`<rect x="${w*safe}" y="${h*safe}" width="${w*(1-safe*2)}" height="${h*(1-safe*2)}" fill="none" stroke="${brand.colours.warning}" stroke-width="2" stroke-dasharray="12 8" opacity=".75"/>`:'';const captions=caption?`<g><rect x="${w*.13}" y="${h*.84}" width="${w*.74}" height="${h*.09}" rx="14" fill="#000" opacity=".82"/>${tspan(split(caption,h>w?32:72),w/2,h*.89,h>w?27:31,h>w?32:36,'middle',650,'#FFF')}</g>`:'';
  const chrome=project.render?.chrome!==false;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>text{font-family:${brand.typography.body}}</style>${background(project,brand,w,h,time,!!preset.alpha||!!opts?.transparent,chrome)}<g>${visual}${renderLayers(scene,brand,w,h,local)}</g>${captions}${overlay}${chrome?`<text x="${w*.94}" y="${h*.95}" text-anchor="end" fill="${brand.colours.muted}" font-size="${Math.max(14,w*.012)}" opacity=".6">${esc(brand.name)}</text>`:''}</svg>`;
}
