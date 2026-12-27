// Settings, in panes. Everything applies as soon as it is entered; there is nothing to save.
import React, { useEffect, useRef, useState } from 'react';
import { Box, Cloud, Copy, Cpu, FolderOpen, HardDrive, Workflow } from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../api.js';
import { KEYED } from '../engines.js';
import { askConfirm } from './dialog.jsx';
import { Icon, Modal } from './kit.jsx';

/** The user's own key for a cloud engine: typed here once, kept by the server, never shown again. */
function KeyConnect({ engine: { id, name, keys, billing, hint, privacy }, onChange, focus }) {
  const [st, setSt] = useState(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const notify = useStore((x) => x.notify);
  const input = useRef();
  useEffect(() => { api.get(`/api/${id}/status`).then(setSt).catch((e) => setError(e.message)); }, []);
  useEffect(() => { if (focus && st && !st.connected) input.current?.focus(); }, [focus, st?.connected]);
  const add = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await api.post(`/api/${id}/connect`, { key });
      setSt(r); setKey(''); onChange();
      notify(r.saved ? `${name} connected` : `${name} connected until Setter Stage closes. This computer could not store the key safely.`);
    } catch (x) { setError(x.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await askConfirm(`Setter Stage deletes the key from this computer. The key itself stays active on your ${name} account until you delete it there.`, { title: `Remove the ${name} key?`, confirmLabel: 'Remove key' }))) return;
    await api.post(`/api/${id}/disconnect`); setSt({ connected: false }); onChange();
  };
  if (!st) return error ? <div className="warn">{error}</div> : <p className="hint">Checking…</p>;
  return (
    <div>
      {st.connected ? (
        <div className="row"><span className="pill ok">Connected</span><a href={billing} target="_blank" rel="noreferrer">Balance and billing</a><div className="grow" /><button className="ghost" onClick={remove}>Remove key…</button></div>
      ) : (
        <form onSubmit={add}>
          <label htmlFor="apikey">API key</label>
          <div className="row"><input id="apikey" ref={input} className="grow" type="password" autoComplete="off" spellCheck={false} value={key} aria-invalid={!!error} aria-describedby="keynote" onChange={(e) => { setKey(e.target.value); setError(''); }} /><button className="primary" disabled={busy || !key.trim()}>{busy ? 'Checking…' : 'Add key'}</button></div>
          {error && <div className="warn" role="alert">{error}</div>}
          <p className="hint">Create one at <a href={keys} target="_blank" rel="noreferrer">{keys.slice(8)}</a>. {hint} You need your own {name} account with credit on it.</p>
        </form>
      )}
      <p className="hint" id="keynote">You pay {name} directly and see the price before each frame or clip. The key is encrypted for your Windows account and stays on this computer. Frames, reference images and prompts you generate with are sent to {name}. {privacy}</p>
    </div>
  );
}

function MagnificConnect({ onChange }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [authUrl, setAuthUrl] = useState(null);
  const notify = useStore((x) => x.notify);
  const poll = useRef();
  const refresh = async () => { const v = await api.get('/api/magnific/status').catch((e) => ({ connected: false, error: e.message })); setSt(v); return v; };
  useEffect(() => { refresh(); return () => clearInterval(poll.current); }, []);
  const connect = async () => {
    setBusy(true);
    try {
      const r = await api.post('/api/magnific/connect');
      if (r.connected) { await refresh(); setBusy(false); onChange(); return; }
      setAuthUrl(r.authUrl);
      window.open(r.authUrl, '_blank'); // may be blocked (opened after an await): the link below covers that
      clearInterval(poll.current);
      const started = Date.now();
      poll.current = setInterval(async () => {
        const v = await refresh();
        if (v.connected || Date.now() - started > 5 * 60_000) {
          clearInterval(poll.current); setBusy(false);
          if (v.connected) { notify('Magnific connected'); onChange(); }
        }
      }, 2000);
    } catch (e) { notify(e.message, 'error'); setBusy(false); }
  };
  const disconnect = async () => { await api.post('/api/magnific/disconnect'); await refresh(); onChange(); };
  if (!st) return <p className="hint">Checking Magnific…</p>;
  return (
    <div>
      {st.connected ? (
        <div className="row"><span className="pill ok">Connected</span><span className="muted">{st.plan ? `${st.plan} plan` : ''}{st.credits != null ? ` · ${st.credits.toLocaleString()} credits` : ''}</span><div className="grow" /><button className="ghost" onClick={disconnect}>Disconnect</button></div>
      ) : (
        <div className="row"><button className="primary" disabled={busy} onClick={connect}>{busy ? 'Waiting for sign-in…' : 'Connect Magnific'}</button>{st.error && <span className="muted small">{st.error}</span>}</div>
      )}
      {!st.connected && busy && authUrl && (
        <p className="warn">No sign-in tab? <a href={authUrl} target="_blank" rel="noreferrer">Open the Magnific sign-in page</a>, sign in and approve. This dialog updates by itself.</p>
      )}
      <p className="hint">Signs in with your own Magnific account; no API key is needed. Generations use your credits, and the sign-in stays on this computer.</p>
    </div>
  );
}

