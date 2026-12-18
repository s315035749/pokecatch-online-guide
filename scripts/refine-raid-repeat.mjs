// Local search around the threshold, with a separate holdout for each finalist.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {context, pool, signature, wilson} from './raid-repeat.mjs';
import {evalTeamCostV2, GUARANTEED_MEGA_IDS} from './elite-cost-model.mjs';
import {normalizeBuildsShiny} from './shiny-dex-helper.mjs';

const [dir,stage='refinement']=process.argv.slice(2);
assert(['refinement','value','trim','budget'].includes(stage));
const read=n=>JSON.parse(fs.readFileSync(path.join(dir,n+'.json'),'utf8'));
const save=(n,v)=>fs.writeFileSync(path.join(dir,n+'.json'),JSON.stringify(v),{flag:'wx'});
const {foeId,build,results}=read('search');
const {cfg,ctx,legal,g}=await context(foeId);
assert.equal(build,cfg.build);
const compare=(a,b)=>a.costScore-b.costScore||b.winRate-a.winRate;
const target=cfg.minRate;
const base=results.flatMap(x=>x.finalists).filter(v=>v.winRate>=target).sort(compare)[0];
const rows=new Map();
function add(ids,builds){
  if(!legal(ids,builds))return;
  const metas=ctx.metasFor(ids), monBuilds=normalizeBuildsShiny(metas,builds);
  const row={ids,monBuilds,costScore:evalTeamCostV2(metas,monBuilds)};
  if(row.costScore<=base.costScore*1.15)rows.set(signature(row),row);
}
const ids=base.ids;
const builds=base.monBuilds.map(b=>({r:b.r,s:b.s,sd:b.sd||0,t:b.t}));
for(let i=0;i<6;i++){
  for(const r of [0,1,2])for(const t of [0,1,5,9,13,15,16,17]){
    const a=structuredClone(builds);a[i].r=r;a[i].t=t;add(ids,a);
  }
  for(let j=0;j<i;j++){
    const lineup=ids.slice(),a=structuredClone(builds);
    [lineup[i],lineup[j]]=[lineup[j],lineup[i]];
    [a[i],a[j]]=[a[j],a[i]];
    add(lineup,a);
    const b=structuredClone(builds);b[i].r=b[j].r=0;add(ids,b);
  }
  for(const alt of new Set(results.flatMap(l=>l.finalists.flatMap(v=>v.ids)))){
    if(ids.includes(alt))continue;
    const lineup=ids.slice();lineup[i]=alt;
    add(lineup,builds);
  }
}
// Same filter as the UI: story/milestone Megas do not require a random drop.
const noDrop=v=>v.ids.every(id=>!g.FORMS.isMega(id)||g.Game.isLegend(id)||GUARANTEED_MEGA_IDS.has(id));
const candidates=[...rows.values()].filter(x=>signature(x)!==signature(base));
const workers=stage==='budget'?14:6;
const run=(list,start,n)=>pool(list.map(row=>({row,start,n,foeId})),undefined,workers);
const dedup=a=>[...new Map(a.map(x=>[signature(x),x])).values()];
const best=(a,n)=>dedup([...a.filter(x=>x.winRate>=target-2).sort(compare).slice(0,n),
  ...a.slice().sort((a,b)=>b.winRate-a.winRate||compare(a,b)).slice(0,n),
  ...a.filter(noDrop).sort((a,b)=>b.winRate-a.winRate||compare(a,b)).slice(0,3)]);
