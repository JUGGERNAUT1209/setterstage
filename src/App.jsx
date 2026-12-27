import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Activity, Box, Check, CircleAlert, Clapperboard, Copy, Eye, EyeOff, FolderOpen, Grid3x3, Image as ImageIcon, LoaderCircle, Maximize2, Move, PanelBottom, PanelLeft, PanelRight, Pencil, Plus, Power, Redo2, RotateCw, Scissors, Settings as Gear, Shapes, Sparkles, Star, Tag, Trash2, Undo2, Users, X, Shirt, Palette, Film } from 'lucide-react';
import { useStore, useShot, getLook, cutItems, loadPanels } from './store.js';
import { swapMedia } from './cutModel.js';
import { api } from './api.js';
import { Approvals } from './ui/Approvals.jsx';
import { KEYED, anyReady } from './engines.js';
import Viewport, { PROP_SHAPES } from './scene/Viewport.jsx';
import { SETS, shapeLabel } from './look.js';
import LibraryPanel from './ui/LibraryPanel.jsx';
import Inspector from './ui/Inspector.jsx';
import GeneratePanel, { usePipelines } from './ui/GeneratePanel.jsx';
import FramesPage, { BookmarksView } from './ui/Results.jsx';
import MotionPage, { MotionPanel, refreshVideoModels } from './ui/Motion.jsx';
import { CutPage, CutPanel } from './ui/Cut.jsx';
import Takes from './ui/Takes.jsx';
import Filmstrip from './ui/Filmstrip.jsx';
import CharacterPass from './ui/CharacterPass.jsx';
import { resumeJobs, useJobs, cancelJob } from './jobs.js';
import { startBridge } from './bridge.js';
import { DialogHost, askConfirm, askText } from './ui/dialog.jsx';
import { Icon, IconButton, Menu, Modal, Seg, keyTaken } from './ui/kit.jsx';
import Settings from './ui/Settings.jsx';
import { EmptyStage, LockedBar } from './ui/StageHelp.jsx';
import { FilmWindow, StartersWindow, StylesWindow } from './ui/Film.jsx';
import { styleName } from './filmstyles.js';
import { useFilm } from './makeFilm.js';
import { openSample } from './sample.js';

/** A crash in one part of the UI should say what happened and offer a way back, not blank the app. */
class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="boot">
        <div>
          <h3>Something went wrong in this view</h3>
          <p className="muted">{String(this.state.error.message || this.state.error)}</p>
          <p className="muted small">Your project is saved automatically, so nothing is lost.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="primary" onClick={() => this.setState({ error: null })}>Try again</button>
            <button onClick={() => location.reload()}>Reload the app</button>
          </div>
        </div>
      </div>
    );
  }
}

function ClaudeHelp({ onClose }) {
  const [info, setInfo] = useState(null);
  const [copied, setCopied] = useState('');
  useEffect(() => { api.get('/api/bridge/info').then(setInfo).catch(() => {}); }, []);
  const copy = (what, text) => navigator.clipboard?.writeText(text).then(() => setCopied(what));
  const film = 'Make a watercolour film in Setter Stage about a postman who is afraid of a very small dog.';
  const example = 'In Setter Stage, set up a new shot: two friends sit together at the front desk, one turned back to look at a third who sits alone behind them, half asleep. Low angle, 35mm.';
  const CopyButton = ({ what, text, label }) => <button disabled={!text} onClick={() => copy(what, text)}><Icon as={copied === what ? Check : Copy} size={14} />{copied === what ? 'Copied' : label}</button>;
  return (
    <Modal title="Work with an agent" onClose={onClose}>
      <p>Setter Stage works fully by hand. If you like, an AI agent such as Claude, or any app that supports MCP, can work on the same project: block shots, set the light and movement, ask for frames and clips, and edit the cut. Everything it does can be undone, and it cannot spend money without your yes here.</p>
      <h4>1. Connect once</h4>
      <p className="hint">Paste this into your agent’s MCP settings and restart it. In the Claude desktop app that is Settings, Developer, Edit Config.</p>
      <div className="row"><CopyButton what="setup" text={info?.desktopConfig} label="Copy setup" /></div>
      <details><summary>Show what is copied</summary>{info && <pre className="code">{info.desktopConfig}</pre>}<p className="hint">If the file already lists other connectors, add only the <code>setterstage</code> part to them.</p></details>
      <h4>2. Ask for a film</h4>
      <p className="quote">{film}</p>
      <div className="row"><CopyButton what="film" text={film} label="Copy example" /></div>
      <p className="hint">It opens a project of its own, writes the shots, checks them and saves one MP4. Nothing is paid for.</p>
      <h4>Or for a single shot</h4>
      <p className="quote">{example}</p>
      <div className="row"><CopyButton what="example" text={example} label="Copy example" /></div>
      <p className="hint">It uses the names in your library, so add your characters and places first, and keep this window open while it works.</p>
    </Modal>
  );
}

