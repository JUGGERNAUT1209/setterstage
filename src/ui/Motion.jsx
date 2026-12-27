// The Motion page: turn this shot's frames into a clip, from start/end frames or from references.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Copy, Download, Ellipsis, ImagePlus, Link2, Maximize, Plus, Repeat, Volume2, VolumeX, Scissors, Star, Trash2, X } from 'lucide-react';
import { useStore, useShot, orderedShots, shotStills, shotThumb, ASPECTS } from '../store.js';
import { api } from '../api.js';
import { clipPlan, quoteClip, prepareClip, send } from '../generate.js';
import { allModels, effectiveVideo, videoRefs, fallbackModel, moveLabel, BASIC_MOVES } from '../motion.js';
import { Icon, IconButton, Menu, Modal, Pic, Seg, Thumb, Transport, fullScreen, keyTaken, takeSpace, timecode } from './kit.jsx';
import { useTake } from './Takes.jsx';
import { engineName, priceText, savedName } from '../engines.js';
import { swapMedia } from '../cutModel.js';
import { EngineSetup, usePipelines } from './GeneratePanel.jsx';
import { askConfirm } from './dialog.jsx';

// ---- one shared model list
const vm = { data: null, loading: false, subs: new Set() };
async function loadVideoModels(refresh) {
  vm.loading = true;
  try { vm.data = await api.get(`/api/video/models${refresh ? '?refresh=1' : ''}`); } catch (e) { vm.data = { engines: {}, error: e.message, models: [], local: [] }; }
  vm.loading = false;
  vm.subs.forEach((f) => f());
}
/** The model list, for code outside React. */
export async function videoModelsNow() { while (vm.loading) await new Promise((r) => setTimeout(r, 100)); if (!vm.data) await loadVideoModels(); return vm.data; }
export function useVideoModels() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    vm.subs.add(f);
    if (!vm.data && !vm.loading) loadVideoModels();
    return () => vm.subs.delete(f);
  }, []);
  return vm.data;
}
export const refreshVideoModels = () => loadVideoModels(true);

const setVideo = (patch, key) => useStore.getState().updateShot((s) => { s.video = { ...(s.video || {}), ...patch }; return s; }, key ? { key: `video:${s0()}:${key}` } : undefined);
const s0 = () => useStore.getState().project.activeShotId;

/** Choose a still from anywhere in the project. */
function FramePicker({ title, onPick, onClose }) {
  const project = useStore((s) => s.project);
  const cur = useShot();
  const groups = orderedShots(project).map((g) => ({ ...g, stills: shotStills(g.shot) })).filter((g) => g.stills.length).sort((a, b) => (b.shot.id === cur.id) - (a.shot.id === cur.id));
  return (
    <Modal title={title} wide onClose={onClose}>
      {!groups.length && <p className="empty">No frames in this project yet. Generate one on the Frames page first.</p>}
      {groups.map((g) => (
        <section key={g.shot.id} className="pick-group"><h4>{g.shot.id === cur.id ? 'This shot' : `${g.code}  ${g.shot.name}`}</h4>
          <div className="pick-grid">{g.stills.map((o) => <button type="button" key={o.url} onClick={() => { onPick(o.url); onClose(); }} title={o.label || o.pipeline}><Thumb o={o} alt={o.label || 'Frame'} />{o.bookmarked && <Icon as={Star} size={12} />}</button>)}</div>
        </section>
      ))}
    </Modal>
  );
}

function Slot({ label, url, onPick, onClear, disabled, empty, aspect }) {
  return (
    <div className={`slot ${url ? '' : 'none'}`} style={{ '--ar': aspect }}>
      <button type="button" className="slot-main" disabled={disabled} onClick={onPick} aria-label={url ? `Change ${label.toLowerCase()}` : `Choose ${label.toLowerCase()}`}>
        {url ? <Pic url={url} alt={label} /> : <span><Icon as={ImagePlus} size={18} />{empty}</span>}
      </button>
      <div className="slot-l"><b>{label}</b>{url && onClear && <IconButton icon={X} size={12} label={`Clear ${label.toLowerCase()}`} onClick={onClear} />}</div>
    </div>
  );
}

