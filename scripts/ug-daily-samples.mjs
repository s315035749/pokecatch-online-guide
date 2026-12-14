// Snapshot generator. Node >=20; no network, no user account, no changes to the game.
// node scripts/ug-daily-samples.mjs 0 4 [150]     # first replicate, count, start floor
// Each completed replicate is atomically published as a local fixture; a rerun verifies it.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildTasteObject } from '../../sim/core/taste-config.mjs';
import { createRosterRules } from '../../sim/analyzers/growth-rules.mjs';

const rosters = [[483,64601,70031],[71501,64903,486],[382,484,721],[245,70091,647],[494,72141,643],[250,244,73761],[72481,485,383],[74451,717,249],[73841,64501,487],[289,697,72081],[70061,598,709],[149,468,70801]];
const keys = ['flooded','volcanic','crystal','dark','ancient','galleries'];
const [first=0,count=2,start=150] = process.argv.slice(2).map(Number);
assert(Number.isInteger(first) && first >= 0 && Number.isInteger(count) && count > 0 && count <= 128);
assert([1,25,50,75,100,150].includes(start));
const out = new URL('./ug-daily-fixtures/',import.meta.url);
fs.mkdirSync(out,{recursive:true});
const data = new URL('../docs/.vitepress/data/',import.meta.url);
const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const dex = new Map(read(new URL('pokedex-full.json',data)).list.map(x=>[x.id,x]));
const engine = await createEngine({autoUpdate:false,indexStoryForSimulation:true});
const {g,manifest} = engine;
const G=g.Game, U=g.Underground, C=g.CONFIG.UNDERGROUND, L=C.LOOT;
const rules = createRosterRules(g,'uid');
assert.equal(g.CONFIG.VERSION,'0.6.232');
assert.equal(manifest.build,'5c4243f096');
assert.equal(C.STEP_MS,2800);
assert.equal(C.LOOT_MULT,1.2);
assert.deepEqual([...C.THEMES].map(x=>x.key),keys);
for (const r of g.STORY.REGIONS) if (r.key && g.STORY.firstChapterOf(r.key)>=0) r.open=true;
const teams = rosters.map((ids,i)=>{
  assert(rules.legal('ug',ids));
  return {id:String.fromCharCode(65+i),ids,bodyIds:ids.map(x=>g.FORMS.baseOf(x)),namesZh:ids.map(id=>engine.getMonName(id))};
});
assert.equal(new Set(teams.flatMap(t=>t.bodyIds)).size,36);
const spec = id=>({id,level:100,rank:5,reg:'sinnoh',shiny:!g.SPECIALS?.noShiny?.(id),taste:buildTasteObject(id,dex,5,{mode:'ug'})});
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
const capSec=142*60;
const params={gameVersion:g.CONFIG.VERSION,build:manifest.build,keys,teams,capSec,start,fields:['cappedEq','cappedSec','cappedFloor','naturalEq','naturalSec','naturalFloor']};
const validate = new Set();
for(let r=first;r<first+count;r++){
  const url=new URL('ug232-'+start+'-'+String(r).padStart(3,'0')+'.json',out);
  const days=[];
  const t0=Date.now();
  for (let j=0;j<keys.length;j++){
    const seed=(Math.imul(982317+r*131+j*17,0x9e3779b1)+1347249)>>>0;
    const time=Date.UTC(2027,1,8+r,9);
    const rows=[];
    for (const t of teams){
      const req={mode:'underground',theme:keys[j],fromFloor:start,team:t.ids.map(spec),env:{time,badges:'all',shinyDex:10,syncNodeRng:true}};
      const res=(await engine.runOnce(req,seed,false)).extra.ugResult;
      if(!validate.has(t.id)){
        const ids=[...G.S.team];
        assert.deepEqual(G.teamMons().map(x=>+x.id).join('/'),t.ids.join('/'));
        assert.equal(new Set(ids).size,3);
        assert(ids.every(uid=>G.keepOne(ids,uid,G.beingOf)==null));
        assert.equal(U.canSend(ids),null);
        assert.equal(g.STORY.REGIONS.filter(x=>x.key&&g.STORY.regionUnlocked(x.key,G.S.adv)).length,6);
        assert(U.arceusOut()&&g.Mega.open());
        assert(G.teamMons().every(m=>m.level===100&&m.rank===5&&m.shiny));
        validate.add(t.id);
      }
      const end=(Math.max(res.end??0,res.at.at(-1)??res.steps)+1)*C.STEP_MS;
      const recall=capSec*1000;
      const slot={res,start:0,end,...(end>recall?{recalled:recall}:{})};
      const f=U.progress(slot,Math.min(end,recall)).floor;
      rows.push([value(f),Math.min(end,recall)/1000,f,value(res.floors),end/1000,res.floors]);
    }
    days.push({theme:keys[j],seed,time,rows});
  }
  const obj={...params,r,days};
  if(fs.existsSync(url))assert.deepEqual(read(url),obj,'Seed fixture drift: do not combine incompatible runs');
  else {
    const tmp=new URL(url.href+'.tmp');
    fs.writeFileSync(tmp,JSON.stringify(obj)+'\n',{flag:'wx'});
    fs.renameSync(tmp,url);
  }
  console.log('UG run',r,'floor',start,'ms',Date.now()-t0,'first',days[0].rows[0]);
}
