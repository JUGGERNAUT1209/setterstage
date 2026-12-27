import React, { useEffect, useState } from 'react';
import { useStore, useShot, ASPECTS, TAG_COLORS, getLook } from '../store.js';
import { POSE_PRESETS, JOINT_NAMES, PART_LABEL, IK_END, clonePose, mirrorPose, BUILDS } from '../rig.js';
import { PROP_SHAPES } from '../scene/Viewport.jsx';
import { SETS, shapeLabel } from '../look.js';
import { Acting, Feel, FilmNotes, Length, PropLife, Scrub, Sizes, World } from './Direct.jsx';
import { frameCamera, keepInRoom, CAMERA_ANGLES } from '../scene/framing.js';
import { askText } from './dialog.jsx';
import { Clapperboard, Play, X } from 'lucide-react';
import { Icon, Seg, NumBox } from './kit.jsx';

const cap = (s) => s[0].toUpperCase() + s.slice(1);
import { STAGE_MOVES, moveCamera } from '../motion.js';
import { keepHeads } from '../grammar.js';
import { actorAt, shotAt, hasMove, secsOf, HOLD, LIGHT, END_KEYS, lightInFrame, lightFromFrame } from '../staging.js';
import { sendToBlender, downloadGlb } from '../blender.js';
import { usePipelines } from './GeneratePanel.jsx';
import { addPlayblast, usePlayblast } from '../playblast.js';

