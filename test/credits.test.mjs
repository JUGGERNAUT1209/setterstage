// Nobody left out: every library is credited in the README, and every one that ships has its licence text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, licenceOf } from '../tools/clean.mjs';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'), credits = read('README.md').split('\n## Credits')[1].split('\n## License')[0].toLowerCase();

test('every library the project names is linked under Credits', () => {
  const pkg = JSON.parse(read('package.json')), at = { '@mediapipe/tasks-vision': 'google-ai-edge/mediapipe' };
  for (const n of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    const { repository: r } = JSON.parse(read(`node_modules/${n}/package.json`)), repo = at[n] || (r?.url || r || '').replace(/^.*github\.com[/:]/, '').replace(/\.git$/, '');
    assert.ok(repo && credits.includes(`github.com/${repo.toLowerCase()}`), `${n} (${repo}) is not credited`);
  }
});

test('every library that ships has its licence text', () => {
  const lock = JSON.parse(read('package-lock.json')).packages, without = [];
  for (const [dir, v] of Object.entries(lock)) {
    if (!dir || v.dev || v.optional || !fs.existsSync(path.join(ROOT, dir))) continue;
    if (!licenceOf(path.join(ROOT, dir), JSON.parse(read(`${dir}/package.json`)).name)) without.push(dir);
  }
  assert.deepEqual(without, []);
});

test('the licence list names the model the app downloads', () => {
  const lite = /efficientdet_lite(\d)/.exec(read('server/index.js'))[1];
  assert.ok(read('tools/clean.mjs').includes(`EfficientDet-Lite${lite} `)); assert.ok(credits.includes(`efficientdet-lite${lite} `));
});
