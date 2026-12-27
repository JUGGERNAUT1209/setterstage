// The shot list along the bottom: scenes in order, one frame per shot.
import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Copy, Ellipsis, Film, Lock, LockOpen, Pencil, Plus, Star, Trash2, FolderInput } from 'lucide-react';
import { useStore, sceneGroups, shotLetter, shotThumb, shotClips } from '../store.js';
import { askConfirm, askText } from './dialog.jsx';
import { Icon, Menu, Pic } from './kit.jsx';

/** Drag a shot onto another to put it before or after. Shared with the Cut page. */
let dragging = null;
export const dragShot = (id) => ({
  draggable: true,
  onDragStart: (e) => { dragging = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); },
  onDragEnd: () => { dragging = null; },
  onDragOver: (e) => { if (!dragging || dragging === id) return; e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(); e.currentTarget.dataset.drop = e.clientX > b.left + b.width / 2 ? 'after' : 'before'; },
  onDragLeave: (e) => { delete e.currentTarget.dataset.drop; },
  onDrop: (e) => { const side = e.currentTarget.dataset.drop; delete e.currentTarget.dataset.drop; if (!dragging || !side) return; e.preventDefault(); useStore.getState().placeShot(dragging, id, side === 'after'); },
});

function ShotCard({ s, code, project }) {
  const st = useStore.getState();
  const thumb = shotThumb(s), clip = !thumb && shotClips(s)[0];
  const clips = shotClips(s).length;
  const stars = (s.outputs || []).filter((o) => o.bookmarked).length;
  const on = s.id === project.activeShotId;
  const rename = async () => { const n = await askText('Rename shot', s.name, { confirmLabel: 'Rename' }); if (n) st.updateShotById(s.id, (x) => { x.name = n; return x; }); };
  const scenes = project.scenes || [];
  return (
    <div className={`shot ${on ? 'on' : ''}`} data-shot={s.id} {...dragShot(s.id)}>
      <button type="button" className="shot-main" aria-current={on ? 'true' : undefined} onClick={() => st.setActiveShot(s.id)} onDoubleClick={() => !s.locked && rename()} title={`${s.name}${s.locked ? ' (locked)' : ''}`}>
        <div className="sthumb">{thumb ? <Pic url={thumb} /> : clip ? <video src={`${clip.url}#t=1`} muted playsInline preload="metadata" /> : <span className="noframe">No frame</span>}
          <div className="flags">{s.locked && <span aria-label="Locked"><Icon as={Lock} size={11} /></span>}{stars > 0 && <span aria-label={`${stars} starred`}><Icon as={Star} size={11} /></span>}{clips > 0 && <span aria-label={`${clips} clip${clips === 1 ? '' : 's'}`}><Icon as={Film} size={11} />{clips}</span>}</div>
        </div>
        <div className="smeta"><b>{code}</b><span>{s.name}</span></div>
      </button>
      <Menu className="shot-more" label={`Actions for shot ${code}`} items={[
        { label: 'Rename', icon: Pencil, disabled: s.locked, run: rename },
        { label: 'Duplicate', icon: Copy, run: () => st.duplicateShot(s.id) },
        { label: s.locked ? 'Unlock' : 'Lock design', icon: s.locked ? LockOpen : Lock, run: () => st.setShotLocked(s.id, !s.locked) },
        '-',
        { label: 'Move earlier', icon: ChevronLeft, run: () => st.moveShot(s.id, -1) },
        { label: 'Move later', icon: ChevronRight, run: () => st.moveShot(s.id, 1) },
        ...(scenes.length > 1 || (scenes.length && !s.sceneId) ? [{ heading: 'Move to scene' }, ...scenes.map((sc, i) => sc.id !== s.sceneId && { label: `${i + 1}  ${sc.title}`, icon: FolderInput, run: () => st.setShotScene(s.id, sc.id) })] : []),
        '-',
        { label: 'Delete shot', icon: Trash2, danger: true, disabled: s.locked || project.shots.length < 2, run: () => st.removeShot(s.id) },
      ]}><Icon as={Ellipsis} size={14} /></Menu>
    </div>
  );
}

export default function Filmstrip() {
  const project = useStore((s) => s.project);
  const st = useStore.getState();
  const ref = useRef(null);
  useEffect(() => {
    const show = () => ref.current?.querySelector('.shot.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show();
    const ro = new ResizeObserver(show); // the window or the titles (once fonts load) changed width
    if (ref.current) { ro.observe(ref.current); ref.current.querySelectorAll('.sgroup').forEach((g) => ro.observe(g)); }
    return () => ro.disconnect();
  }, [project.activeShotId]);
  // a mouse wheel moves along the strip
  useEffect(() => {
    const el = ref.current;
    const w = (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) { el.scrollLeft += e.deltaY; e.preventDefault(); } };
    el.addEventListener('wheel', w, { passive: false });
    return () => el.removeEventListener('wheel', w);
  }, []);
  const groups = sceneGroups(project);
  return (
    <div className="strip" ref={ref} aria-label="Shots">
      {groups.map((g) => (
        <section key={g.scene?.id || 'loose'} className="sgroup">
          <div className="shead">
            {g.scene ? <Menu className="scene-name" title={g.scene.title} items={[
              { label: 'Rename scene', icon: Pencil, run: async () => { const n = await askText('Rename scene', g.scene.title, { confirmLabel: 'Rename' }); if (n) st.renameScene(g.scene.id, n); } },
              { label: 'Add a shot here', icon: Plus, run: () => st.addShot(g.scene.id) },
              '-',
              { label: 'Move scene earlier', icon: ChevronLeft, disabled: g.number === 1, run: () => st.moveScene(g.scene.id, -1) },
              { label: 'Move scene later', icon: ChevronRight, disabled: g.number === project.scenes.length, run: () => st.moveScene(g.scene.id, 1) },
              '-',
              { label: 'Remove scene, keep shots', icon: Trash2, danger: true, run: async () => { if (!g.shots.length || await askConfirm('Its shots are kept and move to "No scene".', { title: `Remove Scene ${g.number}?`, confirmLabel: 'Remove scene', danger: false })) st.removeScene(g.scene.id); } },
            ]} chevron><b>{g.number}</b><span>{g.scene.title}</span></Menu> : <span className="scene-name plain">No scene</span>}
          </div>
          <div className="srow">
            {g.shots.map((s, i) => <ShotCard key={s.id} s={s} code={g.number ? `${g.number}${shotLetter(i)}` : shotLetter(i)} project={project} />)}
            <button type="button" className="addshot" onClick={() => st.addShot(g.scene?.id ?? null)} aria-label={g.scene ? `Add a shot to scene ${g.number}` : 'Add a shot'} title="Add a shot"><Icon as={Plus} /></button>
          </div>
        </section>
      ))}
      <button type="button" className="addscene" onClick={() => st.addScene()}><Icon as={Plus} />Scene</button>
    </div>
  );
}