/** Play the shot in the viewport, at its real length. */
let playId = 0;
export function playMove(secs = secsOf(useStore.getState().shot())) {
  const st = useStore.getState();
  if (!hasMove(st.shot())) return;
  st.setView('shot');
  const id = ++playId, t0 = performance.now();
  const step = () => {
    if (id !== playId || !hasMove(useStore.getState().shot())) return;
    const t = (performance.now() - t0) / 1000 / secs;
    if (t >= 1 + 0.5 / secs) return useStore.getState().setUi({ moveT: null, camKey: 'camera' });
    useStore.getState().setUi({ moveT: Math.min(1, t) });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const R2D = 180 / Math.PI;

function Num({ label, value, onChange, step = 0.05, min, max }) {
  return (
    <label className="num">
      <span>{label}</span>
      <NumBox step={step} min={min} max={max} value={Number.isFinite(value) ? +(+value).toFixed(3) : 0} onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}

function BodyParts({ actor }) {
  const sel = useStore((s) => s.selection);
  const mode = useStore((s) => s.gizmoMode);
  const plant = useStore((s) => s.plantFeet);
  const { setJoint, select, setGizmo, setUi } = useStore.getState();
  const joint = sel?.joint;
  const rot = joint ? actor.pose.joints[joint] || [0, 0, 0] : null;
  const canMove = joint && (joint === 'hips' || IK_END[joint]);
  return (
    <div className="joints">
      <div className="jointlist">
        <button className={!joint ? 'on' : ''} onClick={() => select({ kind: 'actor', id: actor.id })}>Whole body</button>
        {JOINT_NAMES.map((j) => (
          <button key={j} className={j === joint ? 'on' : ''} onClick={() => select({ kind: 'actor', id: actor.id, joint: j })}>{PART_LABEL[j]}</button>
        ))}
      </div>
      {joint && (
        <div className="sliders">
          <div className="seg small-seg">
            <button className={mode !== 'rotate' ? 'on' : ''} disabled={!canMove} onClick={() => setGizmo('translate')} title="Drag the end of this part; the limb follows (W)">
              {joint === 'hips' ? 'Move body' : 'Drag end'}
            </button>
            <button className={mode === 'rotate' ? 'on' : ''} onClick={() => setGizmo('rotate')} title="Rotation rings on this joint (E)">Rotate</button>
          </div>
          {joint === 'hips' && (
            <label className="check" title="When you move the pelvis, the legs bend so the feet stay where they are. Turn off to lift the whole body.">
              <input type="checkbox" checked={plant} onChange={(e) => setUi({ plantFeet: e.target.checked })} /> Keep feet planted
            </label>
          )}
          {['Bend', 'Twist', 'Side'].map((lab, i) => (
            <label key={i} className="slider">
              <span>{lab}</span>
              <input type="range" min={-180} max={180} step={1} value={Math.round(rot[i] * R2D)}
                onChange={(e) => { const r = [...rot]; r[i] = +e.target.value / R2D; setJoint(actor.id, joint, r); }} />
              <em>{Math.round(rot[i] * R2D)}°</em>
            </label>
          ))}
          <button className="ghost small" onClick={() => setJoint(actor.id, joint, [0, 0, 0])}>Reset this joint</button>
        </div>
      )}
    </div>
  );
}

function ActorInspector({ actor: saved }) {
  const shot = useShot();
  const camKey = useStore((s) => s.camKey) === 'camB' && shot.camB ? 'camB' : 'camera';
  const actor = actorAt(saved, camKey); // as they are at the end being worked on
  const differs = camKey === 'camB' && saved.end && END_KEYS.some((k) => k in saved.end);
  const library = useStore((s) => s.library);
  const { updateActor, removeSelected, duplicateSelected, savePose, deletePose, notify, setActorHidden } = useStore.getState();
  const char = library.characters.find((c) => c.id === actor.characterId);
  const look = getLook(char, actor.lookId);
  const setPose = (pose, poseName) => updateActor(actor.id, { pose: clonePose(pose), poseName });
  return (
    <div className="section">
      <div className="row">
        <span className="dot" style={{ background: char?.color || '#999' }} />
        <select className="grow" aria-label="Character" value={actor.characterId} onChange={(e) => updateActor(actor.id, { characterId: e.target.value, lookId: null })}>
          {library.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          {!char && <option value={actor.characterId}>(missing character)</option>}
        </select>
      </div>
      {actor.hidden && (
        <div className="warn">Hidden. They stay in this shot, but are left out of every picture. <button type="button" className="link" onClick={() => setActorHidden(actor.id, false)}>Show</button></div>
      )}
      {char?.looks?.length > 1 && (
        <label>Look
          <select value={look?.id || ''} onChange={(e) => updateActor(actor.id, { lookId: e.target.value })}>
            {char.looks.map((l) => <option key={l.id} value={l.id}>{l.name}{l.images?.length ? '' : ' (no images)'}</option>)}
          </select>
        </label>
      )}

      {shot.camB && (
        <div className="ends">
          <Ends shot={shot} camKey={camKey} />
          {camKey === 'camB' && (differs
            ? <p className="hint">Different from the start. <button type="button" className="link" onClick={() => useStore.getState().updateShot((s) => { delete s.actors.find((a) => a.id === saved.id).end; return s; }, { label: 'Same as the start' })}>Make them the same</button></p>
            : <p className="hint">Same as the start so far. Move or pose them here to change the end.</p>)}
        </div>
      )}

      <Acting actor={actor} saved={saved} shot={shot} />

      <h4>Pose</h4>
      <div className="chips">
        {Object.keys(POSE_PRESETS).map((k) => (
          <button key={k} className={actor.poseName === k ? 'on' : ''} onClick={() => setPose(POSE_PRESETS[k], k)}>{k}</button>
        ))}
      </div>
      {!!library.poses.length && (
        <div className="chips mine">
          {library.poses.map((p) => (
            <span key={p.id} className="chipx">
              <button onClick={() => setPose(p.pose, null)}>{p.name}</button>
              <button className="x" aria-label="Delete saved pose" title="Delete saved pose" onClick={() => deletePose(p.id)}>×</button>
            </span>
          ))}
        </div>
      )}
      <div className="row">
        <button className="ghost small" onClick={() => updateActor(actor.id, (a) => ({ pose: mirrorPose(a.pose), poseName: null }))}>Mirror</button>
        <button className="ghost small" onClick={async () => { const n = await askText('Save this pose', 'My pose', { confirmLabel: 'Save', placeholder: 'Pose name' }); if (n) { savePose(n, actor.pose); notify(`Saved pose "${n}" to the library`); } }}>Save pose…</button>
        <button className="ghost small" onClick={() => navigator.clipboard?.writeText(JSON.stringify(actor.pose))} title="Copy this pose">Copy</button>
        <button className="ghost small" onClick={async () => {
          try { const p = JSON.parse(await navigator.clipboard.readText()); if (p.joints) setPose(p, null); } catch { notify('Copy a pose first, then paste it here', 'error'); }
        }}>Paste</button>
      </div>
      <p className="hint">Click a body part on the figure, then <b>drag the arrows</b>. The forearm moves the hand, the shin moves the foot. Hold <b>Ctrl</b> to snap, press <b>Esc</b> to cancel.</p>
      <BodyParts actor={actor} />

      <h4>Placement</h4>
      <div className="grid3">
        <Num label="X" value={actor.position[0]} onChange={(v) => updateActor(actor.id, { position: [v, actor.position[1], actor.position[2]] })} />
        <Num label="Y" value={actor.position[1]} onChange={(v) => updateActor(actor.id, { position: [actor.position[0], v, actor.position[2]] })} />
        <Num label="Z" value={actor.position[2]} onChange={(v) => updateActor(actor.id, { position: [actor.position[0], actor.position[1], v] })} />
      </div>
      <div className="grid3">
        <Num label="Turn (°)" step={5} value={Math.round((actor.rotationY || 0) * R2D)} onChange={(v) => updateActor(actor.id, { rotationY: v / R2D })} />
        <Num label="Height (×)" step={0.02} min={0.3} max={3} value={actor.height || 1} onChange={(v) => updateActor(actor.id, { height: v })} />
        <label className="num"><span>Build</span>
          <select value={actor.build || 'average'} onChange={(e) => updateActor(actor.id, { build: e.target.value })}>{Object.keys(BUILDS).map((b) => <option key={b} value={b}>{cap(b)}</option>)}</select>
        </label>
      </div>
      <label>Direction for this character in this shot
        <input placeholder="e.g. laughing, holding the umbrella" value={actor.note || ''} onChange={(e) => updateActor(actor.id, { note: e.target.value })} />
      </label>
      <div className="row end">
        <button className="ghost small" onClick={duplicateSelected}>Duplicate</button>
        <button className="small" onClick={() => setActorHidden(actor.id, !actor.hidden)} title="Hidden characters stay in the shot with their pose, but are left out of renders and prompts (H)">{actor.hidden ? 'Show in shot' : 'Hide'}</button>
        <button className="danger ghost small" onClick={removeSelected} title="Delete this character from the shot (Del)">Remove</button>
      </div>
    </div>
  );
}

function PropInspector({ inst: saved }) {
  const shot = useShot(), camKey = useStore((s) => s.camKey) === 'camB' && shot.camB ? 'camB' : 'camera';
  const inst = camKey === 'camB' ? { ...saved, ...(saved.end || {}), end: saved.end } : saved, set = SETS[inst.shape];
  const library = useStore((s) => s.library);
  const { updatePropInst, removeSelected, duplicateSelected } = useStore.getState();
  const lib = library.props.find((p) => p.id === inst.propId);
  const R = inst.rotation || [0, 0, 0];
  return (
    <div className="section">
      <div className="row"><span className="dot" style={{ background: lib?.color || inst.color }} /><b>{lib?.name || shapeLabel(inst.shape)}</b></div>
      {shot.camB && <div className="ends"><Ends shot={shot} camKey={camKey} /><p className="hint">{camKey === 'camB' ? 'Move it here and it travels there during the shot.' : 'Switch to End to make it travel.'}</p></div>}
      <div className="grid2">
        <label>Shape<select value={inst.shape} onChange={(e) => updatePropInst(inst.id, { shape: e.target.value })}>{PROP_SHAPES.map((s) => <option key={s} value={s}>{shapeLabel(s)}</option>)}</select></label>
        {!lib && set ? <label>Colour<input type="color" value={inst.color} onChange={(e) => updatePropInst(inst.id, { color: e.target.value })} /></label> : !lib && (
          <label>Colour<select value={inst.color} onChange={(e) => updatePropInst(inst.id, { color: e.target.value })}>{TAG_COLORS.map((c) => <option key={c.hex} value={c.hex}>{cap(c.name)}</option>)}</select></label>
        )}
      </div>
      {!lib && <label>What is it? (used in the prompt)<input placeholder="e.g. wooden school desk" value={inst.label || ''} onChange={(e) => updatePropInst(inst.id, { label: e.target.value })} /></label>}
      <PropLife inst={saved} shot={shot} lit={!!set?.light} />
      <h4>Position</h4>
      <div className="grid3">{[0, 1, 2].map((i) => <Num key={i} label={'XYZ'[i]} value={inst.position[i]} onChange={(v) => { const p = [...inst.position]; p[i] = v; updatePropInst(inst.id, { position: p }); }} />)}</div>
      <h4>Rotation (°)</h4>
      <div className="grid3">{[0, 1, 2].map((i) => <Num key={i} step={5} label={'XYZ'[i]} value={Math.round(R[i] * R2D)} onChange={(v) => { const p = [...R]; p[i] = v / R2D; updatePropInst(inst.id, { rotation: p }); }} />)}</div>
      <h4>Size (m)</h4>
      <div className="grid3">{[0, 1, 2].map((i) => <Num key={i} label={['Width', 'Height', 'Depth'][i]} value={inst.scale[i]} onChange={(v) => { const p = [...inst.scale]; p[i] = Math.max(0.01, v); updatePropInst(inst.id, { scale: p }); }} />)}</div>
      <div className="row end">
        <button className="ghost small" onClick={duplicateSelected}>Duplicate</button>
        <button className="danger ghost small" onClick={removeSelected}>Remove</button>
      </div>
    </div>
  );
}

/** Which end of the shot is being worked on. */
function Ends({ camKey }) {
  return <Seg label="Which end of the shot" value={camKey} onChange={(v) => { const st = useStore.getState(); st.setUi({ camKey: v }); if (!st.selection) st.setView('shot'); }} options={[['camera', 'Start'], ['camB', 'End']]} />;
}

/** Render the move as a clip: a free stand-in for the cut, and a guide for video models that take one. */
function Playblast({ shot }) {
  const busy = usePlayblast();
  return <div className="row"><button disabled={busy != null} onClick={() => addPlayblast(shot.id)} title="Records the stage as a clip, on this computer, free. It goes with this shot’s clips and into the cut until you have a real one"><Icon as={Clapperboard} size={14} />{busy != null ? `Recording ${Math.round(busy * 100)}%` : 'Record as a clip'}</button></div>;
}

const SUN = { neutral: '#ffffff', warm: '#ffb566', cool: '#8fb8ff' }; // stronger than the light itself, so the dial is easy to read
/** Free renders in the user's own Blender, and the shot as a file for any 3D program. */
function BlenderBox({ shot, camKey }) {
  const { data } = usePipelines();
  const [busy, setBusy] = useState(false);
  const { notify, setUi } = useStore.getState();
  const go = async (f, done) => { setBusy(true); try { await f(); if (done) notify(done); } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); } };
  return (
    <>
      <h4>Blender</h4>
      {data?.blender ? (
        <div className="row wrap">
          <button disabled={busy} onClick={() => go(() => sendToBlender(shot, 'still', camKey), 'Blender is rendering this frame')}>Render frame</button>
          {hasMove(shot) && <button disabled={busy} onClick={() => go(() => sendToBlender(shot, 'move'), 'Blender is rendering the move')}>Render move</button>}
          <button disabled={busy} onClick={() => go(() => sendToBlender(shot, 'open', camKey), 'Opening in Blender')}>Open in Blender</button>
        </div>
      ) : <p className="hint">Render this shot for free in Blender, or carry on there by hand. {data && <button type="button" className="link" onClick={() => setUi({ settings: 'blender' })}>Set up Blender</button>}</p>}
      <div className="row"><button className="ghost" disabled={busy} onClick={() => go(() => downloadGlb(shot, camKey))} title="The set, figures, camera and movement, for any 3D program that reads glTF">Save as .glb</button></div>
    </>
  );
}

const LIGHTS = [['From the left', { rel: -85, el: 35 }], ['From the right', { rel: 85, el: 35 }], ['Front', { rel: 15, el: 35 }], ['Behind', { rel: 165, el: 30 }], ['Overhead', { rel: 0, el: 85 }]];
/** Where the main light comes from, set the way you see it through the camera and kept fixed in the set. */
function LightControl({ shot, cam, onChange }) {
  const l = shot.light, now = l || LIGHT;
  const rel = lightInFrame(now, cam);
  const set = onChange;
  const dial = (e) => {
    const el = e.currentTarget, box = el.getBoundingClientRect();
    const go = (ev) => { const x = ev.clientX - box.left - box.width / 2, y = ev.clientY - box.top - box.height / 2; if (Math.hypot(x, y) > 6) set({ az: lightFromFrame(Math.round((Math.atan2(x, y) * R2D) / 5) * 5, cam) }, 'az'); };
    el.setPointerCapture(e.pointerId); go(e);
    el.onpointermove = go; el.onpointerup = el.onpointercancel = () => { el.onpointermove = el.onpointerup = el.onpointercancel = null; };
  };
  const a = rel / R2D, r = 34 * Math.cos((Math.min(80, Math.abs(now.el)) / R2D)) + 8;
  return (
    <>
      <h4>Light</h4>
      <div className="chips"><button className={l ? '' : 'on'} aria-pressed={!l} onClick={() => onChange(null)} title="No set direction. The model decides">Even</button>{LIGHTS.map(([n, v]) => { const on = !!l && Math.abs(rel - v.rel) < 4 && l.el === v.el; return <button key={n} aria-pressed={on} className={on ? 'on' : ''} onClick={() => set({ az: lightFromFrame(v.rel, cam), el: v.el })}>{n}</button>; })}</div>
      {l && (
        <div className="light">
          <svg viewBox="-50 -50 100 100" className="dial" role="slider" tabIndex={0} aria-label="Light direction, seen from above" aria-valuemin={-180} aria-valuemax={180} aria-valuenow={rel} aria-valuetext={`${Math.abs(rel)} degrees to the ${rel < 0 ? 'left' : 'right'} of the camera`}
            onPointerDown={dial} onKeyDown={(e) => { const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); set({ az: lightFromFrame(rel + d, cam) }, 'az'); } }}>
            <title>Seen from above, with the camera at the bottom. Drag the light around</title>
            <circle r="42" className="ring" /><circle r="4" className="who" /><path d="M-6 49 L6 49 L3 42 L-3 42 Z" className="cam" />
            <line x1={Math.sin(a) * (r - 7)} y1={Math.cos(a) * (r - 7)} x2={Math.sin(a) * 7} y2={Math.cos(a) * 7} className="ray" />
            <circle cx={Math.sin(a) * r} cy={Math.cos(a) * r} r="6.5" className="sun" style={{ fill: SUN[l.tone] }} />
          </svg>
          <div className="grow">
            <label>Height {l.el}°<input type="range" min={-20} max={90} step={5} value={l.el} onChange={(e) => set({ el: +e.target.value }, 'el')} /></label>
            <Seg small label="Shadows" value={l.hard ? 'hard' : 'soft'} onChange={(v) => set({ hard: v === 'hard' })} options={[['soft', 'Soft'], ['hard', 'Hard']]} />
            <Seg small label="Colour of the light" value={l.tone} onChange={(tone) => set({ tone })} options={[['neutral', 'Neutral'], ['warm', 'Warm'], ['cool', 'Cool']]} />
          </div>
        </div>
      )}
    </>
  );
}

