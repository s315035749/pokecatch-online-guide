// 0.6.232: V4 independent natural endpoint validation. Offline VM; no website or account.
// node scripts/sample-ug-wall.mjs
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildTasteObject } from '../../sim/core/taste-config.mjs';



const normalOnly=new Set([64903]);
const keys=['flooded','volcanic','crystal','dark','ancient','galleries'];
const start=150;
const out = new URL('./ug-daily-fixtures/',import.meta.url);

const data = new URL('../docs/.vitepress/data/',import.meta.url);
const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const dex = new Map(read(new URL('pokedex-full.json',data)).list.map(x=>[x.id,x]));
const engine = await createEngine({autoUpdate:false,indexStoryForSimulation:true});
const {g,manifest} = engine;
const G=g.Game, U=g.Underground, C=g.CONFIG.UNDERGROUND, L=C.LOOT;

assert.equal(g.CONFIG.VERSION,'0.6.232');
assert.equal(manifest.build,'5c4243f096');
assert.equal(C.STEP_MS,2800);
assert.equal(C.LOOT_MULT,1.2);
assert.deepEqual([...C.THEMES].map(x=>x.key),keys);
for (const r of g.STORY.REGIONS) if (r.key && g.STORY.firstChapterOf(r.key)>=0) r.open=true;
const spec = id=>({id,level:100,rank:5,reg:'sinnoh',shiny:!normalOnly.has(id)&&!g.SPECIALS?.noShiny?.(id),taste:buildTasteObject(id,dex,5,{mode:'ug'})});
const price=[...C.GEM_PRICE];
for (let i=C.GEODE_UP.length-1;i>=0;i--) price[i]+=(price[i+1]-price[i])*C.GEODE_UP[i];
// Omit plate *value*, not plate *weight*. Endgame enables every loot group and tier.
function roll(b,guard){
  const a=L.ITEMS.filter(x=>x.w[b]>0&&(!guard||x.guard));
  const z=a.reduce((s,x)=>s+x.w[b],0);
  if(b>=5)assert(Math.abs(z-[[725.6,88.6],[725.8,88.8]][b-5][Number(guard)])<1e-6);
  return a.reduce((s,x)=>s+x.w[b]/z*(x.kind==='geode'?price[x.tier]:x.kind==='shards'?L.SHARDS[b]*(guard?L.GUARD_MULT:1):0),0);
}
const prefix=[0];
for (let f=1;f<=C.FLOORS;f++){
  const b=U.bandOf(f);
  prefix.push(prefix[f-1]+L.WALL_ROLLS*roll(b,false)+(f%C.GUARD_EVERY===0?L.GUARD_SHARDS[b]+L.GUARD_ROLLS*roll(b,true):0));
}
const value=f=>Math.round(Math.max(0,prefix[f]-prefix[start-1])*C.LOOT_MULT*(C.START_BONUS[start]||1)*1e6)/1e6;
const url=name=>new URL('ug232-'+name+'.json',out);
const hash=u=>createHash('sha256').update(fs.readFileSync(u)).digest('hex');
const plan=url('openings-v4-frozen'),frozenSHA256=hash(plan);
assert.equal(frozenSHA256,'f5e68c3b3c36358d30ad61605c6c09fbc8e964722a789ec1d2ef6ceb27eee5e3');
const f=read(plan),grid=read(url('wall-grid-r3-zones'));
assert.equal(f.trainHash,grid.trainHash);
assert.equal(f.entries.length,18);
const seal=(file,obj)=>{
 const data=JSON.stringify(obj)+'\n';
 if(fs.existsSync(file))assert.equal(fs.readFileSync(file,'utf8'),data);
 else fs.writeFileSync(file,data,{flag:'wx'});
};
// Lock a timing-only supplement BEFORE running validation. Historical uniform
// sharing remains the normal/primary policy. The experimental staggered schedule
// has seven unequal waves; allocate its reserve by the training upper envelope.
const weights={};
for(const [name,m] of Object.entries(f.modes)){
 weights[name]=m.routes.map(x=>{
  const w=x.batches.map(b=>Math.ceil(Math.max(...b.flatMap(k=>grid.cols[k].sec))/60));
  const need=w.reduce((a,b)=>a+b,0)+6*w.length+15;
  assert(need<1380);
  return {missing:x.missing,weights:w,trainingEnvelopeWithReserve:need};
 });
}
const policyFile=url('wall-v4-policy');
seal(policyFile,{schema:4,frozenSHA256,deadline:f.timing,scenarioWeights:weights,
   scenarios:[1380,1440],primaryMode:'v4-revenue',alternate:'v4-short',
   main:'equal time for every remaining wave, reclaim early finishes',
   staggered:'weighted: for remaining r waves and sum S of remaining training envelope weights, raw running minutes=floor((D-now-6r)*currentWeight/S). One additional minute to launch, five for claims.',
   trainingComparison:'v3 cohort forced 142 vs same roster natural vs v4 natural on identical cave and replicate. No holdout-based reselection.'});
