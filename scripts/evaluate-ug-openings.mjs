// v3 offline evaluation. No optimization or account. Only --write-site updates the local site projection.
// node scripts/evaluate-ug-openings.mjs [--save] [--write-site] [--check-site]
// --save writes the 17-mode analysis and two-profile projection ONLY into fixtures.
// Training data decides the roster/order. Only matched validation measurements
// are averaged here. A run is the paired seed index, NOT one of 15*32 openings.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const dir=new URL('./ug-daily-fixtures/',import.meta.url);
const data=new URL('../docs/.vitepress/data/',import.meta.url);
const path=label=>new URL('ug232-'+label+'.json',dir);
const read=u=>JSON.parse(fs.readFileSync(u,'utf8').replace(/^\uFEFF/,''));
const hash=(u,lf=false)=>createHash('sha256').update(lf?fs.readFileSync(u,'utf8').replace(/\r\n/g,'\n'):fs.readFileSync(u)).digest('hex');
const file=u=>read(path(u));
const f=file('openings-v3-frozen'),g=file('opening-grid-r3-zones'),audit=file('opening-v3-certificate'),carry=file('overday-v3-certificate');
assert.equal(f.build,'5c4243f096');assert.equal(f.gameVersion,'0.6.232');
assert.equal(hash(path('openings-v3-frozen'),true),audit.frozenLF);
assert.equal(audit.frozenLF,'8bdbe611b588b5f9e267f8fab11824d5fe1a95de947935043b94678e58762aec');
assert.equal(f.trainHash,'3fa791fe09456723da0ca167d6febd6871071ab415f976b25204b0900e3c74f4');
for(const z of [g,audit,carry])assert.equal(f.trainHash,z.trainHash);
assert.equal(f.entries.length,45);assert.equal(f.candidateCount,278);
const validation=path('holdout-501-532');
const fileSha256=hash(validation);
assert.equal(fileSha256,'c467d45542b7e8d8b20167a6bc0d9e392bef48c1ddb6a5ee491fd9c5528e5480');
const h=read(validation);
const ceiling=file('opening-unrestricted-v3');
const unrestricted=ceiling.models.default;
assert.equal(unrestricted.trainHash,f.trainHash);
assert.equal(unrestricted.mipGap,0);
assert.equal(unrestricted.unrestrictedCeiling,ceiling.models['-all'].unrestrictedCeiling);
assert.equal(file('expand-B-r3').screen.pilotOnly.length,36);
if(h.frozenSHA256)assert.equal(h.frozenSHA256.toLowerCase(),'55d117dc6269a2635c278337a3e513cc129997c8983442f6c54c6e233aee0af4');
for(const q of ['build','gameVersion','start','capSec','keys'])assert.deepEqual(f[q],h[q]);
assert.equal(h.entries.length,f.entries.length);
assert.deepEqual(h.replicates,Array.from({length:32},(_,i)=>501+i));
assert.deepEqual(h.fields.slice(0,9),['cappedEq','cappedSec','cappedFloor','naturalEq','naturalSec','naturalFloor','rolledEq','rolledShards','rolledGeode4']);
const N=h.replicates.length;
const sum=x=>x.reduce((a,b)=>a+b,0);
const avg=x=>sum(x)/x.length;
const round=(v,digits=2)=>{assert(Number.isFinite(v));const x=Number(v.toFixed(digits));return Object.is(x,-0)?0:x;};
const ci=(x,digits=2)=>{
  assert.equal(x.length,N);const v=avg(x);
  const d=2.039513446396408*Math.sqrt(sum(x.map(w=>(w-v)**2))/(N-1)/N);
  return [round(v-d,digits),round(v+d,digits)];
};
const dex=new Map(read(new URL('pokedex-full.json',data)).list.map(t=>[t.id,t]));
const raw=new Map();
const teamStats={};
for(const c of f.entries){
  const matches=h.entries.filter(t=>t.j===c.j&&t.ids.join()===c.ids.join());
  assert.equal(matches.length,1,JSON.stringify(c));
  const a=matches[0].rows;
  assert.equal(a.length,N);
  for(const z of a){
    assert(z.slice(0,9).every(Number.isFinite)&&z.length>=9);
    assert(z[0]>=0&&z[1]>0&&z[1]===Math.min(8520,z[4])&&z[2]<=z[5]);
    assert(z[6]>=0&&z[7]>=0&&z[8]>=0);
    if(z[4]<=8520)assert.equal(z[0],z[3]);
  }
  raw.set(c.cell,a);
  teamStats[c.cell]={runs:N,meanEq:round(avg(a.map(r=>r[0]))),meanMin:round(avg(a.map(r=>r[1]))/60),
    meanFloor:round(avg(a.map(r=>r[2])),1),recalls:a.filter(r=>r[4]>8520).length};
}
const byMode={};const series={};
function analyze(m){
  const routes=m.routes.map((r,idx)=>{
    assert.deepEqual(r.missing,g.screens[idx].missing);
    assert.equal(r.cells.length,10);assert.equal(new Set(r.cells.flatMap(k=>g.cols[k].bodyIds)).size,30);
    assert.deepEqual(r.batches.flat().sort((a,b)=>a-b),[...r.cells].sort((a,b)=>a-b));
    let blocked=new Set(r.missing);
    for(const b of r.batches){
      const P=new Set(b.map(k=>g.cols[k].key));
      assert(b.length>0&&b.length<=4&&P.size===b.length);
      assert([...P].every(x=>!blocked.has(x)));
      blocked=P.size===1?new Set([...blocked,...P]):P;
    }
    const stats=h.replicates.map((_,i)=>{
      const rows=r.cells.map(k=>raw.get(k)[i]);
      const wall=sum(r.batches.map(b=>Math.max(...b.map(k=>Math.ceil(raw.get(k)[i][1]/60)))));
      const cum=sum(rows.map(a=>a[1]))/60;
      assert(cum<=1420+1e-8&&wall<=r.maxWallMin&&r.maxWallMin===142*r.batches.length);
      return {eq:sum(rows.map(a=>a[0])),rolled:sum(rows.map(a=>a[6])),cum,wall,
        recalls:rows.filter(a=>a[4]>8520).length,uncappedEq:sum(rows.map(a=>a[3])),
        uncappedTotal:sum(rows.map(a=>a[4]/60)),uncappedOver:sum(rows.map(a=>a[4]))>=86400?1:0};
    });
    return {...r,stats};
  });
  const full=routes.flatMap(r=>r.stats);
  // Use one independent observation per replicate after averaging the 15 scenarios.
  const draws=k=>h.replicates.map((_,i)=>avg(routes.map(r=>r.stats[i][k])));
  const eq=draws('eq'),wall=draws('wall'),rolled=draws('rolled'),cum=draws('cum');
  series[m.name]={eq,wall,rolled,cum};
  const holdout={runs:N,meanEq:round(avg(eq)),ci95:ci(eq),meanTotalMin:round(avg(cum)),
    maxTotalMin:round(Math.max(...full.map(s=>s.cum))),meanWallMin:round(avg(wall)),
    minWallMin:Math.min(...full.map(s=>s.wall)),maxWallMin:Math.max(...full.map(s=>s.wall)),
    meanRecalls:round(avg(draws('recalls')))};
  const perOpening=routes.map(({stats,...r})=>({...r,holdoutEq:round(avg(stats.map(s=>s.eq))),
      holdoutWallMin:round(avg(stats.map(s=>s.wall))),holdoutTotalMin:round(avg(stats.map(s=>s.cum))),
      holdoutWallRange:[Math.min(...stats.map(s=>s.wall)),Math.max(...stats.map(s=>s.wall))]}));
  byMode[m.name]={...m,routes:perOpening,holdout,
    realizedDiagnostic:{meanRolledEq:round(avg(rolled)),ci95:ci(rolled)},
    uncappedDiagnostic:{meanEq:round(avg(draws('uncappedEq'))),meanTotalMin:round(avg(draws('uncappedTotal'))),
        proportionAtLeast24h:round(avg(draws('uncappedOver')),5)}};
}
for(const m of Object.values(f.modes))analyze(m);
const comparisons={};
function compare(a,b){
  const delta=k=>series[a][k].map((v,i)=>v-series[b][k][i]);
  const eq=delta('eq');
  const out={pairs:N,meanDelta:round(avg(eq)),ci95:ci(eq),meanTimeDelta:round(avg(delta('cum'))),
    meanWallDelta:round(avg(delta('wall'))),wallCi95:ci(delta('wall')),positive:eq.filter(x=>x>1e-5).length,
    equal:eq.filter(x=>Math.abs(x)<=1e-5).length,negative:eq.filter(x=>x< -1e-5).length};
  comparisons[a+' vs '+b]=out;return out;
}
const diff=compare('r3-revenue','r3-short');
for(const suffix of ['short','revenue']){
  for(let k=1;k<=3;k++)compare('r'+k+'-'+suffix,'r'+(k-1)+'-'+suffix);
  compare('r3-'+suffix,'r0-'+suffix);
}
for(const k of ['opening-revenue','prepared-31','prepared-30','opening-five','opening-six'])compare(k,'r3-revenue');
compare('opening-revenue','prepared-31');compare('opening-fast','r3-short');compare('fast-prepared-30','r3-short');
compare('r3-revenue','r0-short');compare('r3-short','r0-revenue');
// Different modes can share the same list. Check two logical aliases.
assert.deepEqual(byMode['r3-revenue'].holdout,byMode['prepared-30'].holdout);
assert.deepEqual(byMode['opening-six'].holdout,byMode['opening-revenue'].holdout);
const report={schema:3,build:f.build,gameVersion:f.gameVersion,trainHash:f.trainHash,frozenLF:audit.frozenLF,
  validationSha256:fileSha256,replicates:h.replicates,keys:f.keys,
  methodology:'Paired Student t, 31 df, 32 independent common seed indices. Average the same 15 opening scenarios within each replicate. Training selects; no holdout reranking.',
  limitation:'An equal-opening scenario benchmark, not a stationary distribution. The game carries visible themes through Paris reset. The frozen conditional and revenue schedules cannot end with both crystal and galleries visible for the next day.',
  carryover:{V:carry.V,D:carry.D,scope:carry.proofScope},entries:f.entries.map(c=>({...c,holdout:teamStats[c.cell]})),
  modes:byMode,comparisons,series};
