import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {getPreset, hashObject, renderClipPoster, renderVideo, RENDER_ENGINE_VERSION, type MotionProject, type RenderJob, type SceneClip} from '@motion-foundry/core';
import {Store} from './store.js';

export class RenderQueue {
  private running = false;
  constructor(private store: Store) {}

  async enqueue(project: MotionProject, presetId?: string, idempotencyKey?: string, clip?: SceneClip) {
    const preset = getPreset(presetId || project.preset);
    if (!preset || preset.stillOnly) throw new Error('A video output preset is required');
    const input = {project, preset: preset.id, clip};
    const jobs = await this.store.listJobs();
    const cacheKey = hashObject({engine: RENDER_ENGINE_VERSION, ...input});
    if (idempotencyKey) {
      const prior = jobs.find(j => j.idempotencyKey === idempotencyKey && j.projectId === project.id && j.sceneId === clip?.sceneId && j.cacheKey === cacheKey);
      if (prior) return prior;
    }
    const cached = jobs.find(j => j.status === 'complete' && j.cacheKey === cacheKey);
    if (cached) return cached;
    const date = new Date().toISOString();
    const job: RenderJob = {
      id: randomUUID(), projectId: project.id, sceneId: clip?.sceneId, status: 'queued', progress: 0,
      stage: 'queued', createdAt: date, updatedAt: date, idempotencyKey, cacheKey,
    };
    await this.store.saveRenderInput(job.id, input);
    await this.store.saveJob(job);
    void this.pump();
    return job;
  }

  async resume() {
    for (const job of await this.store.listJobs()) {
      if (job.status !== 'running') continue;
      job.status = 'queued';
      job.stage = 'resuming';
      job.updatedAt = new Date().toISOString();
      await this.store.saveJob(job);
    }
    void this.pump();
  }

  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (true) {
        const jobs = await this.store.listJobs();
        const job = jobs.filter(j => j.status === 'queued').sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
        if (!job) break;
        await this.run(job);
      }
    } finally {
      this.running = false;
    }
  }

  private async run(job: RenderJob) {
    let checkpoint = Promise.resolve();
    let lastCheckpoint = 0;
    try {
      job.status = 'running';
      job.stage = 'loading';
      job.updatedAt = new Date().toISOString();
      await this.store.saveJob(job);
      // Jobs persisted before render inputs were introduced still resume from their stored project.
      const input = await this.store.getRenderInput(job.id);
      const project = input?.project ?? await this.store.getProject(job.projectId);
      const preset = getPreset(input?.preset ?? project.preset);
      if (!preset) throw new Error('Unknown output preset');
      const output = path.join(this.store.renders, `${project.id}-${job.id.slice(0, 8)}.${preset.alpha ? 'webm' : 'mp4'}`);
      const result = await renderVideo(project, output, {
        preset: preset.id, baseDir: this.store.root, range: input?.clip?.range,
        progress: (progress, stage) => {
          job.progress = progress;
          job.stage = stage;
          const now = Date.now();
          if (progress < 1 && now - lastCheckpoint >= 500) {
            lastCheckpoint = now;
            const snapshot = {...job, updatedAt: new Date(now).toISOString()};
            checkpoint = checkpoint.then(() => this.store.saveJob(snapshot)).then(() => {}, () => {});
          }
        },
      });
      if (input?.clip) {
        const poster = output.replace(/\.(mp4|webm)$/, '.poster.png');
        await renderClipPoster(output, poster, input.clip.posterFrame - input.clip.range.startFrame);
        job.poster = poster;
      }
      job.status = 'complete';
      job.progress = 1;
      job.output = result.output;
      job.manifest = result.output + '.manifest.json';
      job.stage = 'complete';
    } catch (error) {
      job.status = 'failed';
      job.error = error instanceof Error ? error.message : String(error);
      job.stage = 'failed';
    }
    await checkpoint;
    job.updatedAt = new Date().toISOString();
    await this.store.saveJob(job);
  }
}