async function screen(){
  if(stage==='budget'){
    const previous=read('trim');
    assert(previous.build===build && previous.foeId===foeId);
    const team=previous.final.filter(x=>x.evidence.ci95[0]>=target).sort(compare)[0];
    const high=(a,b)=>b.winRate-a.winRate||compare(a,b);
    const select=(a,n)=>dedup([...a.filter(x=>x.winRate>=target-1).sort(compare).slice(0,n),
      ...a.filter(x=>x.winRate>=target+3).sort(compare).slice(0,n),...a.slice().sort(high).slice(0,2)]);
    rows.clear();
    for(let mask=0;mask<64;mask++){
      const setup=team.monBuilds.map(({t},i)=>({s:0,sd:0,r:(mask>>i)&1,t}));
      add(team.ids,setup);
      add(team.ids,setup.map(b=>({...b,t:17})));
    }
    const probe=await run([...rows.values()],41000000,64);
    const anchors=await run(select(probe,4),42000000,320);
    rows.clear();
    for(const row of select(anchors,2)){
      const original=row.monBuilds.map(({r,t})=>({r,t,s:0,sd:0}));
      add(row.ids,original);
      for(let i=0;i<6;i++)if(original[i].t){
        for(const t of [0,1,9,13]){
          const next=structuredClone(original);next[i].t=t;add(row.ids,next);
        }
        for(let j=0;j<i;j++)if(original[j].t){
          const next=structuredClone(original);next[i].t=next[j].t=1;add(row.ids,next);
        }
      }
    }
    const taste=await run([...rows.values()].filter(x=>x.costScore<team.costScore),43000000,60);
    const rank=await run(select([...taste,...anchors.filter(x=>x.costScore<team.costScore)],6),44000000,350);
    const close=await run(select(rank,2),45000000,1200);
    const low=close.filter(x=>x.winRate>=target).sort(compare)[0];
    const safe=close.filter(x=>x.winRate>=target+2).sort(compare)[0]??close.slice().sort(high)[0];
    const shortlist=dedup([low,safe].filter(Boolean));
    return {probe:probe.length,anchors,tasteCount:taste.length,rank,close,shortlist};
  }
  if(stage==='trim'){
    const prior=read('value');
    assert(prior.foeId===foeId && prior.build===build);
    const anchor=prior.final.filter(v=>v.evidence.ci95[0]>=target).sort(compare)[0];
    const ids=anchor.ids;
    const high=(a,b)=>b.winRate-a.winRate||compare(a,b);
    const original=anchor.monBuilds.map(({r,t,s,sd=0})=>({r,t,s,sd}));
    rows.clear();
    for(let i=0;i<6;i++){
      const down=structuredClone(original);down[i].r=0;
      add(ids,down);
      add(ids,down.map(b=>({...b,t:17})));
      if(!original[i].t)continue;
      for(const t of [0,1,5,9,13]){
        const taste=structuredClone(original);taste[i].t=t;add(ids,taste);
        if(t===1||t===9)for(let j=0;j<i;j++){
          if(!original[j].t)continue;
          const pair=structuredClone(taste);pair[j].t=t;add(ids,pair);
        }
      }
    }
    // Probe cheaper alternatives in the last two slots without changing the lead.
    for(const id of new Set(results.flatMap(l=>l.finalists.flatMap(x=>x.ids)))){
      if(ids.includes(id))continue;
      for(const i of [4,5]){
        const order=ids.slice();order[i]=id;
        add(order,original);add(order,original.map(b=>({...b,t:17})));
      }
    }
    const probe=await run([...rows.values()].filter(v=>v.costScore<anchor.costScore),36000000,96);
    const choose=(a,n)=>dedup([...a.filter(x=>x.winRate>=target-1).sort(compare).slice(0,n),...a.slice().sort(high).slice(0,n)]);
    const rank=await run(choose(probe,6),37000000,420);
    const close=await run(choose(rank,2),38000000,1400);
    const shortlist=choose(close,1);
    return {probe:probe.length,rank,close,shortlist};
  }
  if(stage==='refinement'){
    const probe=await run(candidates,31000000,24);
    const rank=await run(best(probe,10),32000000,300);
    return {probe:probe.length,rank,shortlist:best(rank,2)};
  }
  const previous=read('refinement-screen');
  assert(previous.foeId===foeId && previous.build===build);
  const noMega=x=>x.ids.every(id=>!g.FORMS.isMega(id));
  const high=(a,b)=>b.winRate-a.winRate||compare(a,b);
  const strongest=filter=>previous.rank.filter(filter).sort(high)[0];
  const guaranteed=x=>noDrop(x)&&!noMega(x);
  rows.clear();
  // Optimize both guaranteed Mega and no-Mega teams separately from RNG drops.
  for(const anchor of dedup([base,strongest(guaranteed),strongest(noMega)])){
    const {ids}=anchor;
    const full=anchor.monBuilds.map(()=>({r:1,s:0,t:17,sd:0}));
    add(ids,full);
    for(let i=0;i<6;i++){
      for(const t of [0,1,5,9,13]){
        const b=structuredClone(full);b[i].t=t;add(ids,b);
      }
      for(const r of [0,2]){
        const b=structuredClone(full);b[i].r=r;add(ids,b);
      }
      for(let j=0;j<i;j++){
        const order=ids.slice();[order[i],order[j]]=[order[j],order[i]];
        add(order,full);
        const b=structuredClone(full);b[i].t=b[j].t=1;add(ids,b);
      }
    }
    for(const x of previous.rank.filter(x=>noDrop(x)))add(x.ids,full);
  }
  const seen=new Set([base,...previous.shortlist].map(signature));
  const probe=await run([...rows.values()].filter(x=>!seen.has(signature(x))),33000000,60);
  const take=(a,limit)=>dedup([noMega,guaranteed,x=>!noDrop(x)].flatMap(filter=>{
    const subset=a.filter(filter);
    return [...subset.filter(x=>x.winRate>=target).sort(compare).slice(0,limit),...subset.sort(high).slice(0,limit)];
  }));
  const defaults=[...rows.values()].filter(x=>x.monBuilds.every(b=>b.r===1&&b.t===17)&&[base,strongest(guaranteed),strongest(noMega)].some(a=>a.ids.join()===x.ids.join()));
  const rank=await run(dedup([...defaults,...take(probe,4)]),34000000,400);
  const close=await run(dedup([...defaults,...take(rank,2)]),35000000,1100);
  const low=close.filter(x=>x.winRate>=target).sort(compare)[0];
  const steady=close.filter(x=>x.costScore<=(low??base).costScore*1.12).sort(high)[0];
  const shortlist=dedup([low,steady,...[noMega,guaranteed].map(f=>close.filter(f).filter(x=>x.winRate>=target).sort(compare)[0]),
    close.find(x=>!noDrop(x) && x.monBuilds.every(b=>b.r===1&&b.t===17))].filter(Boolean));
  return {probe:probe.length,rank,close,shortlist};
}
const screenName=stage+'-screen';
const saved=fs.existsSync(path.join(dir,screenName+'.json'));
const report=saved?read(screenName):{build,foeId,...await screen()};
assert(report.build===build&&report.foeId===foeId);
const {shortlist}=report;
const seedBase={refinement:200000000,value:300000000,trim:400000000,budget:600000000}[stage];
console.log(stage,report.probe,report.rank.length,shortlist.map(x=>[x.costScore,x.ids,x.winRate]));
if(!saved)save(screenName,report);
const jobs=shortlist.flatMap((row,i)=>Array.from({length:20},(_,j)=>({row,foeId,n:500,start:seedBase+i*100000+j*500})));
const batches=await pool(jobs,undefined,workers);
const combined=(parts,start)=>{
  const n=parts.reduce((s,t)=>s+t.evidence.n,0), wins=parts.reduce((s,t)=>s+t.evidence.wins,0);
  assert(parts.every(t=>signature(t)===signature(parts[0])));
  const mean=k=>+(parts.reduce((s,t)=>s+t[k]*t.evidence.n,0)/n).toFixed(2);
  return {...parts[0],_wins:wins,winRate:100*wins/n,avgTurns:mean('avgTurns'),avgKo:mean('avgKo'),avgSteps:mean('avgSteps'),evidence:{wins,n,start,ci95:wilson(wins,n)}};
};
const final=[];
for(const [i,row] of shortlist.entries()){
  const start=seedBase+i*100000;
  let result=combined(batches.slice(i*20,i*20+20),start);
  if(Math.abs(result.winRate-target)<=2){
    const extra=await pool(Array.from({length:60},(_,j)=>({row,foeId,n:500,start:start+10000+j*500})),undefined,workers);
    const initialWins=result._wins;
    result=combined([result,...extra],start);result.evidence.initialWins=initialWins;
  }
  final.push(result);
}
save(stage,{build,foeId,final});
console.log('additional holdout',JSON.stringify(final.map(x=>[x.ids,x.costScore,x.evidence])));
