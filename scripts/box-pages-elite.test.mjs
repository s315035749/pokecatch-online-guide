import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc';
import { example, nodeSolver } from './box-elite-example.mjs';
import { eliteScope } from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import { available } from '../docs/.vitepress/theme/utils/winModes.mjs';
import { withEliteRelease } from '../shared/elite-release.mjs';

for (const name of ['EliteBoxSettings', 'EliteBoxResult', 'LegendaryChallengesView']) {
  test(name+' compiles for both client and server', () => {
    const filename = name+'.vue';
    const source = readFileSync(new URL('../docs/.vitepress/theme/components/'+filename, import.meta.url), 'utf8');
    const { descriptor, errors } = parse(source, {filename});
    assert.deepEqual(errors, []);
    const { bindings } = compileScript(descriptor, {id:name});
    for (const ssr of [false, true]) {
      const template = compileTemplate({source:descriptor.template.content, id:name, filename,
        ssr, ssrCssVars:[], scoped:true, compilerOptions:{bindingMetadata:bindings}});
      assert.deepEqual(template.errors, []);
    }
  });
}

function input(id, tier=1) {
  const row = example({tier});
  row.target.id = id;
  row.box.mons[9].id = id;
  return row;
}

test('the published opponent ids include three Deoxys formes without a matching battle model', () => {
  const data = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+name+'.json',import.meta.url)));
  const bosses = withEliteRelease(data('legend-challenges').bosses, data('legend-elite-v1'));
  const raids = data('mega-raid-challenges').bosses;
  const enemies = [...bosses.filter(b=>b.hasElite),...raids].map(b=>b.foeId);
  const modeled = available.elite.map(zone=>zone.eliteId);
  assert.deepEqual(enemies.filter(id=>!modeled.includes(id)).sort(),[386,38601,38602]);
  assert.deepEqual(modeled.filter(id=>!enemies.includes(id)),[]);
  assert.equal(available.elite.find(zone=>zone.id===386).eliteId,38603);
});

test('single-zone progress, ownership and availability are independent', () => {
  const row = input(150);
  const scope = eliteScope(row);
  assert.deepEqual(scope.gate.holders, ['21:9']);
  assert.equal(scope.gate.available, 9);
  assert.equal(scope.gate.eligibility[9].reason, 'UNDERGROUND_BUSY');
  assert.equal(eliteScope({...row,context:{}}).status, 'pending');
  assert.equal(eliteScope({...row,context:{unlocked:false}}).reason, 'LOCKED');
  assert.equal(eliteScope({...row,context:{unlocked:true,eliteBest:1}}).reason, 'ALREADY_CLEARED');
  assert.equal(eliteScope({...row,target:{id:150,tier:2}}).reason, 'PREVIOUS_TIER');
  assert.equal(eliteScope({...row,target:{id:145,tier:1}}).reason, 'TARGET_NOT_HELD');
  for (const target of [null, {}, {id:150}, {id:150,tier:0}, {id:150,tier:6}, {id:0,tier:1}]) {
    assert.equal(eliteScope({...row,target}).reason, 'INVALID_TARGET');
  }
  delete row.box.linkTo;
  assert.deepEqual(eliteScope(row).missing, ['linkTo']);
  row.context.linkTo = 'kanto';
  assert.equal(eliteScope(row).reason, 'NO_LEGAL_TEAM');
  row.box.mons[0].away = true;
  assert.equal(eliteScope(row).gate.available, 1);
  row.box.mons[0].source = 'daycare';
  assert.equal(eliteScope(row).reason, 'NO_LEGAL_TEAM');
});

test('check current phase, Tuesday capture, moon and actual rotation before entry', () => {
  assert.equal(eliteScope({...input(483),night:true}).reason, 'CLOSED_WINDOW');
  const moon = input(488);
  assert.deepEqual(eliteScope(moon).missing, ['windowOpen']);
  const raid = input(150);
  raid.target.id = 71501;
  assert.deepEqual(eliteScope(raid).missing, ['windowOpen','capDone']);
  Object.assign(raid.context, {windowOpen:true,capDone:false});
  assert.equal(eliteScope(raid).reason, 'RAID_CAPTURE_REQUIRED');
  raid.context.capDone = true;
  assert.equal(eliteScope(raid).status, 'ready');
  const rota = input(386);
  Object.assign(rota.context,{allForms:true,foe:38601});
  assert.equal(eliteScope(rota).reason, 'ROTATING_FOE');
  rota.context.foe = 38603;
  assert.equal(eliteScope(rota).status, 'ready');
});

test('first real quick plan includes paired retest, zero wins or automatic reordering', async () => {
  const solver = nodeSolver();
  try {
    const start = q => solver.start(q).result;
    const budget = await start({...input(150),maxOrders:0});
    assert.equal(budget.reason, 'BUDGET_EXHAUSTED');
    assert.equal(budget.plans, undefined);
    for (const [id,tier] of [[150,1],[150,2],[145,1],[245,1]]) {
      const q = input(id,tier);
      const before = structuredClone(q);
      const report = await start(q);
      assert.deepEqual(q, before);
      assert.equal(report.status, 'complete');
      assert.equal(report.revision, q.revision);
      const { condition, opening, order, baseline, adjusted, changes, selected, counts } = report.plans[0];
      assert.equal(condition.tier, tier);
      assert.equal(condition.target, id);
      assert.equal(condition.autoSwitch, true);
      assert.deepEqual(opening.toSorted(), order.toSorted());
      assert.equal(counts.entered, 100);
      assert.equal(counts.entered, selected.wins + counts.losses + counts.exits);
      assert.equal(counts.throws + counts.caught, 0);
      assert.ok(selected.interval[0] <= selected.rate && selected.interval[1] > selected.rate);
      if (id === 150 && tier === 1) {
        assert.equal(baseline.wins, 1);
        assert.equal(adjusted.wins, 28);
        assert.equal(selected.wins, adjusted.wins);
        assert.deepEqual(changes, [{key:'21:2', restore:['megahorn']}]);
      } else {
        assert.equal(report.outcome, 'zero-wins');
        assert.equal(changes.length, 0);
        assert.equal(selected.wins, 0);
        // Native opening order for these two 0.6.311 quick plans.
        if (id === 145) assert.deepEqual(opening, ['21:4','21:7','21:6','21:2','21:0','21:3']);
        else if (id === 245) assert.deepEqual(opening, ['21:4','21:3','21:2','21:7','21:5','21:6']);
        else assert.equal(adjusted.wins, 5);
      }
    }
  } finally {
    await solver.close();
  }
});
