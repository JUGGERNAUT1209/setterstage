// Job tracking for the UI. Server jobs are polled (and resumed after a page reload);
// client jobs are multi-step work orchestrated in the browser (e.g. the identity pass).
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useStore } from './store.js';

const JOBS_KEY = 'sf.jobs';
const loadJobs = () => { try { return JSON.parse(localStorage.getItem(JOBS_KEY) || '[]'); } catch { return []; } };
export const jobsStore = { listeners: new Set(), jobs: loadJobs().filter((j) => j.status === 'running' && !j.client) };
const afterHooks = new Map(); // jobId -> fn(outputs), in memory only

function emit() {
  try { localStorage.setItem(JOBS_KEY, JSON.stringify(jobsStore.jobs.filter((j) => j.status === 'running' && !j.client))); } catch {}
  jobsStore.listeners.forEach((f) => f([...jobsStore.jobs]));
}
const dropLater = (rec) => setTimeout(() => { jobsStore.jobs = jobsStore.jobs.filter((x) => x !== rec || x.status === 'running'); emit(); }, 12000);

export function useJobs() {
  const [jobs, setJobs] = useState(jobsStore.jobs);
  useEffect(() => { jobsStore.listeners.add(setJobs); return () => jobsStore.listeners.delete(setJobs); }, []);
  return jobs;
}

/** Add images to the shot they were made for, even if another project is open now. */
export async function addOutputsToShot(projectId, shotId, outs) {
  const st = useStore.getState();
  const add = (s) => { const have = new Set((s.outputs || []).map((o) => o.url)); s.outputs = [...outs.filter((o) => !have.has(o.url)), ...(s.outputs || [])]; return s; };
  if (st.project?.id === projectId) st.updateShotById(shotId, add, { history: false });
  else {
    const p = await api.get(`/api/projects/${projectId}`);
    p.shots = p.shots.map((s) => (s.id === shotId ? add(s) : s));
    await api.put(`/api/projects/${p.id}`, { ...p, baseUpdatedAt: p.updatedAt });
  }
}

async function finishJob(rec, j) {
  const st = useStore.getState();
  if (j.status !== 'done') {
    if (j.error !== 'Cancelled') st.notify(`${rec.pipeline} failed: ${j.error}`, 'error');
    afterHooks.delete(rec.id);
    return;
  }
  const outs = (j.outputs || []).map((o) => ({ label: rec.label, ...(rec.expect ? { expect: rec.expect } : {}), ...o, jobId: rec.id, seed: rec.seed, pipeline: rec.pipeline, prompt: rec.prompt })).reverse();
  if (rec.cut) { rec.url = outs[0]?.url; emit(); st.notify('Your cut is ready'); return; }
  await addOutputsToShot(rec.projectId, rec.shotId, outs);
  if (rec.expect && st.project?.id === rec.projectId) import('./finder.js').then(async ({ autoCheck }) => { for (const o of outs) await autoCheck(rec.shotId, o.url, rec.expect); });
  const after = afterHooks.get(rec.id);
  afterHooks.delete(rec.id);
  if (after) after(outs).catch((e) => st.notify(e.message, 'error'));
  else {
    const what = outs[0]?.kind === 'video' ? 'clip' : 'image';
    st.notify(`${outs.length === 1 ? `New ${what}` : `${outs.length} new ${what}s`} for ${rec.shotName}`);
  }
}

async function pollJob(rec) {
  for (;;) {
    let j;
    try { j = await api.get(`/api/jobs/${rec.id}`); } catch (e) {
      // only an answer from the server ends a job; a dropped connection is retried
      j = /404|Unknown job/.test(e.message) ? { status: 'error', error: 'This job is no longer known to the server' } : { status: 'running', progress: 'Waiting for the Setter Stage server…' };
    }
    Object.assign(rec, { status: j.status, progress: j.progress, error: j.error });
    emit();
    if (j.status !== 'running') {
      try { await finishJob(rec, j); } catch (e) { useStore.getState().notify(`The result is saved on disk, but could not be added to its shot: ${e.message}`, 'error'); }
      dropLater(rec);
      return;
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
}

/** Track a server job. `after(outputs)` (optional) runs once it finishes successfully. */
export function trackJob(rec, after) {
  rec.status = 'running';
  rec.progress = 'Starting…';
  if (after) afterHooks.set(rec.id, after);
  jobsStore.jobs = [rec, ...jobsStore.jobs];
  emit();
  pollJob(rec);
}

let resumed = false;
export function resumeJobs() {
  if (resumed) return;
  resumed = true;
  jobsStore.jobs.forEach((rec) => pollJob(rec));
}

/** A progress entry for work done in the browser. */
export function clientJob({ shotName, pipeline }) {
  const rec = { id: `client-${Date.now()}`, client: true, shotName, pipeline, status: 'running', progress: 'Starting…', cancelled: false };
  jobsStore.jobs = [rec, ...jobsStore.jobs];
  emit();
  return {
    rec,
    update(progress) { rec.progress = progress; emit(); },
    done(msg = 'Done') { rec.status = 'done'; rec.progress = msg; emit(); dropLater(rec); },
    fail(msg) { rec.status = 'error'; rec.error = msg; emit(); dropLater(rec); },
  };
}

export function cancelJob(rec) {
  if (rec.client) { rec.cancelled = true; rec.progress = 'Stopping after the current step…'; if (rec.serverJob) api.post(`/api/jobs/${rec.serverJob}/cancel`).catch(() => {}); emit(); } else api.post(`/api/jobs/${rec.id}/cancel`).catch(() => {});
}

/** Wait for a server job without listing it (used inside client jobs). Resolves its outputs. */
export async function waitJob(jobId, onProgress) {
  for (;;) {
    const j = await api.get(`/api/jobs/${jobId}`);
    if (j.status === 'done') return j.outputs || [];
    if (j.status === 'error') throw new Error(j.error || 'Job failed');
    onProgress?.(j.progress);
    await new Promise((r) => setTimeout(r, 1300));
  }
}
