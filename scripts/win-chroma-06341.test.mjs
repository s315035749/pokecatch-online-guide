import assert from 'node:assert/strict';
import test from 'node:test';
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import {auditedBuild,captureMetrics} from '../docs/.vitepress/theme/utils/captureClock.mjs';
import {battlePlan,challengeStage,defaultMember,sameBuild} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {boxKey,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {guideTarget} from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import {eliteScope,raidBase} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {captures,stageRequest} from '../docs/.vitepress/theme/utils/eliteEarnings.mjs';
import {createEarningsRun} from '../docs/.vitepress/theme/utils/eliteEarningsRun.mjs';
import {version,reportAlgorithm} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {storedReport,storageWarning} from '../docs/.vitepress/theme/utils/boxTeam/session.js';

const previous={
  71501:[3,.925,.965],71502:[3.6,.87,.97],73801:[3.9,.89,.97],73811:[4.2,.875,.98],
  73821:[3.9,.64,.96],73831:[3.6,.55,.96],73841:[3.6,.615,.96],77191:[4.5,1.225,.96]
};
const revision=21;
const box=pickBox({mons:[625,...new Set(raidBase.values())].map(id=>({id,level:100})),
  adv:{badges:['Forêt','Maître Kalos']},dex:{},seen:{}});
const input={box,revision,linkTo:null,forme:38602,night:false};
test('Shiny raid nerfs reach the stage picker, My Box, and earnings, keeping the normal and Elite ladders',()=>{
  assert.ok(sameBuild);
  assert.ok(auditedBuild(targets,targets));
  assert.equal(auditedBuild(targets,{...targets,sha256:'mixed'}),false);
  const raids=targets.extraZones.filter(z=>z.mega);
  assert.deepEqual(raids.map(r=>r.id).sort(),Object.keys(previous).map(Number).sort());
  assert.equal(captures.length,75);
  for(const z of raids){
    const {id}=z,[hp,power,factor]=previous[id];
    assert.ok(Math.abs(z.chroma.hp-hp*.8)<1e-12);
    assert.ok(Math.abs(z.chroma.power-power*factor)<1e-12);
    const q={target:id,night:false,team:[defaultMember(625)]};
    const plan=battlePlan({...q,...challengeStage(z,6)});
    assert.equal(plan.groups[0].power,z.chroma.power);
    assert.equal(plan.groups[0].team[0].hpPower,z.chroma.hp);
    assert.equal(plan.catchRate,.01);
    for(let stage=0;stage<=5;stage++){
      const normal=battlePlan({...q,...challengeStage(z,stage)}),row=z.tiers[Math.max(0,stage-1)];
      assert.equal(normal.groups[0].power,row.power);
      assert.equal(normal.groups[0].team[0].hpPower,row.hp);
      assert.equal(normal.groups[0].team[0].shiny,false);
    }
    const request=stageRequest(input,id,0);
    const target=guideTarget('mega-raid',{foeId:id},'chroma');
    assert.deepEqual(request.target,target);
    const guide={...input,mode:'elite',target,context:{simulation:true,linkTo:null}};
    const locked={...guide,target:{id,tier:5},context:{windowOpen:true,capDone:false,linkTo:null,eliteBest:4,unlocked:true}};
    assert.equal(eliteScope(locked).reason,'RAID_CAPTURE_REQUIRED');
    for(const r of [guide,request]){
      assert.equal(eliteScope(r).status,'ready');
      const link=boxSimulation(r,{order:['21:0'],changes:[],bans:[[]],selected:{first:23001,n:1000}});
      const x=teamSimulation({version:1,request:{...link,wins:999}});
      assert.equal(x.screen,'mega');assert.equal(x.plan.catchRate,.01);
      const metrics=captureMetrics(x.request,{n:100,rate:.5,avgSteps:60,catchRate:.01,directDefeats:0},{misses:400});
      assert.deepEqual([metrics.baseRate,metrics.attempts,metrics.scope],[.01,200,'continuous']);
      assert.ok(Math.abs(metrics.battleSeconds-67.2)<1e-10);
      assert.deepEqual(x.plan.groups,plan.groups);assert.equal('wins' in x.request,false);
    }
  }
});

test('The old bundle cannot restore a raid report or any of the three earnings qualities',async t=>{
  const archives=[
    'box-team-7-open/c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734/0.6.332/e2057e16bb',
    'box-team-7-open/69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2/0.6.341/2211e63b0a'
  ];
  assert.ok(!archives.includes(version));
  assert.ok(version.includes('/'+targets.sha256+'/'));
  const saved=JSON.stringify({...box,importId:revision});
  const report={revision,status:'complete',results:{old:true}};
  const rows=new Map();
  const prior=globalThis.window;
  t.after(()=>{if(prior===undefined)delete globalThis.window;else globalThis.window=prior});
  globalThis.window=Object.assign(new EventTarget(),{
    localStorage:{getItem:key=>key===boxKey?saved:null},
    indexedDB:{open(){
      const request={result:{transaction(){
        const get={},tx={objectStore:()=>({get:mode=>Object.assign(get,{result:rows.get(mode)})})};
        queueMicrotask(()=>{get.onsuccess();tx.oncomplete()});
        return tx;
      }}};
      queueMicrotask(()=>request.onsuccess());return request;
    }}
  });
  const restored=[];
  async function read(mode,key){
    const scope=v=>JSON.stringify(['plans-1',v,revision,reportAlgorithm(mode)]);
    const row={entries:[{key,report}]};
    rows.set(mode,row);
    for(const old of archives){
      row.scope=scope(old);
      assert.equal(await storedReport(mode,key),undefined);
    }
    row.scope=scope(version);
    assert.deepEqual(await storedReport(mode,key),report);
    restored.push(mode);
  }
  await read('elite','raid');
  const scan=createEarningsRun({read});
  await scan.restore(input);
  assert.deepEqual(restored,['elite','elite-earnings','elite-earnings-standard','elite-earnings-deep']);
  assert.deepEqual(scan.results.value,{});assert.equal(storageWarning().value,false);
});
