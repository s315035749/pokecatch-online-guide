// Runs only against a local cache. Keep per-seed outcomes outside the published site.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { createEngine, setChapterRaidTrialProfile } from '../../sim/core/engine.mjs';
import { verifyReferenceBuild } from './reference-build.mjs';
import { defaultMember } from '../docs/.vitepress/theme/utils/winModes.mjs';
import { simulate } from '../docs/.vitepress/theme/utils/winRate.mjs';
import data from '../docs/.vitepress/data/win-targets.json' with {type:'json'};

const day='2026-12-20', time=day+'T12:00:00+08:00';
const party=(ids,rank=0,level=100,bonus=null)=>ids.map(id=>({...defaultMember(id,level),rank,shiny:bonus!==null,shinyBonus:bonus??0}));
const usual=[248,94,212,47,442,130], high=[150,445,376,149,448,248];
const samples=[
  ['zone',150,party(usual)], ['elite',150,party(usual,3,100,16),{tier:1}],
  ['chroma',150,party(usual,5,100,20)], ['roam',243,party([445,464,260])],
  ['mega',71501,party(usual,2,100,10)], ['elite',71501,party(usual,3,100,10),{tier:3}],
  ['chapterRaid',70181,party([248,462,464,466,473,130],2,100,10)],
  ['chapterRaid',71301,party(high,2,100,10),{shinyFoe:true}],
  ['gym',1,party([7,1,4],0,16)], ['chapter',1,party([7,1,4],0,17)],
  ['league','kanto',party(high,5,100,20),{tier:1}],
  ['tower','normal',party([248,94,212],2),{fromFloor:49,toFloor:51}],
  ['candy','fire',party([248,445,260,130,464,9],1),{fromFloor:64,toFloor:69}],
  ['underground','flooded',party([248,94,212],3),{fromFloor:215,toFloor:219}],
  ['bloc',143,party([534,71501,620,68,286,214,106,448,297,57],2),{targetStep:8,flavor:'atk'}],
  ['worldboss',493,party(usual,1),{boost:1,targetDmg:115000}],
  ['worldCatch',493,party([448,68,534,286,214,248],2,100,10)],
  ['raid',6,party([248,464],0)], ['duel',150,party([248,94],1),{enemies:party([150,212])}],
  ['zone',150,party(usual.slice(0,5),1)],
  ['elite',71502,party(usual,5,100,20),{tier:5}],
  ['chroma',381,party(usual,5,100,20)],
  ['mega',71502,party(usual,1,100,20)],
  ['chapterRaid',70181,party(usual,3,100,0)],
  ['gym',2,party([1,7,4],0,26)],['chapter',2,party([2,8,5],0,27)],
  ['league','johto',party(high,5,100,20),{tier:5}],
  ['tower','normal',party([248,94,212],3),{fromFloor:69,toFloor:71}],
  ['candy','fire',party([248,445,260,130,464,9],2),{fromFloor:64,toFloor:69}],
  ['underground','dark',party([248,94,212],2),{fromFloor:146,toFloor:150}],
  ['bloc',217,party(high,3,100,10),{targetStep:6,flavor:'spa'}],
  ['worldboss',493,party([248,94,212],1,100,20),{targetDmg:67500,boost:1.5}],
  ['worldCatch',493,party(usual,2,100,0)],
  ['raid',6,party([445,94],3)],
  ['duel',149,party([248,94]),{enemies:party([149,212])}],
  ['elite',150,party(usual,4,100,20),{tier:2,night:true}],
  ['elite',381,party(usual,5,100,20),{tier:4}],
  ['chroma',381,party(usual,5,100,20),{firstClear:true}],
  ['roam',243,party([445,464,260]),{masterBall:true}],
  ['gym',40,party([248,94,212,47,442,130],0,57)],
  ['zone',150,party(usual),{night:true}]
];
function trials(seed) {
  return samples.map(([mode,target,team,extra],i)=>({
    mode,target,team,night:false,seed:seed+1000*i,runs:100,tier:0,date:day,...extra
  }));
}
function request(q,g){
  const {mode,target,team,tier,date}=q;
  const env={time:q.night?day+'T22:00:00+08:00':time,daytime:q.night?'night':'day',weather:'clear',allowXp:false,allowCapture:false,
    bossOnly:mode!=='chapter',shinyDex:(team.find(m=>m.shiny)?.shinyBonus??0)/2,maxSteps:6000};
  const base={mode,target,team,env};
  switch(mode){
    case 'gym': return {...base,mode:'chapter'};
    case 'zone': case 'worldCatch': case 'mega': case 'elite': case 'chroma':
      return {...base,mode:'zone',elite:mode==='mega'?1:mode==='chroma'?5:tier,
        mcap:mode==='mega',chroma:mode==='chroma'?(q.firstClear?1:2):0,zoneAttempt:true};
    case 'chapterRaid': {
      const raid=g.MegaChapters.RAIDS.find(x=>x.mega===target);
      setChapterRaidTrialProfile(g);
      for(let i=0;i<500;i++){
        g.Game.S.mega={r0:1,g:{},s:{},r:{[raid.key]:i}};
        if(Boolean(g.MegaChapters.foe(raid.key).shiny)===!!q.shinyFoe)
          return {...base,mode:'zone',target:g.MegaChapters.zoneId(raid.key),foeId:target,rollIndex:i,zoneAttempt:true};
      }
      throw Error('No matching chapter raid '+target);
    }
    case 'league':return {...base,tier};
    case 'tower':case 'candy':return {...base,date,type:target,fromFloor:q.fromFloor,maxFloors:q.toFloor};
    case 'underground':return {...base,theme:target,fromFloor:q.fromFloor};
    case 'bloc':return {...base,date,taste:q.flavor,targetStep:q.targetStep};
    case 'worldboss':return {...base,boost:q.boost,targetDmg:q.targetDmg};
    case 'raid':return {...base,target:'kanto',bossId:target,date};
    case 'duel':return {...base,enemies:q.enemies,kind:'trainer'};
    case 'chapter': case 'roam':return base;
    default:throw Error(mode);
  }
}
function summarize(record){
  const {q,rows}=record;
  const result=simulate(q);
  const throws=rows.filter(r=>r.throws);
  if(throws.some(r=>Math.abs(r.prob-result.catchRate)>1e-10))throw Error('Capture rate differs '+q.mode+' '+q.target);
  const valid=rows.filter(r=>!r.excluded);
  const sum=k=>valid.reduce((a,r)=>a+(r[k]??0),0);
  const wins=valid.filter(r=>r.win).length;
  return {mode:q.mode,target:q.target,tier:q.tier,n:valid.length,wins,
    web:result.wins,webN:result.n,pp:valid.length?+(100*(result.rate-wins/valid.length)).toFixed(1):null,
    mean:valid.length?+(sum('measure')/valid.length).toFixed(2):null,
    webMean:+(['bloc','worldboss'].includes(q.mode)?result.avgDamage:q.fromFloor?result.avgStage:result.avgTurns).toFixed(2),
    excluded:rows.length-valid.length,throws:sum('throws'),caught:sum('caught'),catchRate:result.catchRate};
}
async function run(test,engine,count){
  const {g}=engine;
  const req=request(test,g), rows=[],a=g.Adventure;
  let events;
  const step=a.step;
  a.step=function(...args){
    // A trainer encounter with a protected story legend restores it to 1 HP
    // after every KO. Custom battles have no story quest or capture phase.
    if(req.mode==='duel' && a.state.battle && req.enemies.some(m=>g.Game.isLegend(m.id)))
      a.state.battle.event=true;
    if(req.mode==='roam'&&!events.starts)g.Game.S.items['master-ball']=test.masterBall?1:0;
    if(!events.starts && req.elite>1 && g.LegendZones.get(req.target)?.mega){
      // Mega II–V require an earlier normal capture as well as tier progress.
      g.Game.S.elite[req.target].mc={caught:true};
    }
    const result=step.apply(this,args);
    for(const event of result){
      if(event.type==='capture' && ['zone','roam','raid'].includes(req.mode)) {
        events.throws++;events.prob=event.prob;if(event.success)events.caught++;
      }
      if(event.type==='battleStart')events.starts++;
      if(event.type==='zoneShut'||event.type==='noTeam')events.block=event.type;
    }
    return result;
  };
  try{
    for(let i=0;i<count;i++){
      const seed=test.seed+i;
      events={starts:0,throws:0,caught:0};
      const r=await engine.runOnce(req,seed,false);
      let win=r.cleared, measure=r.totalTurns;
      if(test.fromFloor){
        win=r.maxFloorCleared>=test.toFloor;
        measure=Math.max(0,Math.min(r.maxFloorCleared,test.toFloor)-test.fromFloor+1);
      }
      if(test.mode==='worldboss')measure=r.extra.dmg;
      if(test.mode==='bloc'){
        // The native daily plan otherwise repeats an identical roll for the same team and date.
        const plan=g.BlocBoss.plan(g.Game.teamMons(),{boss:test.target,taste:test.flavor,day},seed);
        win=plan.step>=test.targetStep;measure=plan.dmg;events.stage=plan.step;
      }
      const excluded=events.block||(['maxSteps','zoneExit','zoneOver','megaRaidGone'].includes(r.failReason)?r.failReason:
        (!events.starts&&!['worldboss','bloc','duel','underground'].includes(test.mode)?'noBattle':undefined));
      rows.push({seed,win,measure,...events,excluded,reason:win?undefined:r.failReason});
    }
  }finally{a.step=step;}
  return {q:test,req,rows};
}
if(!isMainThread){
  const engine=await createEngine({autoUpdate:false});
  engine.g.Game.load();
  parentPort.on('message',async q=>parentPort.postMessage(await run(q,engine,workerData.count)));
}else{
  const [directory,action='compare',seed='510000',count='100',subset]=process.argv.slice(2);
  if(!directory)throw Error('Specify a research output directory');
  const out=resolve(directory);
  const hash=file=>createHash('sha256').update(readFileSync(new URL(file,import.meta.url))).digest('hex');
  const signature=Object.fromEntries(['winModes','winRate','winTimed','winCombat','winFloors'].map(n=>'../docs/.vitepress/theme/utils/'+n+'.mjs')
    .filter(p=>existsSync(new URL(p,import.meta.url))).concat(['../docs/.vitepress/data/win-rules.json','../docs/.vitepress/data/win-targets.json','../docs/.vitepress/data/win-reference.json']).map(p=>[p,hash(p)]));
  if(action==='run'){
    if(!Number.isSafeInteger(Number(seed))||![100,1000].includes(Number(count)))throw Error('Expected a seed and 100 or 1,000 trials per case');
    const ref=verifyReferenceBuild(readFileSync(new URL('../../cache/app.js',import.meta.url)),data);
    mkdirSync(out,{recursive:true});
    const chosen=subset?.split(',').map(Number);
    const queue=trials(Number(seed)).map((q,i)=>[i,q]).filter(([i])=>!chosen||chosen.includes(i));
    if(!queue.length)throw Error('No matching cases');
    if(Number(count)>100)for(const [,q] of queue)q.runs=1000;
    writeFileSync(resolve(out,'input.json'),JSON.stringify({...ref,node:process.version,audit:hash('./audit-win-rate.mjs'),driver:hash('../../sim/core/engine.mjs'),time,count:Number(count),seed:Number(seed),duelLegendRule:"event KO, no story protection",samples:queue},null,2),{flag:'wx'});
    await Promise.all(Array.from({length:5},()=>new Promise((ok,fail)=>{
      const worker=new Worker(new URL(import.meta.url),{workerData:{count:Number(count)}});
      let id;
      function next(){
        if(!queue.length){worker.terminate().then(ok);return;}
        const [i,q]=queue.shift();id=i;worker.postMessage(q);
      }
      worker.on('error',fail);
      worker.on('message',record=>{
        writeFileSync(resolve(out,id+'.json'),JSON.stringify(record)+'\n',{flag:'wx'});
        console.log(id,record.q.mode,record.rows.filter(r=>r.win).length,record.rows.find(r=>r.excluded)?.excluded||'ok');
        next();
      });
      next();
    })));
  }
  const read=name=>JSON.parse(readFileSync(resolve(out,name+'.json')));
  const meta=read('input');
  if(meta.build!==data.build)throw Error('Reference build mismatch');
  const summary=meta.samples.map(([i])=>({case:i,...summarize(read(i))}));
  console.table(summary);
  if(action!=='compare')writeFileSync(resolve(out,(action==='run'?'baseline':action)+'.json'),JSON.stringify({signature,summary},null,2)+'\n',{flag:'wx'});
}
