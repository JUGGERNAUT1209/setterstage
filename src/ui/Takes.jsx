// The left column on Frames, Motion and Cut: every still and clip made for the current shot.
import React, { useMemo, useRef, useState } from 'react';
import { Star, Upload } from 'lucide-react';
import { useStore, useShot, isVideo, shotThumb } from '../store.js';
import { useJobs, addOutputsToShot } from '../jobs.js';
import { uploadRaw, uploadImageFile, loadImage } from '../api.js';
import { Icon, Seg, Thumb } from './kit.jsx';

export const clipDuration = (url) => new Promise((res) => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => res(Number.isFinite(v.duration) ? v.duration : null); v.onerror = () => res(null); v.src = url; });

/** What the page's monitor shows: the take picked for this shot, else its starred or newest one. */
export function useTake(kind) {
  const shot = useShot();
  const picked = useStore((s) => s.viewing[`${kind}:${shot.id}`]);
  const list = useMemo(() => (shot.outputs || []).filter((o) => kind === 'all' || isVideo(o) === (kind === 'clip')), [shot.outputs, kind]);
  const take = list.find((o) => o.url === picked) || (kind === 'still' && list.find((o) => o.url === shotThumb(shot))) || list.find((o) => o.bookmarked) || list[0] || null;
  const pick = (o) => useStore.getState().setUi({ viewing: { ...useStore.getState().viewing, [`${kind}:${shot.id}`]: o?.url } });
  return { shot, list, take, pick };
}

const NAMES = { still: ['Frames', 'frame'], clip: ['Clips', 'clip'], all: ['Takes', 'take'] };

export default function Takes({ kind, onPick, activeUrl }) {
  const { shot, list, take, pick } = useTake(kind);
  const project = useStore((s) => s.project);
  const jobs = useJobs().filter((j) => j.shotId === shot.id && j.status === 'running' && (kind === 'all' || (j.media === 'clip') === (kind === 'clip')));
  const [stars, setStars] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef();
  const notify = useStore((s) => s.notify);
  const starred = list.filter((o) => o.bookmarked);
  const shown = stars && starred.length ? starred : list;
  const active = activeUrl ?? take?.url;
  const add = async (files) => {
    setBusy(true);
    try {
      for (const f of files) {
        const vid = f.type.startsWith('video/');
        const url = vid ? await uploadRaw(f) : await uploadImageFile(f, 4096);
        if (!vid) await loadImage(url);
        await addOutputsToShot(project.id, shot.id, [{ url, ...(vid ? { kind: 'video', duration: await clipDuration(url) } : {}), createdAt: Date.now(), pipeline: 'Imported', label: f.name.replace(/\.[^.]+$/, '') }]);
      }
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <aside className="panel left takes" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) add([...e.dataTransfer.files]); }}>
      <div className="phead"><h2>{NAMES[kind][0]}</h2><span className="count">{list.length}</span><div className="grow" />
        {!!starred.length && <Seg small label="Filter takes" value={stars ? 's' : 'a'} onChange={(v) => setStars(v === 's')} options={[['a', 'All'], ['s', `Starred ${starred.length}`]]} />}
      </div>
      <div className="takelist scroll">
        {jobs.map((j) => <div key={j.id} className="take pending"><div className="spin" /><b>{j.pipeline}</b><small>{j.progress}</small></div>)}
        {shown.map((o) => (
          <div key={o.url} className={`take ${o.url === active ? 'on' : ''}`}>
            <button type="button" className="take-main" onClick={() => { pick(o); onPick?.(o); }} title={`${o.label || o.pipeline || 'Take'}${o.seed != null ? ` · seed ${o.seed}` : ''}`}>
              <Thumb o={o} alt={o.label || o.pipeline || 'Take'} />
              {isVideo(o) && <span className="dur">{o.duration ? `${+(+o.duration).toFixed(1)}s` : 'clip'}</span>}
            </button>
            <button type="button" className={`star ${o.bookmarked ? 'on' : ''}`} aria-pressed={!!o.bookmarked} aria-label={o.bookmarked ? 'Remove star' : 'Star this take'} title={o.bookmarked ? 'Starred. Click to remove' : 'Star this take (B)'} onClick={() => useStore.getState().toggleBookmark(shot.id, o.url)}><Icon as={Star} size={13} /></button>
            <small>{o.label || o.pipeline || 'Take'}</small>
          </div>
        ))}
        {!list.length && !jobs.length && <p className="empty">{kind === 'clip' ? 'No clips yet. Set a start frame and generate, or import one.' : `No ${NAMES[kind][1]}s for this shot yet.`}</p>}
      </div>
      <div className="pfoot"><button type="button" className="ghost" disabled={busy} onClick={() => file.current.click()}><Icon as={Upload} size={14} />{busy ? 'Importing…' : `Import ${kind === 'clip' ? 'clip' : 'file'}`}</button></div>
      <input ref={file} type="file" hidden multiple accept={kind === 'still' ? 'image/*' : kind === 'clip' ? 'video/*' : 'image/*,video/*'} onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
    </aside>
  );
}
