// Replay the original fixed-rage fixtures with their published tables.
import './fixtures/battle-0342.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {pickBox,parseBox,boxMembers}=await import('../docs/.vitepress/theme/utils/box.mjs');
const {default:targets}=await import('../docs/.vitepress/data/win-targets.json',{with:{type:'json'}});
const {partyIssue}=await import('../docs/.vitepress/theme/utils/boxTeam/party.mjs');
const {solveWorld,worldRequest,worldKey}=await import('../docs/.vitepress/theme/utils/worldBossBox.mjs');
const {meanHit,shieldDay,shieldPower}=await import('../docs/.vitepress/theme/utils/worldBossShield.mjs');
const {captureModel,budgets}=await import('../docs/.vitepress/theme/utils/worldBossCapture.mjs');
const {randomStream}=await import('../docs/.vitepress/theme/utils/winFloors.mjs');
const {fight}=await import('../docs/.vitepress/theme/utils/winCombat.mjs');
const {prepare}=await import('../docs/.vitepress/theme/utils/winRate.mjs');

const fixture=ids=>pickBox({mons:ids.map((id,i)=>({id,uid:'synthetic'+i,rank:i%6,level:100}))});
const run=(box,phase='shield',extra={})=>solveWorld({box,phase,revision:1,...extra});
function check(box,expected){
  const report=run(box),all=report.teams.flatMap(t=>t.order);
  assert.equal(new Set(all).size,all.length);
  assert.equal(report.teams.length,expected);
  for(const t of report.teams){
    assert(t.order.length>0&&t.order.length<=6);
    const ms=t.order.map(k=>box.mons[k.split(':')[1]]);
    assert.equal(partyIssue('worldboss',ms),null);
    assert.equal(t.power,ms.reduce((s,m)=>s+shieldPower(m),0));
  }
  assert.equal(report.expected,report.teams.reduce((s,t)=>s+t.expected,0));
  return all;
}
test('separate daily identities, even if all three copies have the same stats',()=>{
  for(const n of [1,2,3,7,17,18,25]){
    const box=fixture(Array.from({length:n},(_,i)=>i+1));
    assert.equal(check(box,Math.min(3,n)).length,Math.min(18,n));
  }
  const three=fixture([25,25,25,25]);
  for(const m of three.mons)m.rank=0;
  assert.equal(check(three,3).length,3);
  const megas=fixture([72141,72481,72821,72141,25,25,25,25]);
  assert.equal(check(megas,3).length,6);
});

test('expected damage integrates slot rounding rather than rounding the midpoint',()=>{
  for(const x of [100,161.275,2994.389,10430.17]){
    let total=0;
    for(let i=Math.floor(.9*x);i<=Math.ceil(1.1*x);i++)
      total+=i*Math.max(0,Math.min(i+.5,1.1*x)-Math.max(i-.5,.9*x));
    assert(Math.abs(meanHit(x)-total/(.2*x))<1e-8);
  }
  assert.equal(shieldPower({id:25,rank:0,level:100,shiny:false}),115);
  assert.equal(shieldPower({id:25,rank:0,level:100,shiny:true}),126);
});

test('partition matches exhaustive assignment with skips, repeated families and fusion exclusions',()=>{
  const rand=randomStream(233010000);
  for(let i=0;i<40;i++){
    const ids=[643,644,64601,64602,646,149,149,149,645,645,72141,72481,493,49301,68];
    const xs=Array.from({length:7+i%2},(_,key)=>({key,id:ids[Math.floor(rand()*ids.length)],
      level:1+Math.floor(rand()*100),rank:Math.floor(rand()*6),shiny:rand()>.5}));
    const teams=[[],[],[]],boost=[1,1.5,2][i%3];
    let best=0;
    function brute(k){
      if(k===xs.length){
        if(teams.some(t=>!t.length))return;
        let score=0;
        for(const team of teams){
          const p=team.map(shieldPower);
          const d=Math.max(20,Math.min(80,60*Math.sqrt(p.reduce((a,b)=>a+b)/1300)));
          for(const n of p)score+=meanHit(n*d*boost);
        }
        best=Math.max(best,score);
        return;
      }
      brute(k+1);
      if([493,49301].includes(xs[k].id))return;
      for(const t of teams){
        if(t.length===6||partyIssue('worldboss',[...t,xs[k]]))continue;
        t.push(xs[k]);brute(k+1);t.pop();
        if(!t.length)break;
      }
    }
    brute(0);
    const found=shieldDay(xs,boost);
    assert(Math.abs(found.expected-best)<1e-7,JSON.stringify({xs,best,found}));
  }
});

