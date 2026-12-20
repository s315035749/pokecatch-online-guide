import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

test('Daily update publishes one JSON blob, preserves main and reloads the new history', t => {
  const base = realpathSync(tmpdir());
  const cwd = mkdtempSync(join(base, 'raid-archive-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(cwd)), base);
    rmSync(cwd, { recursive: true, force: true });
  });
  const output = join(cwd, 'output');
  const env = { ...process.env, GITHUB_OUTPUT: output };
  const run = (cmd, args, input) => execFileSync(cmd, args, { env, input, cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  const git = (...args) => run('git', args);
  const update = (...args) => run(process.execPath, ['scripts/update-daily-raids.mjs', ...args]);
  const publish = () => run(process.execPath, ['scripts/publish-daily-raids.mjs']);
  const file = join(cwd, 'docs/public/data/daily-raids.json');
  mkdirSync(dirname(file), { recursive: true });
  for (const path of ['scripts/update-daily-raids.mjs', 'scripts/daily-raid-calendar.mjs',
    'shared/daily-raid-calendar.mjs', 'scripts/publish-daily-raids.mjs', 'docs/.vitepress/data/pokemon-index.json']) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    copyFileSync(new URL('../' + path, import.meta.url), join(cwd, path));
  }
  const first = { kanto: 11, johto: 166, hoenn: 269, sinnoh: 402, unova: 617, kalos: 666 };
  const seed = JSON.stringify({ schemaVersion: 1, latestDate: '2026-12-16', days: { '2026-12-16': first } });
  git('init', '-b', 'main');
  git('config', 'user.name', 'Archive test');
  git('config', 'user.email', 'archive@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('init', '--bare', 'remote.git');
  git('remote', 'add', 'origin', join(cwd, 'remote.git'));
  writeFileSync(join(cwd, 'daily-raids.json'), seed);
  git('add', 'daily-raids.json');
  git('commit', '-m', 'test(raids): seed archive');
  git('push', 'origin', 'HEAD:main', 'HEAD:refs/heads/data/daily-raids');
  const main = git('rev-parse', 'HEAD');
  writeFileSync(file, seed);
  update('--load-archive');
  publish();
  update('--date', '2026-12-17', '--ids', '16,161,327,431,504,701');
  publish();
  const ref = 'origin/data/daily-raids';
  assert.equal(git('ls-tree', '--name-only', ref), 'daily-raids.json');
  assert.equal(git('rev-parse', ref + '^'), main);
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0], main);
  writeFileSync(file, seed);
  update('--load-archive');
  const loaded = JSON.parse(readFileSync(file));
  assert.equal(loaded.latestDate, '2026-12-17');
  assert.deepEqual(loaded.days['2026-12-16'], first);
  assert.equal(loaded.days['2026-12-17'].kalos, 701);
  publish();
  assert.deepEqual(readFileSync(output, 'utf8').trim().split('\n'), ['changed=false', 'changed=true', 'changed=false']);
  git('update-ref', 'refs/remotes/origin/data/daily-raids', main);
  assert.throws(() => update('--load-archive'), /missing historical days/);
  update('--date', '2026-12-18', '--ids', '16,161,327,431,504,701');
  assert.throws(() => publish(), /rejected/);
});
