// Film styles, the one-press film and the starter films: the parts that can be checked without a picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { STYLES, MODES, DIALS, cleanSet, findStyle, styleName, styleOf } from '../src/filmstyles.js';

const root = path.resolve(import.meta.dirname, '..');
/** The browser modules, bundled so that they can be read here. */
const load = async (file) => { const r = await build({ entryPoints: [path.join(root, file)], bundle: true, write: false, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], loader: { '.jsx': 'jsx', '.css': 'empty' }, logLevel: 'silent', define: { 'import.meta.env.DEV': 'false' }, plugins: [{ name: 'no-finder', setup: (b) => { b.onResolve({ filter: /finder\.js$/ }, () => ({ path: 'finder', namespace: 'none' })); b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export const autoCheck = async () => {}, saveCheck = autoCheck, checkFrame = autoCheck;' })); } }] }); return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`); };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

test('every style is complete, and the drawing code knows it', () => {
  const ink = fs.readFileSync(path.join(root, 'src/scene/ink.js'), 'utf8');
  for (const k of MODES.filter((m) => m !== 'natural')) {
    const s = STYLES[k];
    assert.ok(s.label && s.about && s.words, k); assert.match(ink, new RegExp(`\\n  ${k}: \``), `${k} has no drawing code`);
    for (const d of s.uses) { assert.ok(DIALS[d], `${k} ${d}`); assert.ok(s.set[d] >= DIALS[d][1] && s.set[d] <= DIALS[d][2], `${k} ${d} is out of range`); }
    assert.ok(!s.uses.includes('tex') || s.tex, `${k} does not say what its texture is`);
    for (const c of Object.values(s.set).filter((v) => typeof v === 'string')) assert.match(c, /^#[0-9a-f]{6}$/i);
  }
});
test('a stored style is cleaned: known settings only, inside their range', () => {
  assert.deepEqual(cleanSet('noir', { con: 99, line: 2, ink: 'red', paper: '#ffffff', nonsense: 1 }), { con: DIALS.con[2], paper: '#ffffff' });
  assert.equal(styleOf(null), null); assert.equal(styleOf({ base: 'natural' }), null); assert.equal(styleOf({ base: 'gone' }), null);
  assert.equal(styleOf({ base: 'cel', set: { line: 2 } }).line, 2); assert.equal(styleOf({ base: 'cel', set: { line: 2 } }).sat, STYLES.cel.set.sat);
});
test('styles are found by name, the user’s own first', () => {
  const own = [{ name: 'Noir', base: 'pencil', set: { line: 2 } }];
  assert.equal(findStyle('NOIR').base, 'noir'); assert.equal(findStyle('noir', own).base, 'pencil'); assert.equal(findStyle('watercolour').base, 'watercolour'); assert.equal(findStyle('oil paint'), null);
  assert.equal(styleName({ base: 'cel', name: 'Mine' }), 'Mine'); assert.equal(styleName(null), 'Natural');
});

const shot = (id, over = {}) => ({ id, name: id, sceneId: 's', aspect: '16:9', actors: [{ id: 'a', characterId: 'c' }], props: [], outputs: [], video: { duration: 2 }, ...over });
const film = await load('src/makeFilm.js');
const lib = { characters: [{ id: 'c', name: 'A', color: '#fff' }], props: [] };
const plan = (shots, o, filmStyle) => film.filmPlan({ project: { id: 'p', scenes: [{ id: 's', name: 'S' }], shots, filmStyle }, library: lib }, o).map((p) => p.what);
const rec = (s, quality = 'full', style) => ({ url: '/r.mp4', kind: 'video', pipeline: 'Stage playblast', quality, stamp: film.stampOf(s, lib, { filmStyle: style }) });

test('only shots that changed are recorded again', () => {
  const a = shot('1'); a.outputs = [rec(a)];
  assert.deepEqual(plan([a]), ['ready']);
  assert.deepEqual(plan([{ ...a, actors: [{ id: 'a', characterId: 'c', mood: 'happy' }] }]), ['record'], 'the acting changed');
  assert.deepEqual(plan([a], {}, { base: 'noir', set: {} }), ['record'], 'the style changed');
  assert.deepEqual(plan([{ ...a, name: 'Another name', prompt: 'x' }]), ['ready'], 'a new name does not show in the picture');
});
test('a draft does not pass for the full film, but a full recording serves a draft', () => {
  const a = shot('1'); a.outputs = [rec(a, 'draft')];
  assert.deepEqual(plan([a], { quality: 'full' }), ['record']); assert.deepEqual(plan([a], { quality: 'draft' }), ['ready']);
  const b = shot('2'); b.outputs = [rec(b)]; assert.deepEqual(plan([b], { quality: 'draft' }), ['ready']);
});
test('finished clips are kept unless the user says otherwise, empty and left-out shots are skipped', () => {
  const clip = shot('1', { outputs: [{ url: '/mine.mp4', kind: 'video', pipeline: 'fal' }] });
  assert.deepEqual(plan([clip]), ['keep']); assert.deepEqual(plan([clip], { mine: false }), ['record']);
  assert.deepEqual(plan([shot('2', { actors: [] }), shot('3', { cut: { skip: true } }), shot('4', { actors: [], outputs: [{ url: '/title.png' }] })]), ['skip', 'keep']);
});
test('the starter films have what they need', async () => {
  const { STARTERS, starterSeconds } = await load('src/starters.js');
  assert.ok(STARTERS.length >= 3);
  for (const s of STARTERS) {
    for (const f of ['mp3', 'jpg']) assert.ok(fs.existsSync(path.join(root, 'public/starters', `${s.id}.${f}`)), `${s.id}.${f}`);
    const names = new Set(s.cast.map((c) => c.name)), t = starterSeconds(s); assert.ok(t >= 10 && t <= 60, `${s.id} runs ${t} s`);
    assert.ok(!s.style || STYLES[s.style.base]);
    for (const x of s.shots) for (const a of x.actors || []) assert.ok(names.has(a.character) && (!a.watch || names.has(a.watch) || a.watch === 'camera'), `${s.id} ${x.name}: ${a.character}`);
  }
});
test('the agent guide only names tools that exist', () => {
  const g = fs.readFileSync(path.join(root, 'skills/setterstage/SKILL.md'), 'utf8'), mcp = fs.readFileSync(path.join(root, 'mcp/setterstage-mcp.js'), 'utf8');
  assert.match(g, /^---\nname: setterstage\n/); const tools = new Set([...mcp.matchAll(/(?:registerTool|tool)\('(\w+)'/g)].map((m) => m[1]));
  for (const [, w] of g.matchAll(/`([a-z]+_[a-z_]+)`/g)) assert.ok(tools.has(w), w);
});
