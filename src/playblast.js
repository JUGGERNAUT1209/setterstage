// Record a shot's move from the stage. Runs on this computer, costs nothing.
import { useSyncExternalStore } from 'react';
import { useStore, ASPECTS } from './store.js';
import { api } from './api.js';
import { captureMove } from './capture.js';
import { secsOf } from './staging.js';

export const RECORDING = 'Stage playblast'; // how a recording of the stage is marked among a shot's clips
let progress = null;
const subs = new Set();
const tell = (v) => { progress = v; subs.forEach((f) => f()); };
/** 0..1 while recording, otherwise null. */
export const usePlayblast = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => progress);

export const recording = () => progress != null;
/** Render the active shot's move and return { url, duration }. The stage must be showing that shot. */
export async function recordMove(shot, secs = secsOf(shot), { edge = 1920, samples = 32, onProgress } = {}) {
  if (progress != null) throw new Error('A move is already being recorded');
  const a = ASPECTS[shot.aspect] || 16 / 9, even = (v) => Math.round(v / 2) * 2;
  const size = a >= 1 ? { width: edge, height: even(edge / a) } : { width: even(edge * a), height: edge };
  tell(0);
  try {
    const frames = await captureMove(shot, { secs, fps: 24, ...size, samples, onProgress: (p) => { tell(p); onProgress?.(p); } });
    return await api.post('/api/playblast', { projectId: useStore.getState().project.id, fps: 24, frames });
  } finally { tell(null); }
}
/** Record it and put it with the shot's clips. */
export async function addPlayblast(shotId) {
  const st = useStore.getState();
  try {
    const { url, duration } = await recordMove(st.project.shots.find((s) => s.id === shotId));
    useStore.getState().updateShotById(shotId, (s) => { s.outputs = [{ url, kind: 'video', duration, createdAt: Date.now(), pipeline: RECORDING, label: 'Stage recording', seed: null }, ...(s.outputs || [])]; return s; }, { history: false });
    st.notify('Recorded. It is with this shot’s clips', 'info', { label: 'Show', run: () => useStore.getState().setPage('motion') });
    return url;
  } catch (e) { st.notify(e.message, 'error'); return null; }
}