function exportOne(label){
  const m=byMode['r3-'+label],cert=audit.universal[label];
  assert.equal(m.forms,30);assert.equal(m.bodies,30);assert.equal(m.distinctDayLists,1);
  const ix=m.routes[0].cells;
  assert.deepEqual([...ix].sort((a,b)=>a-b),cert.idx);
  const letters=new Map(ix.map((k,i)=>[k,String.fromCharCode(65+i)]));
  const teams=ix.map(k=>{
    const c=g.cols[k],{j,key,ids,bodyIds,meanEq,meanMin,recalls}=c;
    assert(!ids.includes(64903));
    const names=ids.map(i=>dex.get(i).nameZh),namesEn=ids.map(i=>dex.get(i).nameEn);
    assert([...names,...namesEn].every(Boolean));
    return {id:letters.get(k),j,key,ids,bodyIds,names,namesEn,fromFloor:f.start,capMin:f.capSec/60,
      meanEq:round(meanEq),meanMin:round(meanMin),recalls,holdout:teamStats[k]};
  });
  const waveCounts={};
  const routes=m.routes.map(r=>{
    assert.deepEqual(r.cells,ix);
    const {missing,maxWallMin,trainWallMin,verifiedBranches,holdoutWallMin}=r;
    const waves=r.batches.map(b=>b.map(i=>letters.get(i)));
    assert.equal(waves.flat().sort().join(''),'ABCDEFGHIJ');
    waveCounts[waves.length]=(waveCounts[waves.length]||0)+1;
    return {missing,waves,maxWallMin,trainWallMin,verifiedBranches,holdoutWallMin};
  });
  return {q:m.routes[0].q,trainEq:round(cert.trainEq),
    meanTotalMin:round(sum(ix.map(i=>sum(g.cols[i].sec)))/480,3),meanRecalls:sum(ix.map(i=>g.cols[i].recalls))/8,
    dualBound:round(cert.dualBound),mipGap:cert.mipGap,runnerUpDelta:round(cert.runnerUpDelta),waveCounts,
    maxWallMin:Math.max(...routes.map(r=>r.maxWallMin)),holdout:m.holdout,teams,routes};
}
const profiles={fourWaves:exportOne('short'),allRobust:exportOne('revenue')};
const result={schema:3,gameVersion:f.gameVersion,build:f.build,columns:f.candidateCount,bodies:audit.bodies,
  snapshotReplicates:f.replicates,start:f.start,capSec:f.capSec,special:audit.special,themeKeys:f.keys,
  limits:{slots:4,maxTrips:10,capMin:142,budgetMin:1420,timeZone:'Europe/Paris',allIdle:true,fromFloor:150},
  defaultProfile:'allRobust',comparison:{pairs:N,meanDelta:diff.meanDelta,ci95:diff.ci95},
  certificate:{trainingHash:f.trainHash,frozenManifestLF:audit.frozenLF,holdoutFileSha256:fileSha256,
    openingSets:15,robustQuotas:201,shortQuotas:21,feasiblePerOpening:363,uniqueQuotaCount:696,
    scoutedOnly:36,unrestrictedTrainingCeiling:round(unrestricted.unrestrictedCeiling),
    possibleTrainingImprovementPct:round(unrestricted.improvementPercent,5),unrestrictedGap:unrestricted.mipGap,
    preparationPerProfile:30,preparationBothProfiles:audit.unionFixedIds.length,trainingRuns:8,
    nonShinyExceptions:f.nonShiny,repairedCells:9,holdoutRuns:N,holdoutReplicates:h.replicates,
    pairedCI:'Student t / 31 df',oneTeamPerBody:true,shinyDex:10,rank:5,level:100,shiny:true,
    allRegions:true,plateWeight:true,plateCredit:0,tier4Reference:5000,lootMult:1.2,floorMult:1.3,startsTested:[150],
    offline:true,requiresManualRecall:true,interleavedRefill:false,carryOverAtReset:true,
    openingWeight:'equal single-day scenarios, not stationary frequency',
    optimality:'frozen 278-cell training matrix with a single universal fixed daily roster and quota per profile'},
  profiles};
