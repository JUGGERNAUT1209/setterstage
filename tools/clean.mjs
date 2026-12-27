// Shared by make_release and make_repo: the public README, the licence list and the check that
// nothing private leaves this folder.
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const publicReadme = ({ repo = false } = {}) => fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').replace(/\r\n/g, '\n').replace(/<!-- studio -->[\s\S]*?<!-- \/studio -->/g, '').replace(repo ? /<!-- \/?repo -->/g : /<!-- repo -->[\s\S]*?<!-- \/repo -->/g, '');

/** The licences of everything that ships, bundled or not. → names of packages without a licence file */
export function writeLicences(OUT) {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')).packages;
  const ff = path.join(ROOT, 'runtime', 'ffmpeg'), missing = [];
  const notes = ['Third-party software in Setter Stage', '',
    '='.repeat(78), 'FFmpeg  (LGPL-3.0-or-later), a separate program in runtime/ffmpeg, unmodified', '', fs.readFileSync(path.join(ff, 'SOURCE.txt'), 'utf8').trim(), '', fs.readFileSync(path.join(ff, 'LICENSE.txt'), 'utf8').trim(), '',
    '='.repeat(78), 'Node.js  (MIT), runtime/node.exe, unmodified', '', `Copyright Node.js contributors. Its licence, with those of the libraries inside it: https://github.com/nodejs/node/blob/${process.version}/LICENSE`, '',
    '='.repeat(78), 'EfficientDet-Lite0 people finder  (Apache-2.0), by Google', '', 'Not included. Setter Stage downloads it from Google when the user asks for the frame check.', ''];
  for (const [dir, v] of Object.entries(lock)) {
    const from = path.join(ROOT, dir);
    if (!dir || v.dev || v.optional || !fs.existsSync(from)) continue;
    const meta = JSON.parse(fs.readFileSync(path.join(from, 'package.json'), 'utf8'));
    const file = fs.readdirSync(from).find((f) => /^(licen[cs]e|copying)/i.test(f));
    if (!file) missing.push(meta.name);
    notes.push('='.repeat(78), `${meta.name} ${meta.version}  (${v.license || meta.license || 'see its repository'})`, '', file ? fs.readFileSync(path.join(from, file), 'utf8').trim() : `No licence file is included in the package. ${meta.homepage || meta.repository?.url || ''}`, '');
  }
  fs.writeFileSync(path.join(OUT, 'THIRD_PARTY_LICENSES.txt'), notes.join('\n'));
  return missing;
}

// Names that must not get out, one per line in tools/private-words.txt. That file is never copied.
const list = path.join(ROOT, 'tools', 'private-words.txt');
const words = fs.existsSync(list) ? fs.readFileSync(list, 'utf8').split(/\r?\n/).map((w) => w.trim()).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : [];
if (!words.length) console.warn('tools/private-words.txt is missing or empty, so no names were checked.');
const BAD = new RegExp([...words, 'access_token"\\s*:', 'refresh_token"\\s*:', '[A-Z]:\\\\+Users\\\\'].join('|'), 'i');
/** Everything in OUT that should not be there. */
export function privateThings(OUT) {
  const found = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name), rel = path.relative(OUT, f).replaceAll('\\', '/');
      if (e.isDirectory()) { if (d !== OUT || !/^(node_modules|runtime)$/.test(e.name)) walk(f); continue; }
      if (/oauth|settings\.json|\.env/i.test(e.name) && !/\.js$/.test(e.name)) found.push(rel);
      if (/\.(js|jsx|mjs|py|json|html|css|md|bat|txt|svg)$/.test(e.name)) { const m = BAD.exec(fs.readFileSync(f, 'utf8')); if (m) found.push(`${rel}: "${m[0]}"`); }
    }
  })(OUT);
  if (/magnific/i.test(fs.readFileSync(path.join(OUT, 'README.md'), 'utf8')) || fs.existsSync(path.join(OUT, 'server', 'magnificMcp.js'))) found.push('Magnific is still in there');
  if (fs.existsSync(path.join(OUT, 'data'))) found.push('data/ exists');
  return found;
}
