import assert from 'node:assert/strict';
import test from 'node:test';
import { plan, primaryEvidence, taskFor, readBranches, combine } from './solve-capture-union.mjs';
import { buildBucket, verifyUnion } from './publish-capture-union.mjs';
import { replayZoneTrials, prepareLegendCandidates, finishBucket } from './prune-worker.mjs';
import { selectionScore } from './elite-core-preference.mjs';
import { variantLineup } from '../shared/challenge-recommendations.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './solve-capture-union.mjs';

const active=await plan();
const state=fs.existsSync(path.join(root,'plan.json')) ? primaryEvidence(active) : active;
test('all 138 capture targets use the same legal pool and stage in both routes, without a fixed team or training',()=>{
  for(const job of state.jobs){
    const a=taskFor(job,'regular',state.core),b=taskFor(job,'preferred',state.core);
    const {id,preferredCore,...options}=b;
    assert.deepEqual(options,((({id,...rest})=>rest)(a)));
    assert.equal(preferredCore,state.core);
    const x=prepareLegendCandidates(a), y=prepareLegendCandidates(b);
    assert.deepEqual(x.spec.legalPool,y.spec.legalPool);
    const pool=[...x.spec.legalPool];
    assert(pool.some(id=>!preferredCore.has(id)));
    assert(pool.some(id=>selectionScore(1,id,preferredCore)>selectionScore(1,id,a.preferredCore)));
    assert(!x.existingTop10.length&&!y.existingTop10.length);
  }
});
for(const job of state.jobs.filter(j=>j.spec.foeId===720)){
  const ready=['regular','preferred'].every(n=>fs.existsSync(path.join(root,job.key+'-'+n+'.json')));
  test(job.key+': independent replay, union, and rejection of source or order drift',{skip:!ready},async()=>{
    const branches=readBranches(job,state);
    const {groups,stats}=combine(job,branches,state.core);
    assert(groups.length>0);
    const bucket=buildBucket(job,branches,state);
    assert.equal(bucket.squads.length,stats.teams);
    const rows=groups.flatMap(g=>g.variants);
    const candidates=new Set();
    for(const source of ['regular','preferred']){
      const part=rows.filter(v=>v.sources.includes(source));
      assert(part.length>0);
      candidates.add(part[0]);candidates.add(part.at(-1));
    }
    const same=rows.find(v=>v.sources.length===2);
    if(same)candidates.add(same);
    const {spec}=job;
    const start=(spec.foeId*5+(spec.chroma?6+spec.chroma:spec.elite))*1024+256+12000000;
    const seeds=Array.from({length:100},(_,i)=>start+i);
    for(const v of candidates){
      const {results}=await replayZoneTrials(spec,spec.elite,v.ids,v.monBuilds,seeds);
      assert.equal(results.length,100);
      assert.equal(results.filter(r=>r.cleared).length,v._wins);
      const mean = field => results.reduce((sum, r) => sum + r[field], 0) / results.length;
      assert.equal(+mean('totalTurns').toFixed(1),v.avgTurns);
      assert.equal(+mean('ko').toFixed(2),v.avgKo);
      assert.equal(mean('steps'),v.avgSteps);
    }
    const altered=structuredClone(bucket);
    altered.squads[0].variants[0].sources=[];
    assert.throws(()=>verifyUnion(job,altered,branches));
    const changed=structuredClone(bucket);
    const sq=changed.squads[0],v=sq.variants[0];
    v.orderIds=[...variantLineup(sq.ids,v,true)].reverse();
    assert.throws(()=>verifyUnion(job,changed,branches));
    const lost=structuredClone(bucket);
    lost.squads.pop();
    assert.throws(()=>verifyUnion(job,lost,branches));
    const threshold=structuredClone(rows[0]);
    const measured=new Map([79,80].map(w=>[w,{...threshold,_wins:w,winRate:w}]));
    const filtered=finishBucket(taskFor(job,'regular',state.core),measured,80,[]);
    assert.deepEqual(filtered.bucket.qualifiedArchive.map(v=>v._wins),[80]);
  });
}

import { openRoute, battle } from './raid-chroma-path.mjs';
import { supplement, validateReceipt } from './solve-raid-chroma.mjs';
import { digest } from './solve-capture-union.mjs';

