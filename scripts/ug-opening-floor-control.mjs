// 100F matched control on frozen ordinary and conditional profiles only. No reoptimization.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildTasteObject } from '../../sim/core/taste-config.mjs';
import { createRosterRules } from '../../sim/analyzers/growth-rules.mjs';


const normalOnly=new Set([64903]);
const keys=['flooded','volcanic','crystal','dark','ancient','galleries'];
const start=100;
const out = new URL('./ug-daily-fixtures/',import.meta.url);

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
const capSec=142*60;
const replicates=Array.from({length:8},(_,i)=>i);
const frozen=read(new URL('ug232-openings-v3-frozen.json',out));
const grid=read(new URL('ug232-opening-grid-r3-zones.json',out));
const bank=read(new URL('ug232-floor-control-100-v2.json',out));
assert.equal(frozen.trainHash,grid.trainHash);
assert.equal(grid.trainHash,'3fa791fe09456723da0ca167d6febd6871071ab415f976b25204b0900e3c74f4');
assert.equal(bank.start,100);assert.equal(bank.build,manifest.build);
assert.deepEqual(bank.replicates,replicates);
const goals=['r3-short','r3-revenue','prepared-31','opening-revenue'];
const cells=[...new Set(goals.flatMap(n=>frozen.modes[n].routes.flatMap(r=>r.cells)))];
const additions=cells.map(i=>[grid.cols[i].j,grid.cols[i].ids]);
const file=new URL('ug232-floor-control-100-v3.json',out);
const obj=fs.existsSync(file)?read(file):{gameVersion:g.CONFIG.VERSION,nonShiny:[...normalOnly],build:manifest.build,keys,capSec,start,replicates,fields:['cappedEq','cappedSec','cappedFloor','naturalEq','naturalSec','naturalFloor'],entries:[],rejected:[]};
assert.equal(obj.build,manifest.build);
const independent=new Set(read(new URL('ug232-opening-v3-certificate.json',out)).special);
obj.frozenTrainHash=grid.trainHash;obj.targets=goals;
obj.purpose='Matched r0..7 runs at 100F with unchanged order, cave and game profile. Post-freeze diagnostic only; 150F is still the optimized model.';
console.log('selected',cells.length,'cells');
const validate=new Set();
for(const [idx,[j,ids]] of additions.entries()){
  const k=j+':'+ids.join('/');
  if(obj.entries.some(t=>t.j===j&&t.ids.join('/')===ids.join('/')))continue;
  const t={j,id:k,ids,bodyIds:ids.map(v=>g.FORMS.baseOf(v)),namesZh:ids.map(v=>engine.getMonName(v))};
  const old=bank.entries.find(t=>t.j===j&&t.ids.join()===ids.join());
  const rows=old?old.rows:[];
  t.source=old?'ug232-floor-control-100-v2':'ug232-floor-control-100-v3';
  t.cell=cells[idx];t.bodyIds=grid.cols[t.cell].bodyIds;
  if(old)for(const r of old.rows)assert.equal(r[0],value(r[2]));
  if(!rules.legal('ug',ids)||new Set(ids.map(v=>independent.has(v)?v:g.FORMS.baseOf(v))).size!==3){if(!obj.rejected.includes(k))obj.rejected.push(k);continue;}
  obj.rejected=obj.rejected.filter(z=>z!==k);
  for(const r of old?[]:replicates){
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
        assert(G.teamMons().every(m=>m.level===100&&m.rank===5&&m.shiny===!normalOnly.has(m.id)));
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

assert.equal(cells.length,obj.entries.length);
const d=obj.entries.map(t=>t.rows.map((r,i)=>grid.cols[t.cell].eq[i]-r[0]));
const all=d.flat();
const avg=x=>x.reduce((a,b)=>a+b,0)/x.length;
const byMode=Object.fromEntries(goals.map(n=>[n,avg(frozen.modes[n].routes.map(x=>x.cells.reduce((s,i)=>s+avg(d[cells.indexOf(i)]),0)))]));
console.log(JSON.stringify({cells:cells.length,reused:obj.entries.filter(x=>x.source.endsWith('v2')).length,
paired:all.length,wins:all.filter(x=>x>0).length,min:Math.min(...all),minTeamMean:Math.min(...d.map(avg)),byMode}));