function Sources({ v, refs, model, setPicker }) {
  const project = useStore((s) => s.project);
  const shot = useShot();
  const st = useStore.getState();
  const aspect = ASPECTS[shot.aspect] || 16 / 9;
  if (v.mode === 'refs') {
    const used = refs.filter((r) => !r.off).length;
    return (
      <div className="sources refs-row">
        {refs.map((r) => (
          <div key={r.key} className={`slot ref ${r.off ? 'off' : ''}`}>
            <button type="button" className="slot-main" aria-pressed={!r.off} title={r.off ? 'Not sent. Click to include' : 'Sent to the model. Click to leave out'} onClick={() => setVideo({ off: r.off ? v.off.filter((k) => k !== r.key) : [...v.off, r.key] })}><Pic url={r.urls[0]} alt={r.name} /></button>
            <div className="slot-l"><b>{r.name}</b>{r.kind === 'still' && <IconButton icon={X} size={12} label="Remove reference" onClick={() => setVideo({ extra: v.extra.filter((u) => u !== r.src) })} />}</div>
          </div>
        ))}
        <button type="button" className="slot-add" onClick={() => setPicker('ref')}><Icon as={Plus} />Add a frame</button>
        <span className="muted refs-n">{used}{model?.refImages ? ` of ${model.refImages}` : ''} used</span>
      </div>
    );
  }
  const list = orderedShots(project);
  const next = list[list.findIndex((x) => x.shot.id === shot.id) + 1];
  const nextFrame = next && (next.shot.video?.start || shotThumb(next.shot));
  const endOff = model && !model.end;
  return (
    <div className="sources">
      <Slot label="Start frame" url={v.start} aspect={aspect} empty="Choose a frame" onPick={() => setPicker('start')} />
      <div className="slot-mid"><Icon as={ArrowRight} size={18} /><IconButton icon={ArrowLeftRight} size={13} label="Swap start and end" disabled={!v.end} onClick={() => setVideo({ start: v.end, end: v.start })} /></div>
      <Slot label="End frame" url={v.end} aspect={aspect} disabled={endOff} empty={endOff ? 'Not used by this model' : 'Optional'} onPick={() => setPicker('end')} onClear={() => setVideo({ end: null })} />
      <div className="slot-help">
        {!v.end && !endOff && nextFrame && <button type="button" onClick={() => setVideo({ end: nextFrame })} title={`Ends this clip on the first frame of ${next.code}, so the two shots join without a cut`}><Icon as={Link2} size={14} />End on shot {next.code}</button>}
        {!v.end && !endOff && !shot.camB && <button type="button" className="ghost" onClick={() => { st.setPage('stage'); st.select(null); st.notify('Choose a movement, set up the end, then generate a frame there'); }}>Plan the end of the shot</button>}
        {!v.end && shot.camB && <button type="button" onClick={() => { st.setUi({ camKey: 'camB' }); st.setPage('frames'); }}>Make the end frame</button>}
      </div>
    </div>
  );
}