const raidJob=active.jobs.find(j=>j.key==='shiny-73821');
test('a closed zone or a zero-turn record never becomes a defeat or an empty raid recommendation',async()=>{
  const {spec}=raidJob;
  const empty={bossHp:0,qualifiedArchive:[],bestTestedWinRate:0};
  assert.throws(()=>buildBucket(raidJob,{regular:empty,preferred:empty},state),/missing raid battle/);
  assert.throws(()=>battle({Adventure:{startZone:()=>true,state:{zone:{}},step:()=>[{type:'zoneShut'}]},Game:{activeTeam:()=>[]}},73821,6,[]),/zoneShut/);
  await assert.rejects(replayZoneTrials(spec,5,[],[],[1]),/openRoute/);
});

test('Primal Kyogre: complete capture, elite I-V and replay all 100 independent chroma seeds',async()=>{
  const patch=supplement(active,state);
  const {spec,key}=raidJob,{team,metas}=patch.routes[key];
  const session=await openRoute(spec,team,metas);
  const firstSeed=(spec.foeId*5+8)*1024+256+12000000;
  const sample=i=>session.trial(team.ids,metas,team.builds,firstSeed+i);
  const results=Array.from({length:100},(_,i)=>sample(i));
  assert(results.every(r=>r.bossHp===34678&&r.totalTurns>0));
  assert.deepEqual(results[0],sample(0));
  const other=[...team.ids].reverse(), reverseMeta=[...metas].reverse(), reverseBuilds=[...team.builds].reverse();
  const changed=session.trial(other,reverseMeta,reverseBuilds,firstSeed+1);
  assert(changed.totalTurns>0&&changed.bossHp===34678);
  assert.deepEqual(results[1],sample(1));
  const samples=results.map(r=>[+r.cleared,r.totalTurns,r.steps,r.ko,r.meterHp,+r.captureEvent]);
  const changedHp=results.filter(r=>r.meterHp!==r.bossHp);
  assert(changedHp.length>0 && changedHp.every(r=>r.captureEvent && r.cleared));
  const wins=samples.reduce((n,s)=>n+s[0],0);
  const avg=n=>samples.reduce((v,r)=>v+r[n],0)/100;
  const {evalTeamCostV2}=await import('./elite-cost-model.mjs');
  const row={ids:team.ids,monBuilds:team.builds,_wins:wins,winRate:wins,bossHp:34678,avgTurns:+avg(1).toFixed(1),avgSteps:avg(2),avgKo:avg(3),costScore:evalTeamCostV2(metas,team.builds)};
  const lineup=JSON.stringify(team.ids.map((id,i)=>{const b=team.builds[i];return [id,b.r,b.t,+!!b.s,b.sd||0]}));
  const audit={starts:100,finished:100,hp:34678,firstSeed,finals:[{key:lineup,samples}]};
  const bucket={bossHp:34678,searchBattles:100,captureAudit:{preference:0,minimumWins:80},testedBuilds:1,elite:5,chromaPhase:2,trials:100,qualifiedArchive:wins>=80?[row]:[],bestTestedWinRate:wins};
  const payload={proof:session.proof,bucket,audit};
  const verify=p=>validateReceipt(raidJob,'regular',{revision:patch.revision,key,source:'regular',hash:digest(p),...p},patch);
  assert.equal(verify(payload),bucket);
  for(const corrupt of [p=>p.audit.finals[0].samples.pop(),p=>p.audit.starts--,p=>p.audit.finals[0].samples[0][4]=0,p=>p.audit.finals[0].samples[1][1]=0,p=>p.audit.finals.push(p.audit.finals[0]),p=>p.proof.stages.shift(),p=>p.proof.catches=[],p=>p.proof.time++,p=>p.bucket.captureAudit.preference=2]){
    const broken=structuredClone(payload);corrupt(broken);assert.throws(()=>verify(broken));
  }
  console.log('Kyogre route: '+wins+'/100 wins in replay (validation lineup only)');
});

import {historyPlan,historyBucket} from './replay-raid-chroma.mjs';

