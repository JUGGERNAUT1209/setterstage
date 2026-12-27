// Requests from a connected agent that need the person's yes. The agent gets an id and can ask how
// it went; nothing is sent, and nothing is charged, until Generate is pressed here.
import { useSyncExternalStore } from 'react';

let list = [];
const subs = new Set();
const set = (next) => { list = next; subs.forEach((f) => f()); };
export const useApprovals = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => list);
export const approval = (id) => list.find((a) => a.id === id);
const patch = (id, p) => set(list.map((a) => (a.id === id ? { ...a, ...p } : a)));

/** item: { who, what, shot, engine, price (text or null), prompt, run: () => Promise<jobId> } */
export function askApproval(item) {
  if (list.filter((a) => a.status === 'waiting').length >= 20) throw new Error('There are already 20 requests waiting for the user. Wait for their answers first.');
  const id = Math.random().toString(36).slice(2, 10);
  set([...list.slice(-60), { ...item, id, at: Date.now(), status: 'waiting' }]);
  return id;
}
export async function approve(id) {
  const a = approval(id);
  if (a?.status !== 'waiting') return;
  patch(id, { status: 'sending' });
  try { patch(id, { status: 'approved', jobId: await a.run(), run: null }); } catch (e) { patch(id, { status: 'failed', error: e.message, run: null }); throw e; }
}
export const decline = (id) => { if (approval(id)?.status === 'waiting') patch(id, { status: 'declined', run: null }); };
