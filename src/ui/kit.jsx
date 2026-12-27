// Shared interface parts: menus, icon buttons, media, timecode.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Pause, Play, X } from 'lucide-react';
import { isVideo } from '../store.js';

export const Icon = ({ as: I, size = 15 }) => <I size={size} strokeWidth={1.75} aria-hidden />;

export function IconButton({ icon, label, shortcut, on, className = '', size, ...rest }) {
  return (
    <button type="button" className={`ib ${on ? 'on' : ''} ${className}`} aria-label={label} aria-pressed={on === undefined ? undefined : !!on} title={shortcut ? `${label}  (${shortcut})` : label} {...rest}>
      <Icon as={icon} size={size} />
    </button>
  );
}

// ---- who gets a key press: the page's shortcuts, or the control that has the focus
let byKeyboard = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') byKeyboard = true; }, true);
  window.addEventListener('pointerdown', () => { byKeyboard = false; }, true);
}
/**
 * True when a key press belongs to something other than the page: a text field, an open window or
 * menu, or a button reached with Tab (Space and Enter must press it). A button that was only clicked
 * does not keep the keyboard, so Space still plays and the arrows still step.
 */
export function keyTaken(e) {
  const el = e.target;
  if (document.querySelector('.modal, .menu')) return true;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName === 'INPUT') {
    if (el.type === 'range') return /^(Arrow|Home|End|Page)/.test(e.key);
    if (el.type === 'checkbox') return e.key === ' ';
    return true;
  }
  if (e.key === ' ' || e.key === 'Enter') {
    const press = el.closest?.('button, a, summary, video');
    if (press && (byKeyboard || e.key === 'Enter')) return true;
  }
  return false;
}

/** Use Space for the page: a button that was clicked a moment ago must not be pressed again. */
export const takeSpace = (e) => { e.preventDefault(); if (e.target.closest?.('button, a')) e.target.blur(); };

/** A real menu. items: [{ label, icon, img, hint, danger, disabled, on, run } | '-' | { heading }] */
export function Menu({ items, children, className = 'ghost', label, title, align = 'left', chevron = false, disabled }) {
  const [open, setOpen] = useState(false);
  const btn = useRef(), pop = useRef(), typed = useRef({ text: '', at: 0 });
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const b = btn.current.getBoundingClientRect(), p = pop.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(align === 'right' ? b.right - p.width : b.left, window.innerWidth - p.width - 8));
    const below = b.bottom + 4 + p.height < window.innerHeight - 8;
    setPos({ left, top: below ? b.bottom + 4 : Math.max(8, b.top - p.height - 4) });
  }, [open, align]);
  // only once it is placed: a hidden element cannot take the focus
  useLayoutEffect(() => { if (pos) (pop.current.querySelector('button:not(:disabled)') || pop.current).focus(); }, [!!pos]); // eslint-disable-line
  const shut = () => { setOpen(false); btn.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const gone = () => setOpen(false);
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('resize', gone);
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('resize', gone); };
  }, [open]);
  const onKey = (e) => {
    const all = [...pop.current.querySelectorAll('button:not(:disabled)')];
    const i = all.indexOf(document.activeElement);
    const go = (n) => { e.preventDefault(); all[(n + all.length) % all.length]?.focus(); };
    e.stopPropagation();
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i < 0 ? all.length - 1 : i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); shut(); }
    else if (e.key === 'Tab') shut(); // and Tab carries on from the button
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now(), k = typed.current;
      k.text = now - k.at < 700 ? k.text + e.key.toLowerCase() : e.key.toLowerCase(); k.at = now;
      const from = k.text.length > 1 ? i : i + 1;
      const hit = [...all.slice(from), ...all.slice(0, from)].find((b) => b.querySelector('span')?.textContent.trim().toLowerCase().startsWith(k.text));
      if (hit) { e.preventDefault(); hit.focus(); }
    }
  };
  return (
    <>
      <button type="button" ref={btn} disabled={disabled} className={`${className} ${open ? 'open' : ''}`} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={title || label}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); e.stopPropagation(); setOpen(true); } if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
        {children}{chevron && <Icon as={ChevronDown} size={13} />}
      </button>
      {open && createPortal(
        <div ref={pop} className="menu" role="menu" tabIndex={-1} aria-label={label || title} style={pos || { visibility: 'hidden', left: 0, top: 0 }} onKeyDown={onKey} onClick={(e) => e.stopPropagation()}>
          {items.filter(Boolean).map((it, i) => it === '-' ? <hr key={i} /> : it.heading ? <div key={i} className="menu-h">{it.heading}</div> : (
            <button key={i} type="button" role={it.on === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={it.on === undefined ? undefined : !!it.on} className={`${it.danger ? 'danger' : ''} ${it.on ? 'on' : ''}`} disabled={it.disabled} onClick={() => { shut(); it.run?.(); }}>
              {it.img ? <Pic className="menu-img" url={it.img} /> : it.icon ? <Icon as={it.icon} size={14} /> : <i className="menu-gap" />}<span>{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}

/**
 * Keep the keyboard inside a window that sits on top: Tab goes round, Escape closes, the page behind
 * cannot be reached, and the focus returns to where it was. `first` picks what is focused on opening.
 */
const open = []; // windows on screen, the top one last
export function useWindow(ref, onClose, first) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current, before = document.activeElement, still = [];
    for (let n = el.closest('[data-window]') || el; n && n !== document.body; n = n.parentElement) {
      for (const s of n.parentElement?.children || []) if (s !== n && !s.inert && !s.classList.contains('toast') && s.tagName !== 'SCRIPT') { s.inert = true; still.push(s); }
    }
    (first?.current || el).focus();
    const key = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); close.current(); }
      if (e.key !== 'Tab') return;
      const f = [...el.querySelectorAll('button, input, select, textarea, a[href], summary')].filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === el)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    // when the focused control goes away the key press lands on the page itself; it still belongs to the top window
    const lost = (e) => { if (e.target === document.body && open[open.length - 1] === el) { if (e.key === 'Tab') el.focus(); key(e); } };
    open.push(el);
    el.addEventListener('keydown', key);
    window.addEventListener('keydown', lost, true);
    return () => { open.splice(open.indexOf(el), 1); window.removeEventListener('keydown', lost, true); el.removeEventListener('keydown', key); still.forEach((s) => { s.inert = false; }); if (before?.isConnected) before.focus?.(); };
  }, []); // eslint-disable-line
}

