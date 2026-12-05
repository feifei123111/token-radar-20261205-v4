// Nightwatch Radar — entrypoint for the make.fun token-radar-01 competition.
//
// What a run does, in order:
//   1. locate the sealed snapshot (default /input/snapshot.json, or --input <file|dir>);
//   2. rank the snapshot's pre-token protocols with the model in lib/model.ts;
//   3. refuse to ship a board the gate in lib/model.ts rejects;
//   4. write board.json and data.js, then copy dashboard/ and screenshots/ across;
//   5. write dossier.json LAST — the scorer rebuilds it from the same output folder
//      and compares bytes, so nothing may be written after it.
// Node 22, standard library only, no network. Outside the grader's container,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** Caps from the scorer's reference/gate.json: the text cap shapes the dossier's bytes, the rest refuse. */
const CAPS = {
  textBytes: 65_536,
  shots: { count: 4, bytes: 524_288 },
  dashboard: { files: 400, bytes: 4_194_304 },
} as const;

/** A screenshot's file name: letters, digits and . _ -, 1 to 128 characters. */
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** Read one --name flag (either "--name value" or "--name=value"), else the fallback. */
function flagValue(name: string, fallback: string): string {
  const argv = process.argv;
  const spaced = argv.indexOf(`--${name}`);
  if (spaced >= 0 && spaced + 1 < argv.length) return argv[spaced + 1]!;
  const joined = argv.find((a) => a.startsWith(`--${name}=`));
  return joined === undefined ? fallback : joined.slice(name.length + 3);
}

/** Stop the run with a message on stderr and the given exit code. */
function fail(code: number, message: string): never {
  process.stderr.write(`nightwatch radar: ${message}\n`);
  process.exit(code);
}

/** Resolve the snapshot path: a .json argument is the file itself, anything else is its directory. */
function snapshotPath(): string {
  const given = flagValue('input', '/input');
  const file = given.endsWith('.json') ? given : join(given, 'snapshot.json');
  if (!existsSync(file)) {
    fail(2, `no snapshot at ${file}: pass --input <snapshot.json|directory> or mount the sealed /input`);
  }
  return file;
}

/** Copy a directory's regular files into the output, skipping dotfiles; returns the names copied. */
function copyTree(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const source = join(from, name);
    if (!statSync(source).isFile()) continue;
    copyFileSync(source, join(to, name));
    names.push(name);
  }
  return names;
}

/** The screenshots are part of the judged artifact: 3 or 4 of them, each with a clean file name. A bad set fails the run rather than shipping a thin entry. */
function checkShots(names: string[]): void {
  if (names.length < 3 || names.length > CAPS.shots.count) {
    fail(1, `screenshots/ holds ${names.length} images: hand in 3 or 4, the board, a detail view and a filtered view`);
  }
  for (const name of names) {
    if (!SHOT_NAME.test(name)) {
      fail(1, `screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
    }
  }
}

function run(): void {
  const snapshot = parseSnapshot(readFileSync(snapshotPath(), 'utf8'));
  const { board, radar } = buildRadar(snapshot);

  const issue = boardIssue(board, snapshot);
  if (issue !== null) fail(1, `the model wrote a board the gate refuses: ${issue}`);

  const out = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
  writeFileSync(join(out, 'data.js'), dataScript(radar));

  const dashFiles = copyTree(join(repoRoot, 'dashboard'), join(out, 'dashboard'));
  const shots = copyTree(join(repoRoot, 'screenshots'), join(out, 'screenshots'));
  checkShots(shots);

  // Written last on purpose: the scorer rebuilds the dossier from this folder and compares bytes.
  const dossier = buildDossier(out, {
    text_max_bytes: CAPS.textBytes,
    screenshots: { max: CAPS.shots.count, max_bytes: CAPS.shots.bytes },
    dashboard: { max_files: CAPS.dashboard.files, max_bytes: CAPS.dashboard.bytes },
  });
  writeFileSync(join(out, 'dossier.json'), dossier);

  const c = radar.counts;
  process.stdout.write(
    `nightwatch radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows ranked (${c.early} early, ${c.set_aside} products set aside, ${radar.live.length} live set apart)\n` +
      `nightwatch radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
  );
}

run();
