// V4: evaluate precommitted natural routes. Never rerank. Preserve all sealed V3 manifests, scripts and projections.
// node scripts/evaluate-ug-wall.mjs [--save] [--write-site]; use --check-site after UI handoff.
// Primary timing: sum over waves of the maximum natural seconds, not the
// sum over all trips. Paired observations are the 32 seeds, not 480 scenarios.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const dir=new URL('./ug-daily-fixtures/',import.meta.url);
const data=new URL('../docs/.vitepress/data/',import.meta.url);
const path=label=>new URL('ug232-'+label+'.json',dir);
const read=u=>JSON.parse(fs.readFileSync(u,'utf8').replace(/^\uFEFF/,''));
const hash=(u,lf=false)=>createHash('sha256').update(lf?fs.readFileSync(u,'utf8').replace(/\r\n/g,'\n'):fs.readFileSync(u)).digest('hex');
const file=u=>read(path(u));
const f=file('openings-v4-frozen'),g=file('wall-grid-r3-zones'),audit=file('wall-v4-certificate'),policy=file('wall-v4-policy');
assert.equal(f.build,'5c4243f096');assert.equal(f.gameVersion,'0.6.232');
assert.equal(hash(path('openings-v4-frozen')),audit.frozenLF);
assert.equal(audit.frozenLF,'f5e68c3b3c36358d30ad61605c6c09fbc8e964722a789ec1d2ef6ceb27eee5e3');
assert.equal(f.trainHash,'a93b8b69cabbb4ab202dbd39dcefb3f480400fa06e9c643fa0f1069ed6f42147');
for(const z of [g,audit])assert.equal(f.trainHash,z.trainHash);
assert.equal(f.entries.length,18);assert.equal(f.candidateCount,278);
const validation=path('holdout-701-732'),fileSha256=hash(validation),h=read(validation);
assert.equal(fileSha256,'1e2d9213b53cba7268e8c3ff047a6ccc4eac7769f68108bec2ae698604afc5aa');
assert.equal(h.frozenSHA256,audit.frozenLF);assert.equal(h.policySHA256,audit.policySHA256);
assert.equal(hash(path('wall-v4-policy')),h.policySHA256);
const unrestricted=audit.unrestricted;
assert.equal(unrestricted.mipGap,0);
assert.equal(file('expand-B-r3').screen.pilotOnly.length,36);
for(const q of ['build','gameVersion','start','keys'])assert.deepEqual(f[q],h[q]);
assert.equal(h.entries.length,f.entries.length);
assert.deepEqual(h.replicates,Array.from({length:32},(_,i)=>701+i));
assert.deepEqual(h.fields,['legacy142Eq','legacy142Sec','legacy142Floor','naturalEq','naturalSec','naturalFloor','naturalRolledEq','naturalShards','naturalGeode4']);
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
const raw=new Map(),teamsById={};
for(const c of f.entries){
 const z=h.entries.find(t=>t.cell===c.cell);
 assert(z&&z.j===c.j&&z.ids.join()===c.ids.join());
 assert.equal(z.rows.length,N);assert.equal(z.floorsByMinute.length,N);
 for(const [i,a] of z.rows.entries()){
   assert(a.every(Number.isFinite)&&a.length===9);
   assert(a[0]>=0&&a[1]>0&&a[1]===Math.min(8520,a[4])&&a[2]<=a[5]&&a[6]>=0);
   assert.equal(a[0],h.expectedEqAtFloor[a[2]]);assert.equal(a[3],h.expectedEqAtFloor[a[5]]);
   const curve=z.floorsByMinute[i];
   assert.equal(curve.length,Math.ceil(a[4]/60));
   assert.equal(a[2],curve[142]??a[5]);
   assert(curve.every((v,j)=>v>=0&&v<=a[5]&&(!j||curve[j-1]<=v)));
 }
 raw.set(c.cell,z);
 teamsById[c.cell]={runs:N,meanEq:round(avg(z.rows.map(a=>a[3]))),meanMin:round(avg(z.rows.map(a=>a[4]))/60),
      meanFloor:round(avg(z.rows.map(a=>a[5])),1),maxMin:round(Math.max(...z.rows.map(a=>a[4]))/60)};
}
const byMode={},series={};
const get=(k,i)=>raw.get(k).rows[i];
const rungs=[1380,1440,1200,1080,960,840,720];
function guard(r,weights,idx,horizon,weighted){
  let t=0,hits=0,credit=0,floors=0;
  for(const [j,b] of r.batches.entries()){
    const n=r.batches.length-j,remaining=horizon-15-t-6*n;
    assert(remaining>=n);
    const cap=weighted?Math.floor(remaining*weights[j]/sum(weights.slice(j))):Math.floor(remaining/n);
    assert(cap>=1);
    const m=Math.max(...b.map(k=>get(k,idx)[4]))/60;
    for(const k of b){
      const a=get(k,idx),cut=cap*60<a[4],floor=cut?raw.get(k).floorsByMinute[idx][cap]:a[5];
      if(cut)hits++;
      credit+=h.expectedEqAtFloor[floor];floors+=floor;
    }
    t+=6+Math.min(Math.ceil(m),cap);
  }
  assert(t<=horizon-15);
  return {t,hits,credit,floors};
}
function analyze(m){
 const routes=m.routes.map((r,j)=>{
   const steps=policy.scenarioWeights[m.name][j];
   assert.deepEqual(r.missing,steps.missing);
   assert.equal(new Set(r.cells.flatMap(k=>g.cols[k].bodyIds)).size,30);
   const stats=h.replicates.map((_,i)=>{
      const rows=r.cells.map(k=>get(k,i));
      const durations=r.batches.map(b=>Math.max(...b.map(k=>get(k,i)[4]))/60);
      const protectedDays=Object.fromEntries(rungs.map(t=>[t,guard(r,steps.weights,i,t,m.name==='staggered')]));
      return {eq:sum(rows.map(a=>a[3])),meanFloor:avg(rows.map(a=>a[5])),rolled:sum(rows.map(a=>a[6])),
       wall:sum(durations),peak:Math.max(...durations),operated:sum(durations.map(t=>Math.ceil(t)+6)),
       oldEq:sum(rows.map(a=>a[0])),oldFloor:avg(rows.map(a=>a[2])),
       oldWall:sum(r.batches.map(b=>Math.max(...b.map(k=>get(k,i)[1]))/60)),protectedDays};
   });
   const trainingEnvelopeStartMin=15+(m.name==='staggered'?sum(steps.weights)+6*steps.weights.length:
     Math.max(...steps.weights.map((v,i)=>sum(steps.weights.slice(0,i))+6*i+(steps.weights.length-i)*(v+6))));
   const trainMaxOperatedMin=Math.max(...f.replicates.map(i=>sum(r.batches.map(b=>6+Math.ceil(Math.max(...b.map(k=>g.cols[k].sec[i]))/60)))));
   const independentEnvelopeMin=sum(r.batches.map(b=>6+Math.ceil(Math.max(...b.flatMap(k=>raw.get(k).rows.map(a=>a[4])))/60)));
   // V4 frozen's trainConservativeMin is a 23-hour uniform-cut diagnostic,
   // not natural operated time. The weighted staggered control is calculated here.
   const {trainConservativeMin,trainTriggered,...base}=r;
   return {...base,trainingEnvelopeStartMin,trainMaxOperatedMin,independentEnvelopeMin,stats,
    holdoutWallMin:round(avg(stats.map(d=>d.wall))),observedMaxWallMin:round(Math.max(...stats.map(d=>d.wall))),
    maxOperatedMin:Math.max(...stats.map(d=>d.operated)),holdoutEq:round(avg(stats.map(d=>d.eq)))};
 });
 const full=routes.flatMap(r=>r.stats);
 const seq=getter=>h.replicates.map((_,i)=>avg(routes.map(r=>getter(r.stats[i]))));
 const gather=k=>seq(d=>d[k]);
 const eq=gather('eq'),wall=gather('wall'),rolled=gather('rolled'),oldEq=gather('oldEq'),oldWall=gather('oldWall');
 series[m.name]={eq,wall,rolled,meanFloor:gather('meanFloor')};
 series[m.name+'-legacy142']={eq:oldEq,wall:oldWall,meanFloor:gather('oldFloor')};
 const deadlines={};
 for(const t of rungs){
   const st=full.map(d=>d.protectedDays[t]),eq2=seq(d=>d.protectedDays[t].credit);
   deadlines[t]={scenarios:st.length,daysWithEmergency:st.filter(x=>x.hits).length,
    emergencyTrips:sum(st.map(x=>x.hits)),meanEq:round(avg(eq2)),ci95:ci(eq2),
    maxModelElapsedMin:Math.max(...st.map(x=>x.t)),meanLoss:round(avg(eq)-avg(eq2))};
 }
 const holdout={runs:N,scenarioCount:full.length,meanEq:round(avg(eq)),ci95:ci(eq),
   meanWallMin:round(avg(wall)),minWallMin:round(Math.min(...full.map(x=>x.wall))),maxWallMin:round(Math.max(...full.map(x=>x.wall))),
   atOrOver24h:full.filter(x=>x.wall>=1440).length,maxOperatedMin:Math.max(...full.map(x=>x.operated)),
   operatedAtOrOver24h:full.filter(x=>x.operated>=1440).length,meanFloor:round(avg(gather('meanFloor')),1),
   maxSingleMin:round(Math.max(...full.map(x=>x.peak))),independentEnvelopeMin:Math.max(...routes.map(r=>r.independentEnvelopeMin)),
   triggered23h:deadlines[1380].daysWithEmergency,triggered24h:deadlines[1440].daysWithEmergency,
   protectedMeanEq23h:deadlines[1380].meanEq,protectedMeanEq24h:deadlines[1440].meanEq};
 byMode[m.name]={...m,routes:routes.map(({stats,...r})=>r),holdout,deadlines,
   realizedDiagnostic:{meanRolledEq:round(avg(rolled)),ci95:ci(rolled)},
   legacy142:{meanEq:round(avg(oldEq)),meanWallMin:round(avg(oldWall)),meanFloor:round(avg(gather('oldFloor')),1)}};
}
for(const m of Object.values(f.modes))analyze(m);
const comparisons={};
function compare(a,b){
 const diff=k=>series[a][k].map((v,i)=>v-series[b][k][i]);
 const eq=diff('eq'),time=diff('wall');
 const out={pairs:N,meanDelta:round(avg(eq)),ci95:ci(eq),meanWallDelta:round(avg(time)),wallCi95:ci(time),
   floorDelta:round(avg(diff('meanFloor')),3),wins:eq.filter(x=>x>1e-6).length,
   ties:eq.filter(x=>Math.abs(x)<=1e-6).length,losses:eq.filter(x=>x< -1e-6).length};
 comparisons[a+' vs '+b]=out;return out;
}
const diff=compare('v4-revenue','v4-short');
for(const key of ['revenue','short']){
 compare('v4-'+key,'v3-'+key);compare('v4-'+key,'v3-'+key+'-legacy142');compare('v3-'+key,'v3-'+key+'-legacy142');
}
compare('opening-revenue','v4-revenue');compare('staggered','v4-revenue');
const report={schema:4,build:f.build,gameVersion:f.gameVersion,trainHash:f.trainHash,frozenSHA256:audit.frozenLF,
 policySHA256:h.policySHA256,validationSha256:fileSha256,replicates:h.replicates,keys:f.keys,
 method:'Natural endpoints. Time=sum of the slowest duration from each wave. Operated scenario: round each wave up +1 launch +5 claim. Holdout paired t interval on 32 seed means, not 480 independent days.',
 scope:'15 equally weighted opening scenarios, not long-term probabilities. Manual emergency cutoffs only. 23h and 24h scenarios leave a 15-min end margin; final hardware actions must be timely.',
 entries:f.entries.map(c=>({...c,holdout:teamsById[c.cell]})),modes:byMode,comparisons,series};