export default function MotionPage() {
  const { shot, list, take, pick } = useTake('clip');
  const library = useStore((s) => s.library);
  const { toggleBookmark, updateShot, notify, setPage } = useStore.getState();
  const data = useVideoModels();
  const { v, model } = effectiveVideo(shot, data, allModels(data));
  const refs = useMemo(() => videoRefs(shot, library), [shot, library]);
  const [picker, setPicker] = useState(null);
  const [showStart, setShowStart] = useState(false);
  const video = useRef();
  const screen = useRef();
  const [t, setT] = useState(0);
  const [len, setLen] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState(true);
  const [loop, setLoop] = useState(true);
  useEffect(() => { setShowStart(false); setT(0); setLen(0); setPlaying(false); }, [take?.url]);
  const toggle = () => { const el = video.current; if (el) el.paused ? el.play().catch(() => {}) : el.pause(); };
  useEffect(() => {
    const k = (e) => {
      if (useStore.getState().charPassOpen || keyTaken(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = list.indexOf(take);
      if (e.key === ' ' && video.current) { takeSpace(e); toggle(); }
      if (e.key.toLowerCase() === 'f') fullScreen(screen.current);
      if (e.key === 'ArrowRight' && list[i + 1]) pick(list[i + 1]);
      if (e.key === 'ArrowLeft' && list[i - 1]) pick(list[i - 1]);
      if (e.key.toLowerCase() === 'b' && take) toggleBookmark(shot.id, take.url);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [take, list, shot.id]); // eslint-disable-line

  /** Save the clip's current frame as a still, so the next clip can start exactly where this one ends. */
  const grab = async (last) => {
    try {
      const el = video.current;
      if (last) { el.pause(); await new Promise((r) => { el.onseeked = r; el.currentTime = Math.max(0, el.duration - 1 / 30); }); el.onseeked = null; }
      const c = document.createElement('canvas'); c.width = el.videoWidth; c.height = el.videoHeight;
      c.getContext('2d').drawImage(el, 0, 0);
      const { url } = await api.post('/api/upload', { dataUrl: c.toDataURL('image/png'), name: 'grab' });
      updateShot((s) => { s.outputs = [{ url, createdAt: Date.now(), pipeline: 'Frame grab', label: last ? 'Last frame of clip' : `Grab at ${timecode(el.currentTime)}` }, ...(s.outputs || [])]; return s; }, { history: false });
      notify('Saved with this shot’s frames');
      return url;
    } catch (e) { notify(e.message, 'error'); }
  };
  const extend = async () => { const url = await grab(true); if (url) { setVideo({ mode: 'frames', start: url, end: null }); setShowStart(true); } };
  const show = take && !showStart ? 'clip' : v.start ? 'start' : null;
  return (
    <div className="monitor-page">
      {take && (
        <div className="mbar">
          <span className="mtitle">{take.label || take.pipeline}</span>          <div className="grow" />
          <IconButton icon={Star} label={take.bookmarked ? 'Remove star' : 'Star. The starred clip goes in the cut'} shortcut="B" on={!!take.bookmarked} onClick={() => toggleBookmark(shot.id, take.url)} />
          <a className="ib" href={take.url} download aria-label="Download clip" title="Download clip"><Icon as={Download} /></a>
          <Menu label="More actions" className="ib" align="right" items={[
            { label: 'Save current frame', icon: ImagePlus, run: () => grab(false) },
            { label: 'Copy the prompt', icon: Copy, disabled: !take.prompt, run: () => navigator.clipboard?.writeText(take.prompt).then(() => notify('Prompt copied')) },
            { label: 'Use this clip in the cut', icon: Scissors, run: () => { if (updateShot((s) => { s.cut = swapMedia(s.cut, take.url); return s; })) setPage('cut'); } },
            '-',
            { label: 'Remove from this shot', icon: Trash2, danger: true, run: () => { if (updateShot((s) => { s.outputs = s.outputs.filter((x) => x.url !== take.url); return s; })) useStore.getState().notifyUndo('Clip removed from this shot'); } },
          ]}><Icon as={Ellipsis} /></Menu>
        </div>
      )}
      <div className="monitor" ref={screen}>
        {show === 'clip' ? <video key={take.url} ref={video} src={take.url} loop={loop} muted={!sound} playsInline onClick={toggle} onLoadedMetadata={(e) => setLen(Number.isFinite(e.target.duration) ? e.target.duration : 0)} onTimeUpdate={(e) => setT(e.target.currentTime)} onSeeked={(e) => setT(e.target.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
          : show === 'start' ? <div className="mframe"><img src={v.start} alt="Start frame" /><span className="mtag">Start frame</span></div>
            : <div className="none"><h2>No frame to animate yet</h2><p>Make or import a frame for this shot, then bring it to life here.</p><button onClick={() => setPage('frames')}>Open Frames</button></div>}
      </div>
      {show === 'clip' && <Transport t={t} total={len} playing={playing} onToggle={toggle} onSeek={(x) => { video.current.currentTime = x; setT(x); }}
        before={<IconButton icon={Repeat} label={loop ? 'Loop is on' : 'Loop is off'} on={loop} onClick={() => setLoop((x) => !x)} />}
        after={<><IconButton icon={sound ? Volume2 : VolumeX} label={sound ? 'Mute' : 'Unmute'} onClick={() => setSound((x) => !x)} /><IconButton icon={Maximize} label="Full screen" shortcut="F" onClick={() => fullScreen(screen.current)} /></>} />}
      <div className="mbar srcbar">
        <Seg small label="Drive the clip from" value={v.mode} onChange={(mode) => { const m = data?.models.find((x) => x.id === v.model); const ok = !m || (mode === 'refs' ? m.refImages : m.start); const other = ok ? null : fallbackModel(data.models, mode, m.provider, data.engines); setVideo({ mode, ...(other ? { model: other.id } : {}) }); }} options={[['frames', 'Start and end frames'], ['refs', 'References']]} />
        <div className="grow" />
        {take && show === 'clip' && <button className="ghost" onClick={extend} title="Saves the last frame of this clip and sets it as the next start frame">Continue from last frame</button>}
        {take && <button className="ghost" onClick={() => setShowStart((x) => !x)}>{showStart ? 'Show clip' : 'Show start frame'}</button>}
      </div>
      <Sources v={v} refs={refs} model={model} setPicker={setPicker} />
      {picker && <FramePicker title={picker === 'ref' ? 'Add a reference frame' : picker === 'end' ? 'Choose the end frame' : 'Choose the start frame'} onClose={() => setPicker(null)} onPick={(url) => { picker === 'ref' ? setVideo({ extra: [...new Set([...v.extra, url])] }) : setVideo({ [picker]: url }); setShowStart(picker === 'start'); }} />}
    </div>
  );
}

/** The right-hand panel of the Motion page. */
export function MotionPanel() {
  const shot = useShot();
  const project = useStore((s) => s.project);
  const library = useStore((s) => s.library);
  const { notify } = useStore.getState();
  const data = useVideoModels();
  const pipelines = usePipelines();
  const plan = clipPlan({ project, shot, library, data });
  const { all, v, model, gone, changed, refs, prompt, req, engine, connect, problem } = plan;
  const usable = all.filter((m) => (v.mode === 'refs' ? m.refImages : m.start));
  const provider = model?.provider;
  const [quote, setQuote] = useState({});
  const [busy, setBusy] = useState(false);

  const priceKey = JSON.stringify([req.model, req.mode, !!req.end, refs.length, req.duration, req.resolution, req.aspect, req.sound, req.noMusic]);
  useEffect(() => {
    if (problem || model?.local) { setQuote({}); return; }
    let live = true;
    setQuote({ loading: true });
    const h = setTimeout(async () => {
      try { const q = await quoteClip(plan); if (live) setQuote(q || {}); } catch (e) { if (live) setQuote({ error: e.message }); }
    }, 500);
    return () => { live = false; clearTimeout(h); };
  }, [priceKey, problem]); // eslint-disable-line

  const generate = async () => {
    if (!model.local && !priceText(quote) && !(await askConfirm(`${engineName(provider)} did not return a price for this clip${quote.error ? `: ${quote.error}` : ''}. It will still be charged to your account.`, { title: 'Generate without a price?', confirmLabel: 'Generate anyway', danger: false }))) return;
    setBusy(true);
    try {
      await send(await prepareClip(plan));
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };
  const credits = engine?.credits;
  const moves = model?.moves?.length ? model.moves : BASIC_MOVES;
  return (
    <div className="section gen">
      <label>Model
        <select value={v.model} onChange={(e) => setVideo({ model: e.target.value })}>
          {!usable.some((m) => m.id === v.model) && <option value={v.model}>{model?.name || savedName(v.model)}{model ? ` (no ${v.mode === 'refs' ? 'references' : 'frames'})` : gone ? ' (not available)' : ''}</option>}
          {[...new Set(usable.map((m) => m.provider || 'comfy'))].map((p) => <optgroup key={p} label={engineName(p)}>{usable.filter((m) => (m.provider || 'comfy') === p).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>)}
        </select>
      </label>
      {connect && <EngineSetup backend={provider} pipelines={pipelines} />}
      {gone && <div className="warn">This shot was set up for {savedName(v.model)}, which this copy of Setter Stage does not have. Your choice is kept. Choose another model to generate here.</div>}
      {changed && <p className="hint">{model.name} cannot use the saved length or resolution, so the nearest one is shown.</p>}
      {model?.note && <p className="hint">{model.note}</p>}
      {(data?.error || engine?.error) && <div className="warn">Could not read the live model list: {data.error || engine.error}</div>}

      <label>Action
        <textarea rows={3} value={v.action} placeholder={shot.scenePrompt || 'One clear action, e.g. she looks up from the page and smiles'} onChange={(e) => setVideo({ action: e.target.value }, 'action')} />
      </label>
      <label>Camera
        <select value={moves.includes(v.move) ? v.move : 'static'} onChange={(e) => setVideo({ move: e.target.value })}>{moves.map((m) => <option key={m} value={m}>{moveLabel(m)}</option>)}</select>
      </label>
      {!model?.local && (
        <div className="grid2">
          <label>Length
            <select value={v.duration} onChange={(e) => setVideo({ duration: +e.target.value })}>{(model?.durations || [v.duration]).map((d) => <option key={d} value={d}>{d} s</option>)}</select>
          </label>
          <label>Resolution
            <select value={v.resolution} onChange={(e) => setVideo({ resolution: e.target.value })}>{(model?.resolutions || [v.resolution]).map((d) => <option key={d} disabled={v.mode === 'frames' && v.end && model?.endNotAt?.includes(d)}>{d}</option>)}</select>
          </label>
        </div>
      )}
      {model?.sound === 'optional' && <label className="check"><input type="checkbox" checked={!!v.sound} onChange={(e) => setVideo({ sound: e.target.checked })} />Generate sound</label>}
      {model?.noMusic && v.sound && <label className="check"><input type="checkbox" checked={v.noMusic !== false} onChange={(e) => setVideo({ noMusic: e.target.checked })} />No music, effects only</label>}
      {model?.sound === 'always' && <p className="hint">This model always adds sound. You can mute it in the cut.</p>}
      {model?.negative && <label>Leave out<input value={v.negative} placeholder="e.g. warped hands, extra people" onChange={(e) => setVideo({ negative: e.target.value }, 'negative')} /></label>}

      <details className="prompt" open={v.prompt != null}>
        <summary>Prompt <em>{v.prompt != null ? 'edited' : 'written for you'}</em><span className={`plen ${model && prompt.length > model.promptMax ? 'over' : ''}`}>{prompt.length.toLocaleString()}{model ? ` / ${model.promptMax.toLocaleString()}` : ''}</span></summary>
        <textarea rows={9} aria-label="Prompt" value={prompt} onChange={(e) => setVideo({ prompt: e.target.value }, 'prompt')} />
        {v.prompt != null && <button className="ghost small" onClick={() => setVideo({ prompt: null })}>Use the written one</button>}
      </details>
      <div className="gobar">
        {problem && !connect && !gone && <p className="hint">{problem}</p>}
        <button className="primary big" disabled={!!problem || busy} title={problem || ''} onClick={generate}>{busy ? 'Sending…' : 'Generate clip'}{!problem && !model.local && <span className="price">{quote.loading ? '…' : priceText(quote) || 'price unknown'}</span>}</button>
        {credits != null && <p className="hint">{credits.toLocaleString()} credits left</p>}
      </div>
    </div>
  );
}