test('Kyogre raid keeps qualifying prior builds, checks original samples, and does not count history as a search hit',async()=>{
  const patch=supplement(active,state), h=historyPlan(patch),job=raidJob;
  const route=patch.routes[job.key], session=await openRoute(job.spec,route.team,route.metas);
  const rows=h.candidates.get(job.key);
  assert.equal(rows.length,4);
  const firstSeed=(job.spec.foeId*5+8)*1024+12000000+256;
  const finals=rows.map(({ids,builds,metas})=>({
    key:JSON.stringify(ids.map((id,i)=>[id,builds[i].r,builds[i].t,+!!builds[i].s,builds[i].sd||0])),
    samples:Array.from({length:100},(_,i)=>{
      const r=session.trial(ids,metas,builds,firstSeed+i);
      return [+r.cleared,r.totalTurns,r.steps,r.ko,r.meterHp,+r.captureEvent,r.bossHp];
    })
  }));
  const body={revision:h.revision,key:job.key,source:'history',firstSeed,proof:session.proof,finals};
  const verify=(data,shared)=>historyBucket(job,h,{...data,hash:digest(data)},session.proof,shared);
  const history=verify(body);
  assert.deepEqual(history.qualifiedArchive.map(r=>r.winRate),[82,82]);
  assert.equal(history.searchBattles,400);
  const branch={bossHp:history.bossHp,elite:5,chromaPhase:2,searchBattles:100,testedBuilds:1,trials:100,
    captureAudit:{preference:0,minimumWins:80},bestTestedWinRate:75,qualifiedArchive:[]};
  const pair={regular:branch,preferred:{...branch,captureAudit:{...branch.captureAudit,preference:state.core.size}},history};
  const result=buildBucket(job,pair,state);
  assert.equal(result.union.teams,1);
  assert.equal(result.union.variants,2);
  assert.equal(result.union.regular.teams+result.union.preferred.teams,0);
  assert.equal(result.union.history.addedTeams,1);
  assert.equal(result.bestTestedWinRate,82);
  assert.equal(result.minCostScore,Math.min(...history.qualifiedArchive.map(x=>x.costScore)));
  assert.deepEqual(result.squads[0].variants.map(v=>v.sources),[['history'],['history']]);
  const overlap=buildBucket(job,{...pair,regular:{...branch,bestTestedWinRate:82,qualifiedArchive:[history.qualifiedArchive[0]]}},state);
  assert.equal(overlap.union.teams,1);
  assert.equal(overlap.union.history.addedTeams,0);
  assert.equal(overlap.union.history.addedBuilds,1);
  assert.equal(overlap.union.variants,2);
  assert.deepEqual(overlap.squads[0].variants.find(v=>v.sources.includes('regular')).sources,['regular','history']);
  for(const mutate of [d=>d.firstSeed++,d=>d.finals.pop(),d=>d.finals[0].samples.pop(),d=>d.finals[0].samples[2][1]=0,d=>d.finals[1].key=d.finals[0].key]){
    const changed=structuredClone(body); mutate(changed); assert.throws(()=>verify(changed));
  }
  const shared=new Map([[finals[0].key,structuredClone(finals[0].samples)]]);
  shared.get(finals[0].key)[0][1]++;
  assert.throws(()=>verify(body,shared),/Different shared trial/);
});

import {captureHistoryPlan,readHistory} from './replay-capture-history.mjs';

test('ordinary capture replay rejects missing trials and merges an empty legal archive without dropping search hits',()=>{
  const h=captureHistoryPlan(active,state);
  assert.equal(h.jobs.filter(j=>j.mode==='normal').length,67);
  assert.equal(h.jobs.filter(j=>j.mode==='shiny').length,63);
  assert(!h.candidates.has('shiny-73821'));
  const empty=h.jobs.find(j=>j.key==='normal-377');
  assert.equal(h.candidates.get(empty.key).length,0);
  const body={source:'history',revision:h.revision,key:empty.key,firstSeed:h.manifest.inputs[empty.key].firstSeed,finals:[]};
  const replay=readHistory(empty,h,{...body,hash:digest(body)});
  assert.equal(replay.testedBuilds,0);
  const j=h.jobs.find(x=>x.key==='normal-720');
  const key=h.manifest.inputs[j.key].keys[0];
  const missing={...body,key:j.key,firstSeed:h.manifest.inputs[j.key].firstSeed,finals:[{key,samples:[]}]};
  assert.throws(()=>readHistory(j,h,{...missing,hash:digest(missing)}),/Missing or reordered/);
  const b=readBranches(j,state);
  const base=buildBucket(j,b,state),combined=buildBucket(j,{...b,history:replay},state);
  assert.deepEqual(combined.squads,base.squads);
  assert.equal(combined.union.history.addedTeams,0);
});
