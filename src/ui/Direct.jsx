// Directing: who does what and when, how it is framed, what the world looks like, and notes on the film.
import React, { useMemo, useState } from 'react';
import { ChevronRight, Lightbulb, Plus, X } from 'lucide-react';
import { useStore, shotCode } from '../store.js';
import { ACTS, MOODS } from '../animate.js';
import { BACKDROPS, COSTUME, costumeOf, GROUNDS, HORIZONS } from '../look.js';
import { checkFilm, applyFix, FIX_LABEL, frameSize, SIZES, shotSizeName } from '../grammar.js';
import { hasMove, secsOf } from '../staging.js';
import { addCoverage } from '../agent.js';
import { POSE_PRESETS, clonePose } from '../rig.js';
import { Icon, Seg, NumBox } from './kit.jsx';

const R2D = 180 / Math.PI, cap = (s) => s[0].toUpperCase() + s.slice(1), r1 = (v) => Math.round(v * 10) / 10;
const useNames = () => { const lib = useStore((s) => s.library); return (shot, id) => lib.characters.find((c) => c.id === shot.actors.find((a) => a.id === id)?.characterId)?.name || 'Figure'; };
const Sec = ({ value, onChange, label, max }) => <NumBox className="sec" aria-label={label} title={label} step={0.1} min={0} max={max} value={r1(value)} onChange={(e) => onChange(Math.max(0, Math.min(max, +e.target.value || 0)))} />;

/** Drag through the shot. The stage shows that moment until you go back to editing. */
export function Scrub({ shot }) {
  const t = useStore((s) => s.moveT), secs = secsOf(shot), set = useStore.getState().setUi;
  if (!hasMove(shot)) return null;
  return (
    <div className="scrub">
      <input type="range" aria-label="Moment in the shot" min={0} max={1} step={0.002} value={t ?? 0} onChange={(e) => { useStore.getState().setView('shot'); set({ moveT: +e.target.value }); }} />
      <span className="tc">{((t ?? 0) * secs).toFixed(1)} s</span>
      {t !== null && <button type="button" className="ghost small" onClick={() => set({ moveT: null })}>Back to editing</button>}
    </div>
  );
}
export function Length({ shot }) {
  const { updateShot } = useStore.getState(), secs = secsOf(shot);
  return <label className="slider wide"><span>Length</span><input type="range" min={1} max={15} step={0.5} value={Math.min(15, secs)} onChange={(e) => updateShot((s) => { s.video = { ...(s.video || {}), duration: +e.target.value }; return s; }, { label: 'Length', key: `len:${shot.id}` })} /><em>{r1(secs)} s</em></label>;
}