const SAVE = { saving: 'Saving', error: 'Not saved, retrying', conflict: 'Open in another window. Reload to continue', saved: 'Saved' };
function ProjectMenu() {
  const project = useStore((s) => s.project);
  const projects = useStore((s) => s.projects);
  const saveState = useStore((s) => s.saveState);
  const { openProject, createProject, renameProject, duplicateProject, trashProject, restoreProject, notify } = useStore.getState();
  const [trash, setTrash] = useState([]);
  const [canQuit, setCanQuit] = useState(false);
  const jobs = useJobs();
  useEffect(() => { api.get('/api/trash').then(setTrash).catch(() => {}); }, [projects]);
  useEffect(() => { api.get('/api/app').then((r) => setCanQuit(r.canQuit)).catch(() => {}); }, []);
  useEffect(() => { document.title = `${project.name} - Setter Stage`; }, [project.name]);
  const go = async (f) => { try { await f(); } catch (e) { notify(e.message, 'error'); } };
  const quit = async () => {
    const n = jobs.filter((j) => j.status === 'running').length;
    if (n && !(await askConfirm('Renders on this computer stop. Cloud renders are picked up again next time.', { title: `${n} render${n === 1 ? ' is' : 's are'} still running. Quit anyway?`, confirmLabel: 'Quit' }))) return;
    await useStore.getState().flushSave(); await useStore.getState().flushLibrary();
    await api.post('/api/quit');
    document.body.innerHTML = '<div class="boot"><div><h3>Setter Stage has quit</h3><p>You can close this window.</p></div></div>';
    window.close();
  };
  return (
    <div className="project">
      <Menu className="pname" chevron title="Project" items={[
        { label: 'New project', icon: Plus, run: async () => { const n = await askText('New project', '', { confirmLabel: 'Create', placeholder: 'Project name' }); if (n) go(() => createProject(n)); } },
        { label: 'Rename', icon: Pencil, run: async () => { const n = await askText('Rename project', project.name, { confirmLabel: 'Rename' }); if (n) renameProject(n); } },
        { label: 'Duplicate', icon: Copy, run: () => go(duplicateProject) },
        { label: 'Show renders in Explorer', icon: FolderOpen, run: () => go(() => api.post('/api/show-folder', { project: project.id })) },
        { label: 'Starter films', icon: Clapperboard, run: () => useStore.getState().setUi({ win: 'starters' }) },
        { label: 'Open the three-shot lesson', icon: Clapperboard, run: () => go(openSample) },
        '-',
        { label: 'Move to trash', icon: Trash2, danger: true, run: () => go(trashProject) },
        projects.length > 1 && { heading: 'Open' },
        ...projects.filter((p) => p.id !== project.id).map((p) => ({ label: p.name, icon: FolderOpen, run: () => go(() => openProject(p.id)) })),
        trash.length && { heading: 'Put back from trash' },
        ...trash.map((p) => ({ label: p.name, icon: Undo2, run: () => go(() => restoreProject(p.id)) })),
        canQuit && '-',
        canQuit && { label: 'Quit Setter Stage', icon: Power, run: () => go(quit) },
      ]}><span>{project.name}</span></Menu>
      <span className={`save ${saveState}`} role="status" title={SAVE[saveState]}>{saveState === 'saved' ? <Icon as={Check} size={12} /> : saveState === 'saving' ? <Icon as={LoaderCircle} size={12} /> : <Icon as={CircleAlert} size={12} />}<span className={saveState === 'saved' || saveState === 'saving' ? 'sr' : ''}>{SAVE[saveState]}</span></span>
    </div>
  );
}