function Comfy({ onChange }) {
  const [s, setS] = useState(null);
  const [form, setForm] = useState({ comfyUrl: '', comfyPath: '' });
  const [msg, setMsg] = useState('');
  const draft = useRef(null); // typed but not yet stored
  useEffect(() => { api.get('/api/settings').then((v) => { setS(v); setForm({ comfyUrl: v.comfyUrl, comfyPath: v.comfyPath || '' }); }).catch((e) => setMsg(e.message)); }, []);
  const store = async () => {
    const f = draft.current;
    if (!f) return;
    draft.current = null;
    try { setS(await api.put('/api/settings', f)); setMsg('Saved'); onChange(); } catch (e) { draft.current = f; setMsg(`Not saved: ${e.message}`); }
  };
  useEffect(() => () => { store(); }, []); // eslint-disable-line -- closing the window keeps what was typed
  const edit = (patch) => { const f = { ...form, ...patch }; setForm(f); draft.current = f; setMsg(''); };
  const field = (k, label, more) => <label>{label}<input value={form[k]} spellCheck={false} onChange={(e) => edit({ [k]: e.target.value })} onBlur={store} onKeyDown={(e) => { if (e.key === 'Enter') store(); }} {...more} /></label>;
  if (!s) return <p className="hint">{msg || 'Loading…'}</p>;
  return (
    <div>
      <p>ComfyUI is a free program that makes images and clips on your own graphics card. Setter Stage finds it by itself in the usual places.</p>
      <p className={s.comfyDetected ? 'pill ok' : 'pill'}>{s.comfyDetected ? `Found in ${s.comfyDetected}` : 'Not found on this computer'}</p>
      {field('comfyPath', 'ComfyUI folder', { placeholder: s.comfyDetected || 'e.g. D:\\ComfyUI' })}
      <details><summary>Advanced</summary>{field('comfyUrl', 'Address', { placeholder: 'http://127.0.0.1:8188' })}</details>
      <p className="hint" role="status">{msg}</p>
    </div>
  );
}

