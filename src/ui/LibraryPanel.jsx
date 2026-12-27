import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Plus, Star, X } from 'lucide-react';
import { Icon, Pic, NumBox } from './kit.jsx';
import { useStore, TAG_COLORS, useShot, uid, charThumb, charImageCount } from '../store.js';
import { uploadImageFile } from '../api.js';
import { PROP_SHAPES } from '../scene/Viewport.jsx';
import { shapeLabel, SETS } from '../look.js';
import { CostumeEditor } from './Direct.jsx';
import { askConfirm } from './dialog.jsx';

function ImageDrop({ images, onChange, hint }) {
  const input = useRef();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const notify = useStore((s) => s.notify);
  const add = async (files) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    setBusy(true);
    try {
      const urls = [];
      for (const f of list) urls.push(await uploadImageFile(f));
      onChange([...images, ...urls]);
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div
      className={`drop ${over ? 'over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
      onPaste={(e) => { if (e.clipboardData?.files?.length) add(e.clipboardData.files); }}
    >
      <div className="thumbs">
        {images.map((u, i) => (
          <div className="thumb" key={u + i}>
            <Pic url={u} alt={`Reference ${i + 1}`} />
            <button className="x" aria-label="Remove image" title="Remove image" onClick={() => onChange(images.filter((_, j) => j !== i))}><Icon as={X} size={12} /></button>
            {i === 0 && <span className="badge">main</span>}
            {i > 0 && <button className="mk" aria-label="Make this the main image" title="Make this the main image" onClick={() => onChange([u, ...images.filter((_, j) => j !== i)])}><Icon as={Star} size={12} /></button>}
          </div>
        ))}
        <button className="thumb add" onClick={() => input.current.click()} disabled={busy} aria-label="Add images" title="Add images">{busy ? '…' : <Icon as={Plus} />}</button>
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <p className="hint">{hint}</p>
    </div>
  );
}

function ColorPick({ value, onChange }) {
  return (
    <div className="swatches">
      {TAG_COLORS.map((c) => (
        <button key={c.hex} title={c.name} aria-label={c.name} aria-pressed={c.hex === value} className={`sw ${c.hex === value ? 'on' : ''}`} style={{ background: c.hex }} onClick={() => onChange(c.hex)} />
      ))}
    </div>
  );
}

/** What an edit is called in Undo, and which edits run together as one step (typing, not pictures). */
const step = (id, patch, thing) => {
  const k = Object.keys(patch)[0];
  return { key: k === 'images' || k === 'looks' ? null : `lib:${id}:${k}`, label: k === 'images' ? `${thing} images` : k === 'looks' ? 'Looks' : `Edit ${thing.toLowerCase()}` };
};
/** A new entry starts with its name selected, ready to be typed over. */
const useFresh = (fresh) => { const ref = useRef(); useEffect(() => { if (fresh) { ref.current?.focus(); ref.current?.select(); } }, []); return ref; }; // eslint-disable-line

function CharacterEditor({ c, onClose, fresh }) {
  const setLibrary = useStore((s) => s.setLibrary);
  const name = useFresh(fresh);
  const [lookId, setLookId] = useState(c.looks[0]?.id);
  const look = c.looks.find((l) => l.id === lookId) || c.looks[0];
  const upd = (patch) => setLibrary((l) => { Object.assign(l.characters.find((x) => x.id === c.id), patch); return l; }, step(c.id, patch, 'Character'));
  const updLook = (patch) => setLibrary((l) => { Object.assign(l.characters.find((x) => x.id === c.id).looks.find((x) => x.id === look.id), patch); return l; }, step(look.id, patch, 'Look'));
  const addLook = () => {
    const nl = { id: uid(), name: `Look ${c.looks.length + 1}`, images: [], description: '' };
    upd({ looks: [...c.looks, nl] });
    setLookId(nl.id);
  };
  const removeLook = async () => {
    if (c.looks.length <= 1 || !(await askConfirm('Its reference images stay on disk.', { title: `Delete the look "${look.name}"?`, confirmLabel: 'Delete look' }))) return;
    upd({ looks: c.looks.filter((l) => l.id !== look.id) });
    setLookId(c.looks.find((l) => l.id !== look.id).id);
  };
  const remove = async () => {
    if (!(await askConfirm('It is removed from the library in every project. Shots that use it will show a grey mannequin.', { title: `Delete "${c.name}" from the library?`, confirmLabel: 'Delete character' }))) return;
    setLibrary((l) => { l.characters = l.characters.filter((x) => x.id !== c.id); return l; }, { label: 'Delete character' });
    onClose();
  };
  return (
    <div className="editor">
      <label>Name<input ref={name} value={c.name} onChange={(e) => upd({ name: e.target.value })} /></label>
      <label>Tag colour <span className="muted">(their mannequin, and how prompts point at them)</span></label>
      <ColorPick value={c.color} onChange={(color) => upd({ color })} />
      <label>Who they are <span className="muted">(same in every look)</span>
        <textarea rows={2} placeholder="e.g. woman in her 30s, short black hair, round glasses, calm" value={c.description} onChange={(e) => upd({ description: e.target.value })} />
      </label>

      <h4>Looks <span className="muted">(outfits or versions)</span></h4>
      <div className="looktabs">
        {c.looks.map((l) => (
          <button key={l.id} className={l.id === look.id ? 'on' : ''} onClick={() => setLookId(l.id)}>
            {l.images?.[0] ? <Pic url={l.images[0]} /> : null}{l.name}
          </button>
        ))}
        <button className="ghost" onClick={addLook} title="Add another outfit / version"><Icon as={Plus} size={13} />Look</button>
      </div>
      <div className="lookbox">
        <div className="row tight">
          <input className="grow" value={look.name} onChange={(e) => updLook({ name: e.target.value })} aria-label="Look name" placeholder="Look name, e.g. Winter coat" />
          {c.looks.length > 1 && <button className="danger ghost small" onClick={removeLook}>Delete look</button>}
        </div>
        <label>What they wear in this look
          <textarea rows={2} placeholder="e.g. navy raincoat over a grey jumper, dark jeans, brown boots" value={look.description} onChange={(e) => updLook({ description: e.target.value })} />
        </label>
        <ImageDrop images={look.images} onChange={(images) => updLook({ images })} hint="Drop, paste or pick images of this look. Front, side, back and a face close-up work best; they are merged into one reference sheet." />
      </div>
      <CostumeEditor c={c} onChange={(costume) => upd({ costume })} />
      <label>Tags <span className="muted">(to find it with Search)</span><input placeholder="e.g. lead, night shoot" value={c.tags || ''} onChange={(e) => upd({ tags: e.target.value })} /></label>
      <div className="row end"><button className="danger ghost" onClick={remove}>Delete character</button><button className="primary" onClick={onClose}>Done</button></div>
    </div>
  );
}

function PropEditor({ p, onClose, fresh }) {
  const setLibrary = useStore((s) => s.setLibrary);
  const name = useFresh(fresh);
  const upd = (patch) => setLibrary((l) => { Object.assign(l.props.find((x) => x.id === p.id), patch); return l; }, step(p.id, patch, 'Prop'));
  const remove = async () => {
    if (!(await askConfirm('Shots keep a plain block where it was.', { title: `Delete "${p.name}" from the library?`, confirmLabel: 'Delete prop' }))) return;
    setLibrary((l) => { l.props = l.props.filter((x) => x.id !== p.id); return l; }, { label: 'Delete prop' });
    onClose();
  };
  return (
    <div className="editor">
      <label>Name<input ref={name} value={p.name} onChange={(e) => upd({ name: e.target.value })} /></label>
      <label>Tag colour</label>
      <ColorPick value={p.color} onChange={(color) => upd({ color })} />
      <label>Description<textarea rows={2} placeholder="e.g. vintage red bicycle with a wicker basket" value={p.description} onChange={(e) => upd({ description: e.target.value })} /></label>
      <div className="grid2">
        <label>Blocking shape
          <select value={p.shape} onChange={(e) => upd({ shape: e.target.value, ...(SETS[e.target.value] ? { size: [...SETS[e.target.value].size] } : {}) })}>{PROP_SHAPES.map((s) => <option key={s} value={s}>{shapeLabel(s)}</option>)}</select>
        </label>
        <label>Width, height, depth (m)
          <div className="row tight">
            {[0, 1, 2].map((i) => (
              <NumBox key={i} aria-label={['Width', 'Height', 'Depth'][i]} step="0.05" min="0.01" value={p.size?.[i] ?? 0.5} onChange={(e) => { const s = [...(p.size || [0.5, 0.5, 0.5])]; s[i] = +e.target.value; upd({ size: s }); }} />
            ))}
          </div>
        </label>
      </div>
      <label>Reference images</label>
      <ImageDrop images={p.images} onChange={(images) => upd({ images })} hint="Drop, paste or pick images of the prop." />
      <div className="row end"><button className="danger ghost" onClick={remove}>Delete</button><button className="primary" onClick={onClose}>Done</button></div>
    </div>
  );
}

function PlaceEditor({ p, onClose, fresh }) {
  const setLibrary = useStore((s) => s.setLibrary);
  const name = useFresh(fresh);
  const upd = (patch) => setLibrary((l) => { Object.assign(l.environments.find((x) => x.id === p.id), patch); return l; }, step(p.id, patch, 'Place'));
  const remove = async () => {
    if (!(await askConfirm('Shots that use it will have no place set.', { title: `Delete the place "${p.name}"?`, confirmLabel: 'Delete place' }))) return;
    setLibrary((l) => { l.environments = l.environments.filter((x) => x.id !== p.id); return l; }, { label: 'Delete place' });
    onClose();
  };
  return (
    <div className="editor">
      <label>Name<input ref={name} value={p.name} onChange={(e) => upd({ name: e.target.value })} placeholder="e.g. Corner café" /></label>
      <label>Description<textarea rows={3} placeholder="e.g. small café at dusk, tall windows on the left, wooden counter, warm lamps" value={p.description} onChange={(e) => upd({ description: e.target.value })} /></label>
      <label>Reference images <span className="muted">(the first two are sent to the model)</span></label>
      <ImageDrop images={p.images} onChange={(images) => upd({ images })} hint="Drop, paste or pick images of the location. Choose it for a shot under Generate, Place." />
      <div className="row end"><button className="danger ghost" onClick={remove}>Delete</button><button className="primary" onClick={onClose}>Done</button></div>
    </div>
  );
}

/** Every prop placed in the current shot: library props and one-off blocks (e.g. ones Claude set up). */
function ShotProps({ shot, library, q }) {
  const selection = useStore((s) => s.selection);
  const { select, updateShot } = useStore.getState();
  const name = (p) => p.label || library.props.find((x) => x.id === p.propId)?.name || p.shape || 'Block';
  const rows = shot.props.filter((p) => !q || name(p).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="shotprops">
      <div className="shotprops-h">In this shot <span className="count">{shot.props.length}</span></div>
      {!rows.length && <p className="empty">{q ? 'No matches.' : 'No props placed in this shot.'}</p>}
      {rows.map((p) => (
        <div key={p.id} className={`sprow ${selection?.kind === 'prop' && selection.id === p.id ? 'on' : ''}`}>
          <button className="sprow-main" onClick={() => select({ kind: 'prop', id: p.id })} title="Select it in the 3D view">
            <span className="spdot" style={{ background: p.color || 'var(--line)' }} />
            <span className="spname">{name(p)}</span>
            {p.propId ? <small className="muted">library</small> : null}
          </button>
          {!shot.locked && <button className="ghost small" aria-label="Remove from this shot" title="Remove from this shot" onClick={() => { updateShot((s) => { s.props = s.props.filter((x) => x.id !== p.id); return s; }); if (selection?.id === p.id) select(null); }}><Icon as={X} size={13} /></button>}
        </div>
      ))}
    </div>
  );
}

const TABS = {
  characters: { label: 'Characters', empty: 'No characters yet. Add one, drop in reference images, then use the plus button to place it in the shot.' },
  props: { label: 'Props', empty: 'No props yet. Props are optional: plain blocks from the toolbar work too.' },
  environments: { label: 'Places', empty: 'No places yet. A place is a location reference (a classroom, a street) that keeps the background consistent across shots.' },
};

export default function LibraryPanel() {
  const library = useStore((s) => s.library);
  const asked = useStore((s) => s.libEdit); // another part of the window asked for this entry: { tab, id, fresh }
  const shot = useShot();
  const { addCharacter, addLibraryProp, addEnvironment, addActor, addPropInstance, updateShot, notify } = useStore.getState();
  const [tab, setTab] = useState('characters');
  const [editing, setEditing] = useState(null);
  const [fresh, setFresh] = useState(null);
  useEffect(() => { if (asked) { setTab(asked.tab); setEditing(asked.id); setFresh(asked.fresh ? asked.id : null); useStore.getState().setUi({ libEdit: null }); } }, [asked]);
  const [q, setQ] = useState('');
  const match = (x) => !q || `${x.name} ${x.description} ${x.tags || ''}`.toLowerCase().includes(q.toLowerCase());
  const inShot = new Set(shot.actors.map((a) => a.characterId));

  const items = (library[tab] || []).filter(match);
  const editItem = editing && (library[tab] || []).find((c) => c.id === editing);
  const create = () => { const id = tab === 'characters' ? addCharacter() : tab === 'props' ? addLibraryProp() : addEnvironment(); setFresh(id); setEditing(id); };
  const use = (x) => {
    if (tab === 'characters') addActor(x.id);
    else if (tab === 'props') addPropInstance(x.id);
    else if (updateShot((s) => { s.environmentId = x.id; return s; })) notify(`"${x.name}" is now the place for ${shot.name}`);
  };

  return (
    <aside className="panel left">
      <div className="tabs">
        {Object.entries(TABS).map(([k, t]) => (
          <button key={k} aria-pressed={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setEditing(null); }}>{t.label}{!!library[k]?.length && <span className="count">{library[k].length}</span>}</button>
        ))}
      </div>
      {editItem && <button className="back ghost" onClick={() => setEditing(null)}><Icon as={ArrowLeft} size={14} />All {TABS[tab].label.toLowerCase()}</button>}
      {editItem ? (
        tab === 'characters' ? <CharacterEditor key={editItem.id} fresh={fresh === editItem.id} c={editItem} onClose={() => setEditing(null)} />
          : tab === 'props' ? <PropEditor key={editItem.id} fresh={fresh === editItem.id} p={editItem} onClose={() => setEditing(null)} />
            : <PlaceEditor key={editItem.id} fresh={fresh === editItem.id} p={editItem} onClose={() => setEditing(null)} />
      ) : (
        <>
          <div className="row pad">
            <input className="grow" placeholder="Search" aria-label="Search the library" value={q} onChange={(e) => setQ(e.target.value)} />
            <button onClick={create}><Icon as={Plus} size={14} />New</button>
          </div>
          <div className="cards">
            {items.map((x) => {
              const thumb = tab === 'characters' ? charThumb(x) : x.images?.[0];
              const count = tab === 'characters' ? charImageCount(x) : x.images?.length || 0;
              const active = tab === 'environments' && shot.environmentId === x.id;
              return (
                <div className={`card ${active ? 'active' : ''}`} key={x.id}>
                  <button className="cardmain" onClick={() => setEditing(x.id)} title="Edit">
                    <div className="cthumb" style={{ borderColor: x.color || 'var(--line)' }}>
                      {thumb ? <Pic url={thumb} /> : <span>{x.name.slice(0, 1)}</span>}
                    </div>
                    <div className="cmeta">
                      <b>{x.name}</b>
                      <small>
                        {tab === 'characters' && x.looks.length > 1 ? `${x.looks.length} looks · ` : ''}{count} image{count === 1 ? '' : 's'}
                        {tab === 'characters' && inShot.has(x.id) ? ' · in shot' : ''}{active ? ' · this shot' : ''}
                      </small>
                    </div>
                  </button>
                  <button className="add-to-shot" disabled={shot.locked} title={shot.locked ? 'This shot is locked' : tab === 'environments' ? 'Use as the place for this shot' : 'Add to the current shot'} aria-label={tab === 'environments' ? `Use ${x.name} for this shot` : `Add ${x.name} to this shot`} onClick={() => use(x)}><Icon as={active ? Check : Plus} /></button>
                </div>
              );
            })}
            {!items.length && <p className="empty">{q ? 'No matches.' : TABS[tab].empty}</p>}
          </div>
          <p className="shared">Every project shares this library.</p>
          {tab === 'props' && !!shot.props.length && <ShotProps shot={shot} library={library} q={q} />}
        </>
      )}
    </aside>
  );
}