const policySHA256=hash(policyFile);
console.log('policy',policySHA256);
const replicates=Array.from({length:32},(_,r)=>701+r);
const target=url('holdout-701-732'),work=url('holdout-701-732-incomplete');
const init={schema:4,gameVersion:g.CONFIG.VERSION,build:manifest.build,keys,start,frozenSHA256,policySHA256,replicates,
 fields:['legacy142Eq','legacy142Sec','legacy142Floor','naturalEq','naturalSec','naturalFloor','naturalRolledEq','naturalShards','naturalGeode4'],
 seedFormula:'(Math.imul(982317+r*131+j*17,0x9e3779b1)+1347249)>>>0',clockFormula:'Date.UTC(2027,1,8+r,9)',
 scoring:'Expected shards plus upgraded geode price, all regions; plates draw weight, zero credit. Diagnostic rolled amounts from original engine. No live account.',
 perMinute:'floorsByMinute[r][m] before natural end at elapsed whole minute m. Use naturalFloor once elapsed >= naturalSec.',
 expectedEqAtFloor:prefix.map((_,floor)=>value(floor)),entries:f.entries.map(({cell,j,ids})=>({cell,j,ids,rows:[],floorsByMinute:[]}))};
const h=fs.existsSync(target)?read(target):fs.existsSync(work)?read(work):init;
assert.equal(h.frozenSHA256,frozenSHA256);assert.equal(h.policySHA256,policySHA256);
assert.deepEqual(h.replicates,replicates);assert.deepEqual(h.expectedEqAtFloor,init.expectedEqAtFloor);
assert.deepEqual(h.entries.map(x=>[x.cell,x.j,x.ids]),init.entries.map(x=>[x.cell,x.j,x.ids]));
const started=Date.now();
for(const [i,r] of replicates.entries()){
 let changed=false;
 for(const item of h.entries){
  if(item.rows.length>i)continue;
  assert.equal(item.rows.length,i);assert.equal(item.floorsByMinute.length,i);
  const {j,ids}=item;
  const seed=(Math.imul(982317+r*131+j*17,0x9e3779b1)+1347249)>>>0;
  const time=Date.UTC(2027,1,8+r,9);
  const req={mode:'underground',theme:keys[j],fromFloor:start,team:ids.map(spec),env:{time,badges:'all',shinyDex:10,syncNodeRng:true}};
  const res=(await engine.runOnce(req,seed,false)).extra.ugResult;
  const uids=[...G.S.team];
  assert.equal(G.teamMons().map(x=>x.id).join(),ids.join());assert.equal(new Set(uids).size,3);
  assert(uids.every(uid=>G.keepOne(uids,uid,G.beingOf)==null));
  assert.equal(U.canSend(uids),null);
  assert.equal(g.STORY.REGIONS.filter(x=>x.key&&g.STORY.regionUnlocked(x.key,G.S.adv)).length,6);
  assert(U.arceusOut()&&g.Mega.open());
  assert(G.teamMons().every(m=>m.level===100&&m.rank===5&&m.shiny===!normalOnly.has(m.id)));
  const end=(Math.max(res.end??0,res.at.at(-1)??res.steps)+1)*C.STEP_MS,slot={res,start:0,end};
  const rawF=U.progress(slot,end).floor;
  assert.equal(rawF,res.floors);
  const cap=8520000;
  const floor142=U.progress(end>cap?{...slot,recalled:cap}:slot,Math.min(end,cap)).floor;
  const byMinute=Array.from({length:Math.ceil(end/60000)},(_,m)=>U.progress(slot,60000*m).floor);
  assert.equal(byMinute[142]??rawF,floor142);
  const got=U.lootSum(slot,rawF);
  const rolled=Math.round((got.shards+price.reduce((s,v,k)=>s+v*(got.geodes[k]||0),0))*1e4)/1e4;
  assert(Number.isFinite(rolled));
  item.rows.push([value(floor142),Math.min(end,cap)/1000,floor142,value(rawF),end/1000,rawF,rolled,got.shards,got.geodes[4]||0]);
  item.floorsByMinute.push(byMinute);
  changed=true;
 }
 if(changed){
  const tmp=new URL(work.href+'.tmp');
  fs.writeFileSync(tmp,JSON.stringify(h)+'\n');
  fs.renameSync(tmp,work);
  console.log(r,'rows',(i+1)*h.entries.length,'elapsed s',Math.round((Date.now()-started)/1000));
 }
}
assert(h.entries.every(x=>x.rows.length===32&&x.floorsByMinute.length===32));
if(!fs.existsSync(target))fs.renameSync(work,target);
console.log('Holdout SHA256',hash(target));
