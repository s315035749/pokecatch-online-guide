import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {bookmark,bookmarkVersion,parseBox,pickBox,boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';
import {moveOptions,editMoves} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {inspectTeam,version,reportAlgorithm} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {openRequest,recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {stageRequest,bestPlan} from '../docs/.vitepress/theme/utils/eliteEarnings.mjs';
import {receiveTeam,teamSimulationKey} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {towerRoster} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {unit} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import {targets} from './box-team-fixtures.mjs';

const fury='hyperspace-fury',hole='hyperspace-hole';
const raw={mons:[{id:72001,level:75,uid:'factory',ban:[fury]}],
  candy:{run:{mons:[{src:'factory'}]}},
  under:{slots:[{mons:[{id:212,level:100}]}]},pension:{mons:[{mon:{id:130,level:100}}]}};
const parse=value=>parseBox(JSON.stringify(value));

test('raw, bookmark, compact and legacy Box keep bans and original owned offsets',async()=>{
  let file;
  runInNewContext(decodeURIComponent(bookmark.slice('javascript:'.length)),{
    location:{origin:'https://pokecatch-online.app'},Blob,setTimeout(){},
    localStorage:{getItem:()=>JSON.stringify(raw)},URL:{createObjectURL(blob){file=blob;}},
    document:{createElement:()=>({click(){}})}
  });
  const box=pickBox(raw);
  assert.deepEqual(parseBox(await file.text()),{...box,bookmarkVersion});
  assert.deepEqual(parse(raw),{...box,boxSource:'save'});
  assert.deepEqual(parse(box),box);
  assert.deepEqual(box.factoryIndices,[0]);
  assert.deepEqual(box.mons.map(m=>[m.id,m.source,m.ban]),[[72001,'box',[fury]],[212,'under',[]],[130,'daycare',[]]]);
  const {ownedOnly,linkTo,factoryIndices,underground,...old}=box;
  old.mons[0].level=70;
  old.mons[0].ban=[hole];
  assert.deepEqual(parse(old),old);
  for(const ban of [[fury,'nonexistent-move'],['constructor'],[null]]){
    assert.throws(()=>parse({...old,mons:[{...old.mons[0],ban}]}),/Invalid Box file/);
  }
});

test('retained move history, current edit options and actual enabled moves are distinct',()=>{
  for(const [id,key,level] of [[72001,fury,65],[72001,hole,75],[72001,'future-sight',89],
    [720,hole,75],[720,'future-sight',90],[99,'hammer-arm',52],[110,'heat-wave',55],[503,'megahorn',75]]){
    for(const lv of [level-1,level]){
      const [m]=boxMembers(parse({mons:[{id,level:lv,ban:[key]}]}));
      assert.deepEqual(m.ban,[key]);
      assert.equal(moveOptions(m).includes(key),lv===level,key);
      assert.equal(!!editMoves(m,{restore:[key]}),lv===level,key);
      assert(!unit(m,0,1).moves.some(x=>x.key===key));
      assert.equal(unit({...m,ban:[]},0,1).moves.some(x=>x.key===key),lv===level,key);
    }
  }
  const [confined]=boxMembers(parse({mons:[{id:720,level:100,ban:[fury]}]}));
  assert.deepEqual(confined.ban,[fury]);
  assert(!moveOptions(confined).includes(fury));
  assert.equal(editMoves({...confined,ban:[]},{disable:[fury]}),null);
});

test('Tower keeps temporarily occupied members and their manual bans',()=>{
  const members=boxMembers(parse(raw)),rows=towerRoster(members,1);
  assert.deepEqual(rows.eligible.map(m=>m.index).sort(),[0,1,2]);
  assert.deepEqual(members[0].ban,[fury]);
});

for(const entry of ['elite','bloc','candy','underground','elite-earnings']){
  test(entry+' opens all owned moves and transfers only the final settings',()=>{
    const box=parse(raw),revision=7;
    const q=entry==='elite-earnings'?stageRequest({box,revision,night:false,linkTo:null},150,1):
      {box,revision,mode:entry,night:false,context:{simulation:true},
        target:entry==='underground'?{themes:['flooded']}:targets[entry]};
    const original=structuredClone(q),order=['7:0','7:1','7:2'];
    const manual=inspectTeam({...q,order});
    assert.equal(manual.status,'ready');
    assert.deepEqual(manual.team[0].ban,[fury]);
    const auto=inspectTeam({...openRequest(q),order});
    assert.equal(auto.status,'ready');
    assert.deepEqual(auto.team.map(m=>m.ban),[[],[],[]]);
    const trip=entry==='underground';
    for(const ban of [[],[hole],[fury]]){
      const bans=[ban,[],[]],plan={order,bans,changes:[],selected:{first:93010000,n:100}};
      if(entry==='candy'){
        plan.baseline={rare:0,xl:0,big:0};
        Object.assign(plan.selected,plan.baseline);
        plan.delta={};
      }
      if(trip)Object.assign(plan,{theme:'flooded',fromFloor:1,trials:100});
      const result=recommendationReport(q,{status:'complete',...(trip?{income:{trips:[plan]}}:{plans:[plan]})});
      const chosen=entry==='elite-earnings'?bestPlan(result):plan;
      const request=trip?boxTripRequest(box,chosen,{night:false,seed:93010000}):boxSimulation(q,chosen);
      assert.deepEqual(chosen.bans,bans);
      if(!trip)assert.deepEqual(chosen.changes[0]?.restore??[],ban.includes(fury)?[]:[fury]);
      const store=new Map([[teamSimulationKey,JSON.stringify({version:1,request})]]);
      const receive=()=>receiveTeam('?from=team',()=>({getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k)}));
      const sent=receive().request;
      assert.deepEqual(sent.team.map(m=>m.ban),bans);
      assert.deepEqual(sent.team.map(m=>m.id),[72001,212,130]);
      assert.equal(receive().error,'expired');
    }
    assert.deepEqual(q,original);
  });
}

test('Box results distinguish different game bundles under the same version and Build',()=>{
  assert.ok(version.includes(db.sha256),version);
  assert.ok(version.endsWith('/'+db.version+'/'+db.build));
});

test('only the three earnings stores share the Elite ranking revision',()=>{
  const revisions=['elite','underground','bloc','candy'].map(reportAlgorithm);
  assert.ok(revisions.every(Boolean));
  assert.equal(new Set(revisions).size,4);
  for(const suffix of ['','-standard','-deep']){
    assert.equal(reportAlgorithm('elite-earnings'+suffix),reportAlgorithm('elite'));
  }
});
