// 0.6.232 V4 offline evidence check, never writes. Include --holdout after r701..732. Default verifies every saved payoff clock/floor;
// --spot replays one seed in each group in the original VM; --all replays every fight.
// Requires the sibling sim/ and pinned cache/ for the original game. No remote refresh.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createEngine} from '../../sim/core/engine.mjs';
import {buildTasteObject} from '../../sim/core/taste-config.mjs';
const dir=new URL('./ug-daily-fixtures/',import.meta.url);
const file=k=>JSON.parse(fs.readFileSync(new URL(k,dir),'utf8').replace(/^\uFEFF/,''));
const e=await createEngine({autoUpdate:false,indexStoryForSimulation:true});
const g=e.g,U=g.Underground,C=g.CONFIG.UNDERGROUND,L=C.LOOT;
assert.equal(e.manifest.build,'5c4243f096');assert.equal(g.CONFIG.VERSION,'0.6.232');
for(const x of g.STORY.REGIONS)if(x.key&&g.STORY.firstChapterOf(x.key)>=0)x.open=true;
const dex=new Map(file('../../docs/.vitepress/data/pokedex-full.json').list.map(t=>[t.id,t]));
const spec=id=>({id,level:100,rank:5,reg:'sinnoh',shiny:id!==64903&&!g.SPECIALS?.noShiny?.(id),taste:buildTasteObject(id,dex,5,{mode:'ug'})});
const price=[...C.GEM_PRICE];
for(let i=2;i>=0;i--)price[i]+=C.GEODE_UP[i]*(price[i+1]-price[i]);
const value=[0];
for(let f=1;f<=C.FLOORS;f++){
 const b=U.bandOf(f);
 let v=0;
 for(let guard=0;guard<=Number(f%C.GUARD_EVERY===0);guard++){
   let num=0,den=0;
   for(const item of L.ITEMS){
     if(guard&&!item.guard)continue;
     den+=item.w[b];
     if(item.kind==='geode')num+=item.w[b]*price[item.tier];
     if(item.kind==='shards')num+=item.w[b]*L.SHARDS[b]*(guard?L.GUARD_MULT:1);
   }
   v+=(guard?L.GUARD_ROLLS:L.WALL_ROLLS)*num/den+(guard?L.GUARD_SHARDS[b]:0);
 }
 value.push(value[f-1]+v);
}
const ev=(from,f)=>Math.max(0,value[f]-value[from-1])*C.LOOT_MULT*(C.START_BONUS[from]||1);
const runs=Array.from({length:8},(_,r)=>file('ug232-150-00'+r+'.json'));
const rows=[];
for(let j=0;j<6;j++)for(const [i,t] of runs[0].teams.entries())
 for(const x of runs)rows.push({source:'base',start:150,j,ids:t.ids,r:x.r,row:x.days[j].rows[i]});
