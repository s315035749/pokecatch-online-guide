import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidates,lower,countDex,qualifies,summarize,code,stepsOf,firstSeed,impossible,policy,captureMetrics} from './elite-dex-101.mjs';

const original = [null,'johto',null,'hoenn','hoenn',null].map(sreg=>({s:+!!sreg,sd:sreg?5:0,sreg,r:5,t:17}));
const step = (j,h)=>[0,j,0,h,h,0];

test('Groudon #3: cover the regional grid and individual removals without splitting a regional bonus',()=>{
  const moves=candidates(original);
  const keys=new Set(moves.map(code));
  assert.equal(keys.size,moves.length);
  for(let j=0;j<=5;j++)for(let h=0;h<=5;h++)assert.equal(keys.has(code(step(j,h))),j!==5||h!==5);
  assert(keys.has('0,5,0,5,0,0')&&keys.has('0,5,0,0,5,0'));
  for(const m of moves)assert.deepEqual(stepsOf(lower(original,m)),m);
  assert.deepEqual(stepsOf(original),step(5,5));
  assert.throws(()=>lower(original,[0,5,0,4,3,0]));
  assert.throws(()=>lower(original,[1,5,0,5,5,0]));
  assert.throws(()=>lower(original,step(6,5)));
  assert.throws(()=>lower(original,step(-1,5)));
  assert.throws(()=>lower(original,step(2.5,5)));
});

test('larger combinations: the first pass includes every regional cut and full removal',()=>{
  const builds=['a','a','b','c','d','e'].map(sreg=>({sreg,s:1,sd:10,r:5,t:17}));
  const all=candidates(builds);
  const keys=new Set(all.map(code));
  assert(keys.has('0,0,0,0,0,0'));
  for(let i=0;i<10;i++)assert(keys.has(`${i},${i},10,10,10,10`));
  assert(keys.has('10,10,9,9,10,10'));
  assert(keys.has('0,10,10,10,10,10'));
  const next=candidates(builds,[0,6,0,1,5,2],true);
  for(const steps of next)assert(steps.every((v,i)=>v<=[0,6,0,1,5,2][i]));
});

test('a weak prefix cannot rule out a viable low bonus',()=>{
  assert.equal(impossible([...Array(20).fill([0]),...Array(12).fill([1])]),false);
  assert.equal(impossible(Array(21).fill([0])),true);
});

test('independent confirmation rejects lucky 82/100 and marginal 80% lower bounds',()=>{
  assert(!qualifies(82,786));assert(!qualifies(79,990));assert(!qualifies(80,823));
  assert(qualifies(85,836));assert(qualifies(82,847));
  assert.throws(()=>qualifies(100,1001));
  const seed=firstSeed({foeId:73831,chroma:2,elite:5});
  assert.equal(seed,390023168);assert(policy.offset>=policy.trials);
  assert.equal(firstSeed({foeId:243,elite:0,chroma:0}),12000000+243*5120+256);
});

test('dex counts are rounded up per region and captured only once for shared shinies',()=>{
  const sizes={johto:94,hoenn:125};
  assert.equal(countDex({johto:50,hoenn:50},sizes),110);
  assert.equal(countDex({johto:20,hoenn:50},sizes),82);
  assert.equal(countDex({},sizes),0);
  assert.throws(()=>countDex({kalos:20},sizes));
  assert.throws(()=>countDex({johto:35},sizes));
  const metrics=captureMetrics(.95,74,.01,2800);
  assert.equal(Math.round(metrics.expectedRuns),105);
  assert.equal(Math.round(metrics.expectedSteps),7888);
  assert.throws(()=>captureMetrics(0,74,.01,2800));
});

test('a missing or invalid battle is not recorded as a loss',()=>{
  const valid=[1,13,70,3,34678];
  assert.throws(()=>summarize([valid],100));
  for(const bad of [[0,0,1,0,34678],[1,1,1,0,0],[1,14,80,7,34678],[2,12,59,0,34678]])assert.throws(()=>summarize([bad],1));
  assert.equal(summarize([valid,[0,20,110,6,34678]],2).winRate,50);
});

