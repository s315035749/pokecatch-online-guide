// Replay the original fixed-rage fixtures with their published tables.
import './fixtures/battle-0342.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { pickBox }=await import('../docs/.vitepress/theme/utils/box.mjs');
const { worldKey, worldRequest, solveWorld }=await import('../docs/.vitepress/theme/utils/worldBossBox.mjs');
const { worldReplay }=await import('../docs/.vitepress/theme/utils/worldBossReplay.mjs');
const { simulate }=await import('../docs/.vitepress/theme/utils/winRate.mjs');
const { teamSimulation }=await import('../docs/.vitepress/theme/utils/teamSimulation.mjs');

function fixture(phase) {
  const mons = [589,445,248,376,289,55501,462,72481,407].map((id,i) => ({
    uid: 'fixture-' + i, id, level: 100, rank: 5, shiny: true,
    taste: { up: { atk: 25 }, h: 'spa' }, ban: id === 462 ? ['zap-cannon'] : []
  }));
  const box = pickBox({ mons, autoSwitch: false });
  return worldRequest({ phase, box, revision: 3, boost: 1.5 });
}

test('recall world capture by inventory slot, using the independent verification window', () => {
  const q = fixture('capture'), key = worldKey(q), before = structuredClone(q);
  const report = solveWorld(q);
  const request = worldReplay(q,key,structuredClone(report));
  assert.equal(request.mode,'worldCatch');
  assert.equal(request.seed,233200000);
  assert.equal(request.autoSwitch,false);
  assert.deepEqual(request.team.map(m=>m.id),report.order.map(k=>q.box.mons[Number(k.split(':')[1])].id));
  assert.ok(request.team.every(m=>!m.ban.length && m.up.atk===25 && m.h==='spa'));
  assert.doesNotMatch(JSON.stringify(request),/fixture-|uid|revision|source|away|owner|eliteGuest|3:/);
  const result = simulate(JSON.parse(JSON.stringify(request)));
  assert.deepEqual([result.n,result.wins,result.turns],[report.runs,report.wins,report.winTurns]);
  assert.deepEqual(q,before);
  assert.equal(worldReplay({...q,quality:'standard'},key,report),null);
  assert.equal(worldReplay({...q,revision:4},key,report),null);
  assert.equal(worldReplay(q,key,{...report,order:['3:0','3:0']}),null);
  assert.equal(worldReplay(q,key,{...report,order:['3:0','loan:1:elite:462']}),null);
  assert.throws(()=>teamSimulation({version:1,request}),RangeError);
});

test('shield transfers one real team at a time and requires a separate damage target', () => {
  const q = fixture('shield'), key = worldKey(q), report = solveWorld(q);
  assert.equal(worldReplay(q,key,report),null);
  assert.equal(report.teams.length,3);
  for (const [index,t] of report.teams.entries()) {
    const sample = { index, targetDmg: Math.round(t.expected), seed: 233010000, runs: 100 };
    const request = worldReplay(q,key,report,sample);
    // The historic simulator still has 160 base Atk for Slaking.
    if(t.order.some(k=>q.box.mons[Number(k.split(':')[1])].id===289)){
      assert.equal(request,null);
      continue;
    }
    assert.deepEqual(request.team.map(m=>m.id),t.order.map(k=>q.box.mons[Number(k.split(':')[1])].id));
    assert.equal(request.boost,q.boost);
    assert.ok(request.team.every(m=>m.shinyBonus===10 && !m.up && !m.h));
    const result = simulate(JSON.parse(JSON.stringify(request)));
    assert.equal(result.n,sample.runs);
    assert.ok(Math.abs(result.avgTurns-t.seconds)<1e-8);
    assert.ok(result.avgDamage>0);
    assert.equal(worldReplay({...q,boost:2},key,report,sample),null);
    assert.equal(worldReplay(q,key,report,{...sample,index:3}),null);
  }
});
