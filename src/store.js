import { SETS } from './look.js';
import { create } from 'zustand';
import { api } from './api.js';
import { POSE_PRESETS, clonePose } from './rig.js';
import { askConfirm } from './ui/dialog.jsx';
import { restore, removedTakes, describe } from './history.js';
import { layOut } from './cutModel.js';
import { actorAt, patchActor, keepHold } from './staging.js';

/** What a locked shot keeps fixed: its blocking, camera, prompt texts and place reference. */
export const LOCKED_KEYS = ['actors', 'props', 'camera', 'camB', 'camMove', 'scenePrompt', 'style', 'promptOverride', 'promptOverride1', 'environmentId', 'placeUse', 'aspect', 'longEdge', 'floor', 'light', 'name', 'replaceKeep', 'acting', 'onTwos', 'follow', 'handheld', 'camFrom', 'camTo', 'focus', 'focusOn', 'backdrop'];
let lockNoticeAt = 0;

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// Distinct, nameable tag colours. Used in the 3D view, the mask pass and the prompt ("the red figure").
export const TAG_COLORS = [
  { name: 'red', hex: '#e5383b' }, { name: 'blue', hex: '#2f6fed' }, { name: 'green', hex: '#2bb24c' },
  { name: 'yellow', hex: '#f2c230' }, { name: 'magenta', hex: '#d63bd1' }, { name: 'cyan', hex: '#1fc7d4' },
  { name: 'orange', hex: '#f47c20' }, { name: 'purple', hex: '#7b3fe4' }, { name: 'lime', hex: '#9be22d' },
  { name: 'pink', hex: '#ff7eb6' }, { name: 'teal', hex: '#0f9488' }, { name: 'brown', hex: '#8a5a2b' },
  { name: 'navy', hex: '#1d2f7a' }, { name: 'olive', hex: '#7c8a1f' }, { name: 'white', hex: '#f4f4f4' },
  { name: 'grey', hex: '#8b8b8b' },
];
export const colorName = (hex) => TAG_COLORS.find((c) => c.hex.toLowerCase() === (hex || '').toLowerCase())?.name || hex;