/** The whole film in one press. While it is being made the button says how far it has got. */
function FilmButton() {
  const film = useFilm(), busy = film?.step === 'record' || film?.step === 'export';
  return <button type="button" className="strong makefilm" title="Record every shot from the stage and save one MP4" onClick={() => useStore.getState().setUi({ win: 'film' })}><Icon as={Film} size={14} /><span>{busy ? (film.step === 'record' ? `Recording ${film.n} of ${film.of}` : 'Joining') : film?.step === 'done' ? 'Film ready' : 'Make the film'}</span></button>;
}

function History() {
  const undoes = useStore((s) => s.past[s.past.length - 1]?.label);
  const redoes = useStore((s) => s.future[0]?.label);
  const { undo, redo } = useStore.getState();
  return (
    <>
      <IconButton icon={Undo2} label={undoes ? `Undo ${undoes.toLowerCase()}` : 'Undo'} shortcut="Ctrl+Z" disabled={!undoes} onClick={undo} />
      <IconButton icon={Redo2} label={redoes ? `Redo ${redoes.toLowerCase()}` : 'Redo'} shortcut="Ctrl+Shift+Z" disabled={!redoes} onClick={redo} />
    </>
  );
}

/** What is available to generate with, and starting or stopping the local one. */
function Engines({ pipelines, onSettings }) {
  const comfy = pipelines.data?.comfy;
  const mag = pipelines.data?.magnificStatus; // null in a copy without Magnific
  const notify = useStore((s) => s.notify);
  const { starting, start } = pipelines;
  const act = async (path, msg) => { try { await api.post(path); notify(msg); pipelines.reload(); } catch (e) { notify(e.message, 'error'); } };
  return (
    <Menu className="engines ghost" chevron align="right" title="Engines" items={[
      { heading: comfy?.ok ? `ComfyUI ${comfy.version || ''} is running` : starting ? 'ComfyUI is starting' : 'ComfyUI is not running' },
      !comfy?.ok && (comfy?.canStart ? { label: 'Start ComfyUI', disabled: starting, run: start } : { label: 'Set the ComfyUI folder', run: () => onSettings('comfy') }),
      comfy?.ok && { label: 'Free graphics memory', run: () => act('/api/comfy/free', 'Asked ComfyUI to unload its models') },
      comfy?.ok && comfy.managed && { label: 'Stop ComfyUI', run: () => act('/api/comfy/stop', 'ComfyUI stopped') },
      ...KEYED.flatMap((k) => { const on = pipelines.data?.[`${k.id}Status`]?.connected; return [{ heading: `${k.name} is ${on ? '' : 'not '}connected` }, { label: on ? 'Manage key' : `Add ${k.name} key`, run: () => onSettings(k.id) }]; }),
      mag && { heading: mag?.connected ? `Magnific${mag.credits != null ? `: ${mag.credits.toLocaleString()} credits` : ' connected'}` : 'Magnific is not connected' },
      mag && { label: mag?.connected ? 'Manage connection' : 'Connect Magnific', run: () => onSettings('magnific') },
      '-',
      { label: 'Check again', icon: RotateCw, run: () => { pipelines.reload(); refreshVideoModels(); } },
    ]}>
      <i className={`led ${!pipelines.data ? 'wait' : anyReady(pipelines.data) ? 'ok' : 'off'}`} />{starting ? 'Starting' : mag?.connected && mag.credits != null ? `${mag.credits.toLocaleString()} cr` : 'Engines'}
    </Menu>
  );
}

