import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { context, seeds, signature, measure, wilson } from './raid-repeat.mjs';
import { readCorePool, eliteFinalSeed } from './elite-core-preference.mjs';
import { stages, taskFor, neighbors, union, makeBucket, displayRows } from './solve-raid-stages.mjs';
import { historyInputs, root } from './solve-raid-stages-history.mjs';
import { build, windows, near, combine, read, variants, samplePool, archivedExtensions, workerBudget } from './solve-raid-stages-samples.mjs';

const state=await context(73821);
state.core=readCorePool();
const hasSnapshot=fs.existsSync(path.join(root,'0245-original','mega-raid-challenges.json'));
const entries=hasSnapshot?historyInputs():[];
const {capture,elite1}=stages(state);
const ids=[...state.g.MegaRaid.BOSSES];
test('Old candidates remain distinguishable, legal and complete',{skip:!hasSnapshot},()=>{
  assert.equal(state.engine.manifest.build,build);
  assert.equal(entries.filter(x=>x.published).length,76);
  assert.equal(entries.length,208);
  assert.equal(new Set(entries.map(x=>signature(x.row))).size,208);
  for(const {row} of entries)assert(capture.legal(row.ids,row.monBuilds));
});
test('Only capture gets repeat settings and mcap',()=>{
  for(const source of ['regular','preferred']){
    const a=taskFor(capture,'capture',source),b=taskFor(elite1,'elite1',source);
    assert(a.spec.mcap && a.repeatMinRate===80 && !a.repeatLegalPool.has(73821));
    assert(!('repeatMinRate' in b || 'repeatLegalPool' in b || 'mcap' in b.spec));
    assert.equal(a.elite,1);assert.equal(b.elite,1);
    assert.equal(!!a.preferredCore,source==='preferred');assert.equal(!!b.preferredCore,source==='preferred');
  }
});
test('Holdouts reserve independent windows across all bosses and avoid both search algorithms',()=>{
  const forbidden=new Set(),ranges=[];
  for(const id of ids){
    for(let j=0;j<1024;j++)forbidden.add(12000000+(id*5+1)*1024+j);
    for(let j=0;j<100;j++)forbidden.add(eliteFinalSeed(id,1,j));
  }
  for(const id of ids){
    const allocate=windows(ids,id);
    for(const phase of ['history','capture','probe','elite1']){
      const size=['history','capture'].includes(phase)?40000:100;
      const starts=allocate(phase,size,220);
      for(const start of starts)ranges.push([start,start+size]);
      for(const start of starts.slice(0,3))assert(!seeds(start,size).some(s=>forbidden.has(s)));
    }
  }
  ranges.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<ranges.length;i++)assert(ranges[i][0]>=ranges[i-1][1]);
  assert.deepEqual([7799,7800,8200,8201].map(near),[false,true,true,false]);
});
test('10k borderline results stand alone; only complete, matching 40k archives are reused',()=>{
  const start=128000000,group=[{j:0,start}];
  const initial=new Map([[0,[{wins:8000}]]]);
  assert.equal(archivedExtensions(null,'old',group,initial).size,0);
  const parts=Array.from({length:60},(_,i)=>({start:start+10000+i*500,n:500}));
  const record={key:'old',parts};
  assert.deepEqual(archivedExtensions(record,'old',group,initial).get(0),parts);
  assert.throws(()=>archivedExtensions(record,'other',group,initial));
  assert.throws(()=>archivedExtensions({...record,parts:parts.slice(1)},'old',group,initial));
  assert.throws(()=>archivedExtensions(record,'old',[{j:0,start:start+1}],initial));
  assert(wilson(8000,10000)[0]<80 && wilson(8100,10000)[0]>=80);
});
test('A crowded roster retains the lowest cost and all qualifying published builds',{skip:!hasSnapshot},()=>{
  const rows=Array.from({length:15},(_,i)=>{
    const r=structuredClone(entries[0].row);
    r.monBuilds[0].t=i;
    return {...r,costScore:i,winRate:82+i,sources:[i===9?'preferred':'regular']};
  });
  const keep=new Set(rows.slice(-7).map(signature));
  const view=displayRows(rows,keep);
  assert.equal(view.length,10);assert.equal(view[0].costScore,0);
  assert([...keep].every(key=>view.some(r=>signature(r)===key)));
});
test('Incremental form probes are legal Fairy forms, and sources merge only for matching orders',{skip:!hasSnapshot},()=>{
  const row=entries[0].row;
  const alt=neighbors(state,[row]);
  assert(alt.some(x=>x.kind==='fairy'));
  for(const r of alt){
    assert(state.legal(r.ids,r.monBuilds));
    if(r.kind==='fairy'){
      const id=r.ids.find(x=>!row.ids.includes(x));
      assert(state.g.Game.DEX[id].types.includes('fairy'));
      assert.notEqual(id,state.g.FORMS.baseOf(id));
    }
  }
  const original={...row,costScore:0,winRate:82};
  const swapped=alt.find(x=>x.kind==='order');
  const out=union({regular:[original],preferred:[original,swapped]});
  assert.equal(out.length,2);assert.deepEqual(out[0].sources,['regular','preferred']);
});
test('A 3.4 GiB host can resume; low-memory replay keeps seed order and exact aggregates',{skip:!hasSnapshot},async()=>{
  assert.equal(workerBudget(10,3515,24),2);
  assert.equal(workerBudget(10,2559,24),0);
  assert.equal(workerBudget(10,2560,24),1);
  assert.equal(workerBudget(2,20000,24),2);
  const p=samplePool(0),row=entries[0].row,start=98000150;
  try {
    const parts=await p.run([0,8].map(offset=>({spec:state.spec,row,start:start+offset,n:8})));
    assert.deepEqual(combine(state.ctx,row,start,parts),await measure(state,row,start,16));
  }finally{await p.close()}
});
test('Parallel aggregates agree with reference replay and reject missing trials',{skip:!hasSnapshot},async()=>{
  const p=samplePool(1);
  try{
    const row=entries[0].row;
    const start=98000000;
    const parts=await p.run([0,12].map(offset=>({spec:state.spec,row,start:start+offset,n:12})));
    const result=combine(state.ctx,row,start,parts);
    assert.deepEqual(result,await measure(state,row,start,24));
    assert.throws(()=>combine(state.ctx,row,start,parts.slice(1)));
    const first=await p.run([{spec:elite1.spec,row,start:start+100,n:100}]);
    const check=combine(elite1.ctx,row,start+100,first);
    assert(check._wins>=2);
    const bucket=makeBucket(elite1,[{...check,sources:['regular']}],false);
    assert.equal(bucket.trials,100);assert(!bucket.repeat);
    assert.equal(variants(bucket)[0].winRate,check._wins);
  }finally{await p.close()}
});
test('Archived initial and extension batches reproduce their verification counts',{skip:!hasSnapshot||!fs.existsSync(path.join(root,'73821','history-0-initial.json'))},()=>{
  const dir=path.join(root,'73821');
  const plan=read(path.join(dir,'history-plan.json'));
  const batches=fs.readdirSync(dir).filter(f=>/^history-\d+-initial\.json$/.test(f));
  assert(batches.length>0);
  let measured=0,qualified=0,trials=0;
  for(const name of batches){
    const off=Number(name.split('-')[1]);
    const initial=read(path.join(dir,name));assert.equal(initial.key,plan.key);
    const extraFile=path.join(dir,name.replace('initial','extra'));
    const extra=fs.existsSync(extraFile)?read(extraFile):null;
    if(extra)assert.equal(extra.key,plan.key);
    let extended=0;
    for(let k=0;k<initial.parts.length/20;k++){
      const index=off+k;
      const parts=initial.parts.slice(k*20,k*20+20);
      const extend=!!extra&&near(parts.reduce((s,x)=>s+x.wins,0));
      if(extend)parts.push(...extra.parts.slice(60*extended,60*++extended));
      const row=combine(state.ctx,entries[index].row,plan.starts[index],parts);
      assert.equal(row.evidence.n,extend?40000:10000);
      assert.deepEqual(row.evidence.ci95,wilson(row._wins,row.evidence.n));
      measured++;trials+=row.evidence.n;
      if(row.evidence.ci95[0]>=80)qualified++;
    }
    if(extra)assert.equal(extra.parts.length,60*extended);
  }
  console.log('verified history batches',{measured,qualified,trials});
});
