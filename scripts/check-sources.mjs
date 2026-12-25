// The source ZIP that Mozilla gets must hold only the files needed to build,
// and building from it must give the same Firefox extension. Needs `unzip`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

// Kept apart from wxt.config.ts on purpose, so that a change there is noticed here.
const EXPECTED = [
  'LICENSE',
  'SOURCE_CODE_REVIEW.md',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'wxt.config.ts',
  'entrypoints',
  'public',
  'rules',
  'src',
];
const BUILD = '.output/firefox-mv3';

const run = (command, args, cwd = '.') =>
  execFileSync(command, args, { cwd, stdio: 'inherit' });
const lines = (command, args) =>
  execFileSync(command, args, { encoding: 'utf8' }).split('\n').filter(Boolean);
const files = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();

function fail(message) {
  console.error(`check:sources failed: ${message}`);
  process.exit(1);
}

run('pnpm', ['exec', 'wxt', 'zip', '-b', 'firefox', '--mv3']);

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
const zip = resolve(`.output/${name}-${version}-sources.zip`);
const entries = lines('unzip', ['-Z1', zip]).filter((entry) => !entry.endsWith('/'));
const tracked = lines('git', ['ls-files', '--', ...EXPECTED]);

const extra = entries.filter((entry) => !tracked.includes(entry));
const missing = tracked.filter((file) => !entries.includes(file));
if (extra.length) fail(`unexpected files in the source ZIP: ${extra.join(', ')}`);
if (missing.length) fail(`files missing from the source ZIP: ${missing.join(', ')}`);

const copy = mkdtempSync(join(tmpdir(), 'locale-please-sources-'));
try {
  run('unzip', ['-q', zip, '-d', copy]);
  run('pnpm', ['install', '--frozen-lockfile'], copy);
  run('pnpm', ['build:firefox'], copy);

  const original = files(BUILD);
  const rebuilt = files(join(copy, BUILD));
  if (original.join() !== rebuilt.join()) {
    fail(`different files: ${original.join(', ')} / rebuilt: ${rebuilt.join(', ')}`);
  }
  const changed = original.filter(
    (file) =>
      !readFileSync(join(BUILD, file)).equals(readFileSync(join(copy, BUILD, file))),
  );
  if (changed.length) fail(`the rebuild differs in: ${changed.join(', ')}`);
  console.log(
    `check:sources passed: ${entries.length} source files, ${original.length} identical build files.`,
  );
} finally {
  rmSync(copy, { recursive: true, force: true });
}
