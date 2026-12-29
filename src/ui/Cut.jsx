// The Cut page: every shot in order on a timeline, with its pieces, joins, look and sound.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, ChevronLeft, ChevronRight, Download, Eye, EyeOff, Maximize, Mic, Music, RotateCcw, Scissors, SkipBack, SkipForward, Trash2, Volume2, VolumeX } from 'lucide-react';
import { useStore, useShot, cutItems, uid, ASPECTS } from '../store.js';
import { api } from '../api.js';
import { uploadRaw } from '../api.js';
import { cancelJob, useJobs } from '../jobs.js';
import { exportCut as startExport } from '../makeFilm.js';
import { patchPiece, removePiece, splitPiece, voiceEnd, MIN } from '../cutModel.js';
import { DUCK, duckAt, fadeAt, LOOK_KEYS, lookMatrices, SPEEDS, svgMatrix, voiceSpans } from '../../server/cutMath.js';
import { dragShot } from './Filmstrip.jsx';
import { Field, FPS, Icon, IconButton, Thumb, Transport, fullScreen, keyTaken, takeSpace, timecode, NumBox } from './kit.jsx';
import { freshSound, soundIsOld } from '../sound.js';

const snap = (s) => Math.round(s * FPS) / FPS;
const setCut = (id, patch, key) => useStore.getState().updateShotById(id, (s) => { s.cut = { ...(s.cut || {}), ...patch }; return s; }, key ? { key: `cut:${id}:${key}` } : undefined);

// Playback state lives outside React's tree so the player and the panel share it.
const playState = { t: 0 };
/** The cut as it stands, or as it would be with the trim being dragged right now. */
const useCut = (draft) => { const project = useStore((s) => s.project); return useMemo(() => cutItems(draft ? { ...project, shots: project.shots.map((s) => (s.id === draft.shot ? { ...s, cut: patchPiece(s.cut, draft.n, { in: draft.in, dur: draft.dur }) } : s)) } : project), [project, draft]); };
const setPiece = (it, patch, key) => useStore.getState().updateShotById(it.shot.id, (s) => { s.cut = patchPiece(s.cut, it.n, patch); return s; }, key ? { key: `cut:${it.id}:${key}` } : undefined);
const setSound = (patch, label, key) => { const st = useStore.getState(); st._commit({ ...st.project, ...patch }, { label, key }); };
/** The piece being worked on: the one chosen on the timeline, or the first of the chosen shot. */
const chosen = (items, shotId, partId) => items.find((i) => i.shot.id === shotId && i.id === partId) || items.find((i) => i.shot.id === shotId);
export function splitHere() {
  const st = useStore.getState(), t = playState.t;
  const it = cutItems(st.project).find((i) => !i.skip && t >= i.start && t < i.start + i.dur);
  const cut = it && splitPiece(it.shot.cut, it.srcDur, it.n, snap(t - it.start));
  if (!cut) return st.notify(it ? `Move the playhead at least ${MIN} s away from a cut first` : 'Put the playhead on a shot first');
  if (st.updateShotById(it.shot.id, (s) => { s.cut = cut; return s; }, { label: 'Split' })) { st.setActiveShot(it.shot.id); st.setUi({ cutPart: cut.parts[it.n + 1].id }); }
}
/** Delete a piece, or leave the whole shot out when it is the only one. */
export function dropPiece(it) {
  const st = useStore.getState(), cut = removePiece(it.shot.cut, it.n);
  if (st.updateShotById(it.shot.id, (s) => { s.cut = cut || { ...(s.cut || {}), skip: true }; return s; }, { label: cut ? 'Delete piece' : 'Leave out of the cut' })) st.notifyUndo(cut ? `Deleted a piece of ${it.code}` : `${it.code} is out of the cut`);
}
const seconds = (s) => { const n = Math.round(s); return n < 60 ? `${n} second${n === 1 ? '' : 's'}` : `${Math.floor(n / 60)} min ${n % 60} s`; };