test('temporary assignments remain available, synthetic friend never joins, original bans survive',()=>{
  const raw={mons:[{id:25,level:50,uid:'a',ban:['thunder-shock']},{id:214,level:100,lent:{from:'outside'}}],
    candy:{run:{mons:[{src:'a'}]}},under:{slots:[{mons:[{id:12,level:38}]}]},
    pension:{mons:[{mon:{id:20,level:45}}]}};
  const box=parseBox(JSON.stringify(raw)),before=structuredClone(box);
  assert.equal(box.mons.length,3);
  assert.equal(check(box,3).length,3);
  assert.equal(run(box,'capture').eligible,3);
  assert.deepEqual(box,before);
});

test('world picker allows both colors, multiple legends, not two Megas or a loan',()=>{
  const q={bossId:493,autoSwitch:true};
  const team=boxMembers(fixture([25,25,145,146,72141,72481]));
  team[1].shiny=true;
  assert.equal(captureModel(q,team.slice(0,5)).allies.length,5);
  assert.throws(()=>captureModel(q,team),/INVALID_PARTY/);
  assert.throws(()=>captureModel(q,[{...team[0],source:'loan'}]),/INVALID_PARTY/);
  team[1].shiny=false;
  assert.throws(()=>captureModel(q,team.slice(0,2)),/INVALID_PARTY/);
});

test('world previews ignore Sinnoh progress but keep phase-specific side selection',()=>{
  const box=fixture([25,12]);
  box.linkTo='unova';box.mons[1].away=true;
  assert.equal(run(box).eligible,2);
  assert.equal(run(box,'capture').eligible,1);
  const shield=run(box),capture=run(box,'capture');
  assert.deepEqual(capture.order,['1:0']);
  box.eliteProgress={leagues:{},zones:{},access:{underground:true,forms:false,regions:['kanto']}};
  assert.deepEqual(run(box),shield);
  assert.deepEqual(run(box,'capture'),capture);
  box.linkTo='sinnoh';
  assert.deepEqual(run(box,'capture').order,['1:1']);
  delete box.eliteProgress;
  delete box.linkTo;
  assert.deepEqual(run(box,'capture'),capture);
});

test('phase, boss, rules, revision, quality and boost isolate requests',()=>{
  const box=fixture([25]),request={revision:1,box};
  const stamp=patch=>worldKey(worldRequest({...request,...patch}));
  assert.equal(stamp({}),stamp({quality:'deep'}));
  assert.equal(new Set([{}, {revision:2},{boost:1.5},{boost:2},...Object.keys(budgets).map(quality=>({phase:'capture',quality}))].map(stamp)).size,7);
  assert.match(stamp({}),/9cd34683c1.*0\.6\.342.*89eb0ac82c/);
  for(const key of ['version','build','sha256']){
    const original=targets[key];
    try{
      targets[key]='unknown';
      assert.throws(()=>stamp({}),/RULE_MISMATCH/);
    }finally{targets[key]=original}
  }
  for(const q of [{bossId:145},{phase:'elite'},{boost:1.1},{phase:'capture',quality:'old'}])
    assert.throws(()=>stamp(q),RangeError);
  assert.throws(()=>run({...box,format:'truncated'}));
});

test('independent world capture verification matches battle model with moves open, handles zero wins',()=>{
  const box=fixture([68,286,214,72141,534,448]);
  box.mons[0].ban=['seismic-toss'];
  const updates=[];
  const report=solveWorld({revision:1,box,phase:'capture'},p=>updates.push(p));
  const team=report.order.map(k=>({...boxMembers(box)[k.split(':')[1]],ban:[]}));
  const model=prepare({target:493,mode:'worldCatch',team,night:false,autoSwitch:true});
  assert.equal(model.catchRate,report.catchGivenWin);
  const wins=Array.from({length:report.runs},(_,i)=>fight(model,randomStream(233200000+i))).filter(r=>r.win);
  assert.equal(wins.length,report.wins);
  assert.equal(wins.reduce((v,r)=>v+r.turns,0),report.winTurns);
  assert.equal(updates.at(-1).done,updates.at(-1).total);
  assert(updates.every((p,i)=>!i||p.done>updates[i-1].done));
  const weak=run(pickBox({mons:[{id:25,level:1}]}),'capture');
  assert.equal(weak.meanWinTurns,null);
  assert.equal(weak.wins,0);
  assert(!('throws' in weak));
});
