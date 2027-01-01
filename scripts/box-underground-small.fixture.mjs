// Issue #50. Synthetic individuals only. All floor samples are fixed fixtures.
import assert from 'node:assert/strict';
import {freshDay,conditions,tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {playRequest} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import {branchTrips} from '../docs/.vitepress/theme/utils/undergroundBoxBranches.mjs';
import {themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {partyIssue} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';

export const trained=[3,6,9,65,68,76,94,121,130,143,149,181,212,214,230,248,282,306,330,373,376,380,382,383,384,445,462,483,598,609];
export const member=(id,level=100)=>({id,level,shiny:false,rank:0,source:'box',away:false,up:{},h:'',ban:[]});
export const duplicateBox=()=>[...Array.from({length:27},(_,i)=>member([16,19,21][i%3],16)),...trained.map(id=>member(id))];
export const shuffled=mons=>mons.map((_,i)=>mons[(i*17+31)%mons.length]);
export function request(slots,mons=duplicateBox(),tier){
  const box={format:'pc-box-1',mons,shinyDex:[],autoSwitch:false,linkTo:null,
    underground:{slots,extra:slots-1,top:0,best:0}};
  const {target,context,night}=conditions({...freshDay(box),unlocked:true,themes:['flooded','volcanic','crystal','dark']},box);
  assert.ok(target);
  if(tier!==undefined)context.borrowTier=tier;
  return playRequest({mode:'underground',revision:188,quality:'quick',box,target,night,context,
    goal:{stones:[3,4],candy:true},undergroundFocus:'stones',windowMinutes:1440},null);
}

// A deterministic response per proposed trio. No real worker or combat is used.
export async function solve(q,score=team=>team.reduce((n,m)=>n+m.level,0)){
  const seen=new Set(),messages=new Map();
  const workerFactory=()=>({terminate(){},postMessage(msg){
    const {team,seed,runs:n}=msg.input;
    messages.set(seed,(messages.get(seed)??0)+1);
    for(const m of team)seen.add([m.id,m.level].join('/'));
    const stage=score(team);
    const result={seed,n,counts:{[stage]:n},exits:0,turns:0,damage:0,wins:0,
      totalDurationMs:60000*n,clock:Array(n).fill(60000*1024+stage)};
    queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
  }});
  workerFactory.device={hardwareConcurrency:1};
  const solver=createUndergroundSolver({workerFactory,loanPool:()=>[{id:289,level:100,rank:0,shiny:false,up:{},h:'',ban:[]}]});
  try{
    const report=await solver.start(q).result;
    assert.ok(report.income&&report.easy,JSON.stringify([report.status,report.reason,report.missing]));
    return {report,pilots:[...seen],messages:[...messages]};
  }finally{solver.dispose();}
}

// Follow the first legal unseen themes at each collection, with untouched bays in place.
export function path(q,plan){
  const screens=[];
  let screen=plan.branches.opening;
  for(let i=1;i<plan.sizes.length;i++){
    const wave=branchTrips(plan,screens).slice(-plan.sizes[i-1]);
    const unused=themeKeys.filter(t=>!screen.includes(t));
    screen=screen.map((t,slot)=>wave.some(row=>row.slot===slot)?unused.shift():t);
    screens.push(screen);
  }
  const trips=branchTrips(plan,screens);
  const used=new Set();
  const rows=trips.map(t=>{
    const team=tripMembers(q.box,t);
    assert.equal(partyIssue('underground',team),null);
    for(const m of team){assert.ok(!used.has(m.key));used.add(m.key);}
    return {wave:t.wave,slot:t.slot,theme:t.theme,fromFloor:t.fromFloor,
      members:team.map(m=>({key:m.key,id:m.id,level:m.level,source:m.source}))};
  });
  assert.equal(rows.length,plan.count);
  return rows;
}
