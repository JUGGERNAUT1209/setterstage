// Assemble the Cut page's timeline into one MP4 with ffmpeg. Setter Stage ships an LGPL build in
// runtime/ffmpeg, which has no x264, so the video encoder is chosen from what is there.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, publicPath, uid } from './storage.js';
import { lookMatrices, ffMatrix, voiceSpans, duckExpr } from './cutMath.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let found; // undefined = not looked yet
const run = (cmd, args) => new Promise((res) => execFile(cmd, args, { windowsHide: true, maxBuffer: 4e6 }, (e, out, err) => res({ ok: !e, text: `${out}${err}` })));

export async function ffmpegPath() {
  if (found) return found;
  for (const c of [process.env.FFMPEG_PATH, path.join(ROOT, 'runtime', 'ffmpeg', 'ffmpeg.exe'), path.join(ROOT, 'runtime', 'ffmpeg.exe'), 'ffmpeg'].filter(Boolean)) {
    if ((await run(c, ['-version'])).ok) return (found = c);
  }
  return null;
}

/** Encoders to try, best first. A listed one can still fail (no Media Foundation on Windows N), so each is tried for real. */
export const ENCODERS = (rate) => [
  ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18'],
  ['-c:v', 'h264_mf', '-b:v', rate],
  ['-c:v', 'libopenh264', '-b:v', rate],
  ['-c:v', 'mpeg4', '-q:v', '2'],
];
let encoder; // index into ENCODERS that works here
async function pickEncoder(ff) {
  if (encoder !== undefined) return encoder;
  for (const [i, e] of ENCODERS('4M').entries()) {
    if ((await run(ff, ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:r=24:d=0.5', ...e, '-pix_fmt', 'yuv420p', '-f', 'null', '-'])).ok) return (encoder = i);
  }
  throw new Error('This copy of ffmpeg cannot write MP4 video.');
}

const n3 = (x) => +(+x).toFixed(3);
const tempo = (s) => { const out = []; let r = s; while (r < 0.5) { out.push('atempo=0.5'); r /= 0.5; } if (r !== 1) out.push(`atempo=${n3(r)}`); return out.map((x) => `${x},`).join(''); };
const STEREO = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';

/**
 * items: [{ file, kind: 'clip'|'still', in, dur, speed, mix, fadeIn, fadeOut, look, vol, untagged }] → { args, total }
 * untagged: the clip does not say which colours it uses, so read it the way the browser's preview does.
 * (pure, so it can be tested). `dur` is time on the timeline; `mix` dissolves from the item before,
 * which runs on underneath, so nothing changes length.
 * audio: keep the clips' own sound. music: { file, gain, duck }. voice: [{ file, at, duration, gain }]. effects: { file, gain }.
 * level: bring the finished sound to the loudness online players expect.
 */
export function cutArgs(items, { width, height, fps, audio, music, voice = [], effects, level }, hasAudio, outFile, venc = ENCODERS('12M')[0]) {
  const args = ['-y', '-hide_banner'], chains = [];
  let n = 0, total = 0, acc = null, group = [];
  const starts = items.map((it) => { const at = total; total += Math.max(0.1, +it.dur || 3); return at; });
  const flush = () => { // join what has gathered so far with straight cuts
    if (!group.length) return;
    const id = `g${group[0]}`;
    chains.push(`${group.map((i) => `[v${i}]${audio ? `[a${i}]` : ''}`).join('')}concat=n=${group.length}:v=1:a=${audio ? 1 : 0}[${id}r]${audio ? `[${id}a]` : ''}`, `[${id}r]settb=AVTB,fps=${fps}[${id}]`);
    group = [];
    return id;
  };
  const mixIn = (id, i) => { // dissolve the gathered group onto everything before it
    if (acc === null) { acc = id; return; }
    const d = n3(items[i].mix), out = `m${i}`;
    chains.push(`[${acc}][${id}]xfade=transition=fade:duration=${d}:offset=${n3(starts[i])},settb=AVTB,fps=${fps}[${out}]`);
    if (audio) chains.push(`[${acc}a][${id}a]acrossfade=d=${d}:c1=qsin:c2=qsin[${out}a]`);
    acc = out;
  };
  let first = 0;
  items.forEach((it, i) => {
    const dur = Math.max(0.1, +it.dur || 3), speed = it.kind === 'still' ? 1 : +it.speed || 1;
    const long = n3(dur + (items[i + 1]?.mix || 0)); // runs on under the dissolve that follows
    if (it.kind === 'still') args.push('-loop', '1', '-framerate', String(fps), '-t', String(long), '-i', it.file);
    else args.push('-ss', String(Math.max(0, +it.in || 0)), '-t', String(n3(long * speed)), '-i', it.file);
    const v = n++, looks = lookMatrices(it.look);
    const fi = +it.fadeIn || 0, fo = +it.fadeOut || 0;
    chains.push([
      `[${v}:v]${speed !== 1 ? `setpts=(PTS-STARTPTS)/${speed},` : ''}fps=${fps}`,
      `scale=${width}:${height}:force_original_aspect_ratio=decrease${it.untagged ? ':in_color_matrix=bt709' : ''}:out_color_matrix=bt709:out_range=tv,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`,
      looks && `scale=in_color_matrix=bt709:in_range=tv,format=rgba,${looks.map(ffMatrix).join(',')},scale=out_color_matrix=bt709:out_range=tv`,
      // hold the last frame if a clip is shorter than its slot, so the cut keeps its timing
      `format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv,tpad=stop_mode=clone:stop_duration=${long},trim=duration=${long},setpts=PTS-STARTPTS`,
      fi && `fade=t=in:st=0:d=${n3(fi)}`,
      fo && `fade=t=out:st=${n3(dur - fo)}:d=${n3(fo)}`,
    ].filter(Boolean).join(',') + `,settb=AVTB[v${i}]`);
    if (audio) {
      const gain = Number.isFinite(+it.vol) && it.vol !== null ? Math.min(2, Math.max(0, +it.vol)) : 1;
      if (it.kind !== 'still' && hasAudio[i] && gain > 0) chains.push(`[${v}:a]${STEREO},asetpts=PTS-STARTPTS,${tempo(speed)}volume=${gain},apad=whole_dur=${long},atrim=duration=${long},asetpts=PTS-STARTPTS${fi ? `,afade=t=in:st=0:d=${n3(fi)}` : ''}${fo ? `,afade=t=out:st=${n3(dur - fo)}:d=${n3(fo)}` : ''}[a${i}]`);
      else chains.push(`anullsrc=r=48000:cl=stereo,${STEREO},atrim=duration=${long}[a${i}]`);
    }
    if (it.mix && i) { mixIn(flush(), first); first = i; }
    group.push(i);
  });
  mixIn(flush(), first);
  const beds = audio ? [`[${acc}a]`] : [];
  if (music) {
    args.push('-i', music.file);
    const fade = Math.min(1, total / 4), gain = Math.min(2, Math.max(0, Number.isFinite(+music.gain) ? +music.gain : 1));
    const spans = music.duck === false ? [] : voiceSpans(voice, total);
    chains.push(`[${n++}:a]${STEREO},apad=whole_dur=${n3(total)},atrim=duration=${n3(total)},asetnsamples=n=480:p=0,volume='${duckExpr(gain, spans)}'${spans.length ? ':eval=frame' : ''},afade=t=out:st=${n3(total - fade)}:d=${n3(fade)}[music]`);
    beds.push('[music]');
  }
  voice.forEach((x, i) => {
    if ((x.at || 0) >= total) return;
    args.push('-i', x.file);
    chains.push(`[${n++}:a]${STEREO},volume=${Math.min(2, Math.max(0, Number.isFinite(+x.gain) ? +x.gain : 1))},adelay=${Math.round((x.at || 0) * 1000)}:all=1,apad=whole_dur=${n3(total)},atrim=duration=${n3(total)}[voice${i}]`);
    beds.push(`[voice${i}]`);
  });
  if (effects) {
    args.push('-i', effects.file);
    chains.push(`[${n++}:a]${STEREO},volume=${Math.min(2, Math.max(0, Number.isFinite(+effects.gain) ? +effects.gain : 1))},apad=whole_dur=${n3(total)},atrim=duration=${n3(total)}[effects]`);
    beds.push('[effects]');
  }
  const sound = beds.length > 0;
  if (sound) {
    const last = `${level ? 'loudnorm=I=-14:TP=-1.5:LRA=11,' : ''}alimiter=limit=0.95:level=false,${STEREO},atrim=duration=${n3(total)}[a]`;
    chains.push(beds.length > 1 ? `${beds.join('')}amix=inputs=${beds.length}:duration=first:normalize=0,${last}` : `${beds[0]}${last}`);
  }
  args.push('-filter_complex', chains.join(';'), '-map', `[${acc}]`);
  if (sound) args.push('-map', '[a]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000');
  args.push('-t', String(n3(total)), ...venc, '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', outFile);
  return { args, total };
}

/**
 * Set a finished film to the loudness online players expect with one steady change of volume. (loudnorm in a single
 * pass turns quiet scenes up as it goes, which flattens the film.) The picture is copied as it is.
 */
export async function evenLoudness(ff, from, to, target = -14) {
  const said = (await run(ff, ['-hide_banner', '-nostats', '-i', from, '-map', '0:a', '-af', 'ebur128', '-f', 'null', '-'])).text, now = +/Integrated loudness:\s+I:\s+(-?[\d.]+) LUFS/.exec(said)?.[1];
  const db = Number.isFinite(now) && now > -60 ? Math.min(30, target - now) : 0;
  const r = await run(ff, ['-y', '-v', 'error', '-i', from, '-map', '0:v', '-map', '0:a', '-c:v', 'copy', '-af', `volume=${db.toFixed(2)}dB,alimiter=limit=0.84:level=false`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', to]);
  if (!r.ok) throw new Error(`ffmpeg stopped: ${r.text.trim().split(/\r?\n/).slice(-3).join(' ')}`);
}

export async function renderCut(job, { projectId, name, items, width, height, fps, audio, music, voice, effects, level }) {
  const ff = await ffmpegPath();
  if (!ff) throw new Error('The video exporter (ffmpeg) is missing from the runtime folder. Run tools/get_ffmpeg.mjs, or install ffmpeg.');
  if (!items?.length) throw new Error('The cut is empty.');
  const list = items.map((it) => ({ ...it, file: publicPath(it.url) }));
  for (const it of list) if (!fs.existsSync(it.file)) throw new Error(`Missing file: ${it.url}`);
  const track = music?.url ? { file: publicPath(music.url), gain: music.gain, duck: music.duck } : null;
  if (track && !fs.existsSync(track.file)) throw new Error('The music track is missing from the data folder. Add it again.');
  const fx = effects?.url ? { file: publicPath(effects.url), gain: effects.gain } : null;
  if (fx && !fs.existsSync(fx.file)) throw new Error('The sound effects are missing from the data folder. Remove them on the Cut page, or have them made again.');
  const voices = (voice || []).map((v) => ({ file: publicPath(v.url), at: Math.max(0, +v.at || 0), duration: +v.duration || 0, gain: v.gain }));
  if (voices.some((v) => !fs.existsSync(v.file))) throw new Error('A voice clip is missing from the data folder. Add it again.');
  const hasAudio = await Promise.all(list.map(async (it) => {
    if (it.kind === 'still') return false;
    const about = (await run(ff, ['-hide_banner', '-i', it.file])).text;
    it.untagged = !/Video:.*\b(bt709|smpte170m|bt470bg|bt2020)/.test(about);
    return /Stream #.*Audio:/.test(about);
  }));
  const dir = path.join(DATA_DIR, 'outputs', String(projectId).replace(/\W/g, '') || 'misc', 'cuts');
  fs.mkdirSync(dir, { recursive: true });
  const file = `${(name || 'cut').replace(/[^\w.-]+/g, '_').slice(0, 50)}_${uid().slice(0, 6)}.mp4`;
  const even = (v, d) => Math.max(2, Math.round((+v || d) / 2) * 2);
  const size = { width: even(width, 1920), height: even(height, 1080), fps: Math.min(60, Math.max(12, +fps || 24)) };
  const venc = ENCODERS(`${Math.round(Math.min(40, Math.max(3, size.width * size.height * size.fps * 0.32 / 1e6)))}M`)[await pickEncoder(ff)];
  const final = path.join(dir, file), first = path.join(dir, `${file}.part.mkv`);
  const { args, total } = cutArgs(list, { ...size, audio, music: track, voice: voices, effects: fx }, hasAudio, final, venc);
  const two = level && args.includes('[a]'); // sound to set: write it uncompressed first
  if (two) { args[args.indexOf('aac')] = 'pcm_s16le'; args.splice(args.indexOf('-b:a'), 2); args.splice(args.indexOf('-movflags'), 2); args[args.length - 1] = first; }
  await new Promise((resolve, reject) => {
    const p = spawn(ff, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    job.kill = () => p.kill();
    let tail = '';
    p.stderr.on('data', (d) => {
      tail = (tail + d).slice(-3000);
      const t = [...String(d).matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
      if (t) job.progress = `Rendering ${Math.min(99, Math.round(((+t[1] * 3600 + +t[2] * 60 + +t[3]) / total) * 100))}%`;
    });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped: ${tail.trim().split(/\r?\n/).slice(-3).join(' ')}`))));
  }).then(() => two && job.status !== 'error' && evenLoudness(ff, first, final)).finally(() => two && fs.rmSync(first, { force: true, maxRetries: 5, retryDelay: 100 }));
  return `/files/outputs/${path.basename(path.dirname(dir))}/cuts/${file}`;
}

/** A sound file as interleaved stereo samples at 44.1 kHz, up to five minutes of it. */
export async function samplesOf(file) {
  if (!fs.existsSync(file)) throw Object.assign(new Error('A sound file is missing from the data folder. Upload it again.'), { status: 400 });
  const ff = await ffmpegPath(); if (!ff) throw new Error('The video exporter (ffmpeg) is missing from the runtime folder, so the sound file cannot be read.');
  const parts = [], p = spawn(ff, ['-v', 'error', '-t', '300', '-i', file, '-vn', '-ac', '2', '-ar', '44100', '-f', 'f32le', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); p.stdout.on('data', (d) => parts.push(d));
  await new Promise((ok, no) => { p.once('error', no); p.once('close', (c) => (c ? no(Object.assign(new Error('That sound file could not be read. Try MP3, WAV or M4A.'), { status: 400 })) : ok())); });
  const all = Buffer.concat(parts), out = new Float32Array(all.length >> 2); Buffer.from(out.buffer).set(all.subarray(0, out.length * 4)); return out;
}

/** Pictures (JPEG data URLs, or files on disk) → one silent MP4 in the project's outputs. */
export async function encodeFrames(projectId, frames, fps = 24, codec = 'mjpeg') {
  const ff = await ffmpegPath();
  if (!ff) throw new Error('The video exporter (ffmpeg) is missing from the runtime folder. Run tools/get_ffmpeg.mjs, or install ffmpeg.');
  const rate = Math.min(60, Math.max(8, +fps || 24));
  const dir = path.join(DATA_DIR, 'outputs', String(projectId).replace(/\W/g, '') || 'misc');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `stage_${uid()}.mp4`);
  const venc = ENCODERS('8M')[await pickEncoder(ff)];
  await new Promise((resolve, reject) => {
    const p = spawn(ff, ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', codec, '-framerate', String(rate), '-i', '-', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv', ...venc, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', file], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', reject);
    p.stdin.on('error', () => {}); // ffmpeg stopped early: its exit code says why
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped: ${err.trim()}`))));
    (async () => {
      for (const f of frames) {
        const buf = codec === 'mjpeg' ? Buffer.from(String(f).replace(/^data:image\/jpeg;base64,/, ''), 'base64') : await fs.promises.readFile(f);
        if (p.exitCode !== null) return;
        if (!p.stdin.write(buf)) await new Promise((r) => { const go = () => { p.stdin.off('drain', go); p.off('close', go); r(); }; p.stdin.once('drain', go); p.once('close', go); });
      }
      p.stdin.end();
    })().catch(reject);
  });
  return { url: `/files/outputs/${path.basename(dir)}/${path.basename(file)}`, duration: +(frames.length / rate).toFixed(3) };
}
