// Fetches the video exporter into runtime/ffmpeg: an LGPL build of FFmpeg, checked against a known
// checksum. Run it once after cloning:  node tools/get_ffmpeg.mjs   (or give it a zip you already have)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const TAG = 'autobuild-2026-12-27-12-42', NAME = 'ffmpeg-n9.1-63-g97bfcd7fe3-win64-lgpl-shared-9.1';
const URL = `https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/${TAG}/${NAME}.zip`;
const SHA256 = '261d78eceeebc076cac86ef2fb519b5780b1c7b2a8fbece34b502bed10e1529c';
const out = path.resolve(import.meta.dirname, '..', 'runtime', 'ffmpeg');

if (process.platform !== 'win32') { console.log('This build is for Windows. On other systems install ffmpeg with your package manager; Setter Stage finds it on the PATH.'); process.exit(0); }
if (fs.existsSync(path.join(out, 'ffmpeg.exe')) && !process.argv[2]) { console.log('The exporter is already in runtime/ffmpeg.'); process.exit(0); }
let zip = process.argv[2] ? fs.readFileSync(process.argv[2]) : null;
if (!zip) {
  console.log(`Downloading ${URL}`);
  const r = await fetch(URL);
  if (!r.ok) throw new Error(`The download failed (${r.status}). Builds are removed after a while: get a current "win64-lgpl-shared" build from https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases and put ffmpeg.exe and its .dll files in runtime/ffmpeg.`);
  zip = Buffer.from(await r.arrayBuffer());
}
if (crypto.createHash('sha256').update(zip).digest('hex') !== SHA256) throw new Error('The file does not match the expected checksum, so nothing was installed.');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ffmpeg-'));
try {
  fs.writeFileSync(path.join(tmp, 'f.zip'), zip);
  execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'f.zip'], { cwd: tmp });
  const bin = path.join(tmp, NAME, 'bin');
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(bin)) if (f === 'ffmpeg.exe' || f.endsWith('.dll')) fs.copyFileSync(path.join(bin, f), path.join(out, f));
  fs.copyFileSync(path.join(tmp, NAME, 'LICENSE.txt'), path.join(out, 'LICENSE.txt'));
  fs.writeFileSync(path.join(out, 'SOURCE.txt'), `FFmpeg 9.1 (LGPL v3 build, shared libraries), used unmodified as a separate program.\nBuild:  https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/tag/${TAG}\n        ${NAME}.zip\nSource: https://github.com/FFmpeg/FFmpeg (commit 97bfcd7fe3) and the build scripts at the address above.\nYou may replace these files with your own build of FFmpeg.\n`);
  console.log('The exporter is ready in runtime/ffmpeg.');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
