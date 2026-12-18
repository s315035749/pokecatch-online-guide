import test from 'node:test';
import assert from 'node:assert/strict';
import {arena,firstSeed,metrics,profile} from './roam-duel.mjs';
import {context,message,work,audit} from './solve-roam-duels.mjs';
import {buildBucket,verifyUnion} from './publish-capture-union.mjs';
import {read} from './solve-capture-union.mjs';
const ctx=await context(),job=ctx.jobs.find(j=>j.key==='normal-244');
const history=message(ctx,job,'history');
const preview=new Map();
test('ordinary profiles: 8 unique targets, 45 eligible builds, old HP as independent check',()=>{
  const old=Object.values(read(new URL('../docs/.vitepress/data/legend-challenges.json',import.meta.url)).bosses);
  assert.equal(ctx.jobs.reduce((n,j)=>n+ctx.h.candidates.get(j.key).length,0),45);
  for(const j of ctx.jobs){
    const p=profile(ctx.current.g,j.spec),b=old.find(r=>(r.foeId??r.id)===p.id);
    assert.equal(p.hp,(b.normal??b.elites[0]).bossHp);assert.equal(p.slots,6);
    assert.equal(p.weather,j.spec.weather??'clear');assert.equal(p.power,0.6);
    assert.throws(()=>profile(ctx.current.g,{...j.spec,chroma:2}));
  }
});
test('empty history is valid but does not masquerade as a search',async()=>{
  const empty=ctx.jobs.find(j=>j.key==='normal-243');
  const data=await work(message(ctx,empty,'history'));
  assert.equal(audit(ctx,empty,'history',data).testedBuilds,0);
  assert.throws(()=>audit(ctx,empty,'regular',data));
});
test('six allies: repeat first and last seeds in reverse, fail closed on short/null records',async()=>{
  const {ids,metas,builds}=ctx.h.candidates.get(job.key)[0];
  const a=await arena(job.spec,ctx.manifest.build),play=await a.lineup(ids,metas,builds),s=firstSeed(244);
  const v=[play(s),play(s+99)];assert.deepEqual([play(s+99),play(s)],v.reverse());
  assert.throws(()=>metrics(v,a.p));
  assert.throws(()=>metrics(Array(100).fill([0,1,1,6,0]),a.p));
  assert.throws(()=>metrics(Array(100).fill([1,0,1,0,a.p.hp]),a.p));
});
test('two independent scored search previews, history, all ordered trials and union readback',async()=>{
  const branches={};
  for(const source of ['history','regular','preferred']){
    const m=source==='history'?history:message(ctx,job,source);
    const data=await work(m,true);
    assert(data.preview);assert(data.finals.length>0);
    branches[source]=audit(ctx,job,source,data,preview);
    console.log(source,data.probes,data.finals.length,branches[source].qualifiedArchive.length,data.finals[0].ids);
    if(source==='history'){
      const mutated=structuredClone(data);mutated.finals[0].samples[0][1]++;
      assert.throws(()=>audit(ctx,job,source,mutated,preview),/Different outcomes/);
      console.log('first',metrics(data.finals[0].samples,data.profile));
    }
  }
  const union=JSON.parse(JSON.stringify(buildBucket(job,branches,ctx.current)));
  verifyUnion(job,union,branches);console.log('union',union.union.teams,union.union.variants);
  assert(union.squads.length>0);
});
