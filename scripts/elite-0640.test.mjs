import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {compileScript,parse} from 'vue/compiler-sfc';
import {auditedBuild} from '../docs/.vitepress/theme/utils/captureClock.mjs';
import {matchesElitePlan} from '../docs/.vitepress/theme/utils/eliteBoxCompat.mjs';
import {completeCore} from '../docs/.vitepress/theme/utils/eliteBoxCandidates.mjs';
import {guestAccess} from '../docs/.vitepress/theme/utils/eliteBoxGuest.mjs';
import {expectedWinSeconds} from '../docs/.vitepress/theme/utils/eliteBoxRanking.mjs';

const release={version:'0.6.40',build:'4e68b45bee',sha256:'279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b'};
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,String(a)+' vs '+b);
const utils=new URL('../docs/.vitepress/theme/utils/',import.meta.url);
// Isolated, minimal synthetic shape for the clock only. No legacy records,
// imported Box, generated foe stats, combat module or native engine.
async function clockFixture(){
  const entry=new URL('captureClock.mjs?test-counter',utils).href;
  const mock={'../../data/win-rules.json':release,
    '../../data/win-targets.json':{...release,catchRate:.01,normalCatch:3/255,world:{catch:.01},raid:{catch:.01}},
    './winModes.mjs':{mega:[{id:71501}],zone:[{id:383},{id:145}],chroma:[{id:71501},{id:716}],roam:[{id:243}]}};
  const hook=registerHooks({resolve(id,ctx,next){
    if(ctx.parentURL!==entry||!Object.hasOwn(mock,id))return next(id,ctx);
    const json=id.endsWith('.json');
    return {shortCircuit:true,url:'data:'+(json?'application/json':'text/javascript')+','+
      encodeURIComponent((json?'':'export const available=')+JSON.stringify(mock[id]))};
  }});
  try{return await import(entry)}finally{hook.deregister()}
}
const {captureClock,captureMetrics,pityCounter}=await clockFixture();
const q={mode:'elite',target:71501,encounter:'mega',tier:0};
const sample={n:100,rate:.8,avgSteps:20,catchRate:.01,directDefeats:5};

test('0.6.40 requires both matching digests, version and build',()=>{
  assert(auditedBuild(release,release));
  for(const delta of [{sha256:'0'.repeat(64)},{build:'other'},{version:'0.6.354'}]){
    const changed={...release,...delta};
    assert(!auditedBuild(changed,changed));
    assert(!auditedBuild(release,changed));
  }
});

test('the two Mega forms use separate counters, capped at 100%, including unseen future misses',()=>{
  assert.equal(pityCounter('mega',71501),'mc');
  assert.equal(pityCounter('chroma',71501),'cx');
  assert.equal(pityCounter('chroma',716),null);
  assert.equal(pityCounter('zone',383),'legTries');
  for(const encounter of ['chroma','mega'])for(const misses of [0,249,250,251,1238,1239,2000]){
    const request={...q,encounter};
    const r=captureClock(request,sample,{speed:4,misses});
    let survival=1,balls=0;
    for(let k=misses;survival>0;k++){
      balls+=survival;
      survival*=1-Math.min(1,.01+Math.max(0,k-249)/1000);
    }
    close(r.catchChance,.8*Math.min(1,.01+Math.max(0,misses-249)/1000));
    close(r.expectedThrows,balls);
    close(r.expectedSeconds,1.12*((20+.95)*balls/.8-1));
    close(captureMetrics(request,{...sample,avgSteps:null},{misses}).attempts,balls/.8);
    const uncertain=captureClock(request,{...sample,directDefeats:undefined},{speed:4,misses});
    assert.equal(uncertain.expectedSeconds,null);
    close(uncertain.retryBoundsSeconds[0],1.12*((20+.8)*balls/.8-1));
    close(uncertain.retryBoundsSeconds[1],1.12*(21*balls/.8-1));
  }
  assert.throws(()=>captureClock(q,sample,{misses:-1}),RangeError);
  assert.equal(captureClock(q,{...sample,rate:0}).status,'zero-wins');
  assert.equal(captureClock(q,{...sample,catchRate:undefined}).status,'no-probability');
});

