import test from 'node:test';
import assert from 'node:assert/strict';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import {targets, rules as undergroundRules} from '../docs/.vitepress/theme/utils/ugBoxModel.mjs';
import {parseBox,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {inspectTeam,version} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {openRequest,recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {supportsLoot,lootModel} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {targets as choices} from './box-team-fixtures.mjs';

const original={version:'0.6.33',build:'85caf67db8',sha256:'b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad'};
const next={version:'0.6.332',build:'e2057e16bb',sha256:'6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367'};
const legacy=db.version===original.version;
const sleep='hypnosis',dark='dark-void';
const parse=value=>parseBox(JSON.stringify(value));
const file=level=>pickBox({mons:[{id:491,level,ban:[sleep]},{id:212,level:90},{id:130,level:90}]});
const relevant=xs=>xs.filter(k=>k===sleep||k===dark);

test('a saved Darkrai keeps move history without transferring a ban to a newly learned move',()=>{
  for(const level of [27,28,68,69,100]){
    const input=file(level),box=parse(input),m=box.mons[0];
    assert.deepEqual(box,input);
    assert.deepEqual(m.ban,[sleep]);
    const expected=level<28?[]:legacy?[sleep,...level>=69?[dark]:[]]:[dark];
    assert.deepEqual(relevant(moveOptions(m)),expected);
    const req={box,revision:1,mode:'elite',target:choices.elite,context:{simulation:true},order:['1:0']};
    const manual=inspectTeam(req);
    const prepared=prepare({...manual.condition,team:manual.team});
    assert.deepEqual(relevant(prepared.allies[0].moves.map(x=>x.key)),expected.filter(k=>k!==sleep));
    const open=inspectTeam({...req,bans:[[]]});
    assert.deepEqual(open.changes,expected.includes(sleep)?[{key:'1:0',disable:[],restore:[sleep]}]:[]);
    assert.equal(inspectTeam({...req,changes:open.changes}).status,'ready');
    assert.equal(inspectTeam({...req,bans:[[dark]]}).status,expected.includes(dark)?'ready':'invalid');
    assert.deepEqual(box,input);
  }
  const bad=file(100);
  bad.mons[0].ban.push('unknown-dark-void');
  assert.throws(()=>parse(bad),/Invalid Box file/);
});

for(const mode of ['elite','underground','candy','bloc']){
  test(mode+' recommendation and simulator agree on final Darkrai moves',()=>{
    const box=parse(file(100)),before=structuredClone(box);
    const q={mode,box,revision:1,target:choices[mode],night:false,context:{simulation:true}};
    const order=['1:0','1:1','1:2'];
    const initial=inspectTeam({...openRequest(q),order});
    assert.equal(initial.status,'ready');
    assert.deepEqual(initial.team[0].ban,[]);
    for(const ban of [[],[dark]]){
      const trip=mode==='underground';
      const plan={order,bans:[ban,[],[]],changes:[],selected:{first:110020000,n:100,rare:0,big:0,xl:0}};
      if(trip)Object.assign(plan,{theme:'flooded',fromFloor:1,trials:100});
      if(mode==='candy')Object.assign(plan,{baseline:plan.selected,delta:{}});
      recommendationReport(q,trip?{income:{trips:[plan]}}:{plans:[plan]});
      if(!trip)assert.deepEqual(plan.changes[0]?.restore??[],legacy?[sleep]:[]);
      const sent=trip?boxTripRequest(box,plan,{night:false,seed:110020000}):boxSimulation(q,plan);
      const {request}=teamSimulation({version:1,request:sent});
      assert.deepEqual(request.team.map(m=>m.ban),plan.bans);
      const actual=prepare(request).allies[0].moves.map(m=>m.key);
      assert.equal(actual.includes(dark),!ban.includes(dark));
      assert.equal(actual.includes(sleep),legacy);
    }
    assert.deepEqual(box,before);
  });
}

test('Underground accepts verified 0.6.33 and 0.6.332 pairs only, with matching floor rules',()=>{
  const {underground}=targets;
  for(const [game,other] of [[original,next],[next,original]]){
    const data={version:game.version,build:game.build,underground};
    assert(supportsLoot(data,game));
    assert(!supportsLoot(data,other));
    assert(!supportsLoot(data,{...game,sha256:other.sha256}));
    assert(!supportsLoot({...data,build:'unknown'},{...game,build:'unknown'}));
    assert(!supportsLoot({...data,underground:{...underground,guard:9}},game));
    assert(!supportsLoot({...data,underground:{...underground,starts:[1,25,50,75,100,125]}},game));
  }
  assert(supportsLoot(targets,undergroundRules));
  assert(!supportsLoot(targets,{...undergroundRules,sha256:'invalid'}));
  assert.ok(version.includes(db.sha256));
  assert.ok(lootModel()(1,{counts:{210:1},n:1}).shards>0);
});