/** How one person acts: mood, who they watch, and what they do at which moment. */
export function Acting({ actor, saved, shot }) {
  const name = useNames(), secs = secsOf(shot), now = useStore((s) => s.moveT), [open, setOpen] = useState(null);
  const { updateActor } = useStore.getState(), beats = saved.beats || [];
  const setBeats = (f, label) => updateActor(saved.id, (a) => { const b = f(structuredClone(a.beats || [])).sort((p, q) => p.at - q.at); return { beats: b.length ? b : undefined }; }, { label, key: label === 'Timing' ? `beat:${saved.id}` : undefined });
  const add = (b) => { const id = Math.random().toString(36).slice(2, 9); setBeats((l) => [...l, { id, at: r1(now != null ? now * secs : Math.min(secs - 0.5, l.length ? l.at(-1).at + 1 : 0.5)), ...b }], 'Add an action'); if (!b.act) setOpen(id); };
  const edit = (id, patch, label = 'Edit an action') => setBeats((l) => l.map((b) => { if (b.id !== id) return b; const n = { ...b, ...patch }; for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k]; return n; }), label);
  const others = shot.actors.filter((a) => a.id !== saved.id && !a.hidden), lib = useStore((s) => s.library);
  const things = shot.props.map((p) => ({ id: p.id, label: lib.props.find((x) => x.id === p.propId)?.name || p.label || p.shape }));
  return (
    <>
      <h4>Acting</h4>
      <div className="chips">{Object.keys(MOODS).map((m) => <button key={m} className={(actor.mood || 'neutral') === m ? 'on' : ''} aria-pressed={(actor.mood || 'neutral') === m} onClick={() => updateActor(saved.id, { mood: m })}>{cap(m)}</button>)}</div>
      <label>Watches
        <select value={saved.watch || ''} onChange={(e) => updateActor(saved.id, { watch: e.target.value || undefined })}><option value="">Nobody in particular</option><option value="camera">The camera</option>{others.map((o) => <option key={o.id} value={o.id}>{name(shot, o.id)}</option>)}{things.length > 0 && <optgroup label="A thing">{things.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>}</select>
      </label>
      <div className="field">Does what, and when</div>
      {!!beats.length && <ol className="beats">{beats.map((b) => (
        <li key={b.id}>
          <div className="beat">
            <Sec value={b.at} max={secs} label="Starts at, in seconds" onChange={(at) => edit(b.id, { at }, 'Timing')} /><span className="unit">s</span>
            {b.act ? <select aria-label="Action" value={b.act} onChange={(e) => edit(b.id, { act: e.target.value })}>{Object.keys(ACTS).map((a) => <option key={a}>{a}</option>)}</select>
              : <button type="button" className="ghost grow what" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}><Icon as={ChevronRight} size={13} />{[b.poseName || (b.pose && 'Own pose'), b.position && 'moves', b.mood && cap(b.mood)].filter(Boolean).join(', ') || 'Choose a change'}</button>}
            <button type="button" className="ghost ib" aria-label="Remove this action" title="Remove" onClick={() => setBeats((l) => l.filter((x) => x.id !== b.id), 'Remove an action')}><Icon as={X} size={13} /></button>
          </div>
          {open === b.id && !b.act && (
            <div className="beatmore">
              <div className="grid2">
                <label>Pose<select value={b.pose ? b.poseName || 'own' : ''} onChange={(e) => { const k = e.target.value; if (k !== 'own') edit(b.id, k ? { pose: clonePose(POSE_PRESETS[k]), poseName: k } : { pose: undefined, poseName: undefined }); }}><option value="">Same as before</option>{b.pose && !b.poseName && <option value="own">Own pose</option>}{Object.keys(POSE_PRESETS).map((k) => <option key={k}>{k}</option>)}</select></label>
                <label>Mood<select value={b.mood || ''} onChange={(e) => edit(b.id, { mood: e.target.value || undefined })}><option value="">Same as before</option>{Object.keys(MOODS).map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select></label>
              </div>
              <div className="grid3">
                {[['Goes to X', 0], ['Goes to Z', 2]].map(([l, i]) => <label key={l}>{l}<NumBox step={0.1} value={r1((b.position || actor.position)[i])} onChange={(e) => { const p = [...(b.position || actor.position)]; p[i] = +e.target.value; edit(b.id, { position: p }, 'Timing'); }} /></label>)}
                <label>Turns to (°)<NumBox step={5} value={Math.round((b.rotationY ?? actor.rotationY ?? 0) * R2D)} onChange={(e) => edit(b.id, { rotationY: +e.target.value / R2D }, 'Timing')} /></label>
              </div>
            </div>
          )}
        </li>
      ))}</ol>}
      <div className="chips"><button onClick={() => add({})} title="A new pose, place or mood on the way"><Icon as={Plus} size={12} />Pose or move</button>{Object.keys(ACTS).map((a) => <button key={a} onClick={() => add({ act: a })}>{a}</button>)}</div>
      {saved.end && <label className="slider wide"><span>Leaves at</span><input type="range" min={0} max={secs} step={0.1} value={saved.endAt ?? 0} onChange={(e) => updateActor(saved.id, { endAt: +e.target.value }, { key: `endat:${saved.id}` })} /><em>{saved.endAt == null ? 'auto' : `${r1(saved.endAt)} s`}</em></label>}
    </>
  );
}

/** Shot sizes by name. Headroom and looking room are worked out from where the person stands and faces. */
export function Sizes({ shot, camKey, setCam }) {
  const name = useNames(), [who, setWho] = useState(''), seen = shot.actors.filter((a) => !a.hidden), size = useMemo(() => shotSizeName(shot), [shot]);
  if (!seen.length) return null;
  const go = (k) => { const c = frameSize(shot, { ids: who ? [who] : seen.length < 3 && !/close/i.test(k) ? [] : [seen[0].id], size: k, key: camKey }); if (c) { setCam(c); useStore.getState().setView('shot'); } };
  return (
    <>
      <div className="chips">{Object.entries(SIZES).map(([k, v]) => <button key={k} title={v.use} className={camKey === 'camera' && size === k ? 'on' : ''} onClick={() => go(k)}>{k}</button>)}</div>
      {seen.length > 1 && <label>Of<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone, or the first person when close</option>{seen.map((a) => <option key={a.id} value={a.id}>{name(shot, a.id)}</option>)}</select></label>}
    </>
  );
}

