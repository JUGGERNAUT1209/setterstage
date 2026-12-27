import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, CircleAlert, CircleCheck, Columns2, Copy, Download, Ellipsis, Film, Lock, Maximize2, ScanSearch, Star, Trash2, Users, WandSparkles, X } from 'lucide-react';
import { useStore, useShot, shotCode } from '../store.js';
import { Icon, IconButton, Menu, Modal, Thumb, fullScreen, keyTaken } from './kit.jsx';
import { useTake } from './Takes.jsx';
import { askConfirm } from './dialog.jsx';
import { api, loadImage } from '../api.js';
import { trackJob } from '../jobs.js';
import { engineList, defaultEngine, planIdentity, runIdentityPass } from '../identity.js';
import { usePipelines } from './GeneratePanel.jsx';
import { capturePasses, makeSheet } from '../capture.js';
import { shotAt } from '../staging.js';
import { checkFrame, saveCheck } from '../finder.js';
import { replacePrompt, REPLACE_KEEP } from '../prompt.js';
import { promptLimit } from '../promptLimits.js';
import { cloudModels, engineName, bestImage } from '../engines.js';

/** In the copied prompt the sheets are @img2…; Magnific's MCP reads "@name" as a library item, so runs say "image 2". */
const forMcp = (p) => p.replace(/@img(\d+)/g, 'image $1');

/**
 * Two-step character replacement: this image + one sheet per character, with a short positional
 * prompt. Run it here, or copy the prompt and do it by hand in any image editor that takes references.
 */
function ReplacePanel({ o, models, onDone }) {
  const shot = useShot();
  const library = useStore((s) => s.library);
  const project = useStore((s) => s.project);
  const { notify } = useStore.getState();
  const [state, setState] = useState({ loading: true });
  const [text, setText] = useState('');
  const [model, setModel] = useState(null);
  const [busy, setBusy] = useState(false);
  const modelId = model || (models.find((m) => m.id === shot.pipeline) || bestImage(models))?.id;
  const chosen = models.find((m) => m.id === modelId);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const img = await loadImage(o.url);
        const W = img.naturalWidth, H = img.naturalHeight;
        const at = shotAt(shot, o.label === 'End frame' ? 'camB' : 'camera');
        const passes = await capturePasses(at, library, { width: W, height: H });
        const r = replacePrompt(at, library, passes.layout, shot.replaceKeep ?? REPLACE_KEEP);
        const sheets = await Promise.all(r.sheets.map(async (s) => ({ ...s, sheet: await makeSheet(s.urls) })));
        if (!live) return;
        setState({ W, H, sheets });
        setText(r.prompt);
      } catch (e) { if (live) setState({ error: e.message }); }
    })();
    return () => { live = false; };
  }, [o.url]); // eslint-disable-line

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); notify('Prompt copied. Add this image first, then the sheets in the order shown'); }
    catch { notify('Could not copy. Select the text and copy it by hand.', 'error'); }
  };
  const run = async () => {
    const prompt = forMcp(text);
    const max = promptLimit(modelId);
    if (max && prompt.length > max) return notify(`The prompt is ${prompt.length} characters; this model accepts ${max}.`, 'error');
    setBusy(true);
    try {
      const seed = Math.floor(Math.random() * 2 ** 31);
      const { jobId } = await api.post('/api/generate', {
        projectId: project.id, shotId: shot.id, backend: chosen.backend, pipeline: modelId, prompt, seed,
        width: state.W, height: state.H, resolution: shot.resolution,
        images: { base: o.url },
        refs: state.sheets.map((s) => ({ src: s.sheet, label: `${s.name} — character reference` })),
      });
      const m = models.find((x) => x.id === modelId);
      trackJob({ id: jobId, projectId: project.id, shotId: shot.id, shotName: shot.name, pipeline: m?.short || m?.name || modelId, seed, prompt, label: 'Replace characters' });
      notify('Started. The new frame will appear with this shot’s frames.');
      onDone();
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };

  if (state.loading) return <div className="rp"><span className="muted">Working out who is where…</span></div>;
  if (state.error) return <div className="rp"><div className="warn">{state.error}</div></div>;
  if (!state.sheets.length) return <div className="rp"><div className="warn">No visible characters with reference images in this shot.</div></div>;
  return (
    <div className="rp">
      <div className="rp-order">
        <figure><img src={o.url} alt="" /><figcaption>@img1 · this image</figcaption></figure>
        {state.sheets.map((s) => (
          <figure key={s.key}>
            <img src={s.sheet} alt="" />
            <figcaption>@img{s.img} · {s.name}{s.lookName && s.lookName !== 'Default' ? ` (${s.lookName})` : ''}</figcaption>
            <a href={s.sheet} download={`${s.img}-${s.name}.png`} title="Save this sheet to use it in another image editor">Save sheet</a>
          </figure>
        ))}
      </div>
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <div className="rp-row">
        <button onClick={copy}>Copy prompt</button>
        <span className="muted small">Left and right come from the 3D set. Check that they match the image.</span>
        <div className="grow" />
        <select value={modelId || ''} onChange={(e) => setModel(e.target.value)} disabled={!models.length}>
          {models.map((m) => <option key={m.id} value={m.id}>{engineName(m.backend)} · {m.short || m.name}</option>)}
        </select>
        <button className="primary" onClick={run} disabled={busy || !models.length} title={models.length ? `Uses your ${engineName(chosen.backend)} credit` : 'Connect a cloud engine in Settings first'}>{busy ? 'Sending…' : 'Replace characters'}</button>
      </div>
    </div>
  );
}

