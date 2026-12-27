// Cards that ask before a connected agent spends anything.
import React from 'react';
import { useStore } from '../store.js';
import { useApprovals, approve, decline } from '../approvals.js';

export function Approvals() {
  const waiting = useApprovals().filter((a) => a.status === 'waiting' || a.status === 'sending');
  if (!waiting.length) return null;
  const yes = (a) => approve(a.id).catch((e) => useStore.getState().notify(e.message, 'error'));
  return (
    <section className="approvals" aria-label="Requests waiting for you">
      {waiting.slice(0, 3).map((a) => (
        <div key={a.id} className="approval" role="alertdialog" aria-label={`${a.who} asks to ${a.what}`}>
          <p><b>{a.who}</b> asks to {a.what} for <b>{a.shot}</b></p>
          <p className="muted">{a.engine}. {a.price ? `Costs ${a.price}.` : 'The engine gave no price, but it will be charged to your account.'}</p>
          <details><summary>Prompt</summary><pre className="code">{a.prompt}</pre></details>
          <div className="row end"><button className="ghost" disabled={a.status === 'sending'} onClick={() => decline(a.id)}>Not now</button><button className="primary" disabled={a.status === 'sending'} onClick={() => yes(a)}>{a.status === 'sending' ? 'Sending…' : 'Generate'}{a.price && <span className="price">{a.price}</span>}</button></div>
        </div>
      ))}
      {waiting.length > 3 && <p className="muted more">{waiting.length - 3} more waiting</p>}
    </section>
  );
}
