// Undo and redo as plain functions, so they can be tested without the app.
import { mergeOutputs } from './merge.js';

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Takes that this step took out of a shot: { shotId: [url] }, or null. */
export function removedTakes(before, after) {
  const out = {};
  for (const s of before.shots) {
    const n = after.shots.find((x) => x.id === s.id);
    if (!n || n.outputs === s.outputs) continue;
    const left = new Set((n.outputs || []).map((o) => o.url));
    const gone = (s.outputs || []).filter((o) => !left.has(o.url)).map((o) => o.url);
    if (gone.length) out[s.id] = gone;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Undo restores the design, never the results: images, clips and takes that arrived since the
 * snapshot are kept, and so are the stars on them. `removed` is what the step being redone took out.
 */
export function restore(snapshot, current, removed = null) {
  const now = new Map(current.shots.map((s) => [s.id, s]));
  return {
    ...snapshot, name: current.name, cutMuted: current.cutMuted,
    shots: snapshot.shots.map((s) => {
      const c = now.get(s.id);
      if (!c) return s;
      const outputs = mergeOutputs(s.outputs, c.outputs);
      const gone = removed?.[s.id];
      return { ...s, outputs: gone ? outputs.filter((o) => !gone.includes(o.url)) : outputs, charPass: c.charPass };
    }),
  };
}

const listChange = (a = [], b = [], thing) => {
  if (b.length > a.length) return `Add ${thing}`;
  if (b.length < a.length) return `Remove ${thing}`;
  const i = b.findIndex((x, n) => !same(x, a[n]));
  const p = a[i] || {}, q = b[i] || {};
  if (!same(p.pose, q.pose) || !same(p.end?.pose, q.end?.pose)) return 'Pose';
  if (!same(p.end, q.end)) return 'End position';
  if (!same(p.hidden, q.hidden)) return 'Show or hide';
  if (!same(p.position, q.position)) return `Move ${thing}`;
  if (!same(p.rotationY, q.rotationY) || !same(p.rotation, q.rotation)) return `Turn ${thing}`;
  return `Change ${thing}`;
};
const KEYS = [['camera', 'Camera'], ['camB', 'Movement'], ['light', 'Light'], ['locked', 'Lock or unlock'], ['cut', 'Change in the cut'], ['video', 'Clip settings'], ['name', 'Rename shot'], ['sceneId', 'Move shot'],
  ['scenePrompt', 'Scene text'], ['style', 'Style'], ['environmentId', 'Place'], ['placeUse', 'Place'], ['aspect', 'Aspect'], ['acting', 'Style of movement'], ['backdrop', 'Backdrop'], ['focus', 'Focus'], ['focusOn', 'Focus'], ['follow', 'Follow'], ['handheld', 'Handheld'], ['promptOverride', 'Prompt'], ['promptOverride1', 'Prompt']];

/** A few words for what changed between two versions of a project. */
export function describe(before, after) {
  const a = before.shots, b = after.shots;
  if (b.length !== a.length) return b.length > a.length ? 'Add shot' : 'Delete shot';
  if (!same(before.scenes, after.scenes)) return 'Scenes';
  if (!same(before.cutAudio, after.cutAudio)) return 'Music';
  if (!same(before.cutVoice, after.cutVoice)) return 'Voice';
  if (!same(before.cutEffects, after.cutEffects)) return 'Sound effects';
  if (!same(before.cutLevel, after.cutLevel)) return 'Loudness';
  if (a.some((s, i) => s.id !== b[i].id)) return 'Move shot';
  const i = a.findIndex((s, n) => s !== b[n] && !same(s, b[n]));
  if (i < 0) return 'Change';
  const s = a[i], n = b[i];
  if (!same(s.actors, n.actors)) return listChange(s.actors, n.actors, 'character');
  if (!same(s.props, n.props)) return listChange(s.props, n.props, 'prop');
  if ((n.outputs || []).length < (s.outputs || []).length) return 'Remove take';
  return KEYS.find(([k]) => !same(s[k], n[k]))?.[1] || 'Shot settings';
}
