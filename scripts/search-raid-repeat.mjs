import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { isMainThread, parentPort } from 'node:worker_threads';
import { context, measure, pool, signature, targets } from './raid-repeat.mjs';
import { scoreCandidatesForBoss, buildDiverseEliteTeams } from './prune-worker.mjs';
import { AXIS_DEFS, evalTeamCostV2, GUARANTEED_MEGA_IDS } from './elite-cost-model.mjs';
import { normalizeBuildsShiny } from './shiny-dex-helper.mjs';

// Each lane has its own search budget and can only spend resources enabled by its mask.
const lanes = {
  all:'111', zeroShiny:'110', zeroTaste:'101', zeroRank:'011', zeroShinyTaste:'100',
  zeroRankTaste:'001', zeroShinyRank:'010', zeroAll:'000', zeroLegend:'111',
  noLegendMega:'111', noRegularMega:'111', noMega:'111'
};
const order = (a,b) => a.costScore-b.costScore || b.winRate-a.winRate;
const strength = (a,b) => b.winRate-a.winRate || order(a,b);
const unique = rows => [...new Map(rows.map(row=>[signature(row),row])).values()];

export async function search({foeId, lane, mask, old, index}) {
  const state=await context(foeId), {ctx,cfg,legal,g}=state;
  const axis=AXIS_DEFS.find(a=>a.code===mask);
  const permit = id => {
    const mega=g.FORMS.isMega(id), legend=g.Game.isLegend(id);
    if (g.FORMS.baseOf(id) === g.FORMS.baseOf(foeId)) return false;
    if (lane==='zeroLegend' && legend) return false;
    if (lane==='noLegendMega' && mega && legend) return false;
    if (lane==='noRegularMega' && mega && !legend && !GUARANTEED_MEGA_IDS.has(id)) return false;
    return lane!=='noMega' || !mega;
  };
  const spec={...ctx.spec,legalPool:new Set([...ctx.spec.legalPool].filter(permit))};
  const ranks=scoreCandidatesForBoss(spec,1,[axis])[mask];
  const fresh=buildDiverseEliteTeams(spec,ranks).filter(ids=>legal(ids));
  const tips=g.LegendZones.get(foeId).tips.filter(id=>spec.legalPool.has(id));
  const rosters=new Map();
  function offer(ids){
    if(ids.every(id=>spec.legalPool.has(id)) && legal(ids)) rosters.set(ids.join(','),ids);
  }
  fresh.forEach(offer);
  for(const ids of [tips,...fresh.slice(0,5)]){
    const team=[];
    for(const id of [...ids,...tips,...ranks.nonLegRanked]){
      if(team.length===6)break;
      if(!team.includes(id)&&[...team,id].filter(x=>g.FORMS.isMega(x)).length<=1 &&
         [...team,id].filter(x=>g.Game.isLegend(x)).length<=1)team.push(id);
    }
    offer(team);
  }
  for(const row of old)offer(row.ids);
  for(const ids of [...rosters.values()].slice(0,5)){
    for(let i=0;i<6;i++){
      const alt=ids.slice();
      alt[i]=ranks.nonLegRanked.slice(0,15).filter(id=>!ids.includes(id))[i];
      offer(alt);
    }
  }
  const build=(ids,r,t,sd)=>({ids,monBuilds:ctx.metasFor(ids).map(m=>({
    r:axis.allowRank?r:0, t:axis.allowTaste?t:0,
    s:+(axis.allowShiny && !m.isLegend && sd>0),sd:axis.allowShiny&&!m.isLegend?sd:0
  }))});
  const prepare=({ids,monBuilds})=>{
    const metas=ctx.metasFor(ids);
    const builds=normalizeBuildsShiny(metas,monBuilds);
    return {ids,monBuilds:builds,costScore:evalTeamCostV2(metas,builds)};
  };
  let battles=0;
  const seen=new Map();
  async function sample(x,n,phase){
    const id=phase+':'+signature(x);
    if(seen.has(id))return seen.get(id);
    const row=await measure(state,x,10000000+index*1000000+phase*10000,n);
    battles+=n;
    seen.set(id,row);
    return row;
  }
  async function scan(xs,n,phase){
    const rows=[];
    for(const x of unique(xs.map(prepare)))if(legal(x.ids,x.monBuilds))rows.push(await sample(x,n,phase));
    return rows;
  }
  const all=[...rosters.values()];
  const initial=await scan(all.flatMap(ids=>[[1,17,0],[1,17,4],[5,17,10]].map(a=>build(ids,...a))),8,0);
  const best=[],keys=new Set();
  for(const row of initial.sort(strength)){
    if(keys.has(row.ids.join()))continue;
    keys.add(row.ids.join());best.push(row.ids);
    if(best.length>=7)break;
  }
  const variants=[];
  for(const ids of best){
    for(const [r,t,sd] of [[0,17,0],[1,17,0],[2,17,0],[3,17,0],[5,17,0],[0,17,3],[0,17,6],[0,17,10],[1,17,1],[1,17,2],[1,17,4],[1,17,6],[1,17,10],[3,17,8],[5,17,10]])variants.push(build(ids,r,t,sd));
    for(let i=0;i<6;i++){
      const swapped=ids.slice();[swapped[0],swapped[i]]=[swapped[i],swapped[0]];
      variants.push(build(swapped,1,17,0),build(swapped,1,17,4),build(swapped,5,17,10));
    }
  }
  const screened=await scan(variants,12,1);
  const select=(rows,limit)=>unique([...rows.filter(x=>x.winRate>=cfg.minRate).sort(order).slice(0,limit),...rows.slice().sort(strength).slice(0,2)]);
  let frontier=await scan(select([...screened,...initial],10),64,2);
  for(let round=0;round<3;round++){
    const moves=[];
    for(const src of select(frontier,3)){
      const copy=()=>src.monBuilds.map(b=>({r:b.r,s:b.s,t:b.t,sd:b.sd??0}));
      for(let i=0;i<6;i++){
        const m=src.monBuilds[i];
        for(const [field,value] of [['r',0],['r',Math.max(0,m.r-1)],['t',0],['t',1],['t',Math.max(0,m.t-4)],['sd',0],['sd',Math.max(0,(m.sd??0)-1)]]){
          if(!(value<m[field]))continue;
          const b=copy();b[i][field]=value;
          if(field==='sd'&&value===0)b[i].s=0;
          moves.push({ids:src.ids,monBuilds:b});
        }
        const j=(i+round+1)%6,ids=src.ids.slice(),monBuilds=copy();
        [ids[i],ids[j]]=[ids[j],ids[i]];
        [monBuilds[i],monBuilds[j]]=[monBuilds[j],monBuilds[i]];
        moves.push({ids,monBuilds});
      }
    }
    const neighbors=await scan(moves,14,3+round);
    frontier=await scan(select([...frontier,...neighbors],8),72,6+round);
  }
  const finalists=await scan(select(frontier,4),300,10);
  return {lane,mask,battles,fresh:fresh.length,rosters:all.length,examined:seen.size,finalists:finalists.sort(order)};
}

if(!isMainThread){
  parentPort.on('message',async ({repeatTask:t})=>{
    if(!t?.search)return;
    try{parentPort.postMessage({result:await search(t)});}
    catch(e){parentPort.postMessage({error:e.stack});}
  });
}else if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const dir=process.argv[2];
  const {foeId,build,measurements}=JSON.parse(fs.readFileSync(path.join(dir,'baseline.json')));
  assert.equal(build,targets[foeId].build);
  const tasks=Object.entries(lanes).map(([lane,mask],index)=>({search:true,lane,mask,index,foeId,old:measurements}));
  const results=await pool(tasks,import.meta.url);
  fs.writeFileSync(path.join(dir,'search.json'),JSON.stringify({foeId,build,results}),{flag:'wx'});
  console.log(JSON.stringify(results.map(x=>[x.lane,x.battles,x.fresh,x.finalists.map(v=>[v.costScore,Math.round(v.winRate*10)/10])])));
}
