// Two windows: choose how the film is drawn, and make the whole film.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Clapperboard, FolderOpen, RotateCcw, Trash2 } from 'lucide-react';
import { useStore, cutItems, shotSize, uid } from '../store.js';
import { api } from '../api.js';
import { DIALS, STYLES, cleanSet, styleName } from '../filmstyles.js';
import { filmStill } from '../capture.js';
import { secsOf } from '../staging.js';
import { registry } from '../scene/registry.js';
import { STARTERS, openStarter, starterSeconds } from '../starters.js';
import { filmPlan, forgetFilm, makeFilm, QUALITY, stopFilm, useFilm } from '../makeFilm.js';
import { askText } from './dialog.jsx';
import { Icon, Modal, Seg } from './kit.jsx';

const pause = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
const setStyle = (filmStyle, label = 'Film style', key) => { const st = useStore.getState(); st._commit({ ...st.project, filmStyle }, { label, key }); };
/** A good moment to judge a shot by: the one on the stage, or a little past half way. */
const momentOf = (shot) => (useStore.getState().moveT ?? (shot.camB ? 0.6 : 0.5)) * secsOf(shot);

export function StylesWindow({ onClose }) {
  const project = useStore((s) => s.project), own = useStore((s) => s.library.styles) || [], look = useStore((s) => s.look), { notify, setLibrary } = useStore.getState();
  const shot = useStore.getState().shot(), now = project.filmStyle || { base: 'natural', set: {} }, st = STYLES[now.base] || STYLES.natural, [pics, setPics] = useState({}), [big, setBig] = useState(null), alive = useRef(true);
  const size = shotSize(shot), h = (w) => Math.round((w * size.height) / size.width / 2) * 2, at = useMemo(() => momentOf(shot), []); // eslint-disable-line
  const same = (a, b) => a.base === b.base && (a.name || '') === (b.name || '');
  const cards = [...own.map((s) => ({ key: s.id, fs: { base: s.base, name: s.name, set: s.set }, mine: s })), ...Object.keys(STYLES).map((k) => ({ key: k, fs: { base: k, set: {} } }))];
  const draw = (fs, w, samples) => filmStill(shot, at, { width: w, height: h(w), samples, filmStyle: fs }).toDataURL('image/jpeg', 0.88);
  useEffect(() => {
    alive.current = true;
    (async () => { for (const c of cards) { if (!alive.current || !registry.content) return; if (pics[c.key]) continue; await pause(); try { const p = draw(c.fs, 480, 8); setPics((x) => ({ ...x, [c.key]: p })); } catch { return; } } })();
    return () => { alive.current = false; };
  }, [own.length]); // eslint-disable-line
  useEffect(() => { const t = setTimeout(() => { try { setBig(draw(now, 960, 16)); } catch { /* the stage is not ready */ } }, 60); return () => clearTimeout(t); }, [JSON.stringify(now)]); // eslint-disable-line
  const turn = (k, v) => setStyle({ ...now, set: cleanSet(now.base, { ...now.set, [k]: v }) }, 'Adjust the film style', `fstyle:${k}`);
  const changed = Object.keys(now.set || {}).length > 0, mine = own.find((s) => s.name === now.name);
  const save = async () => {
    const name = (await askText('Save this style', now.name || `My ${st.label.toLowerCase()}`, { confirmLabel: 'Save', placeholder: 'Style name' }))?.slice(0, 40);
    if (!name) return;
    setLibrary((l) => { l.styles = [...(l.styles || []).filter((s) => s.name.toLowerCase() !== name.toLowerCase()), { id: uid(), name, base: now.base, set: { ...now.set } }]; return l; }, { label: 'Save a film style' });
    setStyle({ ...now, name });
  };
  const words = () => {
    const s = useStore.getState(), list = s.project.shots.filter((x) => !x.locked);
    s._commit({ ...s.project, shots: s.project.shots.map((x) => (x.locked ? x : { ...x, style: st.words })) }, { label: 'Style text for AI frames' });
    s.notifyUndo(`${list.length} shot${list.length === 1 ? '' : 's'} now ask${list.length === 1 ? 's' : ''} AI models for this style`);
  };
  return (
    <Modal title="Film style" wide className="styles" onClose={onClose}>
      <div className="stylesbox">
        <div className="stylegrid" role="group" aria-label="Styles">{cards.map((c) => (
          <button type="button" key={c.key} className={`stylecard ${same(now, c.fs) ? 'on' : ''}`} aria-pressed={same(now, c.fs)} title={c.mine ? `Your own, made from ${STYLES[c.fs.base]?.label}` : STYLES[c.fs.base].about} onClick={() => setStyle(c.fs.base === 'natural' ? null : c.fs)}>
            <span className="stylepic" style={{ aspectRatio: `${size.width}/${size.height}` }}>{pics[c.key] && <img src={pics[c.key]} alt="" draggable={false} />}</span><b>{styleName(c.fs)}{c.mine && <small>yours</small>}</b>
          </button>))}</div>
        <div className="styleside">
          <span className="stylepic large" style={{ aspectRatio: `${size.width}/${size.height}` }}>{big && <img src={big} alt={`This shot in the style ${styleName(now)}`} />}</span>
          <h4>{styleName(now)}</h4><p className="hint">{st.about}</p>
          {st.uses.map((k) => { const [name, lo, hi] = DIALS[k], v = now.set?.[k] ?? st.set[k]; return <label key={k} className="slider wide"><span>{k === 'tex' ? st.tex : name}</span><input type="range" min={lo} max={hi} step={(hi - lo) / 50} value={v} onChange={(e) => turn(k, +e.target.value)} /><em>{Math.round(((v - lo) / (hi - lo)) * 100)}</em></label>; })}
          {st.tones && <div className="tones">{Object.entries(st.tones).map(([k, l]) => <label key={k}><input type="color" value={now.set?.[k] || st.set[k]} onChange={(e) => turn(k, e.target.value)} />{l}</label>)}</div>}
          {now.base !== 'natural' && <div className="row">
            <button type="button" onClick={save}><Icon as={Bookmark} size={14} />Save as my style</button>
            {changed && !mine && <button type="button" className="ghost small" onClick={() => setStyle({ ...now, set: {} })}><Icon as={RotateCcw} size={13} />Reset</button>}
            {mine && <button type="button" className="ghost small" onClick={() => { setLibrary((l) => { l.styles = l.styles.filter((s) => s.id !== mine.id); return l; }, { label: 'Delete a film style' }); setStyle({ base: now.base, set: now.set }); }}><Icon as={Trash2} size={13} />Delete</button>}
          </div>}
          {st.words && <button type="button" className="link" onClick={words}>Ask AI models for this style too</button>}
          <p className="hint">The style belongs to the whole film. It shows in recordings{shot.backdrop?.time ? (look ? ', and on the stage while nothing is selected' : ', and on the stage when the figures are dressed') : ', and on the stage once the shot has a backdrop'}.</p>
        </div>
      </div>
    </Modal>
  );
}