export const ASPECTS = { '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, '2:3': 2 / 3, '9:16': 9 / 16, '16:9': 16 / 9, '3:2': 3 / 2, '4:3': 4 / 3, '21:9': 21 / 9, '2:1': 2 };
export const shotSize = (shot) => {
  const a = ASPECTS[shot.aspect] || 16 / 9;
  const L = shot.longEdge || 1536;
  const r16 = (x) => Math.round(x / 16) * 16;
  return a >= 1 ? { width: r16(L), height: r16(L / a) } : { width: r16(L * a), height: r16(L) };
};
export const fovFromFocal = (mm) => (2 * Math.atan(12 / mm) * 180) / Math.PI; // 24mm-high full-frame sensor

// ---------- library model ----------
// character: { id, name, color, description (who they are: face, hair, build), tags,
//              looks: [{ id, name, images[], description (what they wear in this look) }] }
// environment ("place"): { id, name, description, images[] }
// prop: { id, name, color, description, images[], shape, size }
// poses: [{ id, name, pose }]
export function normalizeLibrary(lib) {
  const l = { characters: [], props: [], environments: [], poses: [], ...(lib || {}) };
  l.characters = (l.characters || []).map((c) => {
    if (c.looks?.length) return c;
    const { images, ...rest } = c;
    // migrated look keeps a fixed id so it is stable before the first save
    return { ...rest, looks: [{ id: 'default', name: 'Default', images: images || [], description: '' }] };
  });
  l.props ||= [];
  l.environments ||= [];
  l.poses ||= [];
  return l;
}
export const getLook = (char, lookId) => char?.looks?.find((l) => l.id === lookId) || char?.looks?.[0] || null;
export const lookImages = (char, lookId) => getLook(char, lookId)?.images || [];
export const charThumb = (char) => char?.looks?.find((l) => l.images?.length)?.images[0] || null;
export const charImageCount = (char) => (char?.looks || []).reduce((n, l) => n + (l.images?.length || 0), 0);

// ---------- scenes ----------
// A project groups its shots into scenes: project.scenes = [{ id, title }], shot.sceneId.
// Shots are labelled by scene number + letter: Scene 1 → 1A, 1B…  (order = order in project.shots)
export const shotLetter = (i) => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`);
export function sceneGroups(project) {
  const scenes = project?.scenes || [];
  const groups = scenes.map((sc, n) => ({ scene: sc, number: n + 1, shots: [] }));
  const loose = { scene: null, number: null, shots: [] };
  for (const s of project?.shots || []) {
    const g = groups.find((x) => x.scene.id === s.sceneId);
    (g || loose).shots.push(s);
  }
  if (loose.shots.length || !groups.length) groups.push(loose);
  return groups;
}
/** "1A" style code for a shot, or null when it has no scene. */
export function shotCode(project, shotId) {
  for (const g of sceneGroups(project)) {
    const i = g.shots.findIndex((s) => s.id === shotId);
    if (i >= 0) return g.number ? `${g.number}${shotLetter(i)}` : null;
  }
  return null;
}
/** Every bookmarked image in the project, in scene/shot order. */
export function projectBookmarks(project) {
  const out = [];
  for (const g of sceneGroups(project)) {
    g.shots.forEach((s, i) => {
      for (const o of s.outputs || []) if (o.bookmarked) out.push({ o, shot: s, code: g.number ? `${g.number}${shotLetter(i)}` : null, scene: g.scene });
    });
  }
  return out;
}
/** Thumbnail for a shot: its first bookmarked image, else its newest image. */
export const isVideo = (o) => o?.kind === 'video' || /\.(mp4|webm|mov)(\?|$)/i.test(o?.url || (typeof o === 'string' ? o : ''));
export const shotStills = (s) => (s?.outputs || []).filter((o) => !isVideo(o));
export const shotClips = (s) => (s?.outputs || []).filter(isVideo);
/** The picture that stands for a shot: starred, else newest. End frames and grabs only when there is nothing else. */
export const shotThumb = (s) => {
  const im = shotStills(s), main = im.filter((o) => o.label !== 'End frame' && o.pipeline !== 'Frame grab');
  return (main.find((o) => o.bookmarked) || main[0] || im[0])?.url || null;
};
/** Shots in the order they play: scene by scene. */
export const orderedShots = (project) => sceneGroups(project).flatMap((g) => g.shots.map((shot, i) => ({ shot, scene: g.scene, code: g.number ? `${g.number}${shotLetter(i)}` : shotLetter(i) })));

/**
 * What each shot contributes to the cut. The picked media wins; otherwise the starred clip, the
 * newest clip, then the shot's still (so an unfinished film still plays as an animatic).
 */
export function cutItems(project) {
  return layOut(orderedShots(project).map(({ shot, code, scene }) => {
    const c = shot.cut || {}, clips = shotClips(shot);
    const media = (c.url && (shot.outputs || []).find((o) => o.url === c.url)) || clips.find((o) => o.bookmarked) || clips.find((o) => o.pipeline !== 'Stage playblast') || clips[0]
      || (shotThumb(shot) ? { url: shotThumb(shot) } : null);
    const kind = !media ? 'empty' : isVideo(media) ? 'clip' : 'still';
    return { shot, code, scene, media, kind, srcDur: kind === 'clip' ? +media.duration || 5 : null };
  }));
}

// Look and engine settings a new shot takes over from the one before it.
const INHERIT = ['aspect', 'longEdge', 'style', 'light', 'environmentId', 'placeUse', 'backend', 'pipeline', 'resolution', 'guideKind', 'turbo', 'steps', 'guidance', 'refMP'];
const inherit = (shot, from) => { for (const k of INHERIT) if (from?.[k] !== undefined) shot[k] = structuredClone(from[k]); return shot; };

export function newShot(n = 1) {
  return {
    id: uid(),
    name: `Shot ${n}`,
    actors: [],
    props: [],
    environmentId: null,
    camera: { position: [0, 1.45, 6.2], target: [0, 1.0, 0], focal: 35 },
    aspect: '16:9',
    longEdge: 1536,
    floor: true,
    scenePrompt: '',
    style: '',
    negative: '',
    backend: null, // not chosen yet: the Generate panel offers whichever engine is ready
    pipeline: null,
    guideKind: 'blocking+pose',
    controlKinds: ['pose', 'depth'],
    steps: 28,
    guidance: 4,
    turbo: true,
    refMP: 'auto',
    strength: 0.9,
    resolution: '2k',
    seed: '',
    lockSeed: false,
    promptOverride: null,
    baseImage: null,
    editInstruction: '',
    outputs: [],
  };
}

export function newProject(name = 'Untitled project') {
  const sc = { id: uid(), title: 'Scene 1' };
  const s = { ...newShot(1), name: 'Shot', sceneId: sc.id };
  return { id: uid(), name, scenes: [sc], shots: [s], activeShotId: s.id, createdAt: Date.now() };
}

export function loadPanels() {
  const all = { left: true, right: true, shots: true };
  try { return { ...all, ...JSON.parse(localStorage.getItem('sf.panels') || '{}') }; } catch { return all; }
}

const HISTORY_MAX = 60;
const COALESCE_MS = 900; // edits to the same control within this time are one undo step
let lastEdit = { key: null, at: 0 };
let saveTimer = null;
let projDirty = false;
let projSaving = null;
let libTimer = null;
let libDirty = false;
let libSaving = null;

const validSelection = (sel, project) => {
  const s = project.shots.find((x) => x.id === project.activeShotId);
  return sel && (sel.kind === 'actor' ? s?.actors : s?.props)?.some((x) => x.id === sel.id) ? sel : null;
};

export const useStore = create((set, get) => ({
  ready: false,
  library: normalizeLibrary(null),
  projects: [],
  project: null,
  selection: null, // {kind:'actor'|'prop', id, joint?}
  gizmoMode: 'translate',
  view: 'shot',
  page: (() => { try { return localStorage.getItem('sf.page') || 'stage'; } catch { return 'stage'; } })(), // stage | frames | motion | cut
  viewing: {}, // which take each page shows, per shot
  cutPart: null, // the piece chosen on the Cut page
  camKey: 'camera', // which end of the camera move is being edited: 'camera' (start) or 'camB' (end)
  moveT: null, // 0..1 while the camera move is being previewed
  plantFeet: true,
  panels: loadPanels(), // which parts of the window are open: { left, right, shots }
  showLabels: true,
  guides: true, // rule-of-thirds lines in the camera view
  look: (() => { try { return localStorage.getItem('sf.look') !== 'plain'; } catch { return true; } })(), // the stage dressed as in a recording, or as plain colour-coded figures
  past: [],
  future: [],
  saveState: 'saved',
  projectRev: null,
  toast: null,

  // ---------- boot ----------
  async init() {
    const [rawLib, projects] = await Promise.all([api.get('/api/library'), api.get('/api/projects')]);
    const library = normalizeLibrary(rawLib);
    let project;
    let last = null;
    try { last = localStorage.getItem('sf.lastProject'); } catch {}
    const pick = projects.find((p) => p.id === last) || projects[0];
    let projectRev = null;
    if (pick) { project = await api.get(`/api/projects/${pick.id}`); projectRev = project.updatedAt; }
    else {
      project = newProject('My first project');
      projectRev = (await api.put(`/api/projects/${project.id}`, project))?.updatedAt;
    }
    set({ projectRev, libRev: rawLib?.updatedAt || 1, library, projects: pick ? projects : [{ id: project.id, name: project.name }], project, ready: true });
  },

  /** action: { label, run } adds a button to the message, for example Undo. */
  notify(msg, kind = 'info', action = null) {
    const at = Date.now() + Math.random();
    set({ toast: { msg, kind, action, at } });
    setTimeout(() => { if (get().toast?.at === at) set({ toast: null }); }, kind === 'error' || action ? 8000 : 4000);
  },
  /** Say what just happened and offer to take back exactly that step. */
  notifyUndo(msg) {
    const step = get().past[get().past.length - 1];
    get().notify(msg, 'info', { label: 'Undo', run: () => { if (get().past[get().past.length - 1] === step) get().undo(); else get().notify('Something else changed since. Use Undo to step back.'); } });
  },

  // ---------- persistence ----------
  _saveProject() {
    projDirty = true;
    if (get().saveState === 'conflict') return;
    set({ saveState: 'saving' });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => get().flushSave(), 700);
  },
  /** Write pending project edits now. One write at a time, so a slow save never looks like a conflict. */
  flushSave() {
    clearTimeout(saveTimer);
    projSaving ||= (async () => {
      while (projDirty && get().saveState !== 'conflict') {
        projDirty = false;
        const p = get().project;
        try {
          const r = await api.put(`/api/projects/${p.id}`, { ...p, baseUpdatedAt: get().projectRev || undefined });
          set({ projectRev: r?.updatedAt || get().projectRev });
          if (!projDirty) set({ saveState: 'saved' });
        } catch (e) {
          projDirty = true;
          if (/another Setter Stage window/.test(e.message)) {
            set({ saveState: 'conflict' });
            get().notify('This project was changed in another Setter Stage window. Reload this window to continue. It has stopped saving so nothing gets overwritten.', 'error');
          } else {
            if (get().saveState !== 'error') get().notify(`Could not save: ${e.message}. Trying again every few seconds.`, 'error');
            set({ saveState: 'error' });
            saveTimer = setTimeout(() => get().flushSave(), 4000);
          }
          return false;
        }
      }
      return get().saveState !== 'conflict';
    })().finally(() => { projSaving = null; });
    return projSaving;
  },
  hasUnsaved: () => projDirty || !!projSaving || libDirty || !!libSaving,
  _saveLibrary() {
    clearTimeout(libTimer);
    libDirty = true;
    if (get().libConflict) return;
    libTimer = setTimeout(() => get().flushLibrary(), 500);
  },
  flushLibrary() {
    clearTimeout(libTimer);
    libSaving ||= (async () => {
      while (libDirty && !get().libConflict) {
        libDirty = false;
        try {
          const r = await api.put('/api/library', { ...get().library, baseUpdatedAt: get().libRev });
          set({ libRev: r?.updatedAt || get().libRev });
        } catch (e) {
          libDirty = true;
          if (/another Setter Stage window/.test(e.message)) {
            set({ libConflict: true });
            get().notify('The library was changed in another Setter Stage window (or by an agent). Reload this window. It has stopped saving library changes so nothing gets overwritten.', 'error');
          } else {
            get().notify(`Could not save the library: ${e.message}. Trying again.`, 'error');
            libTimer = setTimeout(() => get().flushLibrary(), 4000);
          }
          return;
        }
      }
    })().finally(() => { libSaving = null; });
    return libSaving;
  },
  /** Finish saving the open project before leaving it. */
  async _leaveProject() {
    if (get().saveState === 'conflict') { projDirty = false; return; }
    if ((projDirty || projSaving) && !(await get().flushSave())) throw new Error('The open project could not be saved, so it stays open.');
  },

  async openProject(id) {
    await get()._leaveProject();
    const project = await api.get(`/api/projects/${id}`);
    try { localStorage.setItem('sf.lastProject', id); } catch {}
    set({ project, projectRev: project.updatedAt, saveState: 'saved', selection: null, past: [], future: [], charPassOpen: false });
  },
  async createProject(name) {
    await get()._leaveProject();
    const project = newProject(name || 'Untitled project');
    const projectRev = (await api.put(`/api/projects/${project.id}`, project))?.updatedAt;
    const projects = await api.get('/api/projects');
    try { localStorage.setItem('sf.lastProject', project.id); } catch {}
    set({ project, projectRev, saveState: 'saved', projects, selection: null, past: [], future: [], charPassOpen: false, moveT: null, camKey: 'camera' });
    get().setPage('stage');
  },
  /** Leave the open project (saved), put it in the trash and open the next one. */
  async trashProject() {
    const { id, name } = get().project;
    await get()._leaveProject();
    await api.post(`/api/projects/${id}/trash`);
    const left = await api.get('/api/projects');
    projDirty = false;
    set({ projects: left });
    if (left.length) await get().openProject(left[0].id); else await get().createProject('Untitled project');
    get().notify(`"${name}" is in the trash`, 'info', { label: 'Put back', run: async () => { try { await get().restoreProject(id); } catch (e) { get().notify(e.message, 'error'); } } });
  },
  async restoreProject(id) {
    await api.post(`/api/trash/${id}/restore`);
    set({ projects: await api.get('/api/projects') });
    await get().openProject(id);
  },
  async duplicateProject() {
    await get().flushSave();
    const { id } = await api.post(`/api/projects/${get().project.id}/duplicate`);
    set({ projects: await api.get('/api/projects') });
    await get().openProject(id);
  },
  renameProject(name) {
    set((s) => ({ project: { ...s.project, name }, projects: s.projects.map((p) => (p.id === s.project.id ? { ...p, name } : p)) }));
    get()._saveProject();
  },

  // ---------- history ----------
  // One history for the project and the library, so Undo always takes back the last thing you did.
  // Each step: { project, library: how things were before it, label, removed: takes it took out }
  _record({ key = null, label, removed = null }) {
    const now = Date.now();
    const joined = key && lastEdit.key === key && now - lastEdit.at < COALESCE_MS && get().past.length;
    lastEdit = { key, at: now };
    set((s) => ({ past: joined ? s.past : [...s.past.slice(-HISTORY_MAX + 1), { project: s.project, library: s.library, label, removed }], future: [] }));
  },
  /** opts.key names the control being changed: a slider drag or a burst of typing is one undo step. */
  _commit(nextProject, { history = true, key = null, label } = {}) {
    const prev = get().project;
    if (history) get()._record({ key, label: label || describe(prev, nextProject), removed: removedTakes(prev, nextProject) });
    set({ project: nextProject });
    get()._saveProject();
  },
  _step(from, to, removed) {
    const { project, library } = get();
    lastEdit = { key: null, at: 0 };
    const moved = from.project !== project;
    const next = moved ? restore(from.project, project, removed) : project;
    set({ project: next, library: from.library, selection: validSelection(get().selection, next), ...to });
    if (moved) get()._saveProject();
    if (from.library !== library) get()._saveLibrary();
  },
  undo() {
    const { past, project, library, future } = get();
    if (!past.length) return;
    const step = past[past.length - 1];
    get()._step(step, { past: past.slice(0, -1), future: [{ ...step, project, library }, ...future] });
    get().notify(`Undid: ${step.label}`);
  },
  redo() {
    const { past, project, library, future } = get();
    if (!future.length) return;
    const step = future[0];
    get()._step(step, { future: future.slice(1), past: [...past, { ...step, project, library }] }, step.removed);
    get().notify(`Redid: ${step.label}`);
  },

  // ---------- shots ----------
  shot() {
    const p = get().project;
    return p?.shots.find((s) => s.id === p.activeShotId) || p?.shots[0];
  },
  updateShot(fn, opts) {
    return get().updateShotById(get().project.activeShotId, fn, opts);
  },
  /** Returns true when something changed. A refused or empty edit leaves Undo and Redo alone. */
  updateShotById(id, fn, opts) {
    const p = get().project;
    let refused = false;
    const shots = p.shots.map((s) => {
      if (s.id !== id) return s;
      const next = keepHold(s, fn(structuredClone(s)) || s);
      // A locked shot keeps its design (blocking, camera, prompt, place). Results, seeds and the
      // engine can still change, so it can be generated from.
      if (s.locked && next.locked) {
        for (const k of LOCKED_KEYS) {
          if (JSON.stringify(next[k]) !== JSON.stringify(s[k])) { refused = true; next[k] = structuredClone(s[k]); }
        }
      }
      return next;
    });
    if (refused) {
      const now = Date.now();
      if (now - lockNoticeAt > 4000) { lockNoticeAt = now; get().notify('This shot is locked.', 'error', { label: 'Unlock', run: () => get().setShotLocked(id, false) }); }
    }
    const i = p.shots.findIndex((s) => s.id === id);
    if (i < 0 || JSON.stringify(shots[i]) === JSON.stringify(p.shots[i])) return false;
    get()._commit({ ...p, shots }, opts);
    return true;
  },
  setShotLocked(id, locked) {
    const p = get().project;
    get()._commit({ ...p, shots: p.shots.map((s) => (s.id === id ? { ...s, locked: !!locked } : s)) });
    if (locked && p.activeShotId === id) set({ selection: null });
  },
  setActiveShot(id) {
    if (get().project.activeShotId === id) return;
    set((s) => ({ project: { ...s.project, activeShotId: id }, selection: null, moveT: null, camKey: 'camera' }));
    get()._saveProject();
  },
  addShot(sceneId) {
    const p = get().project;
    const sid = sceneId !== undefined ? sceneId : (get().shot()?.sceneId ?? null);
    const s = inherit({ ...newShot(p.shots.length + 1), sceneId: sid }, get().shot());
    s.name = 'Shot';
    let at = p.shots.length;
    for (let i = p.shots.length - 1; i >= 0; i--) if ((p.shots[i].sceneId ?? null) === sid) { at = i + 1; break; }
    const shots = [...p.shots.slice(0, at), s, ...p.shots.slice(at)];
    get()._commit({ ...p, shots, activeShotId: s.id });
    set({ selection: null });
  },
  addScene(title) {
    const p = get().project;
    const scenes = [...(p.scenes || [])];
    const sc = { id: uid(), title: title || `Scene ${scenes.length + 1}` };
    scenes.push(sc);
    const s = inherit({ ...newShot(p.shots.length + 1), name: 'Shot', sceneId: sc.id }, get().shot());
    get()._commit({ ...p, scenes, shots: [...p.shots, s], activeShotId: s.id });
    set({ selection: null });
    return sc.id;
  },
  renameScene(id, title) {
    const p = get().project;
    get()._commit({ ...p, scenes: (p.scenes || []).map((x) => (x.id === id ? { ...x, title } : x)) }, { label: 'Rename scene' });
  },
  moveScene(id, dir) {
    const p = get().project;
    const scenes = [...(p.scenes || [])];
    const i = scenes.findIndex((x) => x.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= scenes.length) return;
    [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
    get()._commit({ ...p, scenes });
  },
  /** Removes an empty scene, or (with its shots) moves its shots out to "No scene". */
  removeScene(id) {
    const p = get().project;
    get()._commit({ ...p, scenes: (p.scenes || []).filter((x) => x.id !== id), shots: p.shots.map((s) => (s.sceneId === id ? { ...s, sceneId: null } : s)) });
  },
  setShotScene(shotId, sceneId) {
    const p = get().project;
    const src = p.shots.find((s) => s.id === shotId);
    if (!src) return;
    const rest = p.shots.filter((s) => s.id !== shotId);
    let at = rest.length;
    for (let i = rest.length - 1; i >= 0; i--) if ((rest[i].sceneId ?? null) === (sceneId ?? null)) { at = i + 1; break; }
    get()._commit({ ...p, shots: [...rest.slice(0, at), { ...src, sceneId: sceneId ?? null }, ...rest.slice(at)] });
  },
  /** Star / un-star a generated image. Works on any shot, locked or not. */
  toggleBookmark(shotId, url) {
    const p = get().project;
    let now = false;
    const shots = p.shots.map((s) => {
      if (s.id !== shotId) return s;
      return { ...s, outputs: (s.outputs || []).map((o) => { if (o.url !== url) return o; now = !o.bookmarked; return { ...o, bookmarked: now }; }) };
    });
    get()._commit({ ...p, shots }, { history: false });
    return now;
  },
  duplicateShot(id) {
    const p = get().project;
    const src = p.shots.find((s) => s.id === id);
    const copy = { ...structuredClone(src), id: uid(), name: `${src.name} copy`, outputs: [], baseImage: null, locked: false };
    delete copy.charPass;
    delete copy.cut;
    if (copy.video) copy.video = { ...copy.video, start: null, end: null, refs: null };
    copy.actors.forEach((a) => (a.id = uid()));
    copy.props.forEach((a) => (a.id = uid()));
    const i = p.shots.findIndex((s) => s.id === id);
    const shots = [...p.shots.slice(0, i + 1), copy, ...p.shots.slice(i + 1)];
    get()._commit({ ...p, shots, activeShotId: copy.id });
    set({ selection: null });
  },
  removeShot(id) {
    const p = get().project;
    if (p.shots.length <= 1) return;
    const gone = p.shots.find((s) => s.id === id);
    if (!gone) return;
    if (gone.locked) return get().notify('Unlock the shot before deleting it.', 'error');
    const at = p.shots.indexOf(gone);
    const shots = p.shots.filter((s) => s.id !== id);
    get()._commit({ ...p, shots, activeShotId: p.activeShotId === id ? shots[Math.min(at, shots.length - 1)].id : p.activeShotId });
    set({ selection: null });
    get().notifyUndo(`Deleted "${gone.name}"`);
  },
  moveShot(id, dir) {
    const p = get().project;
    const i = p.shots.findIndex((s) => s.id === id);
    let j = i + dir;
    while (j >= 0 && j < p.shots.length && (p.shots[j].sceneId ?? null) !== (p.shots[i].sceneId ?? null)) j += dir;
    if (j < 0 || j >= p.shots.length) return;
    const shots = [...p.shots];
    [shots[i], shots[j]] = [shots[j], shots[i]];
    get()._commit({ ...p, shots });
  },
  /** Put a shot just before or after another one, taking on its scene. */
  placeShot(id, targetId, after) {
    const p = get().project;
    const src = p.shots.find((s) => s.id === id), target = p.shots.find((s) => s.id === targetId);
    if (!src || !target || src === target) return;
    const rest = p.shots.filter((s) => s.id !== id);
    rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, { ...src, sceneId: target.sceneId ?? null });
    if (rest.every((s, i) => s.id === p.shots[i].id && s.sceneId === p.shots[i].sceneId)) return;
    get()._commit({ ...p, shots: rest }, { label: 'Move shot' });
  },

  // ---------- actors ----------
  addActor(characterId, lookId = null) {
    const shot = get().shot();
    const n = shot.actors.length;
    const x = n === 0 ? 0 : (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.9;
    const actor = {
      id: uid(), characterId, lookId, position: [x, 0, 0], rotationY: 0, height: 1, build: 'average',
      pose: clonePose(POSE_PRESETS.Stand), poseName: 'Stand', note: '',
    };
    if (get().updateShot((s) => { s.actors.push(actor); return s; })) set({ selection: { kind: 'actor', id: actor.id } });
  },
  updateActor(id, patch, opts) {
    get().updateShot((s) => {
      const key = s.camB && get().camKey === 'camB' ? 'camB' : 'camera'; // the end being worked on
      s.actors = s.actors.map((a) => (a.id === id ? patchActor(a, typeof patch === 'function' ? patch(actorAt(a, key)) : patch, key) : a));
      return s;
    }, opts || (typeof patch === 'function' || 'hidden' in patch || 'pose' in patch ? undefined : { key: `actor:${id}:${Object.keys(patch)}` }));
  },
  /** Hand-edit of one joint (FK). Clears the preset name so the prompt doesn't describe a stale pose. */
  setJoint(actorId, joint, rot) {
    get().updateActor(actorId, (a) => ({ poseName: null, pose: { ...a.pose, joints: { ...a.pose.joints, [joint]: rot } } }), { key: `joint:${actorId}:${joint}` });
  },
  /** Merge several joint rotations (and optionally the body offset) as one undo step — used by IK drags. */
  applyPose(actorId, { joints = {}, offset } = {}) {
    get().updateActor(actorId, (a) => ({
      poseName: null,
      pose: { joints: { ...a.pose.joints, ...joints }, offset: offset || a.pose.offset || [0, 0, 0] },
    }));
  },
  /** Hide keeps the character in the shot (pose, place, notes) but out of renders and prompts. */
  setActorHidden(id, hidden) {
    get().updateActor(id, { hidden: !!hidden });
  },
  /** Show only this character; if it is already the only one showing, show everyone again. */
  soloActor(id) {
    get().updateShot((s) => {
      const alreadySolo = s.actors.every((a) => (a.id === id ? !a.hidden : a.hidden));
      for (const a of s.actors) a.hidden = alreadySolo ? false : a.id !== id;
      return s;
    });
  },
  showAllActors() {
    get().updateShot((s) => { for (const a of s.actors) a.hidden = false; return s; });
  },
  removeSelected() {
    const sel = get().selection;
    if (!sel) return;
    const ok = get().updateShot((s) => {
      if (sel.kind === 'actor') s.actors = s.actors.filter((a) => a.id !== sel.id);
      if (sel.kind === 'prop') s.props = s.props.filter((a) => a.id !== sel.id);
      return s;
    });
    if (ok) set({ selection: null });
  },
  duplicateSelected() {
    const sel = get().selection;
    if (!sel) return;
    const newId = uid();
    const ok = get().updateShot((s) => {
      const list = sel.kind === 'actor' ? s.actors : s.props;
      const src = list.find((a) => a.id === sel.id);
      if (!src) return s;
      const c = structuredClone(src);
      c.id = newId;
      c.position = [src.position[0] + 0.6, src.position[1], src.position[2]];
      list.push(c);
      return s;
    });
    if (ok) set({ selection: { kind: sel.kind, id: newId } });
  },

  // ---------- props in scene ----------
  addPropInstance(propId, shape) {
    const lib = get().library.props.find((p) => p.id === propId);
    const kit = SETS[shape];
    const inst = {
      id: uid(), propId: propId || null, shape: shape || lib?.shape || 'box',
      position: [0, 0, 0.8], rotation: [0, 0, 0], scale: [...(lib?.size || kit?.size || [0.5, 0.5, 0.5])],
      color: lib?.color || kit?.color || '#9aa0a6', label: lib ? '' : kit?.label.toLowerCase() || shape || 'box',
    };
    if (get().updateShot((s) => { s.props.push(inst); return s; })) set({ selection: { kind: 'prop', id: inst.id } });
  },
  updatePropInst(id, patch, opts) {
    get().updateShot((s) => {
      const a = s.props.find((x) => x.id === id);
      const p = a && (typeof patch === 'function' ? patch(a) : patch);
      if (a && s.camB && get().camKey === 'camB') { // working on the end: a prop that is moved here travels there
        const { position, rotation, scale, ...rest } = p, end = { ...(a.end || {}), ...(position && { position }), ...(rotation && { rotation }), ...(scale && { scale }) };
        Object.assign(a, rest); if (position || rotation || scale) a.end = end;
      } else if (a) Object.assign(a, p);
      return s;
    }, opts || (typeof patch === 'function' ? undefined : { key: `prop:${id}:${Object.keys(patch)}` }));
  },

  // ---------- library ----------
  setLibrary(fn, { label = 'Library', key = null } = {}) {
    const next = fn(structuredClone(get().library));
    if (JSON.stringify(next) === JSON.stringify(get().library)) return;
    get()._record({ key, label });
    set({ library: next });
    get()._saveLibrary();
  },
  addCharacter() {
    const used = new Set(get().library.characters.map((c) => c.color));
    const color = (TAG_COLORS.find((c) => !used.has(c.hex)) || TAG_COLORS[get().library.characters.length % TAG_COLORS.length]).hex;
    const c = {
      id: uid(), name: `Character ${get().library.characters.length + 1}`, color, description: '', tags: '',
      looks: [{ id: uid(), name: 'Default', images: [], description: '' }],
    };
    get().setLibrary((l) => { l.characters.push(c); return l; }, { label: 'Add character' });
    return c.id;
  },
  addLibraryProp() {
    const p = { id: uid(), name: `Prop ${get().library.props.length + 1}`, color: '#9aa0a6', description: '', images: [], shape: 'box', size: [0.5, 0.5, 0.5] };
    get().setLibrary((l) => { l.props.push(p); return l; }, { label: 'Add prop to library' });
    return p.id;
  },
  addEnvironment() {
    const e = { id: uid(), name: `Place ${get().library.environments.length + 1}`, description: '', images: [] };
    get().setLibrary((l) => { l.environments.push(e); return l; }, { label: 'Add place' });
    return e.id;
  },
  savePose(name, pose) {
    get().setLibrary((l) => { l.poses.push({ id: uid(), name, pose: clonePose(pose) }); return l; }, { label: 'Save pose' });
  },
  deletePose(id) {
    get().setLibrary((l) => { l.poses = l.poses.filter((p) => p.id !== id); return l; }, { label: 'Delete saved pose' });
  },

  // ---------- character pass (separate review step, not part of Generate) ----------
  win: null, // the window on top: starters, styles or film
  charPassOpen: false,
  async openCharPass(baseUrl) {
    const shot = get().shot();
    if (baseUrl && shot.charPass?.baseUrl !== baseUrl) {
      const hasWork = Object.values(shot.charPass?.chars || {}).some((c) => c.candidates?.length);
      if (hasWork && !(await askConfirm('The takes from the current pass stay on disk but leave this list.', { title: 'Start a new character pass on this image?', confirmLabel: 'Start new pass', danger: false }))) return;
      get().updateShot((s) => { s.charPass = { baseUrl, chars: {}, createdAt: Date.now() }; return s; }, { history: false });
    }
    if (!get().shot().charPass) return;
    set({ charPassOpen: true, selection: null });
  },
  closeCharPass() { set({ charPassOpen: false }); },

  // ---------- selection / ui ----------
  select(sel) { set({ selection: sel }); },
  setGizmo(m) { set({ gizmoMode: m }); },
  setView(v) { set({ view: v, moveT: null }); },
  setPage(page) {
    try { localStorage.setItem('sf.page', page); } catch {}
    set({ page, moveT: null });
  },
  setUi(patch) { set(patch); },
  /** Open/close a part of the window. name: 'left' | 'right' | 'shots' | 'sides' (both side panels together). */
  togglePanel(name) {
    const p = { ...get().panels };
    if (name === 'sides') { const open = p.left || p.right; p.left = !open; p.right = !open; } else p[name] = !p[name];
    try { localStorage.setItem('sf.panels', JSON.stringify(p)); } catch {}
    set({ panels: p });
  },
}));

export const useShot = () => useStore((s) => s.project?.shots.find((x) => x.id === s.project.activeShotId) || s.project?.shots[0]);
