import React, { useEffect, useMemo, useRef, useState } from 'react';
import { engineName, isKeyed, KEYED, modelsOf, statusOf, priceText, savedName, firstModel } from '../engines.js';
import { useStore, useShot, shotSize } from '../store.js';
import { shotAt } from '../motion.js';
import { Pic, Seg, NumBox } from './kit.jsx';
import { api } from '../api.js';
import { capturePasses, composeGuide } from '../capture.js';
import { framePlan, framePrompts, quoteFrame, prepareFrame, send } from '../generate.js';

// one shared pipelines request for every component that needs it
const pipeState = { data: null, loading: false, starting: false, listeners: new Set() };
const tell = () => pipeState.listeners.forEach((f) => f());
async function loadPipelines(refresh) {
  pipeState.loading = true;
  pipeState.listeners.forEach((f) => f());
  try { pipeState.data = await api.get(`/api/pipelines${refresh ? '?refresh=1' : ''}`); } catch (e) { pipeState.data = { error: e.message, comfy: { ok: false, error: e.message }, local: [], magnific: [] }; }
  pipeState.loading = false;
  pipeState.listeners.forEach((f) => f());
}
/** What can generate right now, for code outside React. */
export async function pipelinesNow() { while (pipeState.loading) await new Promise((r) => setTimeout(r, 100)); if (!pipeState.data) await loadPipelines(); return pipeState.data; }
export function usePipelines() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    pipeState.listeners.add(f);
    if (!pipeState.data && !pipeState.loading) loadPipelines();
    return () => pipeState.listeners.delete(f);
  }, []);
  return { data: pipeState.data, loading: pipeState.loading, starting: pipeState.starting, start: startComfy, reload: () => loadPipelines(true) };
}
/** Start ComfyUI and wait until it answers. Loading its nodes can take a few minutes. */
async function startComfy() {
  if (pipeState.starting) return;
  const { notify } = useStore.getState();
  pipeState.starting = true; tell();
  try {
    await api.post('/api/comfy/start');
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const d = await api.get('/api/pipelines').catch(() => null);
      if (d?.comfy?.ok) { pipeState.data = d; notify('ComfyUI is ready'); return; }
    }
    notify('ComfyUI has not answered after five minutes. Look at its own window for the reason.', 'error');
  } catch (e) { notify(e.message, 'error'); } finally { pipeState.starting = false; tell(); }
}
/** What to press when the chosen engine cannot run yet. */
export function EngineSetup({ backend, pipelines }) {
  const { data, starting, start } = pipelines;
  if (!data || statusOf(data, backend)?.connected) return null;
  const open = (section) => useStore.getState().setUi({ settings: section });
  if (backend === 'comfy') {
    const can = data.comfy?.canStart;
    return <div className="connect"><p>{starting ? 'ComfyUI is starting. This can take a few minutes.' : can ? 'ComfyUI is not running.' : 'ComfyUI was not found on this computer.'}</p>{can ? <button disabled={starting} onClick={start}>{starting ? 'Starting…' : 'Start ComfyUI'}</button> : <button onClick={() => open('comfy')}>Set the ComfyUI folder</button>}</div>;
  }
  if (isKeyed(backend)) return <div className="connect"><p>Add your {engineName(backend)} key to generate in the cloud. You pay {engineName(backend)} directly, and see the price first.</p><button onClick={() => open(backend)}>Add {engineName(backend)} key</button></div>;
  if (!data.magnificStatus) return null;
  return <div className="connect"><p>Sign in to Magnific to generate in the cloud.</p><button onClick={() => open('magnific')}>Connect Magnific</button></div>;
}

const GUIDE_KINDS = { 'blocking+pose': 'Figures and skeleton', blocking: 'Figures only', pose: 'Skeleton only', depth: 'Depth only' };
const POSE_LOCKED = ['exact-pose', 'exact-pose-global', 'zimage-control'];