/** The Frames page: one large frame, what you can do with it, and a wipe against another take. */
export default function FramesPage() {
  const { shot, list, take: o, pick } = useTake('still');
  const project = useStore((s) => s.project);
  const { updateShot, notify, openCharPass, setPage, toggleBookmark } = useStore.getState();
  const pipelines = usePipelines();
  const engines = useMemo(() => engineList(pipelines.data), [pipelines.data]);
  const engine = engines.find((e) => e.id === defaultEngine(engines));
  const magnificOn = pipelines.data?.magnificStatus?.connected;
  const cloud = useMemo(() => cloudModels(pipelines.data), [pipelines.data]);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [against, setAgainst] = useState(null); // url of the take being compared
  const [wipe, setWipe] = useState(50);
  const [set3d, setSet3d] = useState(null); // the set itself, rendered to lay over the frame
  const [checking, setChecking] = useState(false);
  useEffect(() => { setReplaceOpen(false); setAgainst(null); }, [shot.id]);
  useEffect(() => { setReplaceOpen(false); }, [o?.url]);
  const index = list.indexOf(o);
  const screen = useRef();

  useEffect(() => {
    const k = (e) => {
      if (useStore.getState().charPassOpen || keyTaken(e)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight' && list[index + 1]) pick(list[index + 1]);
      if (e.key === 'ArrowLeft' && list[index - 1]) pick(list[index - 1]);
      if (e.key.toLowerCase() === 'b' && o) toggleBookmark(shot.id, o.url);
      if (e.key.toLowerCase() === 'f') fullScreen(screen.current);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [index, list, shot.id]); // eslint-disable-line

  if (!o) {
    return (
      <div className="monitor-page"><div className="monitor none">
        <div><h2>No frame for this shot yet</h2><p>Block the shot on Stage, then generate it from the panel on the right. You can also import a frame you already have.</p>
          <button onClick={() => setPage('stage')}><Icon as={Box} />Open Stage</button></div>
      </div></div>
    );
  }
  const fixIdentities = async () => {
    try {
      const st = useStore.getState();
      const img = await loadImage(o.url);
      const plan = await planIdentity(shot, st.library, img.naturalWidth, img.naturalHeight);
      if (!plan.items.length) throw new Error('No visible characters with reference images in this shot');
      if (!engine.local && !(await askConfirm(`${plan.items.length === 1 ? 'This is one paid image' : `Each of the ${plan.items.length} characters is one paid image`} on ${engineName(engine.backend)} (${engine.short}).`, { title: 'Redraw every character?', confirmLabel: 'Redraw', danger: false }))) return;
      runIdentityPass(plan, o.url, engine);
    } catch (e) { notify(e.message, 'error'); }
  };
  const upscale = async (mode, scale) => {
    if (!(await askConfirm(`${scale}, ${mode}. This uses Magnific credits.`, { title: 'Upscale this frame?', confirmLabel: 'Upscale', danger: false }))) return;
    try {
      const { jobId } = await api.post('/api/upscale', { imageUrl: o.url, mode, options: { scale, prompt: shot.style || '' }, projectId: project.id, shotId: shot.id });
      trackJob({ id: jobId, projectId: project.id, shotId: shot.id, shotName: shot.name, pipeline: `Upscale ${scale} ${mode}`, seed: o.seed, prompt: o.prompt });
    } catch (e) { notify(e.message, 'error'); }
  };
  const asFrame = (slot) => {
    if (updateShot((s) => { s.video = { ...(s.video || {}), mode: 'frames', [slot]: o.url }; return s; }) || shot.video?.[slot] === o.url) setPage('motion');
  };
  const overSet = async () => {
    try {
      const img = await loadImage(o.url);
      const { blocking } = await capturePasses(shotAt(shot, o.label === 'End frame' ? 'camB' : 'camera'), useStore.getState().library, { width: img.naturalWidth, height: img.naturalHeight });
      setSet3d({ for: o.url, url: blocking }); setAgainst('set');
    } catch (e) { notify(e.message, 'error'); }
  };
  const check = async () => { setChecking(true); try { await checkFrame(shot, o); } catch (e) { notify(e.message, 'error'); } finally { setChecking(false); } };
  const cmp = against === 'set' ? (set3d?.for === o.url ? set3d : null) : against && list.find((x) => x.url === against && x.url !== o.url);
  return (
    <div className="monitor-page">
      <div className="mbar">
        <span className="mtitle">{o.label || o.pipeline}</span>
        <span className="muted">{index + 1} of {list.length}{o.seed != null ? ` · seed ${o.seed}` : ''}</span>
        <div className="grow" />
        <IconButton icon={Star} label={o.bookmarked ? 'Remove star' : 'Star'} shortcut="B" on={!!o.bookmarked} onClick={() => toggleBookmark(shot.id, o.url)} />
        <Menu label="Compare" className={`ib ${cmp ? 'on' : ''}`} items={[{ heading: 'Compare with' }, { label: 'Your 3D set', icon: Box, on: against === 'set', run: overSet }, ...list.filter((x) => x !== o).slice(0, 12).map((x) => ({ label: `${list.indexOf(x) + 1}  ${x.label || x.pipeline}`, img: x.url, on: x.url === against, run: () => setAgainst(x.url) })), cmp && '-', cmp && { label: 'Stop comparing', run: () => setAgainst(null) }]}><Icon as={Columns2} /></Menu>
        <button className="ghost" disabled={checking} onClick={check} title="Counts the people in this frame and compares their places with your set. Runs on this computer, free"><Icon as={ScanSearch} size={14} />{checking ? 'Checking…' : 'Check'}</button>
        <IconButton icon={Maximize2} label="Full screen" shortcut="F" onClick={() => fullScreen(screen.current)} />
        <a className="ib" href={o.url} download aria-label="Download" title="Download"><Icon as={Download} /></a>
        <Menu label="More actions" className="ib" align="right" items={[
          { label: 'Copy the prompt', icon: Copy, disabled: !o.prompt, run: () => navigator.clipboard?.writeText(o.prompt).then(() => notify('Prompt copied')) },
          o.seed != null && { label: 'Reuse this seed', icon: Lock, run: () => { if (updateShot((s) => { s.seed = String(o.seed); s.lockSeed = true; return s; })) notify('The next frame uses this seed'); } },
          '-',
          { label: 'Remove from this shot', icon: Trash2, danger: true, run: () => { if (updateShot((s) => { s.outputs = s.outputs.filter((x) => x.url !== o.url); return s; })) useStore.getState().notifyUndo('Frame removed from this shot'); } },
        ]}><Icon as={Ellipsis} /></Menu>
      </div>
      {o.check && !o.check.seen && (
        <div className={`checkbar ${o.check.ok ? 'ok' : ''}`} role="status">
          <Icon as={o.check.ok ? CircleCheck : CircleAlert} size={15} />
          <div className="grow">{o.check.ok ? 'This frame matches your set.' : o.check.issues.join(' ')} <span className="muted">{o.check.by === 'Setter Stage' ? 'Automatic check of how many people and where, not who they are. It can be wrong.' : `Checked by ${o.check.by}.`}</span></div>
          {!o.check.ok && <button className="small" onClick={overSet}>Lay the set over it</button>}
          <IconButton icon={X} size={13} label="Dismiss" onClick={() => saveCheck(shot.id, o.url, { ...o.check, seen: true })} />
        </div>
      )}
      <div className="monitor" ref={screen}>
        <div className="mframe">
          <img src={o.url} alt={o.label || 'Frame'} />
          {cmp && <><img className="over" src={cmp.url} alt="Compared take" style={{ clipPath: `inset(0 0 0 ${wipe}%)` }} /><i className="wipe" style={{ left: `${wipe}%` }} /><input type="range" aria-label="Wipe position" min={0} max={100} value={wipe} onChange={(e) => setWipe(+e.target.value)} /></>}
        </div>
      </div>
      <div className="mbar actions">
        <button className="strong" onClick={() => asFrame('start')}><Icon as={Film} />Animate this frame</button>
        <button onClick={() => asFrame('end')} title="Use it as the last frame of the clip">Use as end frame</button>
        <div className="grow" />
        <button onClick={() => { if (updateShot((s) => { s.baseImage = o.url; s.editInstruction = ''; return s; })) notify('Describe the change in the panel on the right, then generate'); }} title="Start from this frame and describe a change"><Icon as={WandSparkles} />Edit</button>
        <Menu className="" chevron items={[
          { label: 'Redo one at a time…', run: () => openCharPass(o.url) },
          { label: 'Redraw all automatically', disabled: !engine, run: fixIdentities },
          { label: 'Replace on the whole image…', on: replaceOpen, run: () => setReplaceOpen(true) },
        ]}><Icon as={Users} />Characters</Menu>
        {pipelines.data?.magnificStatus && <Menu className="" chevron align="right" disabled={!magnificOn} title={magnificOn ? 'Upscale with Magnific' : 'Connect Magnific in Settings to upscale'} items={[['creative', 'Creative, adds detail'], ['ultra', 'Ultra, stays faithful'], ['classic', 'Classic']].flatMap(([m, l], i) => [i && '-', { heading: l }, ...['2x', '4x'].map((x) => ({ label: x, run: () => upscale(m, x) }))])}><Icon as={Maximize2} />Upscale</Menu>}
      </div>
      {replaceOpen && <div className="rp-wrap"><IconButton icon={X} label="Close replace characters" onClick={() => setReplaceOpen(false)} /><ReplacePanel key={o.url} o={o} models={cloud} onDone={() => setReplaceOpen(false)} /></div>}
    </div>
  );
}

/** Every bookmarked image in the project, grouped by scene. Click one to jump to its shot. */
export function BookmarksView({ onClose }) {
  const project = useStore((s) => s.project);
  const { setActiveShot, toggleBookmark } = useStore.getState();
  const groups = [];
  for (const b of projectBookmarksList(project)) {
    const key = b.scene?.id || 'none';
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, title: b.scene ? `Scene ${b.sceneNumber} · ${b.scene.title}` : 'No scene', items: [] }));
    g.items.push(b);
  }
  return (
    <Modal title="Selects" wide onClose={onClose}>
        {!groups.length && <p className="empty">Nothing starred yet. Star the takes you like and they collect here, scene by scene.</p>}
        {groups.map((g) => (
          <div key={g.key} className="bm-group">
            <h4>{g.title}</h4>
            <div className="bm-grid">
              {g.items.map((b) => (
                <figure key={b.o.url}>
                  <button type="button" className="bm-open" onClick={() => { setActiveShot(b.shot.id); useStore.getState().setPage(b.o.kind === 'video' ? 'motion' : 'frames'); onClose(); }} title="Go to this shot"><Thumb o={b.o} /></button>
                  <figcaption>
                    <b>{b.code}</b> <span className="muted">{b.shot.name}</span>
                    <div className="grow" />
                    <a className="ib" href={b.o.url} download title="Download" aria-label="Download"><Icon as={Download} size={13} /></a>
                    <IconButton icon={Star} size={13} on label="Remove star" onClick={() => toggleBookmark(b.shot.id, b.o.url)} />
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        ))}
    </Modal>
  );
}

function projectBookmarksList(project) {
  const list = [];
  const scenes = project.scenes || [];
  for (const s of project.shots) for (const o of s.outputs || []) if (o.bookmarked) {
    const n = scenes.findIndex((x) => x.id === s.sceneId);
    list.push({ o, shot: s, code: shotCode(project, s.id), scene: n >= 0 ? scenes[n] : null, sceneNumber: n + 1, order: n < 0 ? 1e9 : n });
  }
  return list.sort((a, b) => a.order - b.order || (a.code || '').localeCompare(b.code || ''));
}
