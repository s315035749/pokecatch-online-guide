// Called by update-daily-raids.yml after validation. The parent is the exact
// snapshot loaded by this job. A concurrent push fails instead of losing data.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

const output = process.env.GITHUB_OUTPUT;
if (!output) throw Error('Run the Update Daily Shiny Raids workflow to publish.');
const git = (args, input) => execFileSync('git', args, { input, encoding: 'utf8' }).trim();
const parent = git(['rev-parse', 'refs/remotes/origin/data/daily-raids']);
const archive = readFileSync('docs/public/data/daily-raids.json');
const blob = git(['hash-object', '-w', '--stdin'], archive);
const changed = git(['rev-parse', parent + ':daily-raids.json']) !== blob;
if (changed) {
  const tree = git(['mktree'], '100644 blob ' + blob + '\tdaily-raids.json\n');
  const commit = git(['commit-tree', tree, '-p', parent, '-m', 'chore(raids): update daily shiny raids']);
  git(['push', 'origin', commit + ':refs/heads/data/daily-raids']);
  console.log('Published raid data at ' + commit);
} else {
  console.log('Raid data unchanged, skipping deployment.');
}
appendFileSync(output, 'changed=' + changed + '\n');