function exportOne(label){
 const m=byMode['v4-'+label],cert=audit.universal[label];
 assert.equal(m.forms,30);assert.equal(m.bodies,30);assert.equal(m.distinctDayLists,1);
 const ix=m.routes[0].cells;
 assert.deepEqual([...ix].sort((a,b)=>a-b),cert.idx);
 const letters=new Map(ix.map((k,i)=>[k,String.fromCharCode(65+i)]));
 const teams=ix.map(k=>{
   const {j,key,ids,bodyIds,meanEq,meanMin}=g.cols[k];
   assert(!ids.includes(64903));
   const names=ids.map(i=>dex.get(i).nameZh),namesEn=ids.map(i=>dex.get(i).nameEn);
   assert([...names,...namesEn].every(Boolean));
   return {id:letters.get(k),j,key,ids,bodyIds,names,namesEn,fromFloor:f.start,
     meanEq:round(meanEq),meanMin:round(meanMin),holdout:teamsById[k]};
 });
 const waveCounts={};
 const routes=m.routes.map(r=>{
    assert.deepEqual(r.cells,ix);
    const {missing,trainWallMin,verifiedBranches,holdoutWallMin,observedMaxWallMin,maxOperatedMin,trainingEnvelopeStartMin}=r;
    const waves=r.batches.map(b=>b.map(i=>letters.get(i)));
    assert.equal(waves.flat().sort().join(''),'ABCDEFGHIJ');
    waveCounts[waves.length]=(waveCounts[waves.length]||0)+1;
    return {missing,waves,trainWallMin:round(trainWallMin),verifiedBranches,holdoutWallMin,observedMaxWallMin,maxOperatedMin,trainingEnvelopeStartMin};
 });
 return {q:m.routes[0].q,trainEq:round(cert.trainEq),meanWallMin:round(audit.timing[m.name].meanNaturalWallMin),
   dualBound:round(cert.dualBound),mipGap:cert.mipGap,runnerUpDelta:round(cert.runnerUpDelta),waveCounts,
   holdout:m.holdout,teams,routes};
}
const profiles={allRobust:exportOne('revenue'),fourWaves:exportOne('short')};
const result={schema:4,gameVersion:f.gameVersion,build:f.build,columns:f.candidateCount,bodies:audit.bodies,
  snapshotReplicates:f.replicates,start:f.start,special:audit.special,themeKeys:f.keys,
  limits:{slots:4,maxTrips:10,dayMinutes:1440,endMarginMin:15,launchMin:1,claimMin:5,timeZone:'Europe/Paris',allIdle:true,fromFloor:150},
  defaultProfile:'allRobust',comparison:{pairs:N,meanDelta:diff.meanDelta,ci95:diff.ci95},
  certificate:{trainingHash:f.trainHash,frozenManifestLF:audit.frozenLF,holdoutFileSha256:fileSha256,
    openingSets:15,robustQuotas:201,shortQuotas:21,feasiblePerOpening:363,uniqueQuotaCount:696,
    scoutedOnly:36,unrestrictedTrainingCeiling:round(unrestricted.unrestrictedCeiling),
    possibleTrainingImprovementPct:round(unrestricted.improvementPercent,5),unrestrictedGap:unrestricted.mipGap,
    preparationPerProfile:30,preparationBothProfiles:audit.unionFixedIds.length,trainingRuns:8,
    nonShinyExceptions:f.nonShiny,repairedCells:9,holdoutRuns:N,holdoutReplicates:h.replicates,
    pairedCI:'Student t / 31 df',oneTeamPerBody:true,shinyDex:10,rank:5,level:100,shiny:true,
    allRegions:true,plateWeight:true,plateCredit:0,tier4Reference:5000,lootMult:1.2,floorMult:1.3,startsTested:[150],
    offline:true,manualEmergencyOnly:true,policySHA256:h.policySHA256,elapsed:'sum of wave maxima',interleavedRefill:false,carryOverAtReset:true,
    openingWeight:'equal single-day scenarios, not stationary frequency',
    optimality:'frozen 278-cell training matrix with a single universal fixed daily roster and quota per profile'},
  profiles};