export function CutPage() {
  const project = useStore((s) => s.project);
  const [draft, setDraft] = useState(null); // a trim in progress
  const items = useCut(draft);
  const live = items.filter((i) => !i.skip);
  const total = live.reduce((n, i) => n + i.dur, 0);
  const [quiet, setQuiet] = useState(false); // this monitor only, never the export
  const muted = quiet || !!project.cutMuted;
  const music = project.cutAudio, voice = project.cutVoice || [];
  const spans = useMemo(() => voiceSpans(project.cutVoice, total), [project.cutVoice, total]);
  const effects = project.cutEffects, fx = useRef();
  const track = useRef(), screen = useRef(), voices = useRef({});
  const [t, setT] = useState(() => {
    // open on the shot you were working on
    const here = live.find((i) => i.shot.id === project.activeShotId);
    return (playState.t = here && !(playState.t >= here.start && playState.t < here.start + here.dur) ? here.start : Math.min(playState.t, total));
  });
  const [playing, setPlaying] = useState(false);
  const videos = useRef({});
  const part = useStore((s) => s.cutPart);
  const now = live.find((i) => t >= i.start && t < i.start + i.dur) || live[live.length - 1];
  // during a dissolve the picture before runs on underneath
  const under = now?.mix && t < now.start + now.mix ? live[live.indexOf(now) - 1] : null;
  const blend = under ? (t - now.start) / now.mix : 1;
  const active = project.activeShotId;
  const seek = (v) => { const x = Math.max(0, Math.min(total, v)); playState.t = x; setT(x); return x; };

  // the clock: time drives the pictures, so stills and clips share one playhead
  useEffect(() => {
    if (!playing) return;
    let raf, last = performance.now();
    const step = (n) => {
      const x = playState.t + Math.min(0.25, (n - last) / 1000);
      last = n;
      if (x >= total) { seek(total); setPlaying(false); return; }
      seek(x);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]); // eslint-disable-line

  useEffect(() => {
    for (const [id, el] of Object.entries(videos.current)) {
      if (!el) continue;
      const it = live.find((i) => i.id === id);
      const on = it && (it === now || it === under);
      if (!on) { if (!el.paused) el.pause(); if (it && playing && Math.abs(el.currentTime - it.in) > 0.05) el.currentTime = it.in; continue; }
      const want = Math.min(it.in + (t - it.start) * it.speed, it.srcDur - 0.02), ended = it.in + (t - it.start) * it.speed >= it.srcDur - 0.02;
      if (el.playbackRate !== it.speed) el.playbackRate = it.speed;
      el.volume = Math.max(0, Math.min(1, it.vol * (it === under ? Math.cos(blend * Math.PI / 2) : under ? Math.sin(blend * Math.PI / 2) : fadeAt(it, t - it.start))));
      if (Math.abs(el.currentTime - want) > (playing ? 0.3 * it.speed : 0.02)) el.currentTime = want;
      if (playing && !ended && el.paused) el.play().catch(() => {}); else if ((!playing || ended) && !el.paused) el.pause();
    }
  }); // every frame: what is on screen follows the playhead

  // music runs under everything, from the start of the cut, and drops while someone speaks
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    el.volume = Math.min(1, Math.max(0, (music.gain ?? 1) * (music.duck === false ? 1 : duckAt(t, spans))));
    const over = Number.isFinite(el.duration) && t >= el.duration;
    if (!over && Math.abs(el.currentTime - t) > (playing ? 0.25 : 0.02)) el.currentTime = t;
    if (playing && !over && el.paused) el.play().catch(() => {}); else if ((!playing || over) && !el.paused) el.pause();
  }, [t, playing, music, spans]); // eslint-disable-line
  useEffect(() => {
    const el = fx.current;
    if (!el) return;
    el.volume = Math.min(1, Math.max(0, effects.gain ?? 1));
    const over = Number.isFinite(el.duration) && t >= el.duration;
    if (!over && Math.abs(el.currentTime - t) > (playing ? 0.12 : 0.02)) el.currentTime = t;
    if (playing && !over && el.paused) el.play().catch(() => {}); else if ((!playing || over) && !el.paused) el.pause();
  }, [t, playing, effects]); // eslint-disable-line
  useEffect(() => {
    for (const v of voice) {
      const el = voices.current[v.id];
      if (!el) continue;
      const x = t - (v.at || 0), on = x >= 0 && x < v.duration;
      el.volume = Math.min(1, Math.max(0, v.gain ?? 1));
      if (on && Math.abs(el.currentTime - x) > (playing ? 0.25 : 0.02)) el.currentTime = x;
      if (playing && on && el.paused) el.play().catch(() => {}); else if ((!playing || !on) && !el.paused) el.pause();
    }
  }, [t, playing, voice]); // eslint-disable-line

  // selecting a shot in the timeline and following the playhead are one thing
  useEffect(() => { if (now && playing) useStore.setState((s) => ({ cutPart: now.id, ...(now.shot.id !== s.project.activeShotId ? { project: { ...s.project, activeShotId: now.shot.id }, selection: null } : {}) })); }, [now?.id, playing]); // eslint-disable-line
  const jump = (it) => { setPlaying(false); useStore.getState().setActiveShot(it.shot.id); useStore.setState({ cutPart: it.id }); if (!it.skip) seek(it.start); };
  const step = (d) => { const i = live.indexOf(now); const n = live[Math.max(0, Math.min(live.length - 1, d < 0 && t - now.start > 0.5 ? i : i + d))]; if (n) jump(n); };
  const toggle = () => { if (!playing && t >= total - 0.05) seek(0); setPlaying((p) => !p); };

  useEffect(() => {
    const k = (e) => {
      if (keyTaken(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ') { takeSpace(e); toggle(); }
      if (e.key.toLowerCase() === 'f') fullScreen(screen.current);
      if (e.key === 'ArrowLeft') { setPlaying(false); seek(playState.t - (e.shiftKey ? 1 : 1 / FPS)); }
      if (e.key === 'ArrowRight') { setPlaying(false); seek(playState.t + (e.shiftKey ? 1 : 1 / FPS)); }
      if (e.key === 'Home') seek(0);
      if (e.key === 'End') seek(total);
      if (e.key.toLowerCase() === 's') { setPlaying(false); splitHere(); }
      if (e.key === 'Delete' || e.key === 'Backspace') { const it = chosen(live, project.activeShotId, part); if (it) dropPiece(it); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const aspect = ASPECTS[items[0]?.shot.aspect] || 16 / 9;
  // keep the clip on screen and the next one ready, and no more than that
  const at = live.indexOf(now);
  const layers = live.filter((i, n) => i === now || i === under || (i.kind === 'clip' && n === at + 1));
  const shown = (i) => (i === now ? (under ? blend : fadeAt(i, t - i.start)) : i === under ? 1 : 0);
  const looks = layers.filter((i) => lookMatrices(i.look));
  return (
    <div className="monitor-page cut">
      <div className="monitor" ref={screen}>
        <div className="program" style={{ aspectRatio: aspect, '--par': aspect }}>
          <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>{looks.map((i) => <filter key={i.id} id={`look-${i.id}`} colorInterpolationFilters="sRGB">{lookMatrices(i.look).map((m, n) => <feColorMatrix key={n} type="matrix" values={svgMatrix(m)} />)}</filter>)}</svg>
          {layers.map((i) => {
            const style = { opacity: shown(i), ...(looks.includes(i) ? { filter: `url(#look-${i.id})` } : {}) };
            return i.kind === 'still' ? <img key={i.id + i.media.url} src={i.media.url} alt="" style={style} />
              : <video key={i.id + i.media.url} ref={(el) => { if (el) videos.current[i.id] = el; else delete videos.current[i.id]; }} src={i.media.url} muted={muted} playsInline preload="auto" style={style} />;
          })}
          {!live.length && <div className="none"><h2>Nothing to cut yet</h2><p>Shots appear here as soon as they have a frame or a clip.</p></div>}
        </div>
      </div>
      {music && <audio ref={track} src={music.url} preload="auto" muted={quiet} />}
      {effects && <audio ref={fx} src={effects.url} preload="auto" muted={quiet} />}
      {voice.map((v) => <audio key={v.id} ref={(el) => { if (el) voices.current[v.id] = el; else delete voices.current[v.id]; }} src={v.url} preload="auto" muted={quiet} />)}
      <Transport t={t} total={total} playing={playing} onToggle={toggle} disabled={!live.length}
        before={<><IconButton icon={Scissors} label="Split at the playhead" shortcut="S" onClick={() => { setPlaying(false); splitHere(); }} disabled={!live.length} /><IconButton icon={SkipBack} label="Previous cut" onClick={() => step(-1)} disabled={!live.length} /></>}
        after={<><IconButton icon={SkipForward} label="Next cut" onClick={() => step(1)} disabled={!live.length} /><IconButton icon={quiet ? VolumeX : Volume2} label={quiet ? 'Unmute the monitor' : 'Mute the monitor. The export keeps its sound'} on={quiet} onClick={() => setQuiet((x) => !x)} /><IconButton icon={Maximize} label="Full screen" shortcut="F" onClick={() => fullScreen(screen.current)} /></>} />
      <Timeline items={items} total={total} t={t} seek={(v) => { setPlaying(false); return seek(v); }} jump={jump} active={chosen(items, active, part)} music={music} voice={voice} effects={effects} draft={draft} setDraft={setDraft} />
    </div>
  );
}

function Timeline({ items, total, t, seek, jump, active, music, voice, effects, draft, setDraft }) {
  const lane = useRef();
  const [w, setW] = useState(900);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => { const ro = new ResizeObserver(() => setW(lane.current.clientWidth - 32)); ro.observe(lane.current); return () => ro.disconnect(); }, []);
  const held = useRef(null); // the scale stays put while a trim is dragged, or the edge would run from the pointer
  const px = held.current || Math.max(4, ((w - 4) / Math.max(total, 1)) * zoom);
  useEffect(() => { const el = lane.current, x = 16 + t * px; if (zoom > 1 && (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 40)) el.scrollLeft = x - el.clientWidth / 3; }, [t, px, zoom]);
  const scrub = (e) => {
    const el = e.currentTarget, box = el.getBoundingClientRect();
    const go = (ev) => seek((ev.clientX - box.left) / px);
    el.setPointerCapture(e.pointerId); go(e);
    el.onpointermove = go;
    el.onpointerup = () => { el.onpointermove = null; el.onpointerup = null; };
  };
  /** What a trim of `d` seconds on one side comes to, within what the source has. */
  const trimmed = (it, side, d) => {
    if (side === 'out') { return { in: it.in, dur: Math.min(it.most, snap(Math.max(MIN, Math.min(it.most, it.dur + d)))) }; }
    const k = snap(Math.max(-it.in / it.speed, Math.min(it.dur - MIN, d)));
    return { in: Math.max(0, it.in + k * it.speed), dur: it.dur - k };
  };
  /** Show the frame at the edge being trimmed. */
  const showEdge = (it, side, v) => seek(side === 'in' ? it.start : it.start + v.dur - 1 / FPS);
  /** Drag a clip's edge to trim it. It catches on the playhead and on whole seconds; Escape puts it back. */
  const trim = (e, it, side) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const x0 = e.clientX, el = e.currentTarget, at = t;
    let v = null;
    held.current = px;
    jump(it); el.focus(); el.setPointerCapture(e.pointerId);
    const end = (keep) => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      window.removeEventListener('keydown', esc, true);
      held.current = null; setDraft(null);
      if (keep && v && (v.in !== it.in || v.dur !== it.dur)) setPiece(it, v);
      else if (!keep) seek(at);
    };
    const esc = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    window.addEventListener('keydown', esc, true);
    el.onpointermove = (ev) => {
      let d = (ev.clientX - x0) / px;
      if (side === 'out' && !ev.altKey) {
        const len = it.dur + d;
        for (const c of [at - it.start, Math.round(len)]) if (c > MIN && Math.abs(c - len) * px < 6) { d = c - it.dur; break; }
      }
      v = trimmed(it, side, d);
      setDraft({ shot: it.shot.id, n: it.n, id: it.id, side, from: it.dur, ...v }); showEdge(it, side, v);
    };
    el.onpointerup = () => end(true);
    el.onpointercancel = () => end(false);
  };
  const trimKey = (e, it, side) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const v = trimmed(it, side, d * (e.shiftKey ? 1 : 1 / FPS));
    setPiece(it, v, 'trim'); showEdge(it, side, v);
  };
  /** Slide a voice clip along. It catches on cuts and on the playhead. */
  const [slide, setSlide] = useState(null);
  const placeVoice = (id, at, key) => setSound({ cutVoice: voice.map((v) => (v.id === id ? { ...v, at: Math.max(0, snap(at)) } : v)) }, 'Move voice', key);
  const slideVoice = (e, v) => {
    if (e.button !== 0) return;
    const el = e.currentTarget, x0 = e.clientX, marks = [...items.filter((i) => !i.skip).map((i) => i.start), t];
    let at = v.at;
    held.current = px; el.setPointerCapture(e.pointerId);
    const end = (keep) => { el.onpointermove = el.onpointerup = el.onpointercancel = null; held.current = null; setSlide(null); if (keep && at !== v.at) placeVoice(v.id, at); };
    el.onpointermove = (ev) => { at = Math.max(0, v.at + (ev.clientX - x0) / px); if (!ev.altKey) { const m = marks.find((c) => Math.abs(c - at) * px < 6); if (m !== undefined) at = m; } setSlide({ id: v.id, at }); };
    el.onpointerup = () => end(true); el.onpointercancel = () => end(false);
  };
  const Edge = (it, side) => <i className={`edge ${side}`} role="slider" tabIndex={0} aria-label={`${side === 'in' ? 'Start' : 'End'} of ${it.code}${it.of > 1 ? `, piece ${it.n + 1}` : ''}`} aria-valuemin={0} aria-valuemax={it.srcDur || 60} aria-valuenow={side === 'in' ? it.in : it.in + it.dur} aria-valuetext={`${it.dur} seconds long`}
    title="Drag to trim, or use the arrow keys (Shift for a second)" onPointerDown={(e) => trim(e, it, side)} onKeyDown={(e) => trimKey(e, it, side)} />;
  const every = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * px > 64) || 120;
  const ticks = Array.from({ length: Math.floor(total / every) + 1 }, (_, i) => i * every);
  const skipped = items.filter((i) => i.skip && !i.n);
  return (
    <div className="timeline">
      <div className="lane" ref={lane}>
        <div className="track" style={{ width: Math.max(total * px, 10) }}>
          <div className="ruler" onPointerDown={scrub}>{ticks.map((s) => <span key={s} style={{ left: s * px }}>{timecode(s).slice(0, every < 1 ? 8 : 5)}</span>)}</div>
          <div className="clips">
            {items.filter((i) => !i.skip).map((it) => (
              <div key={it.id} className={`clip ${it.kind} ${it.id === active?.id ? 'on' : ''}`} style={{ left: it.start * px, width: Math.max(3, it.dur * px - 1) }}>
                <button type="button" className="clip-main" {...dragShot(it.shot.id)} onClick={() => jump(it)} title={`${it.code}  ${it.shot.name}, ${+it.dur.toFixed(2)} s. Drag to move the shot`}>
                  <Thumb o={it.media} alt="" /><span><b>{it.code}</b>{it.dur * px > 64 ? `${it.of > 1 ? ` ${it.n + 1}/${it.of}` : ''}${it.speed !== 1 ? ` ${it.speed}×` : ''}${it.kind === 'still' ? ' still' : ''}` : ''}</span>
                </button>
                {it.mix > 0 && <i className="join mix" title={`Dissolve, ${it.mix} s`} style={{ width: it.mix * px }} />}
                {it.fadeIn > 0 && <i className="join fin" title={`Fade in, ${it.fadeIn} s`} style={{ width: it.fadeIn * px }} />}
                {it.fadeOut > 0 && <i className="join fout" title={`Fade out, ${it.fadeOut} s`} style={{ width: it.fadeOut * px }} />}
                {draft?.id === it.id && <em className="delta">{it.dur.toFixed(2)} s ({it.dur >= draft.from ? '+' : '−'}{Math.abs(it.dur - draft.from).toFixed(2)})</em>}
                {it.kind === 'clip' && Edge(it, 'in')}
                {Edge(it, 'out')}
              </div>
            ))}
          </div>
          {!!voice.length && <div className="voices">{voice.map((v) => { const at = slide?.id === v.id ? slide.at : v.at || 0; return (
            <div key={v.id} className="voice" role="slider" tabIndex={0} aria-label={`Voice: ${v.name}`} aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={+at.toFixed(2)} aria-valuetext={`starts at ${at.toFixed(1)} seconds`} title={`${v.name}, starts at ${at.toFixed(2)} s. Drag to move, or use the arrow keys`} style={{ left: at * px, width: Math.max(3, Math.min(v.duration, Math.max(0, total - at)) * px - 1) }}
              onPointerDown={(e) => slideVoice(e, v)} onKeyDown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); placeVoice(v.id, (v.at || 0) + d * (e.shiftKey ? 1 : 1 / FPS), `voice:${v.id}`); } }}><Icon as={Mic} size={12} /><span>{v.name}</span></div>); })}</div>}
          {music && <div className="music" style={{ width: Math.max(3, Math.min(total, music.duration || total) * px - 1) }}><Icon as={Music} size={12} /><span>{music.name}</span></div>}
          {effects && <div className="music effects" style={{ width: Math.max(3, Math.min(total, effects.duration || total) * px - 1) }}><Icon as={AudioLines} size={12} /><span>{effects.name}</span></div>}
          <div className="playhead" style={{ left: t * px }} />
        </div>
      </div>
      <div className="lane-foot">
        {!!skipped.length && <span className="muted">Not in the cut: {skipped.map((i) => <button key={i.shot.id} type="button" className="link" onClick={() => jump(i)}>{i.code}</button>)}</span>}
        <div className="grow" />
        <label className="zoom">Zoom<input type="range" min={1} max={8} step={0.25} value={zoom} onChange={(e) => setZoom(+e.target.value)} /></label>
      </div>
    </div>
  );
}

