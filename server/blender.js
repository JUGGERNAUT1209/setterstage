// Blender, if the user has it: Setter Stage hands it the shot and it renders for free on this computer.
// Blender is a separate program that the user installs. Nothing of it is included or linked here.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'blender_shot.py');
const isBlender = (f) => /^blender(-launcher)?(\.exe)?$/i.test(path.basename(f)) && fs.existsSync(f);

/** blender.exe: the saved place first (the file or its folder), then the usual ones. */
export function detect(saved) {
  if (saved) for (const f of [saved, path.join(saved, 'blender.exe'), path.join(saved, 'blender')]) if (isBlender(f) && fs.statSync(f).isFile()) return f;
  const base = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Blender Foundation');
  if (fs.existsSync(base)) {
    const v = (d) => parseFloat(/[\d.]+/.exec(d)?.[0]) || 0;
    for (const d of fs.readdirSync(base).sort((a, b) => v(b) - v(a))) { const f = path.join(base, d, 'blender.exe'); if (fs.existsSync(f)) return f; }
  }
  try { const f = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['blender'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)[0].trim(); if (isBlender(f)) return f; } catch { /* not on the path */ }
  return null;
}
const args = (file) => ['--factory-startup', '--disable-autoexec', '--python-exit-code', '3', '--python', SCRIPT, '--', file];
/** Show the shot in Blender itself, to go on by hand. */
export function open(exe, file) { spawn(exe, args(file), { detached: true, stdio: 'ignore' }).unref(); }
/** Render without a window. `job.kill` stops it. */
export function render(exe, file, job, frames) {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, ['--background', ...args(file)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '', done = 0;
    const read = (d) => {
      const t = String(d);
      tail = (tail + t).slice(-3000);
      done += (t.match(/Saved:/g) || []).length;
      if (done) job.progress = frames > 1 ? `Blender: frame ${Math.min(done, frames)} of ${frames}` : 'Blender: saving';
    };
    p.stdout.on('data', read); p.stderr.on('data', read);
    p.on('error', reject);
    job.kill = () => p.kill();
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Blender stopped: ${/(?:Error|Exception): .*/.exec(tail)?.[0] || `code ${code}`}`))));
  });
}