if(process.argv.includes('--save')){
  for(const [label,value] of [['opening-v3-report',report],['opening-v3-projection',result]]){
    fs.writeFileSync(path(label),JSON.stringify(value,null,2)+'\n');assert.deepEqual(file(label),value);
  }
}
assert.equal(profiles.allRobust.holdout.meanEq,89340.54);
assert.equal(profiles.fourWaves.holdout.meanEq,88197.47);
assert.deepEqual(result.comparison,{pairs:32,meanDelta:1143.07,ci95:[509.73,1776.41]});
const ui=new URL('underground-daily-batches.json',data);
if(process.argv.includes('--write-site')){
  const before=read(ui);
  if(before.certificate.trainingHash!==f.trainHash){
    assert.equal(before.certificate.trainingHash,'9ce111def7a2dac3a1c389914870998900313f1883b31751b5a6c1f7804ae050');
    const tmp=new URL('underground-daily-batches.v3.pending',data);
    fs.writeFileSync(tmp,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    fs.renameSync(tmp,ui);
  }
}
if(process.argv.includes('--check-site')||process.argv.includes('--write-site'))assert.deepEqual(read(ui),result);
console.log(JSON.stringify({sha256:fileSha256,projection:result.certificate.trainingHash,
  r3:Object.fromEntries(['r3-short','r3-revenue','opening-revenue','prepared-31','fast-prepared-30','opening-fast'].map(k=>[k,byMode[k].holdout])),
  comparisons:Object.fromEntries(['r3-revenue vs r3-short','r3-revenue vs r2-revenue','r3-short vs r2-short',
  'r3-short vs r0-short','r3-revenue vs r0-revenue','opening-revenue vs r3-revenue','prepared-31 vs r3-revenue'].map(k=>[k,comparisons[k]]))}));
