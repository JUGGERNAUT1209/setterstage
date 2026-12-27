// Find a ComfyUI install and run it in the background, so the user never has to start it by hand.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { DATA_DIR, readJson, writeJson } from './storage.js';

const PID_FILE = 'comfy-process.json';
const LOG = path.join(DATA_DIR, 'comfyui.log');
const ex = (p) => { try { return fs.existsSync(p); } catch { return false; } };

/** Recognise the common layouts: ComfyUI Desktop, the portable build, and a git checkout. */
function layout(dir) {
  if (!dir || !ex(dir)) return null;
  const j = (...p) => path.join(dir, ...p);
  // ComfyUI Desktop: <dir>\.venv + <dir>\resources\ComfyUI\main.py
  if (ex(j('.venv', 'Scripts', 'python.exe')) && ex(j('resources', 'ComfyUI', 'main.py'))) {
    const args = [j('resources', 'ComfyUI', 'main.py'), '--base-directory', dir];
    const fe = j('resources', 'ComfyUI', 'web_custom_versions', 'desktop_app');
    if (ex(fe)) args.push('--front-end-root', fe);
    return { dir, kind: 'desktop', python: j('.venv', 'Scripts', 'python.exe'), args, cwd: j('resources', 'ComfyUI') };
  }
  // Portable: <dir>\python_embeded + <dir>\ComfyUI\main.py
  if (ex(j('python_embeded', 'python.exe')) && ex(j('ComfyUI', 'main.py'))) {
    return { dir, kind: 'portable', python: j('python_embeded', 'python.exe'), args: ['-s', j('ComfyUI', 'main.py'), '--windows-standalone-build'], cwd: dir };
  }
  // Git checkout with a venv
  for (const v of ['.venv', 'venv']) {
    for (const py of [j(v, 'Scripts', 'python.exe'), j(v, 'bin', 'python')]) {
      if (ex(py) && ex(j('main.py'))) return { dir, kind: 'source', python: py, args: [j('main.py')], cwd: dir };
    }
  }
  return null;
}

/** Installs made by the newer Comfy Desktop app, which keeps its own list and a shared models folder. */
function desktopInstalls() {
  const root = path.join(process.env.APPDATA || '', 'Comfy Desktop');
  let list = [];
  try { list = JSON.parse(fs.readFileSync(path.join(root, 'installations.json'), 'utf8')); } catch { return []; }
  return (Array.isArray(list) ? list : []).filter((x) => x.installPath).map((x) => {
    const j = (...p) => path.join(x.installPath, ...p);
    const python = [j('ComfyUI', '.venv', 'Scripts', 'python.exe'), j('standalone-env', 'python.exe')].find(ex);
    if (!python || !ex(j('ComfyUI', 'main.py'))) return null;
    const args = ['-s', j('ComfyUI', 'main.py')];
    const models = path.join(root, 'instance-model-paths', `${x.id}.yaml`);
    if (ex(models)) args.push('--extra-model-paths-config', models);
    return { dir: x.installPath, kind: 'comfy-desktop', python, args, cwd: j('ComfyUI') };
  }).filter(Boolean);
}

export function detect(preferred) {
  const home = process.env.USERPROFILE || process.env.HOME || '';
  const candidates = [
    preferred,
    'D:\\ComfyUI', 'C:\\ComfyUI', 'E:\\ComfyUI',
    path.join(home, 'Documents', 'ComfyUI'), path.join(home, 'ComfyUI'),
    'D:\\ComfyUI_windows_portable', 'C:\\ComfyUI_windows_portable',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'ComfyUI'),
  ].filter(Boolean);
  const own = desktopInstalls();
  const want = preferred && path.resolve(preferred).toLowerCase();
  if (want) { const hit = own.find((l) => [l.dir, l.cwd].some((d) => path.resolve(d).toLowerCase() === want)); if (hit) return hit; }
  for (const c of candidates) { const l = layout(c); if (l) return l; }
  return own[0] || null;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** The ComfyUI process we started (if it is still running). */
export function managed() {
  const rec = readJson(PID_FILE, null);
  return rec?.pid && alive(rec.pid) ? rec : null;
}

export function start(preferred, port = 8188) {
  const m = managed();
  if (m) return { pid: m.pid, already: true, port: m.port };
  const l = detect(preferred);
  if (!l) throw new Error('ComfyUI was not found. Set its folder in Settings (the folder that contains ComfyUI.exe or main.py).');
  const out = fs.openSync(LOG, 'w');
  const child = spawn(l.python, [...l.args, '--listen', '127.0.0.1', '--port', String(port), '--disable-auto-launch'], {
    cwd: l.cwd, detached: true, windowsHide: true, stdio: ['ignore', out, out],
    // Output goes to a file, where Python would otherwise use the legacy Windows code page and
    // crash on the first emoji a custom node prints.
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  });
  child.on('error', (e) => console.error('[comfy] failed to start:', e.message));
  child.unref();
  writeJson(PID_FILE, { pid: child.pid, port, dir: l.dir, startedAt: Date.now() });
  return { pid: child.pid, port, dir: l.dir };
}

export function stop() {
  const m = managed();
  if (!m) throw new Error('ComfyUI was not started by Setter Stage, so it is left alone. Close it from its own window.');
  return new Promise((resolve) => {
    if (process.platform === 'win32') execFile('taskkill', ['/PID', String(m.pid), '/T', '/F'], () => resolve());
    else { try { process.kill(-m.pid); } catch { try { process.kill(m.pid); } catch {} } resolve(); }
  }).then(() => { writeJson(PID_FILE, {}); });
}

/** Last lines of the ComfyUI log, for error messages. */
export function logTail(lines = 12) {
  try { return fs.readFileSync(LOG, 'utf8').trim().split(/\r?\n/).slice(-lines).join('\n'); } catch { return ''; }
}
