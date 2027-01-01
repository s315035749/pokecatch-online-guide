import test from 'node:test';
import assert from 'node:assert/strict';
import rules from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import {auditedBuild,captureClock,captureMetrics} from '../docs/.vitepress/theme/utils/captureClock.mjs';

const q={mode:'elite',encounter:'zone',target:382,tier:0};
const stats={n:40,rate:.25,avgSteps:8,catchRate:3/255};
const close=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' vs '+b);
test('reject changed engines and mixed target snapshots',()=>{
  assert.equal(auditedBuild(rules,targets),true);
  for(const delta of [{build:'unknown'},{version:'0.6.32'},{sha256:rules.sha256.slice(0,-1)+'e'}]){
    assert.equal(auditedBuild({...rules,...delta},{...targets,...delta}),false);
  }
  assert.equal(auditedBuild(rules,{...targets,build:'d26d21e3d6'}),false);
});
test('admit the audited 0.6.332 clock only with matching build, digest and targets',()=>{
  const version='0.6.332',build='e2057e16bb';
  const source={version,build,sha256:'6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367'};
  assert(auditedBuild(source,{version,build}));
  assert(!auditedBuild({...source,sha256:source.sha256.slice(0,-1)+'8'},source));
  assert(!auditedBuild(source,{version:'0.6.33',build:'85caf67db8'}));
  assert(!auditedBuild(source,{version,build:'85caf67db8'}));
  assert(!auditedBuild({...source,version:'0.6.33'},{version:'0.6.33',build}));
  const darkrai=captureClock({...q,target:491},stats,{speed:4,misses:250});
  assert.equal(darkrai.gate,'new');
  close(darkrai.catchChance,stats.rate*(3/255+.001));
  close(darkrai.battleSeconds,8*1.12);
  const shiny=captureClock({...q,target:491,encounter:'chroma'},{...stats,catchRate:.01},{misses:838});
  close(shiny.catchChance,stats.rate*.01);
});
test('normal static encounter counts actual throws and sums survival through the 60% tail',()=>{
  for(const [misses,p] of [[0,3/255],[249,3/255],[250,3/255+.001],[251,3/255+.002],
    [837,3/255+.588],[838,.6],[2000,.6]]){
    const t=captureClock(q,stats,{speed:4,misses});
    close(t.catchChance,.25*p);
    let balls=0,survival=1;
    for(let i=0;i<1000;i++){
      balls+=survival;
      survival*=1-Math.min(.6,3/255+Math.max(0,misses+i-249)/1000);
    }
    close(t.expectedThrows,balls);
    close(t.expectedRuns,4*balls);
    close(t.expectedSeconds,(4*balls*9-1)*1.12);
    close(t.expectedElapsedSeconds,t.expectedSeconds-1.12);
    const m=captureMetrics({...q,target:150},stats,{misses});
    close(m.attempts,t.expectedRuns);
    close(m.totalSeconds,t.expectedRuns*8*1.12);
    close(m.baseRate,3/255);
    close(captureMetrics(q,{...stats,avgSteps:undefined},{misses}).attempts,t.expectedRuns);
  }
  for(const misses of [-1,.5,NaN])assert.throws(()=>captureClock(q,stats,{misses}),RangeError);
});
test('no normal-zone pity carryover to shiny, raid, roam or world catch',()=>{
  for(const [encounter,target,catchRate] of [['chroma',720,.01],['chroma',64901,.01],
    ['chroma',71501,.01],['mega',71501,.01],['roam',243,.04],['worldCatch',493,.01]]){
    const t=captureClock({...q,encounter,target},{...stats,catchRate,directDefeats:0},{misses:838});
    if(['0.6.40','0.6.401'].includes(rules.version)&&target===71501){
      // Independent Mega counter on this form. The normal static cap does not apply.
      close(t.catchChance,.25*(.01+.589));
      assert(t.expectedRuns<4/catchRate);
    }else{
      close(t.catchChance,.25*catchRate);
      close(t.expectedRuns,4/catchRate);
    }
  }
});
