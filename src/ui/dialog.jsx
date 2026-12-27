// In-app replacements for window.confirm / window.prompt. Embedded browsers (like the Claude
// desktop app's browser pane) can block the built-in boxes, which then silently answer "No".
import React, { useEffect, useRef, useState } from 'react';
import { useWindow } from './kit.jsx';

const listeners = new Set();
let current = null;
const emit = () => listeners.forEach((f) => f(current));

function open(spec) {
  return new Promise((resolve) => {
    if (current) current.resolve(current.kind === 'prompt' ? null : false); // only one at a time
    current = { ...spec, resolve };
    emit();
  });
}
function close(value) {
  const c = current;
  current = null;
  emit();
  c?.resolve(value);
}

/** Resolves true / false. */
export const askConfirm = (message, { title = 'Are you sure?', confirmLabel = 'Delete', danger = true } = {}) =>
  open({ kind: 'confirm', title, message, confirmLabel, danger });

/** Resolves the entered text (trimmed), or null when cancelled. */
export const askText = (title, defaultValue = '', { confirmLabel = 'OK', placeholder = '' } = {}) =>
  open({ kind: 'prompt', title, defaultValue, confirmLabel, placeholder });

export function DialogHost() {
  const [d, setD] = useState(current);
  useEffect(() => { listeners.add(setD); return () => listeners.delete(setD); }, []);
  return d ? <Dialog key={d.title} d={d} /> : null;
}

function Dialog({ d }) {
  const ask = d.kind === 'prompt';
  const [text, setText] = useState(d.defaultValue || '');
  const box = useRef(), first = useRef();
  const cancel = () => close(ask ? null : false);
  useWindow(box, cancel, first); // a dangerous choice starts on Cancel, so a stray Enter does no harm
  useEffect(() => { if (ask) first.current?.select(); }, []); // eslint-disable-line
  const ok = () => { if (ask) { const v = text.trim(); if (v) close(v); } else close(true); };
  return (
    <div className="modal dialog" data-window onMouseDown={cancel}>
      <div ref={box} tabIndex={-1} className="modal-inner" role="dialog" aria-modal="true" aria-label={d.title} aria-describedby={d.message ? 'dlgmsg' : undefined} onMouseDown={(e) => e.stopPropagation()}>
        <h3>{d.title}</h3>
        {d.message && <p className="muted" id="dlgmsg">{d.message}</p>}
        {ask && <input ref={first} aria-label={d.title} value={text} placeholder={d.placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') ok(); }} />}
        <div className="row end">
          <button ref={d.danger ? first : undefined} className="ghost" onClick={cancel}>Cancel</button>
          <button ref={!ask && !d.danger ? first : undefined} className={d.danger ? 'danger-solid' : 'primary'} disabled={ask && !text.trim()} onClick={ok}>{d.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
