// Additional archived line-ups only. No archived score is reused. One process,
// restartable after any completed set of eight common training seeds.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildTasteObject } from '../../sim/core/taste-config.mjs';
import { createRosterRules } from '../../sim/analyzers/growth-rules.mjs';

const additions=[[5,[483,64602,644]],[5,[483,64602,289]],[5,[483,64601,73831]],[5,[483,64601,73761]],[5,[644,64602,73761]],[5,[289,72081,64601]],[0,[643,71501,64601]],[2,[250,643,72141]],[5,[64602,697,717]],[2,[250,64602,73831]],[0,[483,64601,74451]],[2,[250,382,74451]],[2,[250,643,74451]],[2,[250,486,643]],[2,[250,244,74751]],[0,[445,64903,64601]],[2,[250,244,73831]],[2,[72141,609,376]],[4,[64501,64602,73731]],[3,[250,483,73831]],[3,[250,483,72481]],[3,[244,64602,73761]],[4,[384,64501,64602]],[0,[64903,48701,70031]],[4,[383,384,64602]],[4,[384,64602,74751]],[2,[289,55501,73761]],[2,[289,55501,72481]],[1,[382,245,70091]],[5,[289,55501,72481]],[5,[289,462,55501]],[0,[486,70061,445]],[5,[289,462,74451]],[5,[289,462,348]],[2,[589,55501,74451]],[0,[70061,598,214]],[5,[462,55501,72481]],[4,[74451,487,64501]],[0,[598,55501,74451]],[5,[72481,697,628]],[4,[644,73731,384]],[1,[484,71301,647]],[0,[289,598,70061]],[0,[709,589,691]],[4,[149,468,74451]],[2,[55501,560,376]],[2,[655,73761,560]],[4,[130,468,73761]],[1,[534,74451,693]],[4,[373,468,74451]],[1,[74451,134,693]],[1,[534,693,71301]],[3,[376,625,72481]],[1,[134,534,71301]],[1,[134,350,74451]],[4,[70801,628,373]],[3,[376,445,72481]],[2,[655,73761,609]],[4,[130,149,72821]],[4,[130,149,73731]],[4,[73731,518,282]],[3,[71151,500,530]],[1,[382,64602,73821]]];
const keys=['flooded','volcanic','crystal','dark','ancient','galleries'];
const start=150;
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
const replicates=Array.from({length:8},(_,i)=>i);
const file=new URL('ug232-extra-solver-150.json',out);
const obj=fs.existsSync(file)?read(file):{gameVersion:g.CONFIG.VERSION,build:manifest.build,keys,capSec,start,replicates,fields:['cappedEq','cappedSec','cappedFloor','naturalEq','naturalSec','naturalFloor'],entries:[],rejected:[]};
assert.equal(obj.build,manifest.build);
const independent=new Set([71501,71502,73821,73831,73841,64601,64602]);
const validate=new Set();
for(const [idx,[j,ids]] of additions.entries()){
  const k=j+':'+ids.join('/');
  if(obj.entries.some(t=>t.j===j&&t.ids.join('/')===ids.join('/')))continue;
  const t={j,id:k,ids,bodyIds:ids.map(v=>g.FORMS.baseOf(v)),namesZh:ids.map(v=>engine.getMonName(v))};
  const rows=[];
  if(!rules.legal('ug',ids)||new Set(ids.map(v=>independent.has(v)?v:g.FORMS.baseOf(v))).size!==3){if(!obj.rejected.includes(k))obj.rejected.push(k);continue;}
  obj.rejected=obj.rejected.filter(z=>z!==k);
  for(const r of replicates){
    const seed=(Math.imul(982317+r*131+j*17,0x9e3779b1)+1347249)>>>0;
    const time=Date.UTC(2027,1,8+r,9);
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
  obj.entries.push({...t,rows});
  const tmp=new URL(file.href+'.pending');
  fs.writeFileSync(tmp,JSON.stringify(obj)+'\n');
  fs.renameSync(tmp,file);
  console.log('expanded',idx+1,k,Math.round(rows.reduce((z,a)=>z+a[0],0)/8));
}
console.log('done',obj.entries.length,'excluded',obj.rejected);
