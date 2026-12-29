// Lets any agent that speaks MCP (through mcp/setterstage-mcp.js) drive the open app.
// The server holds each request open until a command arrives (long-poll), so this keeps
// working when the tab is in the background, where timers are throttled.
import { api } from './api.js';
import { useStore, shotCode } from './store.js';
import { applySceneSpec, sceneContext, shotToSpec } from './sceneSpec.js';
import { capturePasses } from './capture.js';
import { registry } from './scene/registry.js';
import { shotAt } from './staging.js';
import { recording } from './playblast.js';
import * as agent from './agent.js';
import { makeSound } from './sound.js';

const WHILE_RECORDING = new Set(['get_context', 'get_models', 'check_request', 'get_results', 'view_frame', 'make_film', 'get_cut']);
async function handle(cmd) {
  const st = useStore.getState();
  const p = cmd.payload || {};
  const who = String(cmd.who || '').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40) || 'Your agent';
  if (recording() && !WHILE_RECORDING.has(cmd.type)) throw new Error('Setter Stage is recording from the stage, so nothing can be changed or drawn just now. Call make_film without start to see how long it will take, then try again.');
  switch (cmd.type) {
    case 'get_context': return sceneContext();
    case 'set_scene': {
      const res = await applySceneSpec(p.spec, { target: p.target === 'active' ? 'active' : 'new' });
      st.notify(`${who} ${res.target}: ${res.shot}`, 'info', { label: 'Undo', run: () => useStore.getState().undo() });
      return { ...res, scene: shotToSpec(useStore.getState().shot(), useStore.getState().library) };
    }
    case 'select_shot': {
      const s = agent.findShot(p.name || p.code || '');
      st.setActiveShot(s.id);
      return { active: s.name };
    }
    case 'render': {
      // right after a shot switch the 3D view remounts; give it a moment
      for (let i = 0; i < 40 && !registry.content; i++) await new Promise((r) => setTimeout(r, 50));
      const saved = st.shot();
      if (p.end && !saved.camB) throw new Error('This shot has no end. Give it one with set_scene and "end".');
      const shot = shotAt(saved, p.end ? 'camB' : 'camera');
      const a = shot.aspect.split(':').map(Number);
      const w = a[0] >= a[1] ? 896 : Math.round((896 * a[0]) / a[1] / 16) * 16;
      const h = a[0] >= a[1] ? Math.round((896 * a[1]) / a[0] / 16) * 16 : 896;
      const passes = await capturePasses(shot, st.library, { width: w, height: h });
      return { image: passes.blocking, layout: passes.layout.map((l) => ({ name: l.name, kind: l.kind, where: l.where, depth: l.depth || '', facing: l.facing || '', offscreen: !!l.offscreen })) };
    }
    case 'add_image': {
      // attach an already-uploaded image (/files/...) to a shot's Results: { shot (name or code), url, label?, prompt?, bookmarked? }
      const want = String(p.shot || '').trim().toLowerCase();
      const s = st.project.shots.find((x) => (shotCode(st.project, x.id) || '').toLowerCase() === want) || st.project.shots.find((x) => x.name.toLowerCase() === want) || st.shot();
      if (!String(p.url || '').startsWith('/files/')) throw new Error('url must be an uploaded /files/... path');
      st.updateShotById(s.id, (x) => { x.outputs = [{ url: p.url, ...(/\.(mp4|webm|mov)$/i.test(p.url) ? { kind: 'video', duration: +p.duration || undefined } : {}), createdAt: Date.now(), seed: null, pipeline: p.pipeline || 'imported', prompt: p.prompt || '', label: p.label || 'imported', bookmarked: !!p.bookmarked }, ...(x.outputs || []).filter((o) => o.url !== p.url)]; return x; }, { history: false });
      return { shot: s.name, code: shotCode(st.project, s.id) };
    }
    case 'set_scenes': {
      // rename / reorder scene groups: { scenes: ["title 1", "title 2", ...] } — matched by position
      const titles = Array.isArray(p.scenes) ? p.scenes : [];
      const cur = st.project.scenes || [];
      const scenes = titles.map((t, i) => ({ id: cur[i]?.id || Math.random().toString(36).slice(2, 10), title: String(t) }));
      st._commit({ ...st.project, scenes: [...scenes, ...cur.slice(titles.length)] });
      return { scenes: scenes.map((x) => x.title) };
    }
    case 'get_models': return agent.models();
    case 'generate': return agent.generate(p, who);
    case 'check_request': return agent.request(String(p.id || ''));
    case 'get_results': return agent.results(p.shot);
    case 'view_frame': return agent.viewFrame(p);
    case 'note_frame': return agent.noteFrame(p, who);
    case 'record_move': return agent.record(p.shot);
    case 'view_move': return agent.viewMove(p);
    case 'review_film': return agent.reviewFilm(p);
    case 'fix_note': return agent.fixNote(p);
    case 'add_coverage': return agent.addCoverage(p);
    case 'new_film': { const r = await agent.newFilm(p); useStore.getState().notify(`${who} started a new film: ${r.film}`); return r; }
    case 'add_cast': return agent.addCast(p);
    case 'set_style': return agent.setStyle(p);
    case 'view_styles': return agent.viewStyles(p);
    case 'make_film': return agent.film(p);
    case 'get_cut': return agent.getCut();
    case 'set_cut': return agent.setCut(p);
    case 'make_sound': { const r = await makeSound(p); useStore.getState().notify(`${who} made sound for the film. Play it on the Cut page.`, 'info', { label: 'Undo', run: () => useStore.getState().undo() }); return r; }
    default: throw new Error(`Unknown command ${cmd.type}`);
  }
}

const seen = new Set();
let started = false;
export function startBridge() {
  if (started) return;
  started = true;
  const w = Math.random().toString(36).slice(2, 10); // this window
  let told = 0;
  const used = () => { if (Date.now() - told > 2000) { told = Date.now(); api.post('/api/bridge/focus', { w }).catch(() => {}); } };
  window.addEventListener('focus', used);
  window.addEventListener('pointerdown', used, true);
  (async () => {
    for (;;) {
      try {
        const cmd = await api.get(`/api/bridge/next?w=${w}`);
        if (!cmd?.id) continue;
        api.post('/api/bridge/ack', { id: cmd.id }).catch(() => {}); // confirm receipt, or the server re-sends it
        if (seen.has(cmd.id)) continue; // a re-send of something already handled
        seen.add(cmd.id);
        let res;
        try { res = { ok: true, data: await handle(cmd) }; } catch (e) { res = { ok: false, error: e.message }; }
        await api.post('/api/bridge/result', { id: cmd.id, ...res });
      } catch {
        await new Promise((r) => setTimeout(r, 3000)); // server restarting
      }
    }
  })();
}