/** Play button, scrub bar and time, shared by Motion and Cut. */
export function Transport({ t, total, playing, onToggle, onSeek, before, after, disabled }) {
  return (
    <div className="transport">
      <span className="tc">{timecode(t)}</span>
      {onSeek && <input type="range" aria-label="Position" min={0} max={total || 0} step={1 / FPS} value={Math.min(t, total || 0)} disabled={disabled} onChange={(e) => onSeek(+e.target.value)} />}
      {!onSeek && <div className="grow" />}
      {before}
      <button type="button" className="playbtn" onClick={onToggle} disabled={disabled} aria-label={playing ? 'Pause' : 'Play'} title={`${playing ? 'Pause' : 'Play'} (Space)`}><Icon as={playing ? Pause : Play} size={17} /></button>
      {after}
      {!onSeek && <div className="grow" />}
      <span className="tc dim">{timecode(total || 0)}</span>
    </div>
  );
}
/** Show an element on the whole screen, or leave it. */
export const fullScreen = (el) => { if (document.fullscreenElement) document.exitFullscreen(); else el?.requestFullscreen?.().catch(() => {}); };

/** Modal window: closes on Escape and outside click, keeps focus inside, gives it back afterwards. */
export function Modal({ title, onClose, wide, className = '', children, actions }) {
  const ref = useRef();
  useWindow(ref, onClose || (() => {}));
  return (
    <div className="modal" data-window onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={ref} tabIndex={-1} className={`modal-inner ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h3>{title}</h3><div className="grow" />{actions}{onClose && <IconButton icon={X} label="Close" onClick={onClose} />}</div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

// ---- small pictures. The first time one is shown its small copy is made here and kept by the server.
const SMALL = 400;
const making = new Set();
let line = Promise.resolve();
const smallUrl = (u) => (/^\/files\/.+\.(png|jpe?g|webp)$/i.test(u || '') ? `/api/thumb?u=${encodeURIComponent(u)}` : u);
function keepSmall(url, img) {
  if (making.has(url) || Math.max(img.naturalWidth, img.naturalHeight) <= SMALL * 1.2) return;
  making.add(url);
  line = line.then(async () => {
    const k = SMALL / Math.max(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, 'image/webp', 0.82));
    if (b) await fetch(smallUrl(url), { method: 'POST', headers: { 'content-type': 'image/webp' }, body: b });
  }).catch(() => {});
}
/** A picture shown small. Uses the small copy when there is one, the full picture otherwise. */
export const Pic = ({ url, alt = '', ...rest }) => <img src={smallUrl(url)} alt={alt} loading="lazy" decoding="async" draggable={false} {...rest} onLoad={(e) => { if (smallUrl(url) !== url) keepSmall(url, e.currentTarget); }} />;

/** A still or a clip, as a thumbnail. Clips play while the pointer is over them. */
export function Thumb({ o, alt = '' }) {
  const ref = useRef();
  if (!isVideo(o)) return <Pic url={o.url} alt={alt} />;
  return (
    <video ref={ref} src={`${o.url}#t=0.1`} muted loop playsInline preload="metadata" aria-label={alt || 'Clip'}
      onPointerEnter={() => ref.current.play().catch(() => {})} onPointerLeave={() => { ref.current.pause(); ref.current.currentTime = 0.1; }} />
  );
}

export const FPS = 24;
/** Seconds → mm:ss:ff, the way an edit reads time. */
export const timecode = (s) => {
  const f = Math.max(0, Math.round((s || 0) * FPS));
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(f / FPS / 60))}:${p(Math.floor(f / FPS) % 60)}:${p(f % FPS)}`;
};
/** A number you can type freely: a minus sign, a decimal point or an empty box stay while you type, and only a finished number is passed on. */
export function NumBox({ value, onChange, ...rest }) {
  const [draft, setDraft] = useState(null);
  useEffect(() => { setDraft((d) => (d !== null && d !== '' && Number(d) !== Number(value) ? null : d)); }, [value]); // moved by something else
  return <input type="number" {...rest} value={draft ?? value} onBlur={() => setDraft(null)} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }}
    onChange={(e) => { const t = e.target.value; setDraft(t); if (t.trim() !== '' && Number.isFinite(+t)) onChange(e); }} />;
}
export const Field = ({ label, children, hint }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
export function Seg({ value, onChange, options, label, small }) {
  return (
    <div className={`seg ${small ? 'small-seg' : ''}`} role="group" aria-label={label}>
      {options.map(([v, l, t, dis]) => <button type="button" key={v} className={value === v ? 'on' : ''} aria-pressed={value === v} title={t} disabled={dis} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}
