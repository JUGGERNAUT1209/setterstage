// Job records. Persisted, so results survive a server restart: a job that was waiting on
// ComfyUI or Magnific is picked up again (see recover() in index.js); anything else that was
// mid-flight is marked as interrupted instead of silently disappearing.
import { readJson, writeJson, uid, saveBuffer } from './storage.js';

const KEEP = 80;
const jobs = new Map();
for (const j of readJson('jobs.json', [])) jobs.set(j.id, j);

let timer = null;
export function persist() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const all = [...jobs.values()].slice(-KEEP);
    try { writeJson('jobs.json', all.map(({ progress, kill, ...j }) => j)); } catch (e) { console.error('[jobs] save failed', e.message); }
  }, 250);
}

/** out: { projectId, shotId, subDir? } — where this job's images are stored */
export function newJob(meta, out = {}) {
  const job = {
    id: uid(), status: 'running', progress: 'Starting…', outputs: [], error: null, createdAt: Date.now(), meta,
    out: { projectId: String(out.projectId || 'misc').replace(/\W/g, ''), shotId: String(out.shotId || 'shot').replace(/\W/g, ''), subDir: out.subDir ? String(out.subDir).replace(/\W/g, '') : '' },
    resume: null,
  };
  jobs.set(job.id, job);
  persist();
  return job;
}

export const getJob = (id) => jobs.get(id);
export const runningJobs = () => [...jobs.values()].filter((j) => j.status === 'running');

export function addOutput(job, buf, ext, extra = {}) {
  if (job.status !== 'running') return null; // cancelled while the result was on its way
  const dir = `outputs/${job.out.projectId}/${job.out.shotId}${job.out.subDir ? `/${job.out.subDir}` : ''}`;
  const { url } = saveBuffer(dir, buf, ext, `${job.id}_${job.outputs.length + 1}`);
  const out = { url, createdAt: Date.now(), ...extra };
  job.outputs.push(out);
  persist();
  return out;
}

export function setResume(job, resume) { job.resume = resume; persist(); }

export function finish(job) {
  if (job.status !== 'running') return;
  job.status = 'done';
  job.progress = 'Done';
  job.resume = null;
  persist();
}

export function fail(job, message) {
  if (job.status !== 'running') return;
  job.status = 'error';
  job.error = message;
  job.resume = null;
  persist();
}
