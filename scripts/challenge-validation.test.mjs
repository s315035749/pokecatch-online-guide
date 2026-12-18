import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewEvidence, validateThreshold } from './challenge-validation.mjs';
import { cheaperNeighbors, interleave } from './challenge-refinement.mjs';
import { evalTeamCostV2, R5_MILESTONE_MEGA_IDS } from './elite-cost-model.mjs';

test('80% decisions include both exact binomial tails, including their endpoints', () => {
  assert.deepEqual([69,70,89,90].map(w => reviewEvidence(w,100,80)), ['below','extend','extend','above']);
  assert.deepEqual([145,146,173,174].map(w => reviewEvidence(w,200,80)), ['below','extend','extend','above']);
  assert.deepEqual([377,378,421,422].map(w => reviewEvidence(w,500,80)), ['below','uncertain','uncertain','above']);
});

test('rare clears need a larger sample and perfect records cannot certify certainty', async () => {
  const seen = [];
  const verdict = await validateThreshold(2,(start,n) => {seen.push([start,n]);return 0;});
  assert.deepEqual(seen, [[0,100],[100,100],[200,300]]);
  assert.deepEqual(verdict,{target:2,wins:0,runs:500,verdict:'below'});
  assert.equal(reviewEvidence(14,500,2),'uncertain');
  assert.equal(reviewEvidence(100,100,95),'above');
  await assert.rejects(validateThreshold(100,() => 100),RangeError);
  await assert.rejects(validateThreshold(80,() => 101),RangeError);
  assert.throws(()=>reviewEvidence(101,100,80),RangeError);
});

test('staged trials stop at the first decisive batch, with a ceiling for borderline teams', async () => {
  for (const [batches, expected, verdict] of [[[91],100,'above'],[[80,94],200,'above'],[[80,80,240],500,'uncertain']]) {
    const result = await validateThreshold(80,()=>batches.shift());
    assert.equal(result.runs,expected);
    assert.equal(result.verdict,verdict);
    assert.deepEqual(batches,[]);
  }
});

test('bounded round robin shares slots and skips previously measured and duplicate builds', () => {
  const seen = new Set([0]);
  assert.deepEqual(interleave([[0,3,4],[2,3,6],[2,1]],3,seen,x=>x),[2,3,1]);
  assert.deepEqual([...seen],[0,2,3,1]);
});

test('cheaper neighbors respect shared dex progress, locked ranks and actual slot legality', () => {
  const ids = [248,435,487,72821,623,461];
  const ctx = {
    metasFor: team => team.map(id => ({id,isLegend:id===487,isMega:id===72821,
      sreg:'johto',actualGemCost:id===72821?340:170,baseRarityTier:1})),
    eligible: (team,bs) => !team.includes(999) && !team.some((id,i)=>id===487&&bs[i].s)
  };
  const builds = ids.map((_,i)=>({r:[4,0,0,5,0,0][i],s:i<2,sd:i<2?7:0,t:i===2?17:0}));
  const source = { ids,monBuilds:builds,costScore:evalTeamCostV2(ctx.metasFor(ids),builds) };
  const before = structuredClone(source);
  const points = cheaperNeighbors(source,ctx,[999,33]);
  assert.deepEqual(source,before);
  assert(points.every(x => x.costScore < source.costScore && !x.ids.includes(999)));
  assert(points.every(x => x.monBuilds.every((b,i)=>!R5_MILESTONE_MEGA_IDS.has(x.ids[i])||b.r===5)));
  const dex = points.filter(x => x.kind==='dex');
  assert.equal(dex.length,1);
  assert.deepEqual(dex[0].monBuilds.slice(0,2).map(b => b.sd),[6,6]);
  assert(points.some(x => x.kind==='split' && x.monBuilds[0].r===3 && x.monBuilds[1].r===1));
  assert(points.some(x => x.kind==='taste' && x.monBuilds[2].t===1 && source.costScore-x.costScore===320));
});
