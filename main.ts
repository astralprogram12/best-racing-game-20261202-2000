// Cinderline GP — the entry program (Node 22, standard library only).
// It copies this directory's game/ and screenshots/ to /output and writes
// /output/dossier.json with the vendored make.fun library. Outside the
// grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Before the dossier, it validates every screenshot deterministically
// (PNG/JPEG magic, pixel dimensions, byte cap) so a bad capture fails
// here, loudly, instead of at the scorer.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const SCREENSHOT_MAX_BYTES = 262144;
const SCREENSHOT_LONG_MAX = 1280;
const SCREENSHOT_SHORT_MIN = 480;

/** Pixel dimensions of a PNG or JPEG buffer (null when unreadable). */
export function shotDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc2) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  return null;
}

/**
 * Every screenshot refusal, one line each: a missing or unreadable file, a
 * bad name, a byte over the cap, or pixel dimensions outside the gate
 * (long side at most 1280, short side at least 480).
 */
export function screenshotRefusals(dir: string): string[] {
  const found: string[] = [];
  const shotsDir = join(dir, 'screenshots');
  let names: string[] = [];
  try {
    names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    return ['dossier: screenshots/ is missing or not a directory'];
  }
  if (names.length === 0) found.push('dossier: screenshots/ holds no image');
  if (names.length > 4) found.push(`dossier cap: screenshots/ has ${names.length} files (max 4)`);
  for (const name of names) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > SCREENSHOT_MAX_BYTES) {
      found.push(`dossier cap: screenshots/${name} is ${bytes.toLocaleString('en-US')} bytes (max ${SCREENSHOT_MAX_BYTES.toLocaleString('en-US')})`);
    }
    const fd = openSync(path, 'r');
    const head = Buffer.alloc(65536);
    let read = 0;
    try { read = readSync(fd, head, 0, 65536, 0); } finally { closeSync(fd); }
    const dims = shotDimensions(head.subarray(0, read));
    if (!dims) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
      continue;
    }
    const long = Math.max(dims.width, dims.height);
    const short = Math.min(dims.width, dims.height);
    if (long > SCREENSHOT_LONG_MAX) found.push(`dossier cap: screenshots/${name} is ${dims.width}x${dims.height} (long side max ${SCREENSHOT_LONG_MAX})`);
    if (short < SCREENSHOT_SHORT_MIN) found.push(`dossier cap: screenshots/${name} is ${dims.width}x${dims.height} (short side min ${SCREENSHOT_SHORT_MIN})`);
  }
  return found;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// Deterministic screenshot validation: refuse a bad capture before the
// dossier is built, so the failure is local and readable.
const shotProblems = screenshotRefusals(here);
if (shotProblems.length > 0) {
  console.error(['main.ts: screenshots fail validation:', ...shotProblems.map((line) => `  ${line}`)].join('\n'));
  process.exitCode = 1;
} else {
  const caps: DossierCaps = {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    console.log(`main.ts: wrote ${join(out, 'dossier.json')} (${shotProblems.length === 0 ? 'screenshots ok' : ''})`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(refusalReport(out, 'game', caps, err));
    process.exitCode = 1;
  }
}

// ---- dossier refusals (own walk; buildDossier stops at its first) ----

function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const treeDir = join(dir, root);
  const isDirectory = (path: string): boolean => {
    try { return lstatSync(path).isDirectory(); } catch { return false; }
  };
  if (!isDirectory(treeDir)) {
    found.push(`dossier: ${root}/ is missing or not a directory`);
    return found;
  }
  let entries = 0;
  let total = 0;
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    let listing: ReturnType<typeof readdirSync> = [];
    try { listing = readdirSync(rel === '' ? treeDir : join(treeDir, rel), { withFileTypes: true }); } catch { found.push(`dossier: ${root}/${rel} cannot be read`); continue; }
    for (const e of listing) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
        found.push(`dossier cap: ${root}/${path} is a path of ${n(Buffer.byteLength(path))} bytes`);
      }
      entries++;
      const st = lstatSync(join(treeDir, path));
      if (st.isDirectory()) stack.push(path);
      else if (st.isFile()) {
        total += st.size;
        if (path === 'index.html' && st.size > INDEX_HTML_MAX_BYTES) {
          found.push(`dossier cap: ${root}/index.html is ${n(st.size)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
        }
      } else found.push(`dossier: ${root}/${path} is a symbolic link or special file`);
    }
  }
  if (entries > (caps.game_max_files ?? 993)) found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(caps.game_max_files ?? 993)})`);
  if (total > (caps.game_max_bytes ?? 50331648)) found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(caps.game_max_bytes ?? 50331648)})`);
  return found;
}

function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try { found = [...dossierRefusals(dir, root, caps), ...screenshotRefusals(dir)]; } catch { /* fall through */ }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} reason${found.length === 1 ? '' : 's'}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
