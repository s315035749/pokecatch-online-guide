// Static plans, compact synthetic rosters and known counts. Never run battles.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {eliteSource} from '../docs/.vitepress/theme/utils/eliteBoxStages.mjs';
import {bossOnlyZone,captureAccess,objectiveSeconds} from '../docs/.vitepress/theme/utils/eliteBoxGoal.mjs';
import {guestVersion} from '../docs/.vitepress/theme/utils/eliteBoxGuest.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {loanIssue} from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {receiveTeam} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import rules from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import boxRules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};

const eq=assert.deepEqual;
const target={id:145,tier:0,encounter:'zone'};
const box=pickBox({autoSwitch:true,mons:[25,9,65,68,76,80].map((id,i)=>({id,level:100,rank:3,shiny:true,ban:i?[]:['growl']}))});
box.shinyDex=boxRules.pools.kanto.slice(0,Math.ceil(boxRules.pools.kanto.length*.3));
const query={box,mode:'elite',revision:4,target,night:false,context:{simulation:true,linkTo:null,eliteModel:guestVersion,eliteGoal:'rate',eliteRoster:'own'}};
const stats={n:100,wins:50,steps:980,directDefeats:0,catchRate:3/255};

test('all 19 regular areas exclude four prior encounters, never their Elite or shiny stage',()=>{
  eq(eliteSource.approach.length,19);
  for(const id of eliteSource.approach){
    const zone={...target,id},q={mode:'elite',encounter:'zone',target:id,tier:0};
    eq(captureAccess(zone,{}),'approach');
    eq(bossOnlyZone(zone),true);eq(bossOnlyZone(q),true);
    eq(objectiveSeconds('capture',q,stats),null);
    eq(objectiveSeconds('time',q,stats),980*1120/50000);
    eq(bossOnlyZone({id,tier:1}),false);
    eq(captureAccess({id,tier:1},{}),'no-throw');
    eq(captureAccess({id,tier:0,encounter:'chroma'},{}),'');
  }
  eq(bossOnlyZone({...target,id:383}),false);
  eq(captureAccess({...target,id:383},{}),'');
  eq(captureAccess(target,{mons:[{id:145}]}),'caught');
});

test('cache key and request agree on release and scope, and reject stale Worker input',()=>{
  assert(guestVersion.endsWith([rules.version,rules.build,rules.sha256].join('/')));
  for(const eliteModel of ['elite-goals-401-1/'+rules.sha256,guestVersion+'-stale'])
    eq(eliteScope({...query,context:{...query.context,eliteModel}}).reason,'RULE_MISMATCH');
  for(const change of [{zoneApproach:true},{target:{...target,zoneApproach:true}},{context:{...query.context,zoneApproach:true}}])
    eq(eliteScope({...query,...change}).reason,'INVALID_CONTEXT');
  eq(eliteScope({...query,target:{id:145,tier:1}}).status,'ready');
});

test('Box transfer keeps formation, ban, guest position, same-region bonuses, seed and clock inputs',()=>{
  for(const t of [target,{id:145,tier:1},{id:145,tier:0,encounter:'chroma'}])for(const guest of [false,true]){
    const context=guest?{...query.context,eliteRoster:'guest',eliteGuest:{rank:4,bonus:10,taste:false}}:query.context;
    const input={...query,target:t,context};
    const {scope}=eliteScope(input),order=scope.stock.members.map(m=>m.key);
    if(guest)order[2]=scope.loans.find(m=>m.id===6).key;
    const plan={order,opening:order.toReversed(),selected:{first:23001,n:100}};
    const request=boxSimulation(input,plan);
    eq(request.team.map(m=>m.id),[25,9,guest?6:65,68,76,80]);
    eq(request.team.map(m=>m.shinyBonus),[6,6,guest?10:6,6,6,6]);
    eq(request.team[0].ban,['growl']);eq(request.team[2].rank,guest?4:3);
    eq(request.team.filter(m=>m.eliteGuest).length,Number(guest));
    eq(request.zoneApproach,undefined);eq(request.autoSwitch,true);
    let raw=JSON.stringify({version:1,request});
    const received=receiveTeam('?from=team',()=>({getItem:()=>raw,removeItem:()=>{raw=null;}}));
    eq(received.request,request);eq(raw,null);
    const model=prepare(received.request);
    eq(model.groups.length,1);eq(model.weather,'storm');eq(model.condition.zoneApproach,undefined);
    if(guest){
      eq(orderedTeam(scope,{order:[order[2],scope.loans.find(m=>m.id===94).key]}).reason,'LOAN_LIMIT');
      eq(orderedTeam(scope,{order,changes:[{key:order[2],disable:['growl']}]}).reason,'LOAN_MOVES_LOCKED');
      const replay=eliteScope({...input,target:{id:145,tier:5},context:{...context,eliteBest:5}});
      eq(replay.scope.guestReason,'replay');eq(replay.scope.loans.length,0);
    }
  }
  eq(loanIssue({regionOk:true,usedToday:true},{},null,'kanto'),'LOAN_USED');
  eq(loanIssue({regionOk:true,away:true},{},null,'kanto'),'LOAN_BUSY');
});
