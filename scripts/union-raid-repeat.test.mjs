import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeScreens, sourceStats, rosterKey } from './union-raid-repeat.mjs';
import { readData, signature, targets } from './raid-repeat.mjs';
import { readCorePool } from './elite-core-preference.mjs';

const team=[644,598,709,70031,407,455];
test('published capture unions report the actual overlap and independent measurements for all eight bosses',()=>{
  const {bosses}=readData(), core=readCorePool();
  assert.equal(bosses.length,8);
  assert.deepEqual(new Set(bosses.map(b=>b.foeId)),new Set(Object.keys(targets).map(Number)));
  const missing=bosses.filter(b=>!b.capture).map(b=>`#${b.foeId}`);
  assert(!missing.length,`Missing capture buckets: ${missing.join(', ')}`);
  for(const {foeId,capture,elites} of bosses){
    const label=`#${foeId}/capture`;
    assert.equal(capture.elite,1,label);
    assert(!Object.hasOwn(elites[1],'repeat'),`#${foeId}/1 unexpected repeat`);
    const counts=capture.repeat?.union;
    assert(counts,`${label} missing source statistics`);
    const rows=capture.squads.flatMap(s=>s.variants.map(v=>({...v,ids:v.orderIds??s.ids})));
    assert.deepEqual(counts,sourceStats(rows,core),label);
    assert.equal(counts.combined.teams,counts.regular.teams+counts.preferred.teams-counts.shared+counts.specialOnly,label);
    assert.equal(counts.combined.teams,capture.squads.length,label);
    assert.equal(new Set(rows.map(signature)).size,rows.length,label);
    assert(rows.length && rows.every(v=>v.evidence.n>=10000 && v.evidence.ci95[0]>=targets[foeId].minRate),label);
  }
});
const example=(ids=team,r=1,wins=85)=>({ids,monBuilds:ids.map(()=>({r,t:1,s:0})),_wins:wins,winRate:wins,costScore:100*r});

test('repeat raid: same build with different screen scores keeps both origins, not the better estimate',()=>{
  const common=example();
  const variants=mergeScreens([common,example(team,2)],[example(team,1,95),example([...team].reverse())],80);
  assert.equal(variants.length,3);
  assert.equal(new Set(variants.map(x=>rosterKey(x.row))).size,1);
  const shared=variants.find(x=>signature(x.row)===signature(common));
  assert.deepEqual(shared.screens,{regular:85,preferred:95});
  assert.throws(()=>mergeScreens([common],[{...common,costScore:1}],80),/Cost changed/);
  assert.throws(()=>mergeScreens([example(team,1,79)],[],80));
});

test('repeat raid: overlap is counted by members across distinct orders; specialist teams are additive',()=>{
  const source=(ids,...sources)=>({...example(ids),sources});
  const rows=[source(team,'regular'),source([...team].reverse(),'preferred'),
    source([1,...team.slice(1)],'regular'),source([2,...team.slice(1)],'preferred','special'),
    source([3,...team.slice(1)],'special')];
  const stats=sourceStats(rows,new Set(team));
  assert.deepEqual([stats.regular.teams,stats.preferred.teams,stats.shared,stats.dual.teams],[2,2,1,3]);
  assert.deepEqual([stats.specialOnly,stats.combined.teams,stats.combined.variants],[1,4,5]);
  assert.equal(stats.combined.coreSlots,21);
});

test('worker totals catch missing, duplicated or altered verification blocks even with a consistent summary', async () => {
  const { auditBlocks } = await import('./audit-raid-union.mjs');
  const plan = { phase:'capture', n:10000, starts:[100000000,100040000] };
  const blocks = (index, begin, n, wins) => Array.from({length:n}, (_,i) => ({
    start:plan.starts[index]+500*(begin+i), n:500, wins, turns:1250, steps:7500, ko:500, bossHp:18022
  }));
  const raw = {
    'capture-0-initial':{key:'v',parts:[...blocks(0,0,20,445),...blocks(1,0,20,400)]},
    'capture-0-extra':{key:'v',parts:blocks(1,20,60,401)}
  };
  const rows = [{wins:8900,n:10000},{wins:32060,n:40000,initialWins:8000}].map(evidence => ({
    evidence, avgTurns:2.5, avgSteps:15, avgKo:1, bossHp:18022
  }));
  const check = files => auditBlocks(name => files[name], plan, 'v', rows);
  check(raw);
  const bad = mutate => { const copy=structuredClone(raw); mutate(copy['capture-0-extra'].parts); return () => check(copy); };
  assert.throws(bad(p => p.pop()), /block count/);
  assert.throws(bad(p => p[2] = p[1]), /block start/);
  assert.throws(bad(p => p[5].wins++), /raw wins/);
  assert.throws(bad(p => p[3].steps+=500), /avgSteps/);
});
