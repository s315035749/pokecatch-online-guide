// Read-only projection. Never import the battle engine, solver or publication modules.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

export const base=fileURLToPath(new URL('../../',import.meta.url));
export const titles=['旧阵容复测','抓捕配队','原始盖欧卡','其余七只首领'];
export const stages=['history','capture','kyogre','rotation'];
const names={73821:'原始盖欧卡',77191:'超级蒂安希',71502:'超级超梦 Y',73841:'超级烈空坐',73811:'超级拉帝欧斯',73831:'原始固拉多',71501:'超级超梦 X',73801:'超级拉帝亚斯'};
const lanes='all zeroShiny zeroTaste zeroRank zeroShinyTaste zeroRankTaste zeroShinyRank zeroAll zeroLegend noLegendMega noRegularMega noMega'.split(' ');
const sum=items=>items.reduce((n,i)=>n+i,0);
const exists=f=>fs.existsSync(f);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const optional=f=>exists(f)?read(f):null;
const modified=f=>fs.statSync(f,{throwIfNoEntry:false})?.mtimeMs??0;
const event=(time,n=1)=>({time,n});
const alive=pid=>{if(!Number.isSafeInteger(pid)||pid<1)return false;try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}};
const time=s=>Date.parse(s)||0;
const sources=['regular','preferred'];
const validHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);

