import assert from 'node:assert/strict';

export const version = '1.0.1';
export const policy = Object.freeze({ strategy: 'minimum-only-1', screen: 32, trials: 100, confirm: 1000, offset: 1000000, minWins: 80, minLower: 0.8 });
export const code = steps => steps.join(',');
export const stepsOf = builds => builds.map(b => b.s ? b.sd : 0);
export const statsOf = (ids, builds) => JSON.stringify(ids.map((id,i) => [id,builds[i].r,builds[i].t,builds[i].fixed ?? null]));
export const firstSeed = spec => (spec.foeId * 5 + (spec.chroma ? 6 + spec.chroma : spec.elite)) * 1024 + 12000000 + 256;

// All surviving shinies in a region share one tier. No member may be promoted.
export function lower(builds, steps) {
  assert.equal(steps.length, builds.length);
  const tiers = new Map();
  return builds.map((b,i) => {
    const sd = steps[i];
    assert(Number.isInteger(sd) && sd >= 0 && sd <= (b.s ? b.sd : 0) && sd <= 10);
    if (sd) {
      assert(b.sreg && (!tiers.has(b.sreg) || tiers.get(b.sreg) === sd), 'Inconsistent regional tier');
      tiers.set(b.sreg, sd);
    }
    assert(b.fixed == null, 'Unsupported fixed training');
    return { r:b.r, t:b.t, s:sd>0, sd };
  });
}

export function countDex(requirements, sizes) {
  return Object.entries(requirements ?? {}).reduce((sum,[region,pct]) => {
    assert(sizes[region] > 0 && pct > 0 && pct <= 100 && pct % 10 === 0);
    return sum + Math.ceil(sizes[region] * pct / 100);
  },0);
}

// For small spaces, visit every regional grid point, including zero. For larger
// ones, visit each axis, simultaneous cuts, and every pair of one-step cuts.
export function candidates(builds, start = stepsOf(builds), expand = false) {
  lower(builds,start);
  const groups = [...Map.groupBy(start.flatMap((v,i) => v ? [i] : []),i => builds[i].sreg).values()];
  const result = new Map();
  function add(next) {
    if (code(next) !== code(start)) result.set(code(next), next);
  }
  const adjust = levels => {
    const next = [...start];
    groups.forEach((slots,k) => { for (const i of slots) next[i] = levels[k]; });
    add(next);
  };
  const maxima = groups.map(slots => start[slots[0]]);
  const size = maxima.reduce((p,n) => p*(n+1),1);
  if (!expand && size <= 64) {
    const walk = row => {
      if (row.length === maxima.length) return adjust(row);
      for (let d=0;d<=maxima[row.length];d++) walk([...row,d]);
    };
    walk([]);
  } else {
    for(let i=0;i<maxima.length;i++) {
      for(let d=0;d<maxima[i];d++) adjust(maxima.with(i,d));
      if (!expand) for(let j=0;j<i;j++) adjust(maxima.with(i,maxima[i]-1).with(j,maxima[j]-1));
    }
    if (!expand) for(let d=1;d<=Math.max(0,...maxima);d++) adjust(maxima.map(m=>Math.max(0,m-d)));
  }
  for(const slots of groups) for(const i of slots) add(start.with(i,0));
  return [...result.values()];
}

export function wilson(wins,n) {
  assert(Number.isInteger(n) && n>0 && Number.isInteger(wins) && wins>=0 && wins<=n);
  const z=1.959963984540054, p=wins/n, zz=z*z;
  return (p+zz/(2*n)-z*Math.sqrt((p*(1-p)+zz/(4*n))/n))/(1+zz/n);
}
export function summarize(samples,n) {
  assert.equal(samples.length,n);
  let wins=0, turns=0, steps=0, ko=0, bossHp=0;
  for(const [w,t,s,k,h] of samples) {
    assert((w===0||w===1) && Number.isInteger(t) && t>0 && Number.isInteger(s) && s>0, 'Missing combat');
    assert(Number.isInteger(k) && k>=0 && k<=6 && Number.isFinite(h) && h>0,'Invalid combat');
    wins+=w; turns+=t; steps+=s; ko+=k; bossHp=h;
  }
  return {wins,winRate:100*wins/n,avgTurns:+(turns/n).toFixed(1),avgSteps:steps/n,avgKo:+(ko/n).toFixed(2),bossHp};
}
export function qualifies(primary,confirm) {
  assert(Number.isInteger(primary) && primary>=0 && primary<=policy.trials);
  const low=wilson(confirm,policy.confirm);
  return primary>=policy.minWins && low>=policy.minLower;
}
// Validate in increasing order. Exact impossibility is the only early rejection:
// once 21 battles are lost, the remaining battles cannot bring the total to 80.
export function impossible(samples) {
  return samples.length-samples.reduce((s,r)=>s+r[0],0)>policy.trials-policy.minWins;
}
export function candidateReqs(builds,steps) {
  const req={};lower(builds,steps);
  steps.forEach((sd,i)=>{if(sd)req[builds[i].sreg]=sd*10});
  return req;
}
export function searchSteps(builds) {
  const orig=stepsOf(builds), set=new Map();
  const add=v=>{if(code(v)!==code(orig))set.set(code(v),v)};
  for(const v of candidates(builds))add(v);
  // Bound each region by the same maximum, including uneven starting tiers.
  for(let cap=0;cap<Math.max(...orig);cap++)add(orig.map(n=>Math.min(n,cap)));
  return [...set.values()];
}
export function captureMetrics(rate, steps, chance, actionMs) {
  const perRun=rate*chance;
  assert(perRun>0 && perRun<=1 && actionMs>0 && steps>0);
  const expectedSteps=(steps+rate-perRun)/perRun;
  return {expectedRuns:1/perRun,expectedSteps,expectedSeconds:expectedSteps*actionMs/1000};
}