const SIZES = { '1080p': 1080, '720p': 720 };
export function CutPanel() {
  const project = useStore((s) => s.project);
  const shot = useShot();
  const { setPage, notify, moveShot } = useStore.getState();
  const items = useCut();
  const live = items.filter((i) => !i.skip);
  const total = live.reduce((n, i) => n + i.dur, 0);
  const music = project.cutAudio, voice = project.cutVoice || [];
  const file = useRef(), voiceFile = useRef();
  const [adding, setAdding] = useState(null);
  const bring = async (f) => {
    const url = await uploadRaw(f);
    const duration = await new Promise((ok, no) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => ok(Number.isFinite(a.duration) ? a.duration : null); a.onerror = () => no(new Error('This sound file cannot be played here. Try MP3, WAV or M4A.')); a.src = url; });
    return { url, name: f.name.replace(/\.[^.]+$/, ''), duration };
  };
  const add = async (what, fn) => { setAdding(what); try { await fn(); } catch (e) { notify(e.message, 'error'); } finally { setAdding(null); } };
  const addMusic = (f) => add('music', async () => setSound({ cutAudio: { ...(await bring(f)), gain: voice.length ? 0.6 : 0.8 } }, 'Add music'));
  /** Several files at once go end to end, in name order. */
  const addVoice = (files) => add('voice', async () => {
    const list = [...(useStore.getState().project.cutVoice || [])];
    for (const f of [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) { const v = await bring(f); if (!v.duration) throw new Error(`Could not read how long ${f.name} is.`); list.push({ id: uid(), ...v, at: snap(voiceEnd(list)), gain: 1 }); }
    setSound({ cutVoice: list }, 'Add voice');
  });
  const setVoice = (id, patch, key) => setSound({ cutVoice: voice.map((v) => (v.id === id ? { ...v, ...patch } : v)) }, 'Voice', key && `voice:${id}:${key}`);
  const it = chosen(items, shot.id, useStore((s) => s.cutPart));
  const [ff, setFf] = useState(null);
  const [size, setSize] = useState('1080p');
  const [fps, setFps] = useState(24);
  useEffect(() => { api.get('/api/cut/info').then((r) => setFf(r.ffmpeg)).catch(() => setFf(false)); }, []);
  const job = useJobs().find((j) => j.cut && j.projectId === project.id);
  const [past, setPast] = useState([]);
  useEffect(() => { api.get(`/api/cut/list?project=${project.id}`).then(setPast).catch(() => {}); }, [project.id, job?.url]);
  const running = job?.status === 'running';
  const stills = live.filter((i) => i.kind === 'still').length;
  const exportCut = () => startExport({ lines: SIZES[size], fps }).catch((e) => notify(e.message, 'error'));
  const pct = +(/(\d+)%/.exec(job?.progress || '')?.[1] || 0);
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  return (
    <div className="section">
      <h4>Shot {it?.code}{it?.of > 1 ? `, piece ${it.n + 1} of ${it.of}` : ''}</h4>
      <p className="shotname">{shot.name}</p>
      {it?.kind === 'empty' ? <><p className="hint">This shot has no frame or clip, so it is left out of the cut.</p><button onClick={() => setPage('frames')}>Make a frame</button></> : it && (
        <>
          <div className="grid2">
            {it.kind === 'clip' && <Field label="Starts at (s)"><NumBox min={0} max={it.srcDur} step={0.1} value={+it.in.toFixed(2)} onChange={(e) => setPiece(it, { in: Math.max(0, Math.min(it.srcDur - MIN, num(e.target.value))) }, 'in')} /></Field>}
            <Field label="Length (s)"><NumBox min={MIN} max={+it.most.toFixed(2)} step={0.1} value={+it.dur.toFixed(2)} onChange={(e) => { const n = num(e.target.value); if (n >= MIN) setPiece(it, { dur: n }, 'dur'); }} /></Field>
            {it.kind === 'clip' && <Field label="Speed"><select value={it.speed} onChange={(e) => { const v = +e.target.value; setPiece(it, { speed: v, dur: it.dur * it.speed / v }); }}>{SPEEDS.map((v) => <option key={v} value={v}>{v === 1 ? 'Normal' : `${v}×`}</option>)}</select></Field>}
            {it.kind === 'clip' && <Field label="Clip sound"><select value={it.vol} onChange={(e) => setCut(shot.id, { vol: +e.target.value })}>{[...new Set([0, 0.25, 0.5, 0.75, 1, it.vol])].sort((x, y) => x - y).map((v) => <option key={v} value={v}>{v ? `${Math.round(v * 100)}%` : 'Off'}</option>)}</select></Field>}
          </div>
          <div className="row">
            <button onClick={splitHere} title="Cut in two where the playhead is (S)"><Icon as={Scissors} size={14} />Split</button>
            {it.of > 1 && <button onClick={() => dropPiece(it)} title="Take this piece out (Delete)"><Icon as={Trash2} size={14} />Delete piece</button>}
            <button onClick={() => setCut(shot.id, { skip: !shot.cut?.skip })}><Icon as={shot.cut?.skip ? Eye : EyeOff} size={14} />{shot.cut?.skip ? 'Put back in the cut' : 'Leave out'}</button>
          </div>
          <div className="row"><button className="ghost small" onClick={() => moveShot(shot.id, -1)}><Icon as={ChevronLeft} size={14} />Earlier</button><button className="ghost small" onClick={() => moveShot(shot.id, 1)}>Later<Icon as={ChevronRight} size={14} /></button><div className="grow" />{(it.of > 1 || it.in > 0 || shot.cut?.dur || it.speed !== 1) && <button className="ghost small" onClick={() => { useStore.getState().updateShotById(shot.id, (s) => { const { in: _i, dur: _d, speed: _s, parts: _p, ...c } = s.cut || {}; s.cut = c; return s; }, { label: 'Reset trim' }); }}>Reset trim</button>}</div>
          {it.kind === 'still' && <p className="hint">A still is holding this shot’s place. <button type="button" className="link" onClick={() => setPage('motion')}>Animate it</button></p>}
          <div className="grid2">
            <Field label="Comes in with"><select value={shot.cut?.mix ? 'mix' : shot.cut?.fadeIn ? 'fade' : ''} onChange={(e) => setCut(shot.id, { mix: e.target.value === 'mix' ? 0.5 : 0, fadeIn: e.target.value === 'fade' ? 0.5 : 0 })}><option value="">A cut</option><option value="mix" disabled={live[0]?.shot.id === shot.id}>A dissolve</option><option value="fade">A fade from black</option></select></Field>
            <Field label="Goes out with"><select value={shot.cut?.fadeOut ? 'fade' : ''} onChange={(e) => setCut(shot.id, { fadeOut: e.target.value ? 0.5 : 0 })}><option value="">A cut</option><option value="fade">A fade to black</option></select></Field>
            {(shot.cut?.mix || shot.cut?.fadeIn) ? <Field label="In, seconds"><NumBox min={0.1} max={3} step={0.1} value={shot.cut.mix || shot.cut.fadeIn} onChange={(e) => { const v = Math.min(3, num(e.target.value)); if (v >= 0.1) setCut(shot.id, shot.cut.mix ? { mix: v } : { fadeIn: v }, 'join'); }} /></Field> : <span />}
            {shot.cut?.fadeOut ? <Field label="Out, seconds"><NumBox min={0.1} max={3} step={0.1} value={shot.cut.fadeOut} onChange={(e) => { const v = Math.min(3, num(e.target.value)); if (v >= 0.1) setCut(shot.id, { fadeOut: v }, 'out'); }} /></Field> : null}
          </div>
          <details className="look" open={!!lookMatrices(shot.cut?.look)}>
            <summary>Colour <em>{lookMatrices(shot.cut?.look) ? 'changed' : 'as made'}</em></summary>
            {LOOK_KEYS.map(([k, l]) => <label key={k}>{l} {shot.cut?.look?.[k] > 0 ? '+' : ''}{shot.cut?.look?.[k] || 0}<input type="range" min={-100} max={100} step={5} value={shot.cut?.look?.[k] || 0} onChange={(e) => setCut(shot.id, { look: { ...(shot.cut?.look || {}), [k]: +e.target.value } }, `look:${k}`)} /></label>)}
            {lookMatrices(shot.cut?.look) && <div className="row"><button className="ghost small" onClick={() => setCut(shot.id, { look: null })}><Icon as={RotateCcw} size={14} />Reset</button><button className="ghost small" onClick={() => { const st = useStore.getState(), look = shot.cut.look; st._commit({ ...st.project, shots: st.project.shots.map((s) => ({ ...s, cut: { ...(s.cut || {}), look: { ...look } } })) }, { label: 'Same colour everywhere' }); st.notifyUndo('Every shot has this colour now'); }}>Use on every shot</button></div>}
          </details>
        </>
      )}
      <hr />
      <h4>Voice</h4>
      {voice.map((v) => (
        <div key={v.id} className="voice-row">
          <div className="row"><Icon as={Mic} size={14} /><span className="grow ellipsis" title={v.name}>{v.name}</span><IconButton icon={Trash2} size={14} label={`Remove ${v.name}`} onClick={() => setSound({ cutVoice: voice.filter((x) => x !== v) }, 'Remove voice')} /></div>
          <div className="grid2"><Field label="Starts at (s)"><NumBox min={0} step={0.1} value={+(v.at || 0).toFixed(2)} onChange={(e) => setVoice(v.id, { at: Math.max(0, num(e.target.value)) }, 'at')} /></Field><label>Volume {Math.round((v.gain ?? 1) * 100)}%<input type="range" min={0} max={1} step={0.05} value={v.gain ?? 1} onChange={(e) => setVoice(v.id, { gain: +e.target.value }, 'gain')} /></label></div>
        </div>
      ))}
      <div className="row"><button disabled={!!adding} onClick={() => voiceFile.current.click()}><Icon as={Mic} size={14} />{adding === 'voice' ? 'Adding…' : voice.length ? 'Add more voice…' : 'Add voice…'}</button></div>
      {voiceEnd(voice) > total + 0.05 && <p className="hint">The voice runs {seconds(voiceEnd(voice) - total)} past the picture. The end will not be heard.</p>}
      <input ref={voiceFile} type="file" hidden multiple accept="audio/*,.mp3,.wav,.m4a" onChange={(e) => { if (e.target.files.length) addVoice([...e.target.files]); e.target.value = ''; }} />
      <h4>Music</h4>
      {music ? (
        <>
          <div className="row"><Icon as={Music} size={14} /><span className="grow ellipsis" title={music.name}>{music.name}</span><IconButton icon={Trash2} size={14} label="Remove the music" onClick={() => setSound({ cutAudio: null, ...(music.made && project.cutSound ? { cutSound: project.cutEffects ? { ...project.cutSound, recipe: { ...project.cutSound.recipe, music: null } } : null } : {}) }, 'Remove music')} /></div>
          <label>Volume {Math.round((music.gain ?? 1) * 100)}%<input type="range" min={0} max={1} step={0.05} value={music.gain ?? 1} onChange={(e) => setSound({ cutAudio: { ...music, gain: +e.target.value } }, 'Music volume', 'cutAudio')} /></label>
          <label className="check"><input type="checkbox" checked={music.duck !== false} onChange={(e) => setSound({ cutAudio: { ...music, duck: e.target.checked } }, 'Music under voice')} />Drop to {DUCK.low * 100}% while the voice speaks</label>
          {music.duration && music.duration < total - 0.5 && <p className="hint">The music ends {seconds(total - music.duration)} before the picture does.</p>}
        </>
      ) : <div className="row"><button disabled={!!adding} onClick={() => file.current.click()}><Icon as={Music} size={14} />{adding === 'music' ? 'Adding…' : 'Add music…'}</button></div>}
      <input ref={file} type="file" hidden accept="audio/*,.mp3,.wav,.m4a" onChange={(e) => { if (e.target.files[0]) addMusic(e.target.files[0]); e.target.value = ''; }} />
      {project.cutEffects && (
        <>
          <h4>Effects</h4>
          <div className="row"><Icon as={AudioLines} size={14} /><span className="grow ellipsis" title={project.cutEffects.name}>{project.cutEffects.name}</span><IconButton icon={Trash2} size={14} label="Remove the effects" onClick={() => setSound({ cutEffects: null, cutSound: music?.made ? { ...project.cutSound, recipe: { ...project.cutSound?.recipe, effects: [], footsteps: false } } : null }, 'Remove effects')} /></div>
          <label>Volume {Math.round((project.cutEffects.gain ?? 1) * 100)}%<input type="range" min={0} max={1.5} step={0.05} value={project.cutEffects.gain ?? 1} onChange={(e) => setSound({ cutEffects: { ...project.cutEffects, gain: +e.target.value } }, 'Effects volume', 'cutEffects')} /></label>
        </>
      )}
      {soundIsOld(project) && <p className="hint">The sound was made for an earlier cut. Exporting brings it up to date. <button type="button" className="link" disabled={!!adding} onClick={() => add('sound', freshSound)}>{adding === 'sound' ? 'Making it…' : 'Do it now'}</button></p>}
      {!music && !project.cutEffects && <p className="hint">A connected agent can write music and add footsteps and effects: ask it to make sound for the film.</p>}
      <h4>Sound</h4>
      <label className="check"><input type="checkbox" checked={!project.cutMuted} onChange={(e) => useStore.getState()._commit({ ...project, cutMuted: !e.target.checked }, { history: false })} />Keep the clips’ own sound</label>
      <label className="check" title="Sets the exported film to -14 LUFS, the level YouTube plays at"><input type="checkbox" checked={project.cutLevel !== false} onChange={(e) => setSound({ cutLevel: e.target.checked }, 'Loudness')} />Set the loudness for online video when exporting</label>
      <hr />
      <h4>Export</h4>
      <p className="hint">{live.length} shot{live.length === 1 ? '' : 's'}, {seconds(total)}.{stills ? ` ${stills} still${stills === 1 ? '' : 's'} will hold as pictures.` : ''}</p>
      <div className="grid2">
        <label>Size<select value={size} onChange={(e) => setSize(e.target.value)}>{Object.keys(SIZES).map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>Frame rate<select value={fps} onChange={(e) => setFps(+e.target.value)}>{[24, 25, 30].map((k) => <option key={k} value={k}>{k} fps</option>)}</select></label>
      </div>
      {ff === false && <div className="warn">The video exporter is missing from Setter Stage’s runtime folder. Run <code>node tools/get_ffmpeg.mjs</code>, then open Setter Stage again.</div>}
      <div className="gobar">
        {running ? (
          <><div className="progress" role="progressbar" aria-label="Export" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>
            <div className="row"><span className="muted grow">{job.progress || 'Starting…'}</span><button onClick={() => cancelJob(job)}>Cancel</button></div></>
        ) : <button className="primary big" disabled={ff === false || !live.length} title={!live.length ? 'Nothing to export yet' : ''} onClick={exportCut}>Export MP4</button>}
      </div>
      {!!past.length && (
        <div className="exports"><span className="lbl">Exported</span>
          {past.slice(0, 6).map((x, n) => <a key={x.url} className="export" href={x.url} download title={x.name}><Icon as={Download} size={14} /><span>{new Date(x.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{n === 0 ? ', latest' : ''}</span><small>{(x.size / 1e6).toFixed(x.size < 1e7 ? 1 : 0)} MB</small></a>)}
        </div>
      )}
    </div>
  );
}