import {selectMinimum} from './review-elite-dex-101.mjs';
import {withDexRelease,selectionRule,minimumForRoster} from '../shared/capture-dex-101.mjs';
import {onlyMinimum,trainingKey} from '../shared/minimum-dex.mjs';
import {readFileSync} from 'node:fs';
import {pack} from './publish-elite-dex-101.mjs';
const sizes={"kanto":146,"johto":94,"hoenn":125,"sinnoh":91,"unova":138,"kalos":66};
const sample=()=>JSON.parse(readFileSync(new URL('./fixtures/elite-dex-101-groudon.json',import.meta.url),'utf8'));

test('same training: lower bonus wins over cost, win rate and reorder; never splice different regions',()=>{
  const a=sample(),sq={ids:a.orderIds,variants:[]};
  const b=structuredClone(a);b.shinyDexReqs={johto:50,hoenn:30};b.monBuilds[1].sd=5;b.monBuilds[3].sd=b.monBuilds[4].sd=3;b.costScore=1;b.winRate=100;
  b.orderIds.reverse();b.monBuilds.reverse();assert.equal(trainingKey(sq,a),trainingKey(sq,b));
  assert.deepEqual(onlyMinimum(sq,[b,a],sizes),[a]);
  const other=structuredClone(b);other.monBuilds[0].r=3;
  assert.deepEqual(onlyMinimum(sq,[a,b,other],sizes),[a,other]);
  const plain=structuredClone(a);plain.shinyDexReqs={};plain.monBuilds=plain.monBuilds.map(v=>({...v,s:0,sd:0}));
  assert.deepEqual(onlyMinimum(sq,[a,b,plain,other],sizes),[plain,other]);
  assert.deepEqual(minimumForRoster(sq,[other,b,a],sizes),[a]);
  assert.deepEqual(minimumForRoster(sq,[other,b,a,plain],sizes),[plain]);
  assert.throws(()=>selectMinimum(sq,[a,{...a,winRate:90}],sizes),/Conflicting/);
});

test('a release removes high originals from matched and untouched teams and recomputes peaks without changing archive',()=>{
  const base=JSON.parse(readFileSync(new URL('../docs/.vitepress/data/capture-union-v1.json',import.meta.url),'utf8'));
  const row=sample(),boss=base.shiny[73831],sq=boss.squads[2];
  const release={version:'1.0.1',selection:selectionRule,sizes,full:true,build:base.build,baseRevision:base.revision,
    raidRevision:base.fixedRaids.revision,roamRevision:base.roaming.revision,additions:[{key:boss.union.key,compKey:sq.compKey,rows:[row]}]};
  const next=withDexRelease(base,release);assert.notEqual(next,base);
  const merged=next.shiny[73831].squads[2];
  assert.equal(merged.variants.length,1);assert.equal(merged.variants[0].dexCheck.saved,28);
  assert.equal(merged.maxWinRate,85);assert.equal(merged.minCostScore,373737);
  assert.equal(sq.variants[0].winRate,95);assert.equal(sq.variants[0].shinyDexReqs.johto,50);
  assert(!next.shiny[73831].squads[1].variants.some(v=>v.shinyDexReqs?.kanto===100));
  assert(!next.shiny[73831].top10.some(v=>v.ids.join()===row.orderIds.join()&&v.winRate===95));
  for(const mode of ['normal','shiny'])for(const bucket of Object.values(next[mode])){
    for(const team of bucket.squads){
      const withShiny=team.variants.filter(v=>v.monBuilds.some(m=>m.s));
      if(withShiny.length)assert.equal(team.variants.length,1,bucket.union.key+' '+team.compKey);
    }
  }
  assert.equal(withDexRelease(base,null),base);
  assert.equal(withDexRelease(base,{...release,full:false}),base);
  assert.equal(withDexRelease(base,{...release,selection:undefined}),base);
  assert.equal(withDexRelease(base,{...release,baseRevision:'other'}),base);
  assert.throws(()=>pack(base,{version:'1.0.1',mode:'pilot',full:false}));
  for(const corrupt of [v=>v.dexCheck.wins=786,v=>v.dexCheck.trials=999,v=>v.monBuilds[3].sd=2,v=>v.monBuilds[1].r=4,v=>v.orderIds.reverse(),v=>v.winRate=79]){
    const invalid=structuredClone(release);corrupt(invalid.additions[0].rows[0]);assert.equal(withDexRelease(base,invalid),base);
  }
});
