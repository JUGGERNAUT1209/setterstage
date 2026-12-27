// Thin ComfyUI HTTP client: upload, queue, wait, fetch, validate.
import crypto from 'node:crypto';

const CLIENT_ID = crypto.randomUUID();
let infoCache = { url: null, at: 0, data: null };

// Live sampler progress from ComfyUI's websocket: prompt_id -> {value, max, node}
const progress = new Map();
let ws = null, wsBase = null;
function ensureSocket(base) {
  if (typeof WebSocket === 'undefined') return;
  if (ws && wsBase === base && ws.readyState <= 1) return;
  try {
    wsBase = base;
    ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?clientId=${CLIENT_ID}`);
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const m = JSON.parse(ev.data);
        const d = m.data || {};
        if (m.type === 'progress' && d.prompt_id) progress.set(d.prompt_id, { value: d.value, max: d.max });
        if (m.type === 'executing' && d.prompt_id && d.node) progress.set(d.prompt_id, { ...(progress.get(d.prompt_id) || {}), node: d.node });
      } catch {}
    };
    ws.onclose = () => { ws = null; };
    ws.onerror = () => {};
  } catch { ws = null; }
}

async function req(base, path, opts = {}) {
  const r = await fetch(base + path, opts);
  if (!r.ok) {
    let body = '';
    try { body = await r.text(); } catch {}
    const err = new Error(`ComfyUI ${path} → HTTP ${r.status}: ${body.slice(0, 2000)}`);
    err.status = r.status;
    err.body = body;
    throw err;
  }
  return r;
}

export async function status(base) {
  try {
    const r = await req(base, '/system_stats', { signal: AbortSignal.timeout(3000) });
    const j = await r.json();
    const dev = j.devices?.[0];
    return {
      ok: true,
      version: j.system?.comfyui_version,
      device: dev ? `${dev.name} — ${Math.round((dev.vram_total || 0) / 2 ** 30)} GB` : 'unknown',
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function objectInfo(base, force = false) {
  if (!force && infoCache.url === base && Date.now() - infoCache.at < 60_000 && infoCache.data) return infoCache.data;
  const r = await req(base, '/object_info', { signal: AbortSignal.timeout(30000) });
  const data = await r.json();
  infoCache = { url: base, at: Date.now(), data };
  return data;
}

export async function uploadImage(base, buf, mime, name) {
  const fd = new FormData();
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
  fd.append('image', new Blob([buf], { type: mime }), `${name}.${ext}`);
  fd.append('type', 'input');
  fd.append('subfolder', 'setterstage');
  fd.append('overwrite', 'true');
  const r = await req(base, '/upload/image', { method: 'POST', body: fd });
  const j = await r.json();
  return j.subfolder ? `${j.subfolder}/${j.name}` : j.name;
}

/** Check a graph against /object_info: unknown nodes, missing models / combo values, missing required inputs. */
export function validateGraph(oi, graph) {
  const problems = [];
  for (const [id, node] of Object.entries(graph)) {
    const spec = oi[node.class_type];
    const label = `${node._meta?.title || node.class_type} (#${id})`;
    if (!spec) {
      problems.push(`${label}: node type "${node.class_type}" is not installed in ComfyUI`);
      continue;
    }
    const req = spec.input?.required || {};
    const opt = spec.input?.optional || {};
    for (const [name, def] of Object.entries(req)) {
      if (!(name in node.inputs)) problems.push(`${label}: missing required input "${name}"`);
    }
    for (const [name, val] of Object.entries(node.inputs)) {
      const def = req[name] || opt[name];
      if (!def || Array.isArray(val)) continue; // links or unknown extras are fine
      const options = Array.isArray(def[0]) ? def[0] : def[1]?.options;
      if (Array.isArray(options) && typeof val === 'string' && node.class_type !== 'LoadImage' && !options.includes(val)) {
        problems.push(`${label}: "${val}" is not available for "${name}" (put the file in the matching ComfyUI models folder)`);
      }
    }
  }
  return problems;
}

export async function queue(base, graph) {
  ensureSocket(base);
  try {
    const r = await req(base, '/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: graph, client_id: CLIENT_ID }),
    });
    const j = await r.json();
    return j.prompt_id;
  } catch (e) {
    // Surface ComfyUI's node_errors in readable form
    try {
      const j = JSON.parse(e.body);
      const lines = [j.error?.message || 'Prompt rejected'];
      for (const [nid, ne] of Object.entries(j.node_errors || {})) {
        for (const er of ne.errors || []) lines.push(`#${nid} ${ne.class_type}: ${er.message} ${er.details || ''}`);
      }
      throw new Error(lines.join('\n'));
    } catch (inner) {
      if (inner instanceof SyntaxError) throw e;
      throw inner;
    }
  }
}

export async function waitFor(base, promptId, onProgress, timeoutMs = 45 * 60_000) {
  const start = Date.now();
  let missing = 0;
  ensureSocket(base);
  while (Date.now() - start < timeoutMs) {
    const r = await req(base, `/history/${promptId}`);
    const h = (await r.json())[promptId];
    if (h) {
      const st = h.status || {};
      if (st.status_str === 'error') {
        const msg = (st.messages || []).find(([t]) => t === 'execution_error')?.[1];
        throw new Error(msg ? `${msg.node_type}: ${msg.exception_message}` : 'ComfyUI execution error');
      }
      if (st.completed || Object.keys(h.outputs || {}).length) {
        const images = [];
        for (const out of Object.values(h.outputs || {})) {
          // video nodes report their files as videos or (oddly) gifs
          for (const im of [...(out.images || []), ...(out.videos || []), ...(out.gifs || [])]) if (im.type === 'output') images.push(im);
        }
        return images;
      }
    } else {
      try {
        const q = await (await req(base, '/queue')).json();
        const pending = (q.queue_pending || []).findIndex((x) => x[1] === promptId);
        const running = (q.queue_running || []).some((x) => x[1] === promptId);
        // neither finished nor queued for a while → ComfyUI was restarted and forgot the job
        missing = running || pending >= 0 ? 0 : missing + 1;
        if (missing > 20) throw new Error('ComfyUI no longer has this job (it was probably restarted)');
        const p = progress.get(promptId);
        const secs = Math.round((Date.now() - start) / 1000);
        const t = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
        onProgress?.(running
          ? (p?.max > 1 ? `Sampling step ${p.value}/${p.max} · ${t}` : `Loading models / encoding · ${t}`)
          : pending >= 0 ? `Queued (position ${pending + 1})` : 'Waiting…');
      } catch {}
    }
    await new Promise((res) => setTimeout(res, 1000));
  }
  throw new Error('Timed out waiting for ComfyUI');
}

export async function fetchImage(base, im) {
  const q = new URLSearchParams({ filename: im.filename, subfolder: im.subfolder || '', type: im.type || 'output' });
  const r = await req(base, `/view?${q}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Stop one prompt: drop it from the queue, and interrupt only if it is the one running. */
export async function cancelPrompt(base, promptId) {
  try {
    await req(base, '/queue', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ delete: [promptId] }) });
    const q = await (await req(base, '/queue')).json();
    if ((q.queue_running || []).some((x) => x[1] === promptId)) await req(base, '/interrupt', { method: 'POST' });
  } catch { /* already gone */ }
}