const LENSES = [14, 18, 24, 28, 35, 50, 85, 135, 200];

function ShotInspector({ shot }) {
  const view = useStore((s) => s.view);
  const { updateShot, setView, notify } = useStore.getState();
  const camKey = useStore((s) => s.camKey) === 'camB' && shot.camB ? 'camB' : 'camera';
  const c = shot[camKey];
  const setCam = (patch) => updateShot((s) => { Object.assign(s[camKey], patch); return s; }, { key: `cam:${shot.id}:${camKey}:${Object.keys(patch)}` });
  const addMove = (name, fn) => {
    const { cam, blocked, share } = keepInRoom(shot.camera, keepHeads(shot, moveCamera(shot.camera, fn)));
    if (blocked && share < 0.12) return useStore.getState().notify(`No room to ${name.toLowerCase()}: something is right in the way. Try another move or a tighter lens.`, 'error');
    setEnd(cam, name);
    setView('shot');
    if (blocked) useStore.getState().notify(`${name} shortened so the camera stays inside the set`);
  };
  const setEnd = (camB, name = null) => { if (updateShot((s) => { s.camB = camB; s.camMove = name && { name, end: JSON.stringify(camB) }; if (!camB) { for (const a of s.actors) { delete a.end; delete a.endAt; } for (const p of s.props) { delete p.end; delete p.move; } } return s; }, { label: camB ? name : 'Remove movement' })) useStore.getState().setUi({ camKey: camB ? 'camB' : 'camera' }); };
  const move = !shot.camB ? null : shot.camMove?.end === JSON.stringify(shot.camB) ? shot.camMove.name : 'Custom';
  const frame = (elevation) => {
    const cam = frameCamera(shotAt(shot, camKey), { elevation });
    if (!cam) return notify('Add a character or prop first', 'error');
    setCam(cam);
    setView('shot');
  };
  return (
    <div className="section">
      <FilmNotes shot={shot} />
      <h4>Movement</h4>
      <Length shot={shot} />
      <Scrub shot={shot} />
      {!shot.camB && hasMove(shot) && <><div className="row"><button onClick={() => playMove()}><Icon as={Play} size={14} />Play</button></div><Playblast shot={shot} /></>}
      {shot.camB ? (
        <>
          <Ends shot={shot} camKey={camKey} />
          <div className="row"><button onClick={() => playMove()}><Icon as={Play} size={14} />Play</button><button className="ghost" disabled={shot.locked} onClick={() => setEnd(null)}><Icon as={X} size={14} />Remove</button></div>
          <p className="hint">{camKey === 'camB' ? 'You are setting up the end. Move or pose anyone and the start stays as it is.' : 'Switch to End to move the camera, or anyone in the shot, for the last frame.'}</p>
          <Playblast shot={shot} />
        </>
      ) : <p className="hint">Choose how the camera moves, or hold it still and move the people. That gives the shot an end you can set up by hand.</p>}
      <div className="chips"><button disabled={shot.locked} aria-pressed={move === HOLD} className={move === HOLD ? 'on' : ''} title="The camera stays where it is while people move" onClick={() => { setEnd(structuredClone(shot.camera), HOLD); setView('shot'); }}>{HOLD}</button>{STAGE_MOVES.map(([n, fn]) => <button key={n} disabled={shot.locked} aria-pressed={move === n} className={move === n ? 'on' : ''} onClick={() => addMove(n, fn)}>{n}</button>)}{move === 'Custom' && <span className="chip-now">Custom</span>}</div>
      <fieldset disabled={shot.locked}>
      <Feel shot={shot} />
      <h4>Framing</h4>
      <Sizes shot={shot} camKey={camKey} setCam={setCam} />
      <div className="row">
        <button onClick={() => frame(null)} title="Move the camera back or forward until everyone fits, keeping the current angle">Frame everyone</button>
        {view !== 'shot' && <button onClick={() => setView('shot')}>Look through camera</button>}
      </div>
      <div className="chips">
        {CAMERA_ANGLES.map((a) => <button key={a.name} onClick={() => frame(a.elevation)}>{a.name}</button>)}
      </div>
      <p className="hint">In <b>Camera</b> view, drag to orbit, right-drag to pan and scroll to move in. The camera is recorded as you go.</p>
      <h4>Lens</h4>
      <div className="chips">
        {LENSES.map((f) => <button key={f} className={c.focal === f ? 'on' : ''} onClick={() => setCam({ focal: f })}>{f} mm</button>)}
      </div>
      <details>
        <summary className="muted small">Exact numbers</summary>
        <Num label="Focal length (mm)" step={1} min={8} max={400} value={c.focal} onChange={(v) => setCam({ focal: Math.max(8, v) })} />
        <div className="grid3">{[0, 1, 2].map((i) => <Num key={i} label={`Position ${'XYZ'[i]}`} value={c.position[i]} onChange={(v) => { const p = [...c.position]; p[i] = v; setCam({ position: p }); }} />)}</div>
        <div className="grid3">{[0, 1, 2].map((i) => <Num key={i} label={`Aim ${'XYZ'[i]}`} value={c.target[i]} onChange={(v) => { const p = [...c.target]; p[i] = v; setCam({ target: p }); }} />)}</div>
      </details>
      <World shot={shot} />
      <LightControl shot={shot} cam={c} onChange={(patch, key) => updateShot((s) => { s.light = patch && { ...(s.light || LIGHT), ...patch }; return s; }, { label: 'Light', key: key && `light:${shot.id}:${key}` })} />
      <h4>Output</h4>
      <div className="grid2">
        <label>Aspect<select value={shot.aspect} onChange={(e) => updateShot((s) => { s.aspect = e.target.value; return s; })}>{Object.keys(ASPECTS).map((a) => <option key={a}>{a}</option>)}</select></label>
        <label>Long edge (px)<select value={shot.longEdge} onChange={(e) => updateShot((s) => { s.longEdge = +e.target.value; return s; })}>{[1024, 1280, 1536, 1792, 2048].map((a) => <option key={a}>{a}</option>)}</select></label>
      </div>
      <label className="check"><input type="checkbox" checked={shot.floor} onChange={(e) => updateShot((s) => { s.floor = e.target.checked; return s; })} /> Show floor in renders</label>
      </fieldset>
      <BlenderBox shot={shot} camKey={camKey} />
    </div>
  );
}

export default function Inspector() {
  const shot = useShot();
  const sel = useStore((s) => s.selection);
  useEffect(() => { document.querySelector('.inspector-top')?.closest('.scroll')?.scrollTo({ top: 0 }); }, [sel?.kind, sel?.id]); // a new panel starts at its top
  const actor = sel?.kind === 'actor' && shot.actors.find((a) => a.id === sel.id);
  const inst = sel?.kind === 'prop' && shot.props.find((a) => a.id === sel.id);
  if (actor) return <fieldset className="inspector-top" disabled={shot.locked}><ActorInspector actor={actor} /></fieldset>;
  if (inst) return <fieldset className="inspector-top" disabled={shot.locked}><PropInspector inst={inst} /></fieldset>;
  return <ShotInspector shot={shot} />;
}