/** The feel of the movement and of the lens. */
export function Feel({ shot }) {
  const name = useNames(), { updateShot } = useStore.getState(), put = (patch, label, key) => updateShot((s) => Object.assign(s, patch), { label, key }), seen = shot.actors.filter((a) => !a.hidden);
  return (
    <>
      <h4>Animation</h4>
      <Seg small label="Style of movement" value={shot.acting || 'natural'} onChange={(acting) => put({ acting }, 'Style of movement')} options={[['natural', 'Natural', 'Weight, wind-up and follow-through, as people move'], ['snappy', 'Snappy', 'Quicker, with stronger poses'], ['cartoon', 'Cartoon', 'Big wind-ups, overshoot, squash and stretch'], ['plain', 'Plain', 'Straight from pose to pose']]} />
      <label className="check"><input type="checkbox" checked={!!shot.onTwos} onChange={(e) => put({ onTwos: e.target.checked }, 'On twos')} /> Move on every second frame, like drawn animation</label>
      <h4>Camera feel</h4>
      <Seg small label="Depth of field" value={shot.focus || 'soft'} onChange={(focus) => put({ focus }, 'Focus')} options={[['deep', 'All sharp'], ['soft', 'Soft'], ['shallow', 'Shallow']]} />
      {!!seen.length && <div className="grid2">
        <label>Focus on<select value={shot.focusOn || ''} onChange={(e) => put({ focusOn: e.target.value || null }, 'Focus')}><option value="">Automatic</option>{seen.map((a) => <option key={a.id} value={a.id}>{name(shot, a.id)}</option>)}</select></label>
        <label>Follow<select value={shot.follow || ''} onChange={(e) => put({ follow: e.target.value || null }, 'Follow')}><option value="">Nobody</option>{seen.map((a) => <option key={a.id} value={a.id}>{name(shot, a.id)}</option>)}</select></label>
      </div>}
      <label className="slider wide"><span>Handheld</span><input type="range" min={0} max={3} step={0.25} value={shot.handheld || 0} onChange={(e) => put({ handheld: +e.target.value }, 'Handheld', `hand:${shot.id}`)} /><em>{shot.handheld ? shot.handheld : 'off'}</em></label>
    </>
  );
}
export function World({ shot }) {
  const { updateShot, setUi } = useStore.getState(), look = useStore((s) => s.look), b = shot.backdrop || {};
  const put = (patch) => { updateShot((s) => { s.backdrop = patch && { ...(s.backdrop || {}), ...patch }; return s; }, { label: 'Backdrop' }); if (patch && !look) setUi({ look: true }); };
  return (
    <>
      <h4>Backdrop</h4>
      <div className="chips"><button className={b.time ? '' : 'on'} onClick={() => put(null)}>None</button>{Object.entries(BACKDROPS).map(([k, v]) => <button key={k} className={b.time === k ? 'on' : ''} aria-pressed={b.time === k} onClick={() => put({ time: k })}>{v.label}</button>)}</div>
      {b.time && <div className="grid2">
        <label>Horizon<select value={b.horizon || ''} onChange={(e) => put({ horizon: e.target.value || undefined })}><option value="">Automatic</option>{Object.entries(HORIZONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Ground<select value={b.ground || ''} onChange={(e) => put({ ground: e.target.value || undefined })}><option value="">Automatic</option>{Object.keys(GROUNDS).map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select></label>
      </div>}
      <p className="hint">Shown on the stage and in recordings. Pictures for AI models still use the plain, colour-coded set.</p>
    </>
  );
}

/** What a script supervisor would say about this shot and the cut into it. */
export function FilmNotes({ shot }) {
  const project = useStore((s) => s.project), name = useNames(), { updateShot, notify } = useStore.getState(), [open, setOpen] = useState(true);
  const film = useMemo(() => { try { return checkFilm(project, name); } catch { return null; } }, [project]); // eslint-disable-line
  const mine = film?.shots[shot.id], prev = project.shots.find((s) => s.id === mine?.before), scene = film?.scenes.find((s) => s.ids?.includes(shot.id));
  const seen = shot.actors.filter((a) => !a.hidden), notes = mine ? [...mine.shot, ...mine.cut.map((n) => ({ ...n, cut: true }))] : [], more = scene?.notes || [];
  if (!seen.length && !notes.length) return null;
  const fix = (n) => { if (updateShot((s) => applyFix(s, n.fix, prev), { label: `Fix: ${n.rule}` })) notify(`Fixed: ${n.rule.toLowerCase()}`, 'info', { label: 'Undo', run: () => useStore.getState().undo() }); };
  return (
    <section className="notes" aria-label="Film check">
      <button type="button" className="noteshead" aria-expanded={open} onClick={() => setOpen((v) => !v)}><Icon as={Lightbulb} size={14} /><b>Film check</b><span className={`count${notes.length || more.length ? ' some' : ''}`}>{notes.length ? `${notes.length} to look at` : more.length ? 'About the scene' : 'Looks right'}</span></button>
      {open && !!(notes.length + more.length) && <ul>{[...notes, ...more.map((n) => ({ ...n, scene: true }))].map((n, i) => (
        <li key={i}><div><b>{n.rule}</b>{n.cut && prev && <small> cutting from {shotCode(project, prev.id) || prev.name}</small>}{n.scene && <small> whole scene</small>}</div><p>{n.text}</p><p className="why">{n.why}</p>{n.fix && !n.scene && <button type="button" className="small" disabled={shot.locked} onClick={() => fix(n)}>{FIX_LABEL[n.fix.do] || FIX_LABEL[n.fix.kind] || 'Fix it'}</button>}</li>
      ))}</ul>}
      {open && seen.length === 2 && <div className="row"><button type="button" className="ghost small" title="Adds a wide, two over-the-shoulder shots and two close-ups, all from one side of the line between them" onClick={() => { try { const r = addCoverage({ shot: shotCode(project, shot.id) || shot.name }); notify(`Added ${r.added.length} shots`, 'info', { label: 'Undo', run: () => useStore.getState().undo() }); } catch (e) { notify(e.message, 'error'); } }}><Icon as={Plus} size={13} />Cover this conversation</button></div>}
    </section>
  );
}

/** What a character wears on the stage. */
export function CostumeEditor({ c, onChange }) {
  const now = costumeOf(c), set = (p) => onChange({ ...(c.costume || {}), ...p });
  const LABEL = { hair: 'Hair', top: 'Top', bottom: 'Bottom', hat: 'Hat', beard: 'Beard' }, TONE = [['skin', 'Skin'], ['hairColor', 'Hair'], ['topColor', 'Top'], ['bottomColor', 'Bottom'], ['shoes', 'Shoes'], ['accent', 'Shirt, scarf, hat']];
  return (
    <details className="costume">
      <summary>Costume on the stage</summary>
      <div className="grid2">{Object.entries(COSTUME).map(([k, list]) => <label key={k}>{LABEL[k]}<select value={now[k] || list[0]} onChange={(e) => set({ [k]: e.target.value })}>{list.map((v) => <option key={v} value={v}>{cap(v)}</option>)}</select></label>)}</div>
      <div className="tones">{TONE.map(([k, l]) => <label key={k}><input type="color" value={now[k] || '#888888'} onChange={(e) => set({ [k]: e.target.value })} />{l}</label>)}</div>
      <div className="row"><label className="check"><input type="checkbox" checked={!!now.scarf} onChange={(e) => set({ scarf: e.target.checked })} /> Scarf</label><label className="check"><input type="checkbox" checked={!!now.glasses} onChange={(e) => set({ glasses: e.target.checked })} /> Glasses</label>{c.costume && <button type="button" className="ghost small" onClick={() => onChange(undefined)}>Reset</button>}</div>
    </details>
  );
}

/** A prop that shines, is carried, or travels. */
export function PropLife({ inst, shot, lit }) {
  const name = useNames(), { updatePropInst } = useStore.getState(), secs = secsOf(shot), seen = shot.actors.filter((a) => !a.hidden), m = inst.move || {};
  return (
    <>
      <label className="slider wide"><span>Glow</span><input type="range" min={0} max={3} step={0.1} value={inst.glow ?? (lit ? 1 : 0)} onChange={(e) => updatePropInst(inst.id, { glow: +e.target.value }, { key: `glow:${inst.id}` })} /><em>{r1(inst.glow ?? (lit ? 1 : 0))}</em></label>
      {!!seen.length && <div className="grid2">
        <label>Carried by<select value={inst.heldBy?.actor || ''} onChange={(e) => updatePropInst(inst.id, { heldBy: e.target.value ? { actor: e.target.value, hand: inst.heldBy?.hand || 'r' } : undefined })}><option value="">Nobody</option>{seen.map((a) => <option key={a.id} value={a.id}>{name(shot, a.id)}</option>)}</select></label>
        {inst.heldBy && <label>Hand<select value={inst.heldBy.hand || 'r'} onChange={(e) => updatePropInst(inst.id, { heldBy: { ...inst.heldBy, hand: e.target.value } })}><option value="r">Right</option><option value="l">Left</option></select></label>}
      </div>}
      {inst.end && <>
        <h4>Travels to its end place</h4>
        <div className="grid3">
          <label>From (s)<Sec label="Starts moving" max={secs} value={m.from || 0} onChange={(from) => updatePropInst(inst.id, { move: { ...m, from } })} /></label>
          <label>Until (s)<Sec label="Stops moving" max={secs} value={m.to || secs} onChange={(to) => updatePropInst(inst.id, { move: { ...m, to } })} /></label>
          <label>Speed<select value={m.ease || 'inout'} onChange={(e) => updatePropInst(inst.id, { move: { ...m, ease: e.target.value } })}><option value="inout">Starts and stops</option><option value="out">Slows to a stop</option><option value="in">Pulls away</option><option value="linear">Steady</option></select></label>
        </div>
        <button type="button" className="link" onClick={() => updatePropInst(inst.id, { end: undefined, move: undefined })}>Keep it where it is</button>
      </>}
    </>
  );
}
