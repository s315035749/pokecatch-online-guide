import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const data = name => new URL('../docs/.vitepress/data/' + name + '.json', import.meta.url);
const original = JSON.parse(readFileSync(data('snowball')));
const file = process.env.SNOWBALL_REGULAR_TEST || data('snowball-regular');
const route = JSON.parse(readFileSync(file));

test('the legacy finale retains all nine targets and their separate challenge teams', () => {
  assert.equal(original.gameVersion, '0.6.1');
  assert.equal(original.build, '677608f987');
  assert.deepEqual(original.specialSteps.map(s => s.foeId), [48701,64601,64602,64901,64902,64903,64904,720,72001]);
  assert.equal(original.elitePrereqs.length, 9);
  assert.ok(original.specialSteps.find(s => s.foeId === 64601).teamIds.includes(376));
});

test('the regular route keeps every saved ID and unlocks teams in catch order', () => {
  const ids = list => list.map(s => s.foeId).sort((a,b) => a-b);
  const savedIds = ids(original.mainSteps);
  assert.equal(new Set(savedIds).size, 58);
  for (const p of original.plans) assert.deepEqual(ids(p.mainSteps), savedIds);
  assert.deepEqual([route.game, route.build], ['0.6.401','facbf5cb7b']);
  assert.deepEqual(route.starters.ids, [248,625,589]);
  assert.deepEqual(ids(route.mainSteps), savedIds);
  const owned = new Set(route.starters.ids);
  let guests = 0;
  for (const [i,s] of route.mainSteps.entries()) {
    assert.equal(s.step, i+1);
    assert.equal(s.wave, original.mainSteps[i].wave);
    assert.equal(s.teamNamesZh.length, s.teamIds.length);
    assert.ok(s.prereqs.every(p => owned.has(p.id)));
    assert.ok(s.teamIds.every(id => id === s.loanId || owned.has(id)));
    if (s.loanId !== null) {
      guests++;
      assert.equal(s.kind, 'zone');
      assert.ok([445,553,376].includes(s.loanId));
      assert.equal(s.teamIds.filter(id => id === s.loanId).length, 1);
    }
    if (!process.env.SNOWBALL_REGULAR_TEST || s.n !== undefined) {
      assert.equal(s.n, 300);
      assert.ok(Number.isSafeInteger(s.wins) && s.wins >= 0 && s.wins <= s.n);
      assert.equal(s.winRate, Number((100 * s.wins / s.n).toFixed(2)));
      assert.ok(Number.isFinite(s.avgTurns) && s.avgTurns >= 0 && s.bossHp > 0);
    } else {
      assert.equal(s.winRate, undefined);
      assert.equal(s.avgTurns, undefined);
    }
    owned.add(s.foeId);
  }
  assert.equal(guests, 13);
  assert.equal(owned.has(376), false);
  assert.doesNotMatch(JSON.stringify(route), /uid|sim208|start208|throws/i);
});