function JobsMenu() {
  const jobs = useJobs();
  const [open, setOpen] = useState(false);
  const running = jobs.filter((j) => j.status === 'running');
  const bad = jobs.some((j) => j.status === 'error');
  const ref = useRef();
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button').focus(); } };
    document.addEventListener('pointerdown', away, true); window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="jobsmenu" ref={ref}>
      <button type="button" className={`ghost ${running.length ? 'busy' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)} title="Renders in progress"><Icon as={running.length ? LoaderCircle : bad ? CircleAlert : Activity} size={14} />{running.length ? `${running.length} rendering` : 'Renders'}</button>
      {open && (
        <div className="menu jobs">
          {!jobs.length && <p className="empty">Nothing is rendering.</p>}
          {jobs.map((j) => (
            <div key={j.id} className={`job ${j.status}`}><b>{j.shotName}</b><span>{j.pipeline}</span><small>{j.status === 'error' ? j.error : j.progress}</small>
              {j.status === 'running' && <button className="ghost small" onClick={() => cancelJob(j)} title={j.media === 'clip' ? 'A cloud service may still charge for a clip it has already started' : undefined}>Cancel</button>}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function StageBar() {
  const view = useStore((s) => s.view);
  const gizmo = useStore((s) => s.gizmoMode);
  const labels = useStore((s) => s.showLabels);
  const guides = useStore((s) => s.guides);
  const look = useStore((s) => s.look);
  const locked = useShot().locked;
  const filmStyle = useStore((s) => s.project.filmStyle);
  const { setView, setGizmo, addPropInstance, setUi } = useStore.getState();
  return (
    <div className="toolbar" role="toolbar" aria-label="Stage tools">
      <Seg label="View" value={view} onChange={setView} options={[['shot', 'Camera', 'Look through the shot camera (C)'], ['free', 'Free', 'Walk around the set (F)']]} />
      <span className="sep" />
      <IconButton icon={Move} label="Move" disabled={locked} shortcut="W" on={gizmo === 'translate'} onClick={() => setGizmo('translate')} />
      <IconButton icon={RotateCw} label="Rotate" disabled={locked} shortcut="E" on={gizmo === 'rotate'} onClick={() => setGizmo('rotate')} />
      <IconButton icon={Maximize2} label="Scale" disabled={locked} shortcut="R" on={gizmo === 'scale'} onClick={() => setGizmo('scale')} />
      <span className="sep" />
      <Menu className="ib" label="Add a set piece" disabled={locked} items={[{ heading: 'Plain blocks' }, ...PROP_SHAPES.filter((x) => x !== 'card' && !SETS[x]).map((x) => ({ label: shapeLabel(x), run: () => addPropInstance(null, x) })), { heading: 'Set pieces' }, ...Object.keys(SETS).map((x) => ({ label: shapeLabel(x), run: () => addPropInstance(null, x) }))]}><Icon as={Shapes} /></Menu>
      <CastBar />
      <span className="sep" />
      <IconButton icon={Shirt} label={look ? 'Dressed, as in recordings' : 'Plain figures, as AI models see them'} on={look} onClick={() => { try { localStorage.setItem('sf.look', look ? 'plain' : 'dressed'); } catch { /* private window */ } setUi({ look: !look }); }} />
      <IconButton icon={Palette} label={`Film style: ${styleName(filmStyle)}`} on={!!filmStyle} onClick={() => setUi({ win: 'styles' })} />
      <IconButton icon={Tag} label="Names above figures" on={labels} onClick={() => setUi({ showLabels: !labels })} />
      <IconButton icon={Grid3x3} label="Composition guides" shortcut="G" on={guides} onClick={() => setUi({ guides: !guides })} />
    </div>
  );
}

/** Everyone in the shot. The eye parks a character without losing its pose. */
function CastBar() {
  const shot = useShot();
  const library = useStore((s) => s.library);
  const sel = useStore((s) => s.selection);
  const { select, setActorHidden, soloActor, showAllActors } = useStore.getState();
  // when the names no longer fit, they become one menu
  const wrap = useRef(), need = useRef(0);
  const [tight, setTight] = useState(false);
  const names = shot.actors.map((a) => library.characters.find((x) => x.id === a.characterId)?.name).join();
  useLayoutEffect(() => { need.current = 0; setTight(false); }, [names]);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const fit = () => { if (!tight) need.current = el.firstChild.scrollWidth; setTight(need.current > el.clientWidth + 1); };
    const ro = new ResizeObserver(fit);
    ro.observe(el); fit();
    return () => ro.disconnect();
  }, [names, tight]);
  if (!shot.actors.length) return <div className="castwrap" ref={wrap}><i /></div>;
  const hidden = shot.actors.filter((a) => a.hidden).length;
  const nameOf = (a) => library.characters.find((x) => x.id === a.characterId)?.name || 'Missing';
  if (tight) {
    return (
      <div className="castwrap" ref={wrap}>
        <Menu className="ghost" chevron align="right" title="Characters in this shot" items={[
          ...shot.actors.map((a) => ({ label: nameOf(a), icon: a.hidden ? EyeOff : Eye, on: sel?.kind === 'actor' && sel.id === a.id, run: () => select({ kind: 'actor', id: a.id }) })),
          hidden > 0 && '-', hidden > 0 && { label: 'Show everyone', run: showAllActors },
        ]}><Icon as={Users} size={14} />Cast {shot.actors.length}</Menu>
      </div>
    );
  }
  return (
    <div className="castwrap" ref={wrap}><div className="castbar">
      {shot.actors.map((a) => {
        const c = library.characters.find((x) => x.id === a.characterId);
        const name = c?.name || 'Missing';
        const look = c?.looks?.length > 1 ? getLook(c, a.lookId)?.name : null;
        return (
          <span key={a.id} className={`castchip ${a.hidden ? 'off' : ''} ${sel?.kind === 'actor' && sel.id === a.id ? 'on' : ''}`}>
            <button type="button" className="who" onClick={() => select({ kind: 'actor', id: a.id })} title={look ? `${name}, ${look}` : name}><i style={{ background: c?.color || '#999' }} />{name}</button>
            <button type="button" className="eye" disabled={shot.locked} aria-label={`${a.hidden ? 'Show' : 'Hide'} ${name}`} title={`${a.hidden ? 'Show' : 'Hide'} (H). Alt+click shows only this one`} onClick={(e) => (e.altKey ? soloActor(a.id) : setActorHidden(a.id, !a.hidden))}><Icon as={a.hidden ? EyeOff : Eye} size={13} /></button>
          </span>
        );
      })}
      {hidden > 0 && <button type="button" className="ghost small" onClick={showAllActors} title="Show everyone (Shift+H)">Show all</button>}
    </div></div>
  );
}

const WIDTH = { left: [200, 264, 420], right: [280, 328, 480] }; // least, usual, most
function loadWidths() { const usual = window.innerWidth <= 1360 ? { left: 232, right: 304 } : { left: 264, right: 328 }; try { return { ...usual, ...JSON.parse(localStorage.getItem('sf.widths') || '{}') }; } catch { return usual; } }
/** The edge of a side panel: drag it, use the arrow keys, or double-click for the usual width. */
function Splitter({ side, widths, set }) {
  const [min, usual, max] = WIDTH[side];
  const to = (w) => set((x) => { const n = { ...x, [side]: Math.round(Math.max(min, Math.min(max, w))) }; try { localStorage.setItem('sf.widths', JSON.stringify(n)); } catch {} return n; });
  const sign = side === 'left' ? 1 : -1;
  const down = (e) => {
    const el = e.currentTarget, x0 = e.clientX, w0 = widths[side];
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => to(w0 + sign * (ev.clientX - x0));
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
  };
  return <div className={`splitter ${side}`} role="separator" tabIndex={0} aria-orientation="vertical" aria-label={`Width of the ${side} panel`} aria-valuenow={widths[side]} aria-valuemin={min} aria-valuemax={max}
    onPointerDown={down} onDoubleClick={() => to(usual)} onKeyDown={(e) => { const d = { ArrowLeft: -16, ArrowRight: 16 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); to(widths[side] + sign * d); } }} />;
}

function Toast() {
  const toast = useStore((s) => s.toast);
  const close = () => useStore.getState().setUi({ toast: null });
  return (
    <div className="toast-host toast" role={toast?.kind === 'error' ? 'alert' : 'status'}>
      {toast && <div className={`toast-card ${toast.kind}`} key={toast.at}><span>{toast.msg}</span>
        {toast.action && <button className="small" onClick={() => { const a = toast.action; close(); a.run(); }}>{toast.action.label}</button>}
        <IconButton icon={X} size={13} label="Dismiss" onClick={close} /></div>}
    </div>
  );
}

const PAGES = [['stage', 'Stage', Box], ['frames', 'Frames', ImageIcon], ['motion', 'Motion', Clapperboard], ['cut', 'Cut', Scissors]];

function Shell() {
  const page = useStore((s) => s.page);
  const [tab, setTab] = useState('inspect');
  const [open, setOpen] = useState(null); // claude | selects
  const win = useStore((s) => s.win), closeWin = () => useStore.getState().setUi({ win: null }); // starters | styles | film
  const settings = useStore((s) => s.settings); // null, or the section to start on
  const setSettings = (v) => useStore.getState().setUi({ settings: v });
  const pipelines = usePipelines();
  const [widths, setWidths] = useState(loadWidths);
  const sel = useStore((s) => s.selection);
  const panels = useStore((s) => s.panels);
  const { togglePanel, setPage } = useStore.getState();
  const shot = useShot();
  const project = useStore((s) => s.project);

  useEffect(() => { if (sel) setTab('inspect'); }, [sel?.id, sel?.kind]);

  // a narrow window gives the picture the room: the left panel closes by itself and comes back
  useEffect(() => {
    const q = window.matchMedia('(max-width: 1100px)');
    const fit = () => useStore.getState().setUi({ panels: { ...useStore.getState().panels, left: q.matches ? false : loadPanels().left } });
    if (q.matches) fit();
    q.addEventListener('change', fit);
    return () => q.removeEventListener('change', fit);
  }, []);

  // never lose the last edits: finish saving when the window is hidden, and warn if it closes mid-save
  useEffect(() => {
    const save = () => { const st = useStore.getState(); if (st.hasUnsaved() && st.saveState !== 'conflict') { st.flushSave(); st.flushLibrary(); } };
    const hide = () => { if (document.visibilityState === 'hidden') save(); };
    const leave = (e) => { const st = useStore.getState(); if (st.hasUnsaved() && st.saveState !== 'conflict' && !st.libConflict) { save(); e.preventDefault(); e.returnValue = ''; } };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', leave);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('beforeunload', leave); };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const st = useStore.getState();
      if (st.charPassOpen || keyTaken(e)) return; // windows on top have their own keys
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
      if (mod && key === 'y') { e.preventDefault(); st.redo(); return; }
      if (mod && key === 'd' && st.page === 'stage') { e.preventDefault(); st.duplicateSelected(); return; }
      if (mod || e.altKey) return;
      if (/^[1-4]$/.test(key)) { st.setPage(PAGES[key - 1][0]); return; }
      if (key === 'p') st.togglePanel('sides');
      if (st.page !== 'stage') return;
      if (key === 'w') st.setGizmo('translate');
      if (key === 'e') st.setGizmo('rotate');
      if (key === 'r') st.setGizmo('scale');
      if (key === 'g') st.setUi({ guides: !st.guides });
      if (key === 'h') {
        if (e.shiftKey) st.showAllActors();
        else if (st.selection?.kind === 'actor') { const a = st.shot().actors.find((x) => x.id === st.selection.id); if (a) st.setActorHidden(a.id, !a.hidden); }
      }
      if (key === 'c') st.setView('shot');
      if (key === 'f') st.setView('free');
      if (e.key === 'Escape') st.select(st.selection?.joint ? { kind: 'actor', id: st.selection.id } : null);
      if (e.key === 'Delete' || e.key === 'Backspace') st.removeSelected();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`app page-${page} ${panels.left ? '' : 'left-closed'} ${panels.right ? '' : 'right-closed'}`} style={{ '--lw': `${widths.left}px`, '--rw': `${widths.right}px` }}>
      <header>
        <div className="brand" aria-label="Setter Stage"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M2 6V2h4M14 2h4v4M18 14v4h-4M6 18H2v-4" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="10" cy="10" r="2.6" fill="var(--accent)" /></svg>Setter Stage</div>
        <ProjectMenu />
        <nav className="pages" aria-label="Workspaces">
          {PAGES.map(([id, label, icon], i) => <button key={id} type="button" className={page === id ? 'on' : ''} aria-current={page === id ? 'page' : undefined} title={`${label} (${i + 1})`} onClick={() => setPage(id)}><Icon as={icon} size={15} />{label}</button>)}
        </nav>
        <div className="hright">
          <History />
          <span className="sep" />
          <FilmButton />
          <JobsMenu />
          <Engines pipelines={pipelines} onSettings={setSettings} />
          <span className="sep" />
          <IconButton icon={Star} label="Selects: every starred take" onClick={() => setOpen('selects')} />
          <IconButton icon={Sparkles} label="Work with an agent" onClick={() => setOpen('claude')} />
          <IconButton icon={Gear} label="Settings" onClick={() => setSettings('all')} />
          <span className="sep" />
          <IconButton icon={PanelLeft} label="Left panel" on={panels.left} onClick={() => togglePanel('left')} />
          {page !== 'cut' && <IconButton icon={PanelBottom} label="Shot list" on={panels.shots} onClick={() => togglePanel('shots')} />}
          <IconButton icon={PanelRight} label="Right panel" on={panels.right} onClick={() => togglePanel('right')} />
        </div>
      </header>
      {panels.left && <Splitter side="left" widths={widths} set={setWidths} />}
      {panels.right && <Splitter side="right" widths={widths} set={setWidths} />}
      {panels.left && <ErrorBoundary key={`l${page}`}>
        {page === 'stage' ? <LibraryPanel /> : page === 'frames' ? <Takes kind="still" /> : page === 'motion' ? <Takes kind="clip" />
          : <Takes kind="all" activeUrl={cutItems(project).find((i) => i.shot.id === shot.id)?.media?.url || ''} onPick={(o) => useStore.getState().updateShot((s) => { s.cut = swapMedia(s.cut, o.url); return s; })} />}
      </ErrorBoundary>}
      <main>
        {/* the set stays mounted on every page: generating a frame renders it */}
        <div className="stage" aria-hidden={page !== 'stage'} inert={page === 'stage' ? undefined : ''}>
          <StageBar />
          <ErrorBoundary><div className="viewbox"><Viewport /><EmptyStage pipelines={pipelines} /></div></ErrorBoundary>
        </div>
        {page !== 'stage' && <div className="pagebox"><ErrorBoundary key={page}>{page === 'frames' ? <FramesPage /> : page === 'motion' ? <MotionPage /> : <CutPage />}</ErrorBoundary></div>}
      </main>
      {panels.shots && page !== 'cut' && <Filmstrip />}
      {panels.right && (
        <aside className="panel right">
          {page === 'stage' ? (
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === 'inspect'} className={tab === 'inspect' ? 'on' : ''} onClick={() => setTab('inspect')}>{sel ? (sel.kind === 'prop' ? 'Prop' : 'Character') : 'Camera'}</button>
              <button role="tab" aria-selected={tab === 'generate'} className={tab === 'generate' ? 'on' : ''} onClick={() => setTab('generate')}>Generate</button>
            </div>
          ) : <div className="phead"><h2>{page === 'frames' ? 'Generate frame' : page === 'motion' ? 'Generate clip' : 'Cut'}</h2></div>}
          <div className="scroll">
            <ErrorBoundary key={page + tab}>
              {page === 'stage' && <LockedBar />}
              {page === 'stage' && tab === 'inspect' && <Inspector />}
              {(page === 'frames' || (page === 'stage' && tab === 'generate')) && <GeneratePanel pipelines={pipelines} />}
              {page === 'motion' && <MotionPanel />}
              {page === 'cut' && <CutPanel />}
            </ErrorBoundary>
          </div>
        </aside>
      )}
      <ErrorBoundary><CharacterPass /></ErrorBoundary>
      {settings && <Settings section={settings} hasMagnific={!!pipelines.data?.magnificStatus} onClose={() => setSettings(null)} onChange={() => { pipelines.reload(); refreshVideoModels(); }} />}
      {open === 'claude' && <ClaudeHelp onClose={() => setOpen(null)} />}
      {win === 'styles' && <StylesWindow onClose={closeWin} />}
      {win === 'film' && <FilmWindow onClose={closeWin} onStyle={() => useStore.getState().setUi({ win: 'styles' })} />}
      {win === 'starters' && <StartersWindow onClose={closeWin} />}
      {open === 'selects' && <BookmarksView onClose={() => setOpen(null)} />}
      <Approvals />
      <DialogHost />
      <Toast />
    </div>
  );
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const [err, setErr] = useState(null);
  useEffect(() => {
    useStore.getState().init().then(() => { resumeJobs(); startBridge(); }).catch((e) => setErr(e.message));
  }, []);
  if (err) return <div className="boot"><div>Could not reach the Setter Stage server: {err}<br />Start it with <code>SetterStage.bat</code> in the Setter Stage folder.</div></div>;
  if (!ready) return <div className="boot">Loading Setter Stage…</div>;
  return <ErrorBoundary><Shell /></ErrorBoundary>;
}