test('non-Mega shiny remains fixed, static pity caps at 60%, approach and roaming waits stay unknown',()=>{
  const r=(encounter,target,p)=>captureClock({...q,encounter,target},{...sample,catchRate:p},{misses:2000});
  close(r('chroma',716,.01).expectedThrows,100);
  close(r('zone',383,3/255).expectedThrows,1/.6);
  assert.equal(r('zone',145,3/255).status,'approach');
  assert.equal(r('roam',243,.04).status,'roaming');
  assert.equal(r('zone',145,3/255).expectedSeconds,null);
});

test('new shiny encounters require 15%, and rotating forms require the actual tier override',()=>{
  const plan=(id,hpPower,power,shinyBonus)=>({catchRate:shinyBonus ? .01 : 0,
    groups:[{power,team:[{id,hpPower,level:100,rank:shinyBonus?5:1,shiny:!!shinyBonus,shinyBonus}]}]});
  const t={id:386,forme:38602,tier:1};
  assert(matchesElitePlan(t,plan(38602,2.9646,2.506)));
  assert(!matchesElitePlan(t,plan(38602,3.54,2.4)));
  assert(!matchesElitePlan({...t,tier:2},plan(38602,2.9646,2.506)));
  const cx={...t,encounter:'chroma',tier:0};
  for(const [version,power] of [['0.6.401',4.603599],['0.6.41',5.152648]]){
    assert(matchesElitePlan(cx,plan(38602,1.5008112,power,15),version));
    assert(!matchesElitePlan(cx,plan(38602,1.5008112,power,10),version));
    assert(!matchesElitePlan(cx,plan(386,1.5008112,power,15),version));
  }
  assert(!matchesElitePlan(cx,plan(38602,1.5008112,4.603599,15)));
});

test('append keeps short order, loan identity, bans and single Mega; replay and roaming stay owned',()=>{
  const mk=(id,attack,guest=false)=>({attack,value:1,m:{key:'m'+id,id,ban:[],
    ...guest&&{eliteGuest:true,source:'loan',shiny:true,shinyBonus:20}}});
  const core={profiles:[mk(142,2,true),mk(72481,4),mk(409,2)],changes:[{key:'m409',disable:['head-smash']}]};
  const stock=[mk(70031,99),mk(142,80),mk(464,8),mk(526,4),mk(376,5),mk(462,1)];
  const scope={target:{id:146,tier:1}};
  const full=completeCore(scope,core,stock,'time');
  assert.deepEqual(full.order,['m142','m72481','m409','m464','m376','m526']);
  assert.equal(full.profiles[0],core.profiles[0]);
  assert.deepEqual(full.changes,core.changes);
  assert.equal(completeCore(scope,core,stock.slice(0,4),'time'),undefined);
  assert.equal(guestAccess({id:146,tier:5},null,5),'replay');
  assert.equal(guestAccess({id:243,tier:0,encounter:'roam'},null,0),'roam');
});

test('F185 recorded aggregate stays historical; failures count at 4x',()=>{
  close(expectedWinSeconds({wins:985,n:1000,steps:71253}),81.01863959390863);
  assert.equal(expectedWinSeconds({wins:0,n:1000,steps:71253}),null);
});

test('Elite settings and historical-source SFCs compile with all three labels',()=>{
  for(const [name,labels] of [['EliteBoxSettings',['异色超级团战','shiny Mega raid','色違いメガレイド']],
    ['EliteCoreTeams',['历史成绩','Historical results','過去の成績']]]){
    const filename=name+'.vue';
    const source=readFileSync(new URL('../docs/.vitepress/theme/components/'+filename,import.meta.url),'utf8');
    const {descriptor,errors}=parse(source,{filename});
    assert.deepEqual(errors,[]);
    compileScript(descriptor,{id:name,inlineTemplate:true});
    for(const text of labels)assert(source.includes(text));
  }
});