if(process.argv.includes('--save')){
  for(const [label,value] of [['wall-v4-report',report],['wall-v4-projection',result]]){
    fs.writeFileSync(path(label),JSON.stringify(value,null,2)+'\n');assert.deepEqual(file(label),value);
  }
}
const site=new URL('underground-daily-batches.json',data);
const viewHash='2c345339bcda6f062b8309c4088875e846f5c652f72429a2ceb52681b276960e';
const body=JSON.stringify(result,null,2)+'\n';
assert.equal(createHash('sha256').update(body).digest('hex'),viewHash);
if(process.argv.includes('--write-site')){
  const prev=path('opening-v3-projection'),v4=path('wall-v4-projection');
  assert.equal(hash(prev),'784f7e90a8fc128d5ed782d11c94c19a0ddadbfa2432ec22df6aebb2a6547b9c');
  assert.equal(hash(v4),viewHash);
  if(hash(site)!==viewHash){
    assert.equal(hash(site),hash(prev),'Refusing to overwrite a non-sealed local edit');
    const swap=new URL('underground-daily-batches.v4.pending',data);
    fs.writeFileSync(swap,body,{flag:'wx'});assert.equal(hash(swap),viewHash);
    fs.renameSync(swap,site);
  }
}
if(process.argv.includes('--check-site')||process.argv.includes('--write-site')){
  assert.equal(hash(site),viewHash);assert.deepEqual(read(site),result);
}
console.log(JSON.stringify({sha:fileSha256,projection:process.argv.includes('--save')?hash(path('wall-v4-projection')):null,
  primary:profiles.allRobust.holdout,short:profiles.fourWaves.holdout,advanced:byMode.staggered.holdout,comparisons}));