function Blender({ onChange }) {
  const [found, setFound] = useState(undefined);
  const [folder, setFolder] = useState('');
  const look = () => api.get('/api/blender/status').then((r) => setFound(r.found)).catch(() => setFound(null));
  useEffect(() => { api.get('/api/settings').then((s) => setFolder(s.blenderPath || '')).catch(() => {}); look(); }, []);
  const save = async () => { await api.put('/api/settings', { blenderPath: folder }).catch(() => {}); await look(); onChange(); };
  return (
    <div>
      <p>Blender is a free 3D program. Setter Stage can hand it a shot to render on this computer, or open the shot there so you can go on by hand.</p>
      <p className={found ? 'pill ok' : 'pill'}>{found === undefined ? 'Looking…' : found ? `Found: ${found}` : 'Not found on this computer'}</p>
      {found === null && <p className="hint">Install it from <a href="https://www.blender.org/download/" target="_blank" rel="noreferrer">blender.org</a>, then come back here.</p>}
      <label>Blender folder<input value={folder} spellCheck={false} placeholder="Leave empty to find it by itself" onChange={(e) => setFolder(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} /></label>
    </div>
  );
}

function Workflows({ onChange }) {
  const [wfs, setWfs] = useState([]);
  const notify = useStore((x) => x.notify);
  const file = useRef();
  useEffect(() => { api.get('/api/workflows').then(setWfs).catch(() => {}); }, []);
  const add = async (f) => {
    try {
      const { name } = await api.post('/api/workflows', { name: f.name, json: await f.text() });
      setWfs(await api.get('/api/workflows'));
      notify(`Added "${name}"`); onChange();
    } catch (e) { notify(e.message, 'error'); }
  };
  return (
    <div>
      <p>Bring your own ComfyUI workflow and use it like any other model.</p>
      <div className="row"><button onClick={() => file.current.click()}>Add a workflow…</button><span className="muted">{wfs.length ? wfs.join(', ') : 'None added yet'}</span></div>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { if (e.target.files[0]) add(e.target.files[0]); e.target.value = ''; }} />
      <details><summary>How to prepare one</summary>
        <p className="hint">In ComfyUI, rename the nodes Setter Stage should fill in:</p>
        <p className="hint"><code>sf_prompt</code> <code>sf_negative</code> <code>sf_seed</code> <code>sf_size</code>, and Load Image nodes <code>sf_guide</code> <code>sf_pose</code> <code>sf_depth</code> <code>sf_mask</code> <code>sf_blocking</code> <code>sf_base</code> <code>sf_ref1</code> to <code>sf_ref16</code>.</p>
        <p className="hint">A workflow with <code>sf_start</code> (and <code>sf_end</code> if you like) makes clips and appears on Motion.</p>
        <p className="hint">Then choose <b>Workflow, Export (API)</b> in ComfyUI and add that file here.</p>
      </details>
    </div>
  );
}

function Files() {
  const [dir, setDir] = useState('');
  const notify = useStore((x) => x.notify);
  useEffect(() => { api.get('/api/app').then((r) => setDir(r.dataDir)).catch(() => {}); }, []);
  return (
    <div>
      <p>Your projects, library, frames and clips are kept in one folder on this computer. Copy that folder to back everything up.</p>
      <pre className="code">{dir || '…'}</pre>
      <div className="row">
        <button onClick={() => api.post('/api/show-folder', {}).catch((e) => notify(e.message, 'error'))}><Icon as={FolderOpen} size={14} />Show in Explorer</button>
        <button className="ghost" onClick={() => navigator.clipboard?.writeText(dir).then(() => notify('Path copied'))}><Icon as={Copy} size={14} />Copy path</button>
      </div>
    </div>
  );
}

export default function Settings({ onClose, onChange, section, hasMagnific }) {
  const panes = [...KEYED.map((k) => [k.id, k.name, Cloud]), hasMagnific && ['magnific', 'Magnific', Cloud], ['comfy', 'This computer', Cpu], ['blender', 'Blender', Box], ['workflows', 'Workflows', Workflow], ['files', 'Files', HardDrive]].filter(Boolean);
  const [pane, setPane] = useState(panes.some(([id]) => id === section) ? section : 'fal');
  return (
    <Modal title="Settings" onClose={onClose} className="settings">
      <nav className="panes" aria-label="Settings">{panes.map(([id, label, icon]) => <button key={id} type="button" className={pane === id ? 'on' : ''} aria-current={pane === id ? 'page' : undefined} onClick={() => setPane(id)}><Icon as={icon} size={15} />{label}</button>)}</nav>
      <div className="pane">
        <h4>{panes.find(([id]) => id === pane)[1]}</h4>
        {KEYED.map((k) => pane === k.id && <KeyConnect key={k.id} engine={k} onChange={onChange} focus={section === k.id} />)}
        {pane === 'magnific' && <MagnificConnect onChange={onChange} />}
        {pane === 'comfy' && <Comfy onChange={onChange} />}
        {pane === 'blender' && <Blender onChange={onChange} />}
        {pane === 'workflows' && <Workflows onChange={onChange} />}
        {pane === 'files' && <Files />}
      </div>
    </Modal>
  );
}
