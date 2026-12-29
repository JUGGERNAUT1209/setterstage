// Build a clean copy of Setter Stage for someone else: the program only. No projects, sign-ins,
// client material or source. Run:  node tools/make_release.mjs [output folder]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, publicReadme, writeLicences, privateThings } from './clean.mjs';

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '..', `SetterStage-${pkg.version}`));
const NEEDED = ['express', '@modelcontextprotocol/sdk', '@fal-ai/client']; // everything else is already inside dist/
if (fs.existsSync(OUT)) { console.error(`${OUT} already exists. Move it away or pass another folder.`); process.exit(1); }

// only what is named here is copied
for (const p of ['server', 'mcp', 'skills', 'docs', 'dist', 'runtime', 'SetterStage.bat', 'LICENSE']) if (p !== 'LICENSE' || fs.existsSync(path.join(ROOT, p))) fs.cpSync(path.join(ROOT, p), path.join(OUT, p), { recursive: true });
fs.rmSync(path.join(OUT, 'server', 'magnificMcp.js'), { force: true }); // its terms do not allow it in an app given to other people; the server runs without it
fs.writeFileSync(path.join(OUT, 'README.md'), publicReadme().replace(/\n## Changing the code[\s\S]*?(?=\n## Credits)/, '').trimEnd() + '\n');
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify({ name: pkg.name, private: true, version: pkg.version, type: 'module', dependencies: Object.fromEntries(NEEDED.map((n) => [n, pkg.dependencies[n]])) }, null, 2) + '\n');
fs.cpSync(path.join(ROOT, 'skills'), path.join(OUT, '.claude', 'skills'), { recursive: true }); // for Claude Code, when this folder is opened in it
fs.writeFileSync(path.join(OUT, '.mcp.json'), JSON.stringify({ mcpServers: { setterstage: { command: './runtime/node.exe', args: ['mcp/setterstage-mcp.js'] } } }, null, 2) + '\n');
const npm = spawnSync('npm install --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline', { cwd: OUT, shell: true, stdio: 'inherit' });
if (npm.status) process.exit(npm.status);
const missing = writeLicences(OUT), found = privateThings(OUT);
if (found.length) { console.error('\nSTOP. Private material in the package:\n' + found.join('\n')); process.exit(1); }
console.log(`\nClean package: ${OUT}${missing.length ? `\nNo licence file shipped by: ${missing.join(', ')}` : ''}`);