for(const name of ['extra-solver-150','extra-fresh-150','expand-B-r1','expand-B-r2','expand-B-r3']){
 const x=file('ug232-'+name+'.json');assert.equal(x.build,e.manifest.build);
 for(const t of x.entries)for(const [i,r] of x.replicates.entries())
   rows.push({source:name,start:x.start,j:t.j,ids:t.ids,r,row:t.rows[i]});
}
assert.equal(rows.length,278*8);
const patch=file('ug232-training-profile-v2.json');
assert.deepEqual(patch.nonShiny,[64903]);assert.equal(patch.entries.length,9);
let replaced=0;
for(const z of rows)if(z.ids.includes(64903)){
  assert(z.r<8&&z.start===150);
  const x=patch.entries.find(t=>t.j===z.j&&t.ids.join('/')===z.ids.join('/'));
  assert(x); z.row=x.rows[z.r]; z.source='profile-repair'; replaced++;
}
assert.equal(replaced,72);
const f=file('ug232-openings-v4-frozen.json');
const grid=file('ug232-wall-grid-r3-zones.json');
assert.equal(f.trainHash,grid.trainHash);
assert.equal(f.trainHash,'a93b8b69cabbb4ab202dbd39dcefb3f480400fa06e9c643fa0f1069ed6f42147');
const labels=new Map(grid.cols.map(t=>[t.j+':'+t.ids,t]));
assert.equal(labels.size,278);
for(const z of rows){
  const c=labels.get(z.j+':'+z.ids);
  assert.equal(c.eq[z.r],z.row[3]);assert.equal(c.sec[z.r],z.row[4]);assert.equal(c.floors[z.r],z.row[5]);
}
if(process.argv.includes('--holdout')){
 const x=file('ug232-holdout-701-732.json');assert.equal(x.build,e.manifest.build);
 assert.deepEqual(x.replicates,Array.from({length:32},(_,i)=>701+i));
 assert.equal(x.entries.length,18);
 for(let floor=0;floor<=C.FLOORS;floor++)assert(Math.abs(ev(150,floor)-x.expectedEqAtFloor[floor])<1e-5);
 for(const t of x.entries){
   assert(f.entries.find(o=>o.j===t.j&&o.ids.join()===t.ids.join()));
   for(const [i,r] of x.replicates.entries())rows.push({source:'holdout',start:150,j:t.j,ids:t.ids,r,row:t.rows[i],curve:t.floorsByMinute[i]});
 }
}
const replayed=new Set();
let n=0,bad=0;
for(const {source,start,j,ids,r,row,curve} of rows){
 const [v,seconds,f,raw,rawSec,rawF]=row;
 const tag=source+' '+start+'F '+j+' '+ids.join('/')+' #'+r;
 assert(Math.abs(ev(start,f)-v)<1e-5&&Math.abs(ev(start,rawF)-raw)<1e-5,tag);
 assert(seconds===Math.min(8520,rawSec)&&f<=rawF,tag);
 if(!v)bad++;
 if(!process.argv.includes('--all')&&(!process.argv.includes('--spot')||replayed.has(source)))continue;
 const seed=(Math.imul(982317+r*131+j*17,0x9e3779b1)+1347249)>>>0;
 const req={mode:'underground',theme:C.THEMES[j].key,fromFloor:start,team:ids.map(spec),env:{time:Date.UTC(2027,1,8+r,9),badges:'all',shinyDex:10,syncNodeRng:true}};
 const res=(await e.runOnce(req,seed,false)).extra.ugResult;
 const end=(Math.max(res.end??0,res.at.at(-1)??res.steps)+1)*C.STEP_MS;
 assert(g.Game.teamMons().every(m=>m.shiny===spec(m.id).shiny),tag);
 const slot={res,start:0,end,...(end>8520000?{recalled:8520000}:{})};
 assert.equal(U.progress(slot,Math.min(end,8520000)).floor,f,tag);
 assert.equal(res.floors,rawF,tag);assert(Math.abs(end/1000-rawSec)<1e-6,tag);
 if(curve){
   const natural={res,start:0,end};
   for(const [m,at] of curve.entries())assert.equal(U.progress(natural,60000*m).floor,at,tag);
   const got=U.lootSum(natural,rawF);
   assert.equal(row[7],got.shards,tag);assert.equal(row[8],got.geodes[4]||0,tag);
   const rolled=got.shards+price.reduce((s,v,k)=>s+v*(got.geodes[k]||0),0);
   assert(Math.abs(rolled-row[6])<0.00011,tag);
 }
 assert(U.arceusOut()&&g.Mega.open());
 n++;replayed.add(source);
}
const bounds={};
for(const start of [1,25,50,75]){
 const step=C.FLOOR_EXTRA+(C.WALL_FROM[start]??C.WALL_MS)*Math.min(...C.WALL_SLOW)/C.STEP_MS;
 let k=0;while(Math.round(step*(k+1))*C.STEP_MS<=8520000)k++;
 const to=start+k-1;
 bounds[start]={maxFloorNoCombat:to,maxEqNoCombat:Math.ceil(ev(start,to))};
}
console.log({records:rows.length,replayed:n,profileRows:replaced,zeroRewardRows:bad,bounds});