export default function GeneratePanel({ pipelines }) {
  const saved = useShot();
  const library = useStore((s) => s.library);
  const { updateShot, notify } = useStore.getState();
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const data = pipelines.data;
  const camKey = useStore((s) => s.camKey);
  const plan = useMemo(() => framePlan(saved, library, data, camKey), [saved, library, data, camKey]);
  const { shot, atEnd, connected, list, pipe, mode, perCharacter, maxImages, refBudget, refs, dropped, engines, identityEngine, cloud, limit } = plan;

  const set = (patch, opts) => updateShot((s) => Object.assign(s, patch), opts || { key: `shot:${shot.id}:${Object.keys(patch)}` });
  const lk = !!shot.locked; // locked shot: scene, place, style and prompt are read-only
  const lockTip = lk ? 'This shot is locked' : undefined;

  // A saved choice this copy cannot offer stays saved and is shown as such; only the person changes it.
  const gone = !!data && !pipe && (shot.backend === 'comfy' ? !!data.comfy?.ok : !data[`${shot.backend}Status`] || connected);
  const chooseEngine = (backend) => { const m = firstModel(data, backend); set({ backend, ...(modelsOf(data, backend).some((x) => x.id === shot.pipeline) ? {} : m ? { pipeline: m.id } : {}) }); };

  // keep the auto prompt and pass previews fresh as the scene changes
  const timer = useRef();
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const { width, height } = shotSize(shot);
        const k = 640 / Math.max(width, height);
        const passes = await capturePasses(shotAt(shot, camKey), library, { width: Math.round(width * k), height: Math.round(height * k) });
        const guide = await composeGuide(passes, shot.guideKind);
        setPreview({ ...passes, guide, ...framePrompts(plan, passes.layout, passes.height) });
      } catch { /* scene not mounted yet */ }
    }, 450);
    return () => clearTimeout(timer.current);
  }, [shot, library, refs.length, camKey]); // eslint-disable-line

  const generate = async () => {
    setBusy(true);
    try {
      const ready = await prepareFrame(plan);
      await send(ready);
      if (!shot.lockSeed) set({ seed: String(ready.body.seed) }, { history: false });
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };

  const shownPrompt = mode === 'exact' ? (shot.promptOverride ?? preview?.promptPass2 ?? '') : (shot.promptOverride ?? preview?.prompt ?? '');
  // what this frame will cost, where the engine can say so before it is made
  const [quote, setQuote] = useState(null);
  const size = shotSize(shot);
  useEffect(() => {
    setQuote(null);
    let live = true;
    const h = setTimeout(() => quoteFrame(plan).then((q) => live && setQuote(q)).catch(() => {}), 400);
    return () => { live = false; clearTimeout(h); };
  }, [shot.backend, shot.pipeline, shot.resolution, size.width, size.height, Math.min(maxImages, 1 + refs.length), connected, pipe?.ready]); // eslint-disable-line
  const promptLen = (mode === 'exact' ? (shot.promptOverride1 ?? preview?.prompt ?? '') : shownPrompt).length;
  const tooLong = !!limit && promptLen > limit;
  const places = library.environments || [];

  const edited = shot.promptOverride != null || shot.promptOverride1 != null;
  const two = shot.backend === 'comfy' && ['flux2-dev', 'exact-pose-global'].includes(shot.pipeline);
  const why = !data ? 'Checking what can generate…' : pipe?.ready ? '' : gone ? 'Choose a model' : !connected ? `Set up ${engineName(shot.backend)} first` : pipe?.problems?.[0] || 'This model is not set up';
  return (
    <div className="section gen">
<label>Made by
        <select value={shot.backend} onChange={(e) => chooseEngine(e.target.value)}>
          <option value="comfy">This computer, free (ComfyUI)</option>
          {KEYED.map((k) => <option key={k.id} value={k.id}>{k.name}, on your account</option>)}
          {(data?.magnificStatus || shot.backend === 'magnific') && <option value="magnific">Magnific, on your credits</option>}
        </select>
      </label>
      <EngineSetup backend={shot.backend} pipelines={pipelines} />
      {shot.camB && <div className="field">Which frame<Seg label="Which frame" value={atEnd ? 'camB' : 'camera'} onChange={(v) => useStore.getState().setUi({ camKey: v })} options={[['camera', 'Start of the shot'], ['camB', 'End of the shot']]} /></div>}

      <label>Model
        <select value={shot.pipeline} disabled={lk} title={lockTip} onChange={(e) => set({ backend: shot.backend, pipeline: e.target.value })}>
          {!pipe && <option value={shot.pipeline}>{savedName(shot.pipeline)}{gone ? ' (not available)' : ''}</option>}
          {(connected || pipe) && list.map((p) => <option key={p.id} value={p.id}>{p.name}{p.ready || !connected ? '' : ' (not set up)'}</option>)}
        </select>
      </label>
      {gone && <div className="warn">This shot was made with {savedName(shot.pipeline)}{data[`${shot.backend}Status`] || shot.backend === 'comfy' ? '' : ` on ${engineName(shot.backend)}`}, which this copy of Setter Stage does not have. Your choice is kept. {data[`${shot.backend}Status`] || shot.backend === 'comfy' ? 'Choose another model to generate here.' : <button type="button" className="link" disabled={lk} onClick={() => chooseEngine((KEYED.find((k) => statusOf(data, k.id)?.connected) || KEYED[0]).id)}>Use another engine</button>}</div>}
      {pipe?.description && <p className="hint">{pipe.description}{pipe.licence ? ` Licence: ${pipe.licence}.` : ''}</p>}
      {pipe && !pipe.ready && connected && <div className="warn">This model needs files that ComfyUI does not have yet.<details><summary>What is missing</summary>{pipe.problems.slice(0, 6).map((p, i) => <div key={i}>{p}</div>)}</details></div>}

      <label>Scene
        <textarea rows={3} placeholder="What is happening, e.g. two friends share an umbrella on a rainy street at dusk, laughing" value={shot.scenePrompt} readOnly={lk} title={lockTip} onChange={(e) => set({ scenePrompt: e.target.value })} />
      </label>
      <div className="grid2">
        <label>Place
          <select value={shot.environmentId || ''} disabled={lk} title={lockTip} onChange={(e) => set({ environmentId: e.target.value || null })}>
            <option value="">None</option>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}{p.images?.length ? '' : ' (text only)'}</option>)}
          </select>
        </label>
        <label>Style
          <input placeholder="e.g. flat 2D cartoon" value={shot.style} readOnly={lk} title={lockTip} onChange={(e) => set({ style: e.target.value })} />
        </label>
      </div>
      {shot.environmentId && (
        <div className="row tight placeuse">
          <div className="seg small-seg" role="group" aria-label="Use the place image as">
            <button disabled={lk} aria-pressed={shot.placeUse !== 'style'} className={shot.placeUse !== 'style' ? 'on' : ''} onClick={() => set({ placeUse: 'location' })} title="The shot happens in this exact place">Location</button>
            <button disabled={lk} aria-pressed={shot.placeUse === 'style'} className={shot.placeUse === 'style' ? 'on' : ''} onClick={() => set({ placeUse: 'style' })} title="Borrow only its colours, light and rendering. Describe the actual setting under Scene.">Art style only</button>
          </div>
        </div>
      )}
      {!places.length && <p className="hint">Add a <b>Place</b> in the library to keep a location the same across shots.</p>}

      {shot.baseImage && mode === 'edit' && (
        <div className="base">
          <Pic url={shot.baseImage} alt="The frame being edited" />
          <div className="grow">
            <b>Editing a frame</b>
            <input aria-label="What to change" placeholder="What to change, e.g. make it night" value={shot.editInstruction} readOnly={lk} onChange={(e) => set({ editInstruction: e.target.value })} />
            <button className="ghost small" disabled={lk} onClick={() => set({ baseImage: null })}>Stop editing</button>
          </div>
        </div>
      )}

      {two && (
        <div className="field">Quality
          <Seg label="Quality" value={shot.turbo ? 'draft' : 'final'} onChange={(v) => set({ turbo: v === 'draft' })} options={[['draft', 'Draft', 'Quick, for checking the shot'], ['final', 'Final', 'Slower, with more detail']]} />
        </div>
      )}
      {cloud && !!pipe?.resolutions?.length && <label>Resolution<select value={(shot.resolution || '2k').toLowerCase()} disabled={lk} onChange={(e) => set({ resolution: e.target.value })}>{pipe.resolutions.map((r) => <option key={r}>{r}</option>)}</select></label>}

      {!perCharacter && (
        <div className="refs">
          <span className="lbl">References{refs.length ? ` (${refs.length}${refBudget ? ` of ${refBudget}` : ''})` : ''}</span>
          <div className="reflist">
            {refs.map((r, i) => (
              <div key={r.key} className="ref" title={`Image ${i + 2}: ${r.name}`}>
                <Pic url={r.urls[0]} alt={r.name} />
                <small>{r.name}</small>
              </div>
            ))}
            {!refs.length && <small className="muted">{refBudget === 0 ? 'This model works from text only.' : 'None yet. Characters without images are described in words.'}</small>}
          </div>
          {!!dropped.length && <div className="warn">This model takes {maxImages} images. Described in words instead: {dropped.map((d) => d.name).join(', ')}.</div>}
        </div>
      )}

      <details className="prompt" open={edited}>
        <summary>
          Prompt <em>{edited ? 'edited' : 'written for you'}</em>
          <span className={`plen ${tooLong ? 'over' : ''}`} title={limit ? `${pipe?.short || 'This model'} accepts up to ${limit.toLocaleString()} characters` : 'Characters in the prompt'}>
            {promptLen.toLocaleString()}{limit ? ` / ${limit.toLocaleString()}` : ''}
          </span>
        </summary>
        {tooLong && <div className="warn">This prompt is {(promptLen - limit).toLocaleString()} characters too long for {pipe?.short || 'this model'}. Shorten the scene or the character directions, or choose another model.</div>}
        {mode === 'exact' && (
          <>
            <span className="lbl">First, the pose</span>
            <textarea rows={5} aria-label="Pose prompt" value={shot.promptOverride1 ?? preview?.prompt ?? ''} readOnly={lk} title={lockTip} onChange={(e) => set({ promptOverride1: e.target.value })} />
            {!perCharacter && <span className="lbl">Then, the characters</span>}
          </>
        )}
        {perCharacter
          ? <p className="hint">Each character then gets a prompt of their own, from their description, look, direction and pose.</p>
          : <textarea rows={9} aria-label="Prompt" value={shownPrompt} readOnly={lk} title={lockTip} onChange={(e) => set({ promptOverride: e.target.value })} />}
        {!lk && edited && <button className="ghost small" onClick={() => set({ promptOverride: null, promptOverride1: null })}>Use the written one</button>}
      </details>

      <details className="advanced">
        <summary>Advanced</summary>
        <fieldset disabled={lk}>
          <div className="row seed">
            <label className="grow">Seed<input placeholder="Random" inputMode="numeric" value={shot.seed} onChange={(e) => set({ seed: e.target.value.replace(/\D/g, '') })} /></label>
            <label className="check" title="Use the same seed every time, so only your changes make a difference"><input type="checkbox" checked={shot.lockSeed} onChange={(e) => set({ lockSeed: e.target.checked })} />Keep this seed</label>
          </div>
          {mode === 'guide' && (
            <label>What the model sees of the set
              <select value={shot.guideKind} onChange={(e) => set({ guideKind: e.target.value })}>{Object.entries(GUIDE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
          )}
          {shot.backend === 'comfy' && POSE_LOCKED.includes(shot.pipeline) && (
            <div className="grid2">
              <div>
                <span className="lbl">Hold on to</span>
                {[['pose', 'Pose'], ['depth', 'Depth']].map(([k, l]) => (
                  <label className="check" key={k}><input type="checkbox" checked={shot.controlKinds.includes(k)} onChange={(e) => set({ controlKinds: e.target.checked ? [...new Set([...shot.controlKinds, k])] : shot.controlKinds.filter((x) => x !== k) })} />{l}</label>
                ))}
              </div>
              <label>Strength {shot.strength.toFixed(2)}
                <input type="range" min={0.3} max={1.2} step={0.05} value={shot.strength} onChange={(e) => set({ strength: +e.target.value })} />
              </label>
            </div>
          )}
          {perCharacter && (
            <label title="Each character is redrawn from their reference images, and only the changed part is pasted back.">Model for the characters
              <select value={identityEngine?.id || ''} onChange={(e) => set({ identityEngine: e.target.value })}>
                {engines.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          )}
          {two && (
            <div className="grid3">
              <label className="num"><span>Final steps</span><NumBox min={8} max={60} value={shot.steps} disabled={shot.turbo} onChange={(e) => set({ steps: +e.target.value })} /></label>
              <label className="num"><span>Guidance</span><NumBox step={0.5} min={1} max={10} value={shot.guidance} onChange={(e) => set({ guidance: +e.target.value })} /></label>
              <label className="num" title="How large each reference is read. Smaller is much faster with many characters."><span>References</span>
                <select value={shot.refMP || 'auto'} onChange={(e) => set({ refMP: e.target.value })}>
                  <option value="auto">Automatic</option><option value="0.4">Small</option><option value="0.6">Medium</option><option value="1">Large</option>
                </select>
              </label>
            </div>
          )}
        </fieldset>
        {preview && (
          <>
            <span className="lbl">Pictures sent from the set</span>
            <div className="passgrid">
              {[['Guide', preview.guide], ['Pose', preview.pose], ['Depth', preview.depth], ['Mask', preview.mask]].map(([n, u]) => (
                <a key={n} href={u} download={`${shot.name}-${n.toLowerCase()}.png`} title={`Download ${n.toLowerCase()}`}>
                  <img src={u} alt={n} /><small>{n}</small>
                </a>
              ))}
            </div>
          </>
        )}
      </details>
      <div className="gobar">
        {why && !gone && connected && <p className="hint">{why}</p>}
        <button className="primary big" disabled={busy || !pipe?.ready} title={why} onClick={generate}>{busy ? 'Preparing…' : <>{atEnd ? 'Generate end frame' : 'Generate frame'}{priceText(quote) && <span className="price">{priceText(quote)}</span>}</>}</button>
      </div>
    </div>
  );
}