// Only immutable receipts from this stage contribute to throughput. A long
// write interval isn't a failed worker; distinguish that from a lost PID.
export function speed(events,started,now,left,kind){
  const start=Math.max(started,now-900000);
  const fresh=events.filter(e=>e.time>=started&&e.time<=now&&e.n>0);
  const recent=fresh.filter(e=>e.time>=start);
  const seconds=(now-start)/1000, count=sum(recent.map(e=>e.n));
  const scale=kind==='场'?1:60;
  const rate=seconds>=30&&count>0?count/seconds:null;
  const eta=rate&&recent.length>=3&&seconds>=90&&left>0?Math.ceil(left/rate):null;
  return {added:sum(fresh.map(e=>e.n)),count,seconds:Math.max(0,Math.floor(seconds)),
    unit:kind==='场'?'场/秒':kind+'/分钟',kind,rate:rate&&rate*scale,eta,left};
}
export function lifecycle(status,lock,live=alive){
  if(status.state!=='running')return {state:status.state,workers:0};
  if(lock?.pid!==status.pid||!live(status.pid))return {state:'interrupted',workers:0};
  return {state:'running',workers:[...new Set(status.phase?.pids??[])].filter(live).length};
}
export function sampleBlock(plan,offset,block){
  const n=plan.n, size=n===10000?6:100,chunk=Math.min(500,n);
  const expected=Math.min(size,plan.starts.length-offset)*n;
  assert(offset>=0&&offset%size===0&&expected>0&&block.key===plan.key);
  assert(block.parts.length*chunk===expected);
  for(const [j,p]of block.parts.entries()){
    const row=offset+Math.floor(j*chunk/n);
    assert(p.n===chunk&&p.start===plan.starts[row]+(j*chunk)%n);
  }
  return expected;
}
// Cache only validated scalar metadata, not the captured teams or large archives.
const cache=new Map();
function metadata(f,tag,project){
  const stat=fs.statSync(f,{throwIfNoEntry:false});
  if(!stat)return null;
  const signature=tag+'|'+stat.size+'|'+stat.mtimeMs;
  if(cache.get(f)?.signature===signature)return cache.get(f).data;
  const data=project(stat.mtimeMs);cache.set(f,{signature,data});return data;
}
function receipt(f,key,source,revision){
  return metadata(f,revision,stamp=>{
    const fd=fs.openSync(f,'r'),buffer=Buffer.alloc(512);
    let text;
    try{text=buffer.toString('utf8',0,fs.readSync(fd,buffer,0,buffer.length,0))}finally{fs.closeSync(fd)}
    // The producer installs the final .json only after a complete write.
    for(const [k,v]of Object.entries({key,source,revision}))assert(text.includes(JSON.stringify(k)+':'+JSON.stringify(v)),path.basename(f)+' 版本或来源不符');
    return stamp;
  });
}
function history(dir,rev,meta){
  const progress=optional(path.join(dir,'progress.json'));
  const plan=metadata(path.join(dir,'plan.json'),rev,()=>Object.fromEntries(Object.entries(read(path.join(dir,'plan.json')).inputs).map(([k,v])=>[k,v.keys.length])));
  assert(plan&&Object.keys(plan).length===130,'尚无旧阵容计划');
  if(progress)assert.equal(progress.revision,rev);
  const totals=progress?.totals??meta?.totals??{};
  const groups=['normal','shiny'].map(mode=>({all:sum(Object.keys(plan).filter(k=>k.startsWith(mode+'-')).map(k=>plan[k])),tested:0,qualified:0,battles:0,...totals[mode]}));
  const events=Object.keys(progress?.hashes??{}).map(k=>event(modified(path.join(dir,k+'.json')),plan[k]));
  const blocked=meta?.blocked??[];
  return {keys:Object.keys(plan),groups,events,blocked,held:sum(blocked.map(b=>b.count)),
    all:sum(groups.map(x=>x.all)),done:sum(groups.map(x=>x.tested)),completed:progress?.completed??0,battles:sum(groups.map(x=>x.battles))};
}
function branches(dirs,revs,keys,order,status,meta){
  const {cap,ext,raid}=dirs;
  const blocked=new Map((meta?.summary?.blocked??status.roaming??[]).map(r=>[r.key,r.reason]));
  const since=time(meta?.started||status.started);
  const warnings=[];
  for(const id of order){
    const f=path.join(raid,'progress-'+id+'.json');
    if(modified(f)<since)continue;
    const report=read(f);assert.equal(report.revision,revs.raid);
    for(const item of report.blocked)blocked.set(item.key,item.reason);
    for(const item of report.failed)warnings.push(item.key+' 求解失败');
  }
  const events=[],rows=[];
  const groups=['normal','shiny','raid'].map(mode=>{
    const list=mode==='raid'?order.map(id=>'shiny-'+id):keys.filter(k=>k.startsWith(mode+'-'));
    let regular=0,preferred=0,pairs=0,held=0;
    for(const key of list){
      const stop=blocked.has(key);if(stop)held++;
      const hits=sources.map(source=>{
        if(stop)return 0;
        const filename=key+'-'+source+'.json';
        const stamp=dir=>receipt(path.join(dir,filename),key,source,dir===raid?revs.raid:dir===ext?revs.solver:revs.primary);
        if(mode==='raid')return stamp(raid);
        const old=stamp(cap),added=stamp(ext);
        assert(!(old&&added),'分支重复：'+filename);
        return old||added;
      });
      if(hits[0])regular++;if(hits[1])preferred++;if(hits.every(Boolean))pairs++;
      for(const [i,t]of hits.entries())if(t)events.push({...event(t),key,source:sources[i]});
      if(mode==='raid')rows.push({name:names[key.slice(6)],hits:hits.filter(Boolean).length,stop});
    }
    return {all:list.length*2,regular,preferred,done:regular+preferred,pairs,held};
  });
  return {groups,events,rows,blocked:[...blocked.keys()],warnings,all:sum(groups.map(g=>g.all)),done:events.length,
    pairs:sum(groups.map(g=>g.pairs)),verified:meta?.summary?.verified??meta?.verified??null};
}
function samples(dir,id,phase){
  const fp=path.join(dir,phase+'-plan.json');
  const plan=metadata(fp,'plan',stamp=>{
    const p=read(fp);assert(p.phase===phase&&p.foeId===id&&p.n===(phase==='capture'?10000:100)&&p.starts.length===p.rows.length);
    return {key:p.key,n:p.n,starts:p.starts,stamp};
  });
  if(!plan)return null;
  const events=[];
  for(let offset=0;offset<plan.starts.length;offset+=plan.n===10000?6:100){
    const f=path.join(dir,phase+'-'+offset+'-initial.json');
    const item=metadata(f,plan.key,t=>event(t,sampleBlock(plan,offset,read(f))));
    if(item)events.push(item);
  }
  const done=sum(events.map(e=>e.n)),all=plan.starts.length*plan.n;
  return {phase,events,done,all,n:plan.n,stamp:plan.stamp,complete:done===all&&exists(path.join(dir,phase+'-samples.json'))};
}
function boss(dirs,id){
  const dir=path.join(dirs.ky,String(id));
  const stamp=name=>modified(path.join(dir,name+'.json'));
  const route=['capture','elite1'].map(stage=>sources.map(s=>stamp(stage+'-'+s)).filter(Boolean));
  const subs=lanes.map(l=>stamp('special-'+l)).filter(Boolean);
  const events=[...route.flat(),...subs].map(t=>event(t));
  const trials=['probe','capture','elite1'].map(s=>samples(dir,id,s));
  const audit=modified(path.join(dirs.serial,'boss-'+id+'.json'));
  const prior=id===73821?optional(path.join(dir,'history-summary.json')):null;
  return {id,name:names[id],regular:route[0].length,elite:route[1].length,special:subs.length,events,trials,
    prior,incremental:!!stamp('incremental'),evidence:!!stamp('evidence'),audit};
}
export function directories(root,status){
  const cap=path.join(root,'capture-union-0247'),r=status.revisions;
  assert(r&&['history','primary','solver','raid'].every(k=>validHash(r[k])),'缺少本次计算版本');
  return {cap,serial:path.join(cap,'serial'),history:path.join(cap,'history',r.history),ext:path.join(cap,'continuation',r.solver),
    raid:path.join(cap,'raid-chroma',r.raid),ky:path.join(root,'kyogre-0247-research')};
}
export function snapshot(root=base,now=Date.now()){
  const serial=path.join(root,'capture-union-0247','serial');
  const status=read(path.join(serial,'status.json'));
  const dirs=directories(root,status),life=lifecycle(status,optional(path.join(serial,'active.json')));
  const running=life.state==='running',phase=status.phase;
  const meta=stages.map(k=>status.finished.find(s=>s.name===k)??(phase?.name===k?phase:null));
  const index=stages.indexOf(phase?.name);
  const hist=history(dirs.history,status.revisions.history,meta[0]);
  const cap=branches(dirs,status.revisions,hist.keys,status.order,status,meta[1]);
  const bosses=status.order.map(id=>boss(dirs,id));
  const doneIds=meta[3]?.completed??meta[3]?.summary??[];
  const current=phase?.boss;
  const started=time(phase?.started),run=time(status.started);
  const updated=Math.max(run,time(status.ended),time(phase?.updated),...status.finished.map(s=>time(s.finished)),
    ...hist.events.map(e=>e.time),...cap.events.map(e=>e.time),...bosses.flatMap(b=>[b.audit,...b.events.map(e=>e.time),...b.trials.flatMap(t=>t?[t.stamp,...t.events.map(e=>e.time)]:[])]));
  let metric=null,step='',scope='';
  if(running&&index===0){
    step='旧阵容复测';scope='可测阵容';metric=speed(hist.events,started,now,hist.all-hist.done-hist.held,'套');
  }else if(running&&index===1){
    const left=cap.all-cap.done-2*cap.blocked.length;
    step=left?'抓捕配队':'抓捕合并验收';scope='可测分支';
    if(left)metric=speed(cap.events,started,now,left,'分支');
  }else if(running&&current){
    const b=bosses.find(x=>x.id===current),i=b.trials.findIndex(t=>t&&!t.complete);
    const previous=bosses[bosses.indexOf(b)-1];
    const t0=Math.max(started,previous?.audit??0);
    step=b.name;
    if(i>=0){
      const t=b.trials[i];scope=['增量探测','万场复测','精英首通'][i];
      metric=speed(t.events,Math.max(t0,t.stamp),now,t.all-t.done,'场');
    }else if(b.events.length<16){scope='搜索及专项';metric=speed(b.events,t0,now,16-b.events.length,'分支')}
    else scope=b.evidence?'证据审核':'整理候选';
  }
  const states=meta.map((m,i)=>{
    if(m?.finished)return (i===0?hist.blocked.length:i===1?cap.blocked.length:0)?'部分受阻':'已完成';
    if(i!==index)return '等待中';
    return running?'进行中':life.state==='failed'?'失败':'已中断';
  });
  const old=cap.events.filter(e=>e.time<time(meta[1]?.started??status.started)).length;
  delete hist.keys;delete hist.events;delete cap.events;
  for(const b of bosses){delete b.events;for(const t of b.trials)if(t)delete t.events}
  return {now,run,updated,step,scope,started,metric,index,states,...life,capacity:status.capacity,pid:status.pid,
    error:status.error?.split('\n')[0]?.slice(0,155),hist,cap:{...cap,old},bosses,doneIds,current};
}
