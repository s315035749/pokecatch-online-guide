import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {verifyReferenceBuild} from './reference-build.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import {sample} from './box-team-fixtures.mjs';
import {inspectTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';

const candy=[
  [48,53,53,48,51,53,52,53,53,53,52,53,53,53,53,53,52,53,53,52],
  [53,53,53,53,53,53,48,53,48,53,52,53,53,53,52,48,53,48,53,53],
  [43,47],[43,48] // switch-off spot checks at 29203 and 29206
];
// One bit per meter.won from seed 73001. On/off, each with and without the ban.
const elite=[
  '0010010000001001100100100110000001000000001010001001001010001000100010001000110000000010000000010000',
  '1011101010100101011101110111001011000010001101001101011011011110100010101101111001110111011111100000',
  '1010000000000111001000000111100000000000000100100000001100000101001000100001000101000111000001000001',
  '1010101110011111111101100111100100111011101111100110111000101101111001100101010101100011001100111111'
].map(s=>Array.from(s,Number));

// Browser game 0.6.31 (Chrome 159). Retain the independent VM fixtures
// above: its sort can compare the same tying pair twice and shift later rolls.
const browserCandy=[
  [52,48,53,48,51,53,52,53,53,53,52,53,53,53,48,52,52,53,53,53],
  [52,53,53,53,53,52,53,53,53,53,52,53,53,53,52,53,53,53,53,53],
  [47,47],[43,48]
];
const browserElite=[
  elite[0],elite[1],
  Array.from('1010000000000111001000000111100000000000000100100000001100000101001000100001000001100111000001000001',Number),
  Array.from('1010101100011111111101100111100110111011101111101110111000101101111001100101010101100011000100111011',Number)
];

// Replayed independently in Node 22 and Chrome 159. Joint switching
// changes the first two panels even when the tie order is held fixed.
const jointCandy=[
  [48,53,53,53,53,48,53,48,53,53,53,53,53,53,53,53,53,52,53,57],
  [53,53,48,53,53,53,53,53,53,53,53,53,53,53,53,53,53,57,53,53],
  ...candy.slice(2)
];
const jointBrowserCandy=[
  [53,48,53,53,53,48,48,48,53,53,48,53,53,53,57,53,53,52,53,57],
  [53,53,48,53,53,53,53,53,53,53,53,53,53,53,53,53,53,53,48,52],
  ...browserCandy.slice(2)
];
// This exact build reproduces the joint-switch panels, including F43.
const joint=['0.6.33','0.6.332'].includes(db.version)||
  db.version==='0.6.342'&&db.build==='89eb0ac82c'&&
  db.sha256==='9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b';
const floor43=joint?3624:3821;

function *panels(eliteRows,candyRows){
  for(const [mode,rows] of [['elite',eliteRows],['candy',candyRows]]){
    for(const [i,expected] of rows.entries()){
      const autoSwitch=i<2,disabled=i%2===0;
      const {team,condition}=inspectTeam(sample(mode,{disabled,autoSwitch}));
      const seed=mode==='elite'?73001:29201;
      const model=prepare({...condition,team,seed,runs:100,...mode==='candy'&&{toFloor:120}});
      const seeds=expected.map((_,j)=>mode==='candy'&&!autoSwitch?[29203,29206][j]:seed+j);
      yield {mode,team,condition,seeds,model,expected,disabled,autoSwitch};
    }
  }
}
for(const [host,eliteRows,candyRows] of [
  ['Chrome 159 fixture',browserElite,joint?jointBrowserCandy:browserCandy],
  ['Node VM',elite,joint?jointCandy:candy]
])test('Mewtwo Elite I and water factory match each '+host+' seed, including floor 43 HP at 29203',()=>{
  assert.equal(!!db.battle?.jointSwitch,joint);
  for(const {mode,seeds,model,expected,disabled,autoSwitch} of panels(eliteRows,candyRows)){
    // Explicit insertion order reproduces this browser panel on Node.
    // Production uses the running JS engine's own sort.
    if(host!=='Node VM')model.turnTrial={native:false,binary:false};
    else if(!db.battle)model.turnTrial={native:true};
    const results=expected.map((_,i)=>{
      const id=seeds[i];
      const result=fight(model,randomStream(id),model.groups,(group,outcome,review)=>{
        if(mode==='candy'&&autoSwitch&&id===29203&&disabled&&group.floor===43)assert.equal(review.entryHp,floor43);
      });
      return mode==='elite'?+result.win:result.stage;
    });
    assert.deepEqual(results,expected);
  }
});

// Optional local verification only. No cache or engine code needed on Pages.
test('offline native events and meter match the synthetic fixed teams', {skip:process.env.BOX_TEAM_NATIVE!=='1'},async()=>{
  const {createEngine}=await import('../../sim/core/engine.mjs');
  const cache=new URL('../../cache/',import.meta.url);
  const e=await createEngine({autoUpdate:false,cacheDir:fileURLToPath(cache)});
  const {Game:G,Adventure:A,CandyRun:C}=e.g;
  const identity=verifyReferenceBuild(readFileSync(new URL('app.js',cache)),{
    build:e.manifest.build,appUrl:e.manifest.appUrl,version:e.g.CONFIG.VERSION
  });
  assert.deepEqual(identity,{version:db.version,build:db.build,sha256:db.sha256});
  const load=G.load,step=A.step;
  for(const {mode,team,condition,seeds,expected,autoSwitch,disabled} of panels(elite,joint?jointCandy:candy)){
    G.load=function(...args){
      const ret=load.apply(G,args);
      G.S.autoSwitch=autoSwitch;
      return ret;
    };
    const factory=mode==='candy';
    const req={
      ...factory?{mode,type:condition.target,date:condition.date,fromFloor:1,maxFloors:120}
        :{mode:'zone',target:150,zoneAttempt:true,elite:1},
      env:{time:'2027-02-17T11:00:00Z',daytime:'day',weather:'clear',badges:'all',allowCapture:false,
        allowXp:false,shinyDex:0,bossOnly:true,maxSteps:10000,...factory&&{syncNodeRng:false}},
      team:team.map(({id,level,rank,shiny,ban,h,up})=>({id,level,rank,shiny,ban,...h&&{taste:{h,up}}}))
    };
    const results=[];
    let fled=0,withoutMeter=0,entryHp;
    A.step=function(...args){
      const events=step.apply(A,args);
      if(events.some(x=>x.type==='fled'||x.type==='legendFled')){
        fled++;
        if(!events.some(x=>x.type==='meter'))withoutMeter++;
      }
      if(factory&&autoSwitch&&disabled&&seeds[results.length]===29203&&C.run()?.floor===43&&events.some(x=>x.type==='battleStart'))
        entryHp=C.run().mons.reduce((n,m)=>n+Math.max(0,G.curHp(m)),0);
      return events;
    };
    for(let i=0;i<expected.length;i++){
      const r=await e.runOnce(req,seeds[i],false);
      if(factory)assert.equal(r.failReason,'towerEnd');
      else assert.equal(typeof r.meter?.won,'boolean');
      results.push(factory?r.maxFloorCleared:+r.meter.won);
    }
    if(factory&&autoSwitch&&disabled)assert.equal(entryHp,floor43);
    console.log({mode,autoSwitch,disabled,entered:results.length,fled,withoutMeter,passes:results.filter(v=>factory?v>=50:v).length});
    assert.deepEqual(results,expected);
  }
});
