#!/usr/bin/env node
/**
 * Bump the version, run the full validation suite, commit, tag and push.
 * The tag (`vX.Y.Z`) triggers .github/workflows/release.yml, which builds the
 * store zips and publishes the GitHub Release.
 *
 * Usage:
 *   npm run release                  # patch bump
 *   npm run release -- minor         # or major, or an explicit version
 *   npm run release -- 1.2.0
 *   npm run release -- minor --dry-run
 *   npm run release -- minor --no-push
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const positional = args.filter((arg) => !arg.startsWith('--'));
const bump = positional[0] ?? 'patch';
const dryRun = flags.has('--dry-run');
const noPush = flags.has('--no-push');
const skipChecks = flags.has('--skip-checks');

function run(command, { allowFail = false } = {}) {
  const result = spawnSync(command, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0 && !allowFail) {
    console.error(`\n✖ Command failed: ${command}`);
    process.exit(result.status ?? 1);
  }
  return result.status ?? 1;
}

function capture(command) {
  const result = spawnSync(command, {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return (result.stdout ?? '').trim();
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

if (!['patch', 'minor', 'major'].includes(bump) && !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(bump)) {
  console.error(`Invalid version or bump type: "${bump}". Use patch, minor, major or X.Y.Z.`);
  process.exit(1);
}

const branch = capture('git rev-parse --abbrev-ref HEAD');
if (branch !== 'main') {
  console.warn(`⚠ You are on branch "${branch}", not "main". Releases are normally cut from main.`);
}

if (!dryRun && capture('git status --porcelain')) {
  console.error('✖ Working tree is not clean. Commit or stash your changes first.');
  process.exit(1);
}

if (!skipChecks) {
  console.log('\n▶ Validating…');
  run('npm run compile');
  run('npm test');
  run('npm run build');
  run('npm run build:firefox');
  run('npm run lint:webext');
}

if (dryRun) {
  console.log(`\n[dry-run] Would run: npm version ${bump} -m "chore(release): v%s"`);
  console.log(`[dry-run] Current version: ${pkg.version}`);
  console.log('[dry-run] Nothing was changed.');
  process.exit(0);
}

console.log(`\n▶ Bumping version (${bump})…`);
run(`npm version ${bump} -m "chore(release): v%s"`);

const next = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
console.log(`\n✔ Committed and tagged v${next}`);

if (noPush) {
  console.log('\nPush when ready:');
  console.log('  git push --follow-tags');
  console.log(`\nGitHub Actions will publish the release for v${next}.`);
  process.exit(0);
}

console.log('\n▶ Pushing commit and tag…');
run('git push --follow-tags');

console.log(`\n✔ Push complete. The Release workflow will now publish v${next}.`);
console.log('  Check progress at: https://github.com/IgorMael/quick-block-x/actions');
