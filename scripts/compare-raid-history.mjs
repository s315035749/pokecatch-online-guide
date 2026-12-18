// Rebuild the comparison from completed trial blocks. Never combine different game versions.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {signature,wilson} from './raid-repeat.mjs';
import {variants} from './publish-raid-repeat.mjs';

export function compareHistory(root){
  const read=name=>JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8'));
  const exists=name=>fs.existsSync(path.join(root,name+'.json'));
  const original=read('original-0245').bosses.find(b=>b.foeId===73821).elites[1];
  const plan=read('73821/history-plan');
  assert(plan.spec.mcap && plan.spec.elite===1 && plan.foeId===73821 && plan.n===10000);
  assert.equal(plan.build,'c3fc96bd86');
  const keys=new Map(plan.rows.map((r,i)=>[signature(r),i]));
  assert.equal(keys.size,plan.rows.length);
  const groups=new Map(plan.starts.map(x=>[x,[]]));
  const windows=[...groups.keys()].sort((a,b)=>a-b);
  assert(windows.length===keys.size && windows.every((n,i)=>!i || n-windows[i-1]>=40000));
  for(const f of fs.readdirSync(path.join(root,'73821')).filter(n=>/^history-\d+-(initial|extra)\.json$/.test(n))){
    const data=read('73821/'+f.slice(0,-5));
    assert.equal(data.key,plan.key);
    for(const part of data.parts){
      const base=windows.findLast(n=>n<=part.start);
      assert(part.start+part.n<=base+40000 && part.n>0 && Number.isInteger(part.wins) && part.wins>=0 && part.wins<=part.n);
      groups.get(base).push(part);
    }
  }
  const measured=plan.starts.map(start=>{
    const parts=groups.get(start).sort((a,b)=>a.start-b.start);
    if(!parts.length)return null;
    let n=0,w=0,first;
    for(const part of parts){
      assert.equal(part.start,start+n);
      n+=part.n;w+=part.wins;
      if(n===10000)first=w;
    }
    assert(Number.isInteger(first));
    const near=Math.abs(first-8000)<=200;
    assert(n===10000 || (near && n===40000));
    const ci=wilson(w,n);
    return {n,w,rate:100*w/n,ci,passed:ci[0]>=80};
  });
  const done=measured.filter(Boolean);
  const final=exists('73821')?read('73821'):null;
  const included=final?new Map(variants(final.capture).map(x=>[signature(x),x])):null;
  if(final){assert.equal(final.build,plan.build);assert.equal(done.length,plan.rows.length);}
  const rows=variants(original).map(v=>{
    const key=signature(v),index=keys.get(key);
    assert(Number.isInteger(index));
    const result=measured[index];
    if(included){
      const x=included.get(key);
      assert.equal(!!x,result.passed,'Previous build mismatch: '+key);
      if(x){
        assert.equal(x.evidence.wins,result.w);assert.equal(x.evidence.n,result.n);
        assert.equal(x.evidence.start,plan.starts[index]);assert.deepEqual(x.evidence.ci95,result.ci);
      }
    }
    return {index,order:v.ids,training:v.monBuilds.map(x=>x.lbl),cost:v.costScore,oldRate:v.winRate,
      oldEvidence:v.evidence,sources:v.sources,verified:result,
      status:!result?'pending':result.passed?'retained':'below-threshold'};
  });
  const stat={version:plan.version,build:plan.build,prior:rows.length,candidates:plan.rows.length,
    completed:done.length,trials:done.reduce((s,x)=>s+x.n,0),checkedFinal:!!included,
    original:Object.fromEntries(['retained','below-threshold','pending'].map(s=>[s,rows.filter(r=>r.status===s).length]))};
  return {stat,rows};
}
export function writeComparison(root){
  const report=compareHistory(root);
  const output=path.join(root,'kyogre-history-comparison.json'),tmp=output+'.'+process.pid+'.part';
  fs.writeFileSync(tmp,JSON.stringify(report,null,2),{flag:'wx'});
  fs.renameSync(tmp,output);
  return report.stat;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)console.log(writeComparison(process.argv[2]??'kyogre-0247-research'));
