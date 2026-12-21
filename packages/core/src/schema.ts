import {z} from 'zod';

const cue = z.object({type:z.string(),at:z.number().nonnegative(),duration:z.number().positive(),stagger:z.number().optional()});
const provenance=z.object({source:z.enum(['comfyui','motion-foundry','camera','screen-recording','imported']),role:z.enum(['reference','generated-image','edited-image','upscaled-image','generated-video','interpolated-video','segmentation-matte','restored-audio']),profile:z.string().min(1).optional(),host:z.string().min(1).optional(),workflow:z.string().min(1).optional(),workflowHash:z.string().regex(/^[0-9a-f]{64}$/i).optional(),promptId:z.string().min(1).optional(),sourceAsset:z.string().min(1).optional(),modelHashes:z.record(z.string().regex(/^[0-9a-f]{64}$/i)).optional(),qaEvidence:z.array(z.string().min(1)).optional(),reviewState:z.enum(['candidate','approved','rejected']).optional()}).superRefine((p,ctx)=>{if(p.source==='comfyui'){for(const key of ['profile','host','workflowHash'] as const)if(!p[key])ctx.addIssue({code:z.ZodIssueCode.custom,path:[key],message:`ComfyUI provenance requires ${key}`})}});
const keyframes = z.array(z.object({
  at: z.number().finite().nonnegative(),
  value: z.number().finite(),
  easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out', 'hold']).optional()
}).strict()).min(1);
const layerAnimation = z.object({
  x: keyframes.optional(), y: keyframes.optional(), rotation: keyframes.optional(),
  scaleX: keyframes.optional(), scaleY: keyframes.optional(), opacity: keyframes.optional(), value: keyframes.optional()
}).strict();
const layer = z.object({id:z.string().min(1),type:z.string(),content:z.string().optional(),asset:z.string().optional(),provenance:provenance.optional(),x:z.number().optional(),y:z.number().optional(),width:z.number().optional(),height:z.number().optional(),color:z.string().optional(),cue:cue.optional(),animation:layerAnimation.optional(),parentId:z.string().min(1).optional(),data:z.record(z.unknown()).optional()});
const caption = z.object({start:z.number().nonnegative(),end:z.number().positive(),text:z.string().min(1)}).refine(c=>c.end>c.start,'Caption end must be after start');
const content = z.object({eyebrow:z.string().optional(),title:z.string(),body:z.string().optional(),items:z.array(z.string()).optional(),metric:z.string().optional(),metricLabel:z.string().optional(),cta:z.string().optional(),code:z.string().optional(),quote:z.string().optional(),image:z.string().optional(),nodes:z.array(z.object({id:z.string(),label:z.string(),detail:z.string().optional()})).optional()});
const scene = z.object({id:z.string().min(1),type:z.string(),template:z.string(),duration:z.number().positive(),transition:z.enum(['cut','dissolve','push','masked-reveal']).optional(),brandOverride:z.string().optional(),templateGraphics:z.boolean().optional(),content,layers:z.array(layer).optional(),captions:z.array(caption).optional(),narration:z.object({asset:z.string().optional(),text:z.string().optional()}).optional(),notes:z.string().optional()});
const crop=z.object({x:z.number().nonnegative(),y:z.number().nonnegative(),width:z.number().positive(),height:z.number().positive()});
const key=z.object({type:z.enum(['chroma','colour']),colour:z.string().regex(/^#?[0-9a-fA-F]{6}$/),similarity:z.number().min(0).max(1).optional(),blend:z.number().min(0).max(1).optional(),screen:z.enum(['green','blue']).optional(),despill:z.number().min(0).max(1).optional(),despillExpand:z.number().min(0).max(1).optional()});
const mask=z.object({asset:z.string().min(1),mode:z.enum(['luma','alpha']).optional(),invert:z.boolean().optional(),feather:z.number().min(0).max(100).optional(),provenance:provenance.optional()});
const composite=z.object({zIndex:z.number().int().optional(),x:z.number().optional(),y:z.number().optional(),width:z.number().positive().optional(),height:z.number().positive().optional(),fit:z.enum(['contain','cover','fill']).optional(),opacity:z.number().min(0).max(1).optional(),blendMode:z.enum(['normal','addition','multiply','screen','overlay','darken','lighten','difference','hardlight','softlight']).optional(),crop:crop.optional(),key:key.optional(),mask:mask.optional(),loop:z.boolean().optional(),trimStart:z.number().nonnegative().optional(),includeAudio:z.boolean().optional()});
const track = z.object({id:z.string(),type:z.enum(['narration','music','sfx','video','captions','presenter','demo']),asset:z.string().optional(),provenance:provenance.optional(),start:z.number().nonnegative(),duration:z.number().positive().optional(),volume:z.number().min(0).max(2).optional(),ducking:z.number().min(0).max(1).optional(),composite:composite.optional(),cues:z.array(caption).optional()});

export const projectSchema = z.object({
  schemaVersion:z.literal('2.0'), id:z.string().min(1), version:z.number().int().positive(), title:z.string().min(1), description:z.string().optional(),
  brand:z.object({id:z.string().min(1),version:z.string().min(1)}), preset:z.string(), fps:z.number().int().min(1).max(120), duration:z.number().positive(), scenes:z.array(scene).min(1), tracks:z.array(track).optional(),
  metadata:z.object({product:z.string().optional(),author:z.string().optional(),createdAt:z.string(),updatedAt:z.string(),tags:z.array(z.string()).optional(),language:z.string().optional()}),
  qa:z.object({captionsRequired:z.boolean().optional(),safeArea:z.number().min(.02).max(.2).optional(),loudnessTarget:z.number().min(-40).max(-5).optional(),generatedMediaProvenanceRequired:z.boolean().optional()}).optional(),
  render:z.object({codec:z.enum(['h264','vp9']).optional(),quality:z.number().min(1).max(100).optional(),background:z.string().optional(),graphics:z.boolean().optional(),chrome:z.boolean().optional()}).optional(),
  markers:z.array(z.object({time:z.number().nonnegative(),label:z.string()})).optional()
});
