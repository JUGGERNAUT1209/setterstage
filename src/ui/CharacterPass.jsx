import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Brush, Check, X } from 'lucide-react';
import { Icon, Pic, keyTaken, useWindow } from './kit.jsx';
import { useStore, useShot, getLook } from '../store.js';
import { api, loadImage } from '../api.js';
import { makeSheet } from '../capture.js';
import { regionPrompt } from '../prompt.js';
import {
  fitBox, contextBox, cropCanvas, autoLimits, composite, prepareTake,
  maskCanvas, maskBounds, stamp, strokeSegment, AUTO_SPREAD,
} from '../charpass.js';
import { engineList, defaultEngine, requestTakes } from '../identity.js';
import { usePipelines } from './GeneratePanel.jsx';

const DEFAULTS = { spread: AUTO_SPREAD, maskUrl: null, engine: null, lookId: null, blend: 'smart', count: 2, resolution: '1k', prompt: null, candidates: [], approved: null, pending: [] };
const UNDO_MAX = 20;

// ---- polling that survives closing the window (takes land in shot.charPass) ----
const polling = new Set();
async function pollTakes(shotId, actorId, pend) {
  if (polling.has(pend.jobId)) return;
  polling.add(pend.jobId);
  const st = () => useStore.getState();
  for (;;) {
    let j;
    try { j = await api.get(`/api/jobs/${pend.jobId}`); } catch (e) { j = { status: 'error', error: /Unknown job/.test(e.message) ? 'This request is no longer known to the server' : e.message }; }
    const patchChar = (fn) => st().updateShotById(shotId, (s) => {
      const c = s.charPass?.chars?.[actorId];
      if (c) fn(c);
      return s;
    }, { history: false });
    if (j.status === 'running') {
      patchChar((c) => { const p = c.pending.find((x) => x.jobId === pend.jobId); if (p) p.progress = j.progress; });
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    patchChar((c) => {
      c.pending = c.pending.filter((x) => x.jobId !== pend.jobId);
      if (j.status === 'done') for (const o of j.outputs || []) c.candidates.push({ url: o.url, box: pend.box, sourceUrl: pend.sourceUrl, model: pend.model, look: pend.look, seed: pend.seed, at: Date.now() });
      else if (j.error !== 'Cancelled') c.lastError = j.error;
    });
    // the error is shown on the character's card; say it elsewhere only if that window is closed
    if (j.status !== 'done' && j.error !== 'Cancelled' && !st().charPassOpen) st().notify(`Character pass: ${j.error}`, 'error');
    polling.delete(pend.jobId);
    return;
  }
}

export default function CharacterPass() {
  const open = useStore((s) => s.charPassOpen);
  return open ? <CharacterPassWindow /> : null;
}

function CharacterPassWindow() {
  const shot = useShot();
  const project = useStore((s) => s.project);
  const library = useStore((s) => s.library);
  const { updateShot, notify, closeCharPass } = useStore.getState();
  const pipelines = usePipelines();
  const cp = shot.charPass;
  const [base, setBase] = useState(null);
  const [masks, setMasks] = useState({}); // actorId -> { canvas (limit), box, aspect, thumb, dist, painted, v }
  const [layers, setLayers] = useState({ list: [], byActor: {} });
  const [focus, setFocus] = useState(null);
  const [trial, setTrial] = useState(null); // { actorId, cand }
  const [preview, setPreview] = useState(null);
  const [showOrig, setShowOrig] = useState(false);
  const [showMask, setShowMask] = useState(true);
  const [saving, setSaving] = useState(false);
  const [brush, setBrush] = useState({ tool: null, size: 40, hardness: 0.5 });
  const [cursor, setCursor] = useState(null);
  const [zoom, setZoom] = useState({ k: 1, x: 0, y: 0 });
  const [, setTick] = useState(0);
  const wrapRef = useRef();
  const stageRef = useRef();
  const imgRef = useRef();
  const overlayRef = useRef();
  const drawing = useRef(null);
  const panning = useRef(null);
  const space = useRef(false);
  const undo = useRef({});
  const prepCache = useRef(new Map());

  const engines = useMemo(() => engineList(pipelines.data), [pipelines.data]);
  const fallbackEngine = defaultEngine(engines);
  const engineOf = (c) => engines.find((e) => e.id === (c.engine || c.model)) || engines.find((e) => e.id === fallbackEngine) || engines[0];

  const charState = (id) => ({ ...DEFAULTS, ...(cp?.chars?.[id] || {}) });
  const setChar = (id, patch) => updateShot((s) => {
    s.charPass.chars ||= {};
    s.charPass.chars[id] = { ...DEFAULTS, ...(s.charPass.chars[id] || {}), ...patch };
    return s;
  }, { history: false });

  const cast = useMemo(() => shot.actors.filter((a) => !a.hidden).map((a) => ({ actor: a, char: library.characters.find((c) => c.id === a.characterId) })).filter((x) => x.char), [shot.actors, library]);
  const nameOf = (id) => cast.find((c) => c.actor.id === id)?.char.name || 'character';
  const lookOf = (actor, char) => getLook(char, charState(actor.id).lookId || actor.lookId);

  useEffect(() => { if (cp?.baseUrl) loadImage(cp.baseUrl).then(setBase).catch((e) => notify(e.message, 'error')); }, [cp?.baseUrl]);
  useEffect(() => {
    for (const [aid, c] of Object.entries(cp?.chars || {})) for (const p of c.pending || []) pollTakes(shot.id, aid, p);
  }, []); // eslint-disable-line

  const regionFor = (id, canvas) => {
    const b = maskBounds(canvas);
    if (!b) return { box: null, aspect: null, thumb: null };
    const W = canvas.width, H = canvas.height;
    const eng = engineOf(charState(id));
    const f = fitBox(contextBox(b, W, H), W, H, eng?.local ? null : eng?.aspects);
    return { box: f.box, aspect: f.aspect, thumb: base ? cropCanvas(base, f.box).toDataURL('image/jpeg', 0.8) : null };
  };

  // ---------- limits: painted (saved PNG) or automatic from the 3D layout ----------
  const maskKey = cast.map(({ actor }) => { const c = charState(actor.id); return `${actor.id}:${c.maskUrl || `auto${c.spread}`}:${engineOf(c)?.id}`; }).join('|')
    + `|${shot.camera.position}|${shot.camera.focal}|${JSON.stringify(shot.actors.map((a) => [a.position, a.rotationY, a.pose]))}`;
  useEffect(() => {
    if (!base) return;
    let alive = true;
    (async () => {
      const W = base.naturalWidth, H = base.naturalHeight;
      const autos = await autoLimits(shot, W, H, (id) => charState(id).spread, cast.map((c) => c.actor.id));
      const next = {};
      for (const { actor } of cast) {
        const c = charState(actor.id);
        const auto = autos.find((r) => r.actorId === actor.id);
        const canvas = c.maskUrl ? await maskCanvas(W, H, c.maskUrl) : auto?.canvas || await maskCanvas(W, H, null);
        next[actor.id] = { canvas, dist: auto?.dist ?? 0, painted: !!c.maskUrl, v: `${c.maskUrl || `auto${c.spread}`}`, ...regionFor(actor.id, canvas) };
      }
      if (alive) setMasks(next);
    })().catch((e) => notify(`Regions: ${e.message}`, 'error'));
    return () => { alive = false; };
  }, [base, maskKey, engines.length]); // eslint-disable-line

  const order = useMemo(() => Object.entries(masks).sort((a, b) => b[1].dist - a[1].dist).map(([id]) => id), [masks]);

  // ---------- paste-ready layers for approved / previewed takes ----------
  const prepare = async (id, cand) => {
    const m = masks[id];
    const c = charState(id);
    const key = `${cand.url}|${c.blend}|${m.v}`;
    if (!prepCache.current.has(key)) {
      const source = cand.sourceUrl ? await loadImage(cand.sourceUrl) : cropCanvas(base, cand.box);
      prepCache.current.set(key, await prepareTake({ takeUrl: cand.url, source, limit: m.canvas, box: cand.box, mode: c.blend === 'region' ? 'region' : 'smart' }));
    }
    return prepCache.current.get(key);
  };
  const buildLayers = async ({ useTrial, exclude }) => {
    const list = [], byActor = {};
    for (const id of order) {
      if (id === exclude || !masks[id]) continue;
      const c = charState(id);
      let cand = c.candidates.find((x) => x.url === c.approved);
      if (useTrial && trial?.actorId === id) cand = trial.cand;
      if (!cand) continue;
      const p = await prepare(id, cand);
      const L = { canvas: p.canvas, box: cand.box, info: p.info, url: cand.url };
      list.push(L);
      byActor[id] = L;
    }
    return { list, byActor };
  };

  useEffect(() => {
    if (!base || !order.length) { if (base) setPreview(cp.baseUrl); return; }
    let alive = true;
    (async () => {
      const ls = await buildLayers({ useTrial: true });
      if (!alive) return;
      setLayers(ls);
      const k = Math.min(1, 2000 / base.naturalWidth);
      setPreview(ls.list.length ? composite(base, ls.list, k).toDataURL('image/jpeg', 0.92) : cp.baseUrl);
    })().catch((e) => notify(e.message, 'error'));
    return () => { alive = false; };
  }, [base, masks, cp?.chars, trial]); // eslint-disable-line

  // ---------- overlay: region tint, crop box, brush cursor ----------
  const drawOverlay = useCallback(() => {
    const ov = overlayRef.current, img = imgRef.current;
    if (!ov || !img || !base) return;
    const q = Math.min(3, Math.max(1, zoom.k));
    const w = Math.round(img.clientWidth * q), h = Math.round(img.clientHeight * q);
    if (!w || !h) return;
    if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; }
    const ctx = ov.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    const k = w / base.naturalWidth;
    const m = focus && masks[focus];
    if (m && (showMask || brush.tool) && !showOrig) {
      const t = document.createElement('canvas');
      t.width = w; t.height = h;
      const tc = t.getContext('2d');
      const L = !brush.tool && layers.byActor[focus];
      if (L) tc.drawImage(L.canvas, L.box[0] * k, L.box[1] * k, L.box[2] * k, L.box[3] * k); // what this take actually pastes
      else tc.drawImage(m.canvas, 0, 0, w, h); // the limit
      tc.globalCompositeOperation = 'source-in';
      tc.fillStyle = brush.tool ? 'rgba(255, 64, 129, 0.45)' : L ? 'rgba(62, 207, 142, 0.28)' : 'rgba(255, 207, 63, 0.3)';
      tc.fillRect(0, 0, w, h);
      ctx.drawImage(t, 0, 0);
      if (m.box && !drawing.current) {
        ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 1.5 * q; ctx.setLineDash([7 * q, 5 * q]);
        ctx.strokeRect(m.box[0] * k, m.box[1] * k, m.box[2] * k, m.box[3] * k);
        ctx.setLineDash([]);
      }
    }
    if (brush.tool && cursor) {
      const r = brush.size * k;
      ctx.lineWidth = 1.5 * q;
      ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.beginPath(); ctx.arc(cursor.x, cursor.y, r + 1.5 * q, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = brush.tool === 'erase' ? '#ff6b6b' : '#ffffff';
      ctx.beginPath(); ctx.arc(cursor.x, cursor.y, r, 0, Math.PI * 2); ctx.stroke();
    }
  });
  useEffect(() => { drawOverlay(); });
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const ro = new ResizeObserver(() => drawOverlay());
    ro.observe(img);
    return () => ro.disconnect();
  }, [preview]); // eslint-disable-line

  // ---------- zoom & pan ----------
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      const stage = stageRef.current;
      if (!stage) return;
      const r = el.getBoundingClientRect();
      const cx = e.clientX - r.left, cy = e.clientY - r.top;
      setZoom((z) => {
        const k = Math.min(8, Math.max(1, z.k * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
        if (k === 1) return { k: 1, x: 0, y: 0 };
        const L = stage.offsetLeft, T = stage.offsetTop;
        const ux = (cx - L - z.x) / z.k, uy = (cy - T - z.y) / z.k;
        return { k, x: cx - L - k * ux, y: cy - T - k * uy };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [preview]);

  // ---------- painting ----------
  const toImage = (e) => {
    const ov = overlayRef.current;
    const r = ov.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * base.naturalWidth, y: ((e.clientY - r.top) / r.height) * base.naturalHeight,
      sx: ((e.clientX - r.left) / r.width) * ov.width, sy: ((e.clientY - r.top) / r.height) * ov.height,
    };
  };
  const pushUndo = (id) => {
    const c = masks[id].canvas;
    const stack = (undo.current[id] ||= []);
    stack.push(c.getContext('2d').getImageData(0, 0, c.width, c.height));
    if (stack.length > UNDO_MAX) stack.shift();
  };
  const commitMask = async (id) => {
    const m = masks[id];
    if (!m) return;
    Object.assign(m, regionFor(id, m.canvas), { painted: true, v: `p${Date.now()}` });
    setMasks((x) => ({ ...x }));
    try {
      const { url } = await api.post('/api/upload', { dataUrl: m.canvas.toDataURL('image/png'), name: `mask_${nameOf(id)}` });
      m.v = url;
      setChar(id, { maskUrl: url });
    } catch (e) { notify(`Could not save the region: ${e.message}`, 'error'); }
  };
  const onDown = (e) => {
    if (!base) return;
    if (e.button === 1 || (e.button === 0 && space.current)) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      panning.current = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button !== 0 || !brush.tool || !focus || !masks[focus]) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pushUndo(focus);
    const p = toImage(e);
    stamp(masks[focus].canvas.getContext('2d'), p.x, p.y, brush.size, brush.hardness, brush.tool === 'erase');
    drawing.current = p;
    setTick((t) => t + 1);
  };
  const onMove = (e) => {
    if (!base) return;
    if (panning.current) {
      const dx = e.clientX - panning.current.x, dy = e.clientY - panning.current.y;
      panning.current = { x: e.clientX, y: e.clientY };
      setZoom((z) => ({ ...z, x: z.x + dx, y: z.y + dy }));
      return;
    }
    if (!brush.tool) return;
    const p = toImage(e);
    setCursor({ x: p.sx, y: p.sy });
    if (drawing.current && focus && masks[focus]) {
      strokeSegment(masks[focus].canvas.getContext('2d'), drawing.current, p, brush.size, brush.hardness, brush.tool === 'erase');
      drawing.current = p;
    }
  };
  const onUp = () => {
    panning.current = null;
    if (!drawing.current) return;
    drawing.current = null;
    commitMask(focus);
  };
  const undoStroke = () => {
    const stack = undo.current[focus];
    if (!stack?.length || !masks[focus]) return;
    masks[focus].canvas.getContext('2d').putImageData(stack.pop(), 0, 0);
    commitMask(focus);
  };
  const clearMask = () => {
    if (!masks[focus]) return;
    pushUndo(focus);
    const c = masks[focus].canvas;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    commitMask(focus);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (keyTaken(e)) return;
      if (e.key === ' ') { space.current = true; e.preventDefault(); return; }
      if (e.key === '0') setZoom({ k: 1, x: 0, y: 0 });
      if (!focus) return;
      if (e.key === 'b' || e.key === 'B') { setTrial(null); setBrush((b) => ({ ...b, tool: 'paint' })); }
      if (e.key === 'e' || e.key === 'E') { setTrial(null); setBrush((b) => ({ ...b, tool: 'erase' })); }
      if (e.key === '[') setBrush((b) => ({ ...b, size: Math.max(4, Math.round(b.size / 1.2)) }));
      if (e.key === ']') setBrush((b) => ({ ...b, size: Math.min(400, Math.round(b.size * 1.2)) }));
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoStroke(); }
    };
    const onKeyUp = (e) => { if (e.key === ' ') space.current = false; };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); };
  });

  // Escape steps back one thing at a time: the brush, the take on trial, then the window
  const box = useRef();
  useWindow(box, () => { if (brush.tool) setBrush((b) => ({ ...b, tool: null })); else if (trial) setTrial(null); else closeCharPass(); });

  // ---------- generation / saving ----------
  const generate = async (actor, char) => {
    const m = masks[actor.id];
    const look = lookOf(actor, char);
    if (!m?.box || !base) return notify(`Paint a region for ${char.name} first`, 'error');
    if (!look?.images?.length) return notify(`${char.name} has no reference images for this look`, 'error');
    const c = charState(actor.id);
    const engine = engineOf(c);
    try {
      // the model sees the image as it stands now: other characters' approved takes included, this one excluded
      const others = await buildLayers({ useTrial: false, exclude: actor.id });
      const crop = cropCanvas(composite(base, others.list), m.box);
      const sheet = await makeSheet(look.images);
      const prompt = c.prompt ?? regionPrompt(shot, char, look, actor);
      const { jobId, seed, cropUrl } = await requestTakes({ projectId: project.id, shotId: shot.id, actorId: actor.id, engine, crop, sheet, prompt, count: c.count, aspect: m.aspect, resolution: c.resolution, box: m.box });
      const pend = { jobId, box: m.box, sourceUrl: cropUrl, model: engine.short || engine.name, look: look.name, seed, progress: 'Starting…' };
      setChar(actor.id, { pending: [...charState(actor.id).pending, pend], lastError: null });
      pollTakes(shot.id, actor.id, pend);
    } catch (e) { notify(e.message, 'error'); }
  };
  const generateAll = async () => {
    const todo = cast.filter(({ actor, char }) => masks[actor.id]?.box && !charState(actor.id).approved && !charState(actor.id).pending.length && lookOf(actor, char)?.images?.length);
    if (!todo.length) return notify('Every character already has takes running or an approved take');
    for (const { actor, char } of todo) await generate(actor, char);
  };

  const approvedCount = order.filter((id) => charState(id).approved).length;
  const saveFinal = async () => {
    if (!approvedCount) return;
    setSaving(true);
    try {
      const ls = await buildLayers({ useTrial: false });
      const { url } = await api.post('/api/upload', { dataUrl: composite(base, ls.list).toDataURL('image/png'), name: `${shot.name}_character_pass.png` });
      const names = order.filter((id) => charState(id).approved).map(nameOf).join(', ');
      updateShot((s) => {
        s.outputs = [{ url, pipeline: 'Character pass', label: 'Character pass', prompt: `Replaced: ${names}`, createdAt: Date.now() }, ...(s.outputs || [])];
        s.charPass.finalUrl = url;
        return s;
      }, { history: false });
      notify(`Saved with this shot’s frames (${approvedCount} character${approvedCount === 1 ? '' : 's'} replaced)`);
    } catch (e) { notify(e.message, 'error'); } finally { setSaving(false); }
  };

  const startPaint = (id) => { setFocus(id); setTrial(null); setBrush((b) => ({ ...b, tool: 'paint' })); };
  const pending = cast.reduce((n, { actor }) => n + charState(actor.id).pending.length, 0);

  if (!cp) return null;
  return (
    <div className="cpass" data-window ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Character pass">
      <header className="cp-head">
        <b>Character pass</b><span className="muted">{shot.name}</span>
        <span className="muted small">Redo one character at a time. The rest of the picture stays as it is.</span>
        <div className="grow" />
        <button onClick={generateAll} disabled={!!pending} title="Generate takes for every character that has none approved yet">Generate all</button>
        <label className="check"><input type="checkbox" checked={showMask} onChange={(e) => setShowMask(e.target.checked)} /> Show paste area</label>
        <button className="ghost" aria-pressed={showOrig} onClick={() => setShowOrig((x) => !x)} title="Compare with the frame you started from">{showOrig ? 'Show changes' : 'Show original'}</button>
        <button className="primary" disabled={!approvedCount || saving} onClick={saveFinal}>{saving ? 'Saving…' : `Save as new frame (${approvedCount} approved)`}</button>
        <button className="ghost" onClick={closeCharPass}>Close</button>
      </header>
      <div className="cp-body">
        <div className="cp-main">
          <div className="cp-tools">
            {focus ? (
              <>
                <span className="small">Region: <b>{nameOf(focus)}</b> <span className="muted">({masks[focus]?.painted ? 'painted' : 'auto'})</span></span>
                <div className="seg">
                  <button className={brush.tool === 'paint' ? 'on' : ''} onClick={() => { setTrial(null); setBrush((b) => ({ ...b, tool: b.tool === 'paint' ? null : 'paint' })); }} title="Allow changes here (B)">Paint</button>
                  <button className={brush.tool === 'erase' ? 'on' : ''} onClick={() => { setTrial(null); setBrush((b) => ({ ...b, tool: b.tool === 'erase' ? null : 'erase' })); }} title="Protect this area from any change (E)">Protect</button>
                </div>
                <label className="cp-slider">Size {brush.size}
                  <input type="range" min={4} max={400} value={brush.size} onChange={(e) => setBrush((b) => ({ ...b, size: +e.target.value }))} />
                </label>
                <label className="cp-slider">Soft {Math.round((1 - brush.hardness) * 100)}%
                  <input type="range" min={0} max={0.95} step={0.05} value={1 - brush.hardness} onChange={(e) => setBrush((b) => ({ ...b, hardness: 1 - +e.target.value }))} />
                </label>
                <button className="ghost small" onClick={undoStroke} disabled={!undo.current[focus]?.length} title="Undo stroke (Ctrl+Z)">Undo</button>
                <button className="ghost small" onClick={clearMask} title="Clear the region and paint from scratch">Clear</button>
                {masks[focus]?.painted && <button className="ghost small" onClick={() => { undo.current[focus] = []; setChar(focus, { maskUrl: null }); }} title="Discard the painting and use the automatic region from the 3D layout">Reset to auto</button>}
                {brush.tool && <button className="small" onClick={() => setBrush((b) => ({ ...b, tool: null }))}>Done</button>}
              </>
            ) : <span className="muted small">Select a character on the right. Scroll to zoom, hold Space (or middle mouse) to pan.</span>}
            <div className="grow" />
            <span className="muted small">{Math.round(zoom.k * 100)}%</span>
            <button className="ghost small" onClick={() => setZoom({ k: 1, x: 0, y: 0 })} disabled={zoom.k === 1} title="Fit (0)">Fit</button>
          </div>
          <div className="cp-preview" ref={wrapRef}>
            {preview ? (
              <div className="cp-stage" ref={stageRef} style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k})` }}>
                <img ref={imgRef} src={showOrig ? cp.baseUrl : preview} alt="" onLoad={drawOverlay} draggable={false} />
                <canvas
                  ref={overlayRef}
                  className="cp-overlay"
                  style={{ cursor: brush.tool ? 'none' : zoom.k > 1 ? 'grab' : 'default' }}
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onPointerLeave={() => setCursor(null)}
                />
              </div>
            ) : <p className="muted">Preparing…</p>}
            {trial && <div className="cp-trial">Previewing a take for {nameOf(trial.actorId)}. <button type="button" className="link" onClick={() => setTrial(null)}>Stop</button></div>}
          </div>
        </div>
        <div className="cp-list">
          {cast.map(({ actor, char }) => {
            const c = charState(actor.id);
            const m = masks[actor.id];
            const engine = engineOf(c);
            const look = lookOf(actor, char);
            const L = layers.byActor[actor.id];
            return (
              <div key={actor.id} className={`cp-card ${focus === actor.id ? 'focus' : ''} ${c.approved ? 'ok' : ''}`} onClick={() => setFocus(actor.id)}>
                <div className="row tight">
                  <span className="dot" style={{ background: char.color }} />
                  <b className="grow">{char.name}</b>
                  <span className={`chip ${c.approved ? 'ok' : ''}`}>{c.approved ? 'Approved' : c.candidates.length ? `${c.candidates.length} take${c.candidates.length > 1 ? 's' : ''}` : m?.box ? 'Original' : 'No region'}</span>
                </div>
                <div className="cp-refs">
                  {m?.thumb ? <img src={m.thumb} alt="" title="What the model sees (crop of the current image)" /> : <div className="ph" />}
                  {look?.images?.[0] ? <Pic url={look.images[0]} title={`Reference: ${look.name}`} /> : <div className="ph" title="No reference image" />}
                  <div className="grow">
                    {char.looks.length > 1 && (
                      <label>Look
                        <select value={look?.id || ''} onChange={(e) => setChar(actor.id, { lookId: e.target.value })}>
                          {char.looks.map((l) => <option key={l.id} value={l.id}>{l.name}{l.images?.length ? '' : ' (no images)'}</option>)}
                        </select>
                      </label>
                    )}
                    <label>Engine
                      <select value={engine?.id} onChange={(e) => setChar(actor.id, { engine: e.target.value })}>
                        {engines.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </select>
                    </label>
                    <div className="grid2">
                      <label>Takes<select value={c.count} onChange={(e) => setChar(actor.id, { count: +e.target.value })}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
                      {!engine?.local && engine?.resolutions?.length ? (
                        <label>Size<select value={engine.resolutions.includes(c.resolution) ? c.resolution : engine.resolutions[0]} onChange={(e) => setChar(actor.id, { resolution: e.target.value })}>{engine.resolutions.map((r) => <option key={r}>{r}</option>)}</select></label>
                      ) : <span />}
                    </div>
                  </div>
                </div>
                <div className="row">
                  <button className="ghost small" onClick={(e) => { e.stopPropagation(); startPaint(actor.id); }}><Icon as={Brush} size={13} />{m?.painted ? 'Edit region' : 'Paint region'}</button>
                  <select className="small-select" value={c.blend} onChange={(e) => setChar(actor.id, { blend: e.target.value })} title="Smart: paste only pixels the take really changed inside the region. Whole region: paste everything inside the region.">
                    <option value="smart">Paste: changes only</option>
                    <option value="region">Paste: whole region</option>
                  </select>
                </div>
                <details>
                  <summary className="muted small">Prompt{!m?.painted ? ' & auto region size' : ''}</summary>
                  {!m?.painted && (
                    <label>Auto region reach {Math.round(c.spread * 100)}%
                      <input type="range" min={0.04} max={0.5} step={0.01} value={c.spread} onChange={(e) => setChar(actor.id, { spread: +e.target.value })} />
                    </label>
                  )}
                  <textarea rows={6} value={c.prompt ?? (look ? regionPrompt(shot, char, look, actor) : '')} onChange={(e) => setChar(actor.id, { prompt: e.target.value })} />
                  {c.prompt != null && <button className="ghost small" onClick={() => setChar(actor.id, { prompt: null })}>Reset prompt</button>}
                </details>
                <div className="row">
                  <button className="primary" disabled={!m?.box || !look?.images?.length} onClick={(e) => { e.stopPropagation(); setFocus(actor.id); generate(actor, char); }}>
                    {c.candidates.length ? 'Generate more' : 'Generate'}
                  </button>
                  {c.approved && <button className="ghost small" onClick={() => setChar(actor.id, { approved: null })}>Back to original</button>}
                </div>
                {c.pending.map((p) => <div key={p.jobId} className="job"><small>{p.model}: {p.progress}</small></div>)}
                {c.lastError && <div className="warn">{c.lastError}</div>}
                {L?.info.mode === 'region-fallback' && <div className="warn">This take redrew the surroundings too, so the whole region is pasted. For a cleaner result, try another take or paint a tighter region.</div>}
                {L && L.info.mode === 'smart' && L.info.changed < 0.01 && <div className="warn">This take is almost identical to the original inside the region.</div>}
                {!!c.candidates.length && (
                  <div className="cp-cands">
                    {c.candidates.map((cand) => (
                      <div key={cand.url} className={`cp-cand ${c.approved === cand.url ? 'on' : ''} ${trial?.cand?.url === cand.url ? 'trial' : ''}`}>
                        <button type="button" className="cp-take" aria-pressed={trial?.cand?.url === cand.url} aria-label={`Preview take by ${cand.model}`} onClick={(e) => { e.stopPropagation(); setFocus(actor.id); setBrush((b) => ({ ...b, tool: null })); setTrial(trial?.cand?.url === cand.url ? null : { actorId: actor.id, cand }); }} title="Click to preview in the scene"><Pic url={cand.url} /></button>
                        <div className="cp-cand-bar">
                          <button className="small" aria-label="Approve this take" title="Approve this take" onClick={(e) => { e.stopPropagation(); setChar(actor.id, { approved: cand.url }); setTrial(null); }}><Icon as={Check} size={13} /></button>
                          <button className="small ghost" aria-label="Discard this take" title="Discard this take" onClick={(e) => { e.stopPropagation(); setChar(actor.id, { candidates: c.candidates.filter((x) => x.url !== cand.url), approved: c.approved === cand.url ? null : c.approved }); if (trial?.cand?.url === cand.url) setTrial(null); }}><Icon as={X} size={13} /></button>
                        </div>
                        <small>{cand.model}{cand.look && char.looks.length > 1 ? `, ${cand.look}` : ''}</small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {!cast.length && <p className="empty">This shot has no characters. Add characters in the 3D view so their regions can be found.</p>}
        </div>
      </div>
    </div>
  );
}
