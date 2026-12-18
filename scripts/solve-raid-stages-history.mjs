import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { signature, context, dataPath } from './raid-repeat.mjs';
import { build,version,variants,config,read,save,sample,windows,samplePool,combine,near,byCost } from './solve-raid-stages-samples.mjs';

export const root=fileURLToPath(new URL('../../kyogre-0247-research/',import.meta.url));
const snapshot=path.join(root,'0245-original');
export const baseline=()=>read(path.join(snapshot,'mega-raid-challenges.json'));

export function snapshotInputs(){
  const archive=path.join(root,'../kyogre-0245-research');
  fs.mkdirSync(snapshot,{recursive:true});
  const files=fs.readdirSync(archive).filter(f=>f.endsWith('.json')).map(f=>path.join(archive,f));
  const dest=path.join(snapshot,'mega-raid-challenges.json');
  if(!fs.existsSync(dest)){
    const old=read(dataPath).bosses.find(b=>b.foeId===73821).elites[1];
    assert.equal(old.repeat?.version,'0.6.245');
    files.push(fileURLToPath(dataPath));
  }
  for(const src of files){
    const copy=path.join(snapshot,path.basename(src));
    if(!fs.existsSync(copy)) fs.copyFileSync(src,copy,fs.constants.COPYFILE_EXCL);
    assert(fs.readFileSync(src).equals(fs.readFileSync(copy)),`Snapshot mismatch: ${src}`);
  }
}

export function historyInputs(){
  const b=baseline().bosses.find(b=>b.foeId===73821).elites[1];
  assert.equal(b.repeat.build,'293b5bb7e4');
  const published=variants(b);
  const list=new Map(published.map(x=>[signature(x),{row:config(x),published:true,sources:x.sources,files:[]} ]));
  assert.equal(list.size,76);
  for(const file of fs.readdirSync(snapshot).sort()){
    if(!file.endsWith('.json') || file==='mega-raid-challenges.json') continue;
    function visit(x){
      if(!x || typeof x!=='object')return;
      if(x.ids?.length===6 && x.monBuilds?.length===6){
        const key=signature(x);
        if(!list.has(key))list.set(key,{row:config(x),published:false,sources:[],files:[]});
        const item=list.get(key);
        if(!item.files.includes(file))item.files.push(file);
        if(file==='union-regular.json'||file==='union-preferred.json'){
          const source=file.slice(6,-5);
          if(!item.sources.includes(source))item.sources.push(source);
        }
        return;
      }
      if(x.squads) for(const row of variants(x))visit(row);
      for(const v of Object.values(x))visit(v);
    }
    visit(read(path.join(snapshot,file)));
  }
  for(const item of list.values())if(!item.sources.length)item.sources.push('special');
  return [...list.values()];
}

// New holdouts are final at 10,000. Previously completed 40,000-trial
// measurements retain both the first count and their full evidence.
export function historyProgress(ctx){
  const dir=path.join(root,'73821');
  const plan=read(path.join(dir,'history-plan.json'));
  assert.equal(plan.build,build);
  const complete=[],pending=[];
  let trials=0;
  const files=fs.readdirSync(dir).filter(name=>/^history-\d+-initial\.json$/.test(name));
  for(const name of files){
    const offset=Number(name.split('-')[1]);
    const first=read(path.join(dir,name));
    assert.equal(first.key,plan.key);
    const extraFile=path.join(dir,name.replace('initial','extra'));
    const extra=fs.existsSync(extraFile)?read(extraFile):null;
    if(extra)assert.equal(extra.key,plan.key);
    let k=0;
    for(let j=0;j<first.parts.length/20;j++){
      const i=offset+j,start=plan.starts[i],row=plan.rows[i];
      const parts=first.parts.slice(j*20,j*20+20);
      const wins=parts.reduce((v,x)=>v+x.wins,0);
      trials+=10000;
      const extended=!!extra&&near(wins);
      if(extended){
        const additional=extra.parts.slice(k,k+60);
        assert.equal(additional.length,60);
        parts.push(...additional);k+=60;trials+=30000;
      }
      const entry=combine(ctx,row,start,parts);
      assert.equal(entry.evidence.n,extended?40000:10000);
      if(extended)entry.evidence.initialWins=wins;
      complete.push({...entry,i,published:i<76});
    }
    if(extra)assert.equal(k,extra.parts.length);
  }
  complete.sort(byCost);
  const qualified=complete.filter(r=>r.evidence.ci95[0]>=80);
  const stats={build,foeId:73821,planned:plan.rows.length,completed:complete.length,extended:complete.filter(r=>r.evidence.n===40000).length,
    qualified:qualified.length,publishedChecked:complete.filter(r=>r.published).length,retained:qualified.filter(r=>r.published).length,
    trials,pending:pending.length,minimum:qualified[0]?.costScore??null};
  const dest=path.join(dir,'history-progress.json');
  const tmp=dest+'.'+process.pid+'.part';
  fs.writeFileSync(tmp,JSON.stringify({stats,pending,complete}));
  fs.renameSync(tmp,dest);
  console.log('history snapshot',JSON.stringify(stats));
  return stats;
}

export async function history(state,limit){
  const {spec,engine,cfg,g}=state;
  assert.equal(spec.foeId,73821);
  assert.equal(spec.mcap,true);
  assert.equal(engine.manifest.build,build);
  assert.equal(cfg.version,version);
  snapshotInputs();
  const dir=path.join(root,'73821');
  fs.mkdirSync(dir,{recursive:true});
  const inputs=historyInputs();
  save(path.join(dir,'history-origins.json'),inputs);
  const pool=fs.existsSync(path.join(dir,'history-samples.json'))?null:samplePool(limit);
  try {
    const onBatch=()=>historyProgress(state.ctx);
    const rows=await sample({...state,dir,pool,onBatch,allocate:windows(g.MegaRaid.BOSSES,73821)},'history',inputs.map(x=>x.row),10000);
    const stats={build,foeId:73821,previous:76,retained:rows.slice(0,76).filter(x=>x.evidence.ci95[0]>=80).length,
      candidates:rows.length,qualified:rows.filter(x=>x.evidence.ci95[0]>=80).length,
      trials:rows.reduce((sum,x)=>sum+x.evidence.n,0),extended:rows.filter(x=>x.evidence.n===40000).length};
    save(path.join(dir,'history-summary.json'),stats);
    historyProgress(state.ctx);
    console.log('history',stats);
    return rows.map((x,i)=>({...x,sources:inputs[i].sources}));
  } finally { await pool?.close(); }
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) await history(await context(73821),10);