/** Little finished films to open, play and take apart. Each opens as a project of its own. */
export function StartersWindow({ onClose }) {
  const [busy, setBusy] = useState(null), { notify } = useStore.getState();
  const open = async (s) => { setBusy(s.id); try { await openStarter(s); onClose(); } catch (e) { notify(e.message, 'error'); setBusy(null); } };
  return (
    <Modal title="Starter films" wide className="starters" onClose={onClose}>
      <p>Finished little films, made only with this stage. Open one, play it, then change anything: the people, the acting, the camera, the style. It opens as a new project, so your own work stays as it is.</p>
      <div className="startergrid">{STARTERS.map((s) => (
        <button type="button" key={s.id} className="starter" disabled={!!busy} onClick={() => open(s)}>
          <img src={`starters/${s.id}.jpg`} alt="" draggable={false} />
          <b>{s.title}</b><span>{s.line}</span><small>{busy === s.id ? 'Setting the stage…' : `${s.shots.length} shots, ${Math.round(starterSeconds(s))} seconds, ${styleName(s.style).toLowerCase()}`}</small>
        </button>))}</div>
    </Modal>
  );
}

const mins = (s) => (s < 50 ? `${Math.max(5, Math.round(s / 5) * 5)} seconds` : `${Math.round(s / 60)} minute${Math.round(s / 60) === 1 ? '' : 's'}`);
export function FilmWindow({ onClose, onStyle }) {
  const project = useStore((s) => s.project), library = useStore((s) => s.library), film = useFilm(), [quality, setQuality] = useState('full'), [mine, setMine] = useState(true), [ff, setFf] = useState(null);
  const { notify, setPage } = useStore.getState();
  useEffect(() => { api.get('/api/cut/info').then((r) => setFf(r.ffmpeg)).catch(() => setFf(false)); return forgetFilm; }, []);
  const plan = useMemo(() => filmPlan({ project, library }, { quality, mine }), [project, library, quality, mine]), n = (w) => plan.filter((p) => p.what === w).length;
  const secs = useMemo(() => { const cut = cutItems(project).filter((i) => !i.skip); return plan.filter((p) => p.what !== 'skip').reduce((a, p) => { const on = cut.filter((i) => i.shot.id === p.shot.id && (i.kind === 'clip' || (i.kind === 'still' && p.what === 'keep'))); return a + (on.length ? on.reduce((b, i) => b + i.dur, 0) : secsOf(p.shot)); }, 0); }, [project, plan]); // as trimmed on the Cut page
  const clips = useMemo(() => filmPlan({ project, library }, { quality, mine: true }).filter((p) => p.what === 'keep' && (p.shot.actors.length || p.shot.props.length)).length, [project, library, quality]);
  const go = () => makeFilm({ quality, mine }).catch((e) => { if (!/^Stopped/.test(e.message)) notify(e.message, 'error'); });
  const s = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`, busy = film?.step === 'record' || film?.step === 'export';
  return (
    <Modal title="Make the film" className="film" onClose={film?.step === 'record' ? undefined : onClose}>
      {film?.step === 'done' ? (
        <>
          <video className="premiere" src={film.url} controls autoPlay playsInline />
          <p className="hint">{film.recorded ? `Recorded ${s(film.recorded, 'shot')}` : 'Nothing had changed, so nothing was recorded again'}{film.reused && film.recorded ? `, used ${film.reused} again` : ''}. Took {mins(film.took)}.</p>
          <div className="row"><button type="button" className="primary" onClick={() => { setPage('cut'); onClose(); }}>Go to the cut</button><button type="button" onClick={() => api.post('/api/show-folder', { project: project.id }).catch((e) => notify(e.message, 'error'))}><Icon as={FolderOpen} size={14} />Show in Explorer</button><button type="button" className="ghost" onClick={forgetFilm}>Make it again</button></div>
        </>
      ) : busy ? (
        <div className="making" role="status">
          <p>{film.step === 'record' ? <>Recording shot {film.n} of {film.of}: <b>{film.name}</b></> : 'Joining the shots and the sound'}</p>
          <progress max={1} value={film.part || 0} />
          <div className="row"><span className="hint">{film.step === 'record' && film.left ? `About ${mins(film.left)} left` : ''}</span><div className="grow" /><button type="button" onClick={stopFilm}>Stop</button></div>
          <p className="hint">{film.step === 'record' ? 'The stage is busy while it records. Keep Setter Stage open; other programs can be used meanwhile.' : 'You can close this window. It carries on, as long as Setter Stage stays open.'}</p>
        </div>
      ) : (
        <>
          <p>Every shot is recorded from the stage, joined in order with your sound, and saved as one MP4. It runs on this computer and uses no credits.</p>
          {film?.step === 'error' && <p className="warn">{film.error}</p>}
          <ul className="filmplan">
            {n('record') > 0 && <li><b>{s(n('record'), 'shot')}</b> to record</li>}
            {n('ready') > 0 && <li><b>{s(n('ready'), 'shot')}</b> already recorded and unchanged</li>}
            {n('keep') > 0 && <li><b>{s(n('keep'), 'shot')}</b> with your own clip or picture</li>}
            {n('skip') > 0 && <li><b>{s(n('skip'), 'shot')}</b> empty, left out</li>}
            {secs > 0 && <li>Length: about {secs < 100 ? `${Math.round(secs)} seconds` : mins(secs)}</li>}
            <li>Style: <button type="button" className="link" onClick={onStyle}>{styleName(project.filmStyle)}</button></li>
            <li>Music: {project.cutAudio ? project.cutAudio.name : <>none. <button type="button" className="link" onClick={() => { setPage('cut'); onClose(); }}>Add some on the Cut page</button></>}{project.cutEffects ? `. ${project.cutEffects.name} at ${Math.round((project.cutEffects.gain ?? 1) * 100)}%` : ''}</li>
          </ul>
          <Seg label="Quality" value={quality} onChange={setQuality} options={Object.entries(QUALITY).map(([k, v]) => [k, `${v.label}, ${v.lines}p`, k === 'draft' ? 'Quick, to check timing' : 'Smooth motion blur and soft focus'])} />
          {clips > 0 && <label className="check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Use finished clips where a shot has one ({clips})</label>}
          {ff === false && <p className="warn">FFmpeg was not found, so the film cannot be joined. It belongs in runtime/ffmpeg.</p>}
          <div className="row"><button type="button" className="primary big" disabled={ff === false || n('skip') === plan.length} onClick={go}><Icon as={Clapperboard} size={15} />Make the film</button></div>
        </>
      )}
    </Modal>
  );
}
