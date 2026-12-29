// Copy the source, and only the source, into a folder ready to become a public repository.
// It publishes nothing. Run:  node tools/make_repo.mjs [output folder]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, publicReadme, privateThings } from './clean.mjs';

const OUT = path.resolve(process.argv[2] || path.join(ROOT, '..', 'setterstage-clean-source'));
if (fs.existsSync(OUT)) { console.error(`${OUT} already exists. Move it away or pass another folder.`); process.exit(1); }
for (const p of ['src', 'server', 'mcp', 'skills', 'test', 'public', 'docs', 'tools/clean.mjs', 'tools/make_release.mjs', 'tools/make_repo.mjs', 'tools/get_ffmpeg.mjs', 'tools/licences', 'index.html', 'vite.config.js', 'package.json', 'package-lock.json', 'SetterStage.bat', 'LICENSE']) if (fs.existsSync(path.join(ROOT, p))) fs.cpSync(path.join(ROOT, p), path.join(OUT, p), { recursive: true });
fs.rmSync(path.join(OUT, 'server', 'magnificMcp.js'), { force: true }); // see make_release.mjs
fs.writeFileSync(path.join(OUT, 'README.md'), publicReadme({ repo: true }).trimEnd() + '\n');
fs.writeFileSync(path.join(OUT, '.gitignore'), 'node_modules\ndist\ndata\nruntime\n*.log\n.env\n');
fs.writeFileSync(path.join(OUT, '.gitattributes'), '* text=auto eol=lf\n*.bat text eol=crlf\n');
fs.writeFileSync(path.join(OUT, '.mcp.json'), JSON.stringify({ mcpServers: { setterstage: { command: 'node', args: ['mcp/setterstage-mcp.js'] } } }, null, 2) + '\n');
fs.cpSync(path.join(ROOT, 'skills'), path.join(OUT, '.claude', 'skills'), { recursive: true }); // Claude Code finds it when the folder is opened
const found = privateThings(OUT);
if (found.length) { console.error('\nSTOP. Private material in the folder:\n' + found.join('\n')); process.exit(1); }
console.log(`Clean source: ${OUT}`);
