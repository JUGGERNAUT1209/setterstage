// Keys the user gives us. On Windows they are encrypted for this Windows account (DPAPI) before
// they touch the disk, so a copied data folder does not carry a usable key.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DATA_DIR, readJson, writeJson } from './storage.js';

const file = (name) => `${name}-key.json`;
const cache = new Map();

/** The value travels by stdin, never on a command line that other programs can read. */
function dpapi(fn, input) {
  const code = `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${fn}($b,$null,'CurrentUser')))`;
  return new Promise((resolve, reject) => {
    const p = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', code], { windowsHide: true, timeout: 20_000 }, (e, out) => (e ? reject(new Error('Windows could not protect the key')) : resolve(Buffer.from(out, 'base64'))));
    p.stdin.on('error', () => {});
    p.stdin.end(input.toString('base64'));
  });
}

export async function getSecret(name) {
  if (cache.has(name)) return cache.get(name);
  const rec = readJson(file(name), null);
  let value = null;
  if (rec?.protected) { try { value = (await dpapi('Unprotect', Buffer.from(rec.protected, 'base64'))).toString('utf8'); } catch { value = null; } }
  cache.set(name, value);
  return value;
}

/** Returns true when it was saved, false when it will only last until Setter Stage closes. */
export async function setSecret(name, value) {
  cache.set(name, value);
  if (process.platform !== 'win32') return false;
  try { writeJson(file(name), { protected: (await dpapi('Protect', Buffer.from(value, 'utf8'))).toString('base64') }); return true; } catch { return false; }
}

export function clearSecret(name) {
  cache.set(name, null);
  fs.rmSync(path.join(DATA_DIR, file(name)), { force: true });
}
