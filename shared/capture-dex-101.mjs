import { distinctCaptureVariants } from './elite-release.mjs';
import { compareRecommendation } from './challenge-recommendations.mjs';
import { quotaGroups } from './challenge-quotas.mjs';
import { onlyMinimum, compareMeasured } from './minimum-dex.mjs';

// Compare WHOLE measured conditions. Rank, taste, order and search source must
// not reintroduce a higher regional requirement for the same six members.
export const selectionRule='minimum-per-roster-1';
export function minimumForRoster(sq,rows,sizes) {
  if(!rows.length)return [];
  const plain=rows.filter(v=>!v.monBuilds.some(m=>m.s));
  if(plain.length)return plain;
  const finalists=onlyMinimum(sq,rows,sizes);
  return [finalists.reduce((a,b)=>compareMeasured(a,b,sizes)<=0?a:b)];
}

// Game 0.6.247. Real release sizes are also checked against the solver manifest.
const regionalSizes=Object.freeze({"kanto":146,"johto":94,"hoenn":125,"sinnoh":91,"unova":138,"kalos":66});
const sizeMatch=sizes=>sizes && Object.entries(regionalSizes).every(([reg,n])=>sizes[reg]===n);

// Only apply verified, matching data. A missing supplement leaves the archive intact.
function fits(squad,row) {
  const check=row.dexCheck, src=squad.variants.find(v=>v.variantIdx===check?.sourceIdx);
  if (!src || !check || !Number.isInteger(check.wins) || check.trials!==1000 || check.wins<825 || check.wins>1000 ||
      !Number.isInteger(row.winRate) || row.winRate<80 || row.winRate>100 ||
      check.sourceCost!==src.costScore || !(row.costScore<src.costScore) || row.monBuilds?.length!==6 ||
      row.orderIds?.length!==6 || row.orderIds.some((id,i)=>id!==(src.orderIds??squad.ids)[i])) return false;
  const tiers=new Map();
  const matches=row.monBuilds.every((b,i)=>{
    const original=src.monBuilds[i];
    if(b.r!==original.r || b.t!==original.t || b.fixed!==original.fixed)return false;
    if(!b.s)return !b.sd;
    if(!original.s || b.sreg!==original.sreg || !Number.isInteger(b.sd) || b.sd<1 || b.sd>original.sd)return false;
    if(tiers.has(b.sreg) && tiers.get(b.sreg)!==b.sd)return false;
    tiers.set(b.sreg,b.sd);
    return row.shinyDexReqs?.[b.sreg]===10*b.sd;
  });
  return matches && Object.keys(row.shinyDexReqs??{}).length===tiers.size;
}

function extend(sq,rows,sizes) {
  const old=sq.variants;
  const last=Math.max(0,...old.map(v=>v.variantIdx));
  const fresh=rows.map((v,i)=>({...v,variantIdx:last+i+1}));
  const variants=minimumForRoster(sq,[...old,...fresh],sizes);
  if(variants.length===old.length && variants.every((v,i)=>v===old[i]))return sq;
  const cheapest=[...variants].sort((a,b)=>compareRecommendation(a,b,'cost'));
  const plain=cheapest.find(v=>v.isZeroShiny);
  return {...sq,variants,minCostScore:cheapest[0].costScore,minCostSummary:cheapest[0].costSummary,
    maxWinRate:Math.max(...variants.map(v=>v.winRate)),hasZeroShiny:!!plain,
    hasZeroRank:variants.some(v=>v.isZeroRank),hasZeroTaste:variants.some(v=>v.isZeroTaste),
    ...(plain?{minNoShinyCostScore:plain.costScore}:{})};
}

export function withDexRelease(base,release) {
  if(!release?.full || release.selection!==selectionRule || !sizeMatch(release.sizes) || release.version!=='1.0.1' || release.build!==base.build || !base.revision ||
     release.baseRevision!==base.revision || release.raidRevision!==base.fixedRaids?.revision ||
     release.roamRevision!==base.roaming?.revision || !Array.isArray(release.additions))return base;
  const buckets=new Map();
  for(const {key,compKey,rows} of release.additions){
    const [mode,id]=key.split('-');
    const bucket=base[mode]?.[id];
    if(bucket?.union?.key!==key || !bucket.captureUnion || !rows?.length)return base;
    const sq=bucket.squads.find(s=>s.compKey===compKey);
    if(!sq || !Array.isArray(rows) || !rows.every(row=>fits(sq,row)))return base;
    const selected=minimumForRoster(sq,[...sq.variants,...rows],release.sizes);
    if(rows.some(row=>!selected.includes(row)))return base;
    if(!buckets.has(key))buckets.set(key,new Map());
    const batch=buckets.get(key);
    if(batch.has(compKey))return base;
    batch.set(compKey,rows);
  }
  // Also remove redundant high bonuses in teams with no newly accepted row.
  for(const mode of ['normal','shiny'])for(const bucket of Object.values(base[mode])){
    if(!bucket.captureUnion || !bucket.union?.key)continue;
    if(!buckets.has(bucket.union.key) && bucket.squads.some(sq=>sq.variants.some(v=>v.monBuilds.some(b=>b.s))))buckets.set(bucket.union.key,new Map());
  }
  const out={...base,normal:{...base.normal},shiny:{...base.shiny}};
  for(const [key,patch] of buckets){
    const [mode,id]=key.split('-'), bucket=base[mode][id];
    const squads=bucket.squads.map(sq=>extend(sq,patch.get(sq.compKey)??[],release.sizes));
    const all=squads.flatMap(s=>s.variants);
    const first=all.reduce((a,b)=>compareRecommendation(a,b,'cost')<=0?a:b);
    const peak=Math.max(...all.map(v=>v.winRate));
    const displayVariants=squads.reduce((n,s)=>n+distinctCaptureVariants(s.ids,s.variants).length,0);
    const compare=(a,b)=>compareRecommendation(a,b,mode==='normal'?'stable':'cost');
    const top10=squads.map(s=>({s,v:s.variants.reduce((a,b)=>compare(a,b)<=0?a:b)}))
      .sort((a,b)=>compare(a.v,b.v)).slice(0,10).map(({s,v},i)=>{
        const ids=v.orderIds??s.ids;
        return {...v,ids,namesZh:ids.map(x=>s.namesZh[s.ids.indexOf(x)]),rank:i+1,legendCount:s.legendCount,isZeroLegend:s.isZeroLegend};
      });
    out[mode][id]={...bucket,squads,top10,dexRelease:release.version,quotaGroups:quotaGroups(squads),
      minCostScore:first.costScore,minCostSummary:first.costSummary,minTierLabel:first.tierLabel,minTierKey:first.tierKey,
      bestTestedWinRate:peak,union:{...bucket.union,peak,displayVariants,variants:all.length,minCost:first.costScore}};
  }
  return out;
}
