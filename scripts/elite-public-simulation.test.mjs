import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {elitePublicRequest} from '../docs/.vitepress/theme/utils/elitePublicSimulation.mjs';
import {prepare,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {guideTarget} from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import {withEliteRelease} from '../shared/elite-release.mjs';
import {withDexRelease} from '../shared/capture-dex-101.mjs';

const data=name=>JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+name+'.json',import.meta.url)));
const ids=[589,212,623,72141,430,462];
const plain={s:0,t:0,k:-1,pct:0,r:0,lbl:'裸R0'};

test('the displayed positions retain training, precise taste and disabled moves through JSON',()=>{
  const builds=[
    {...plain,t:5,k:4,pct:13.4,r:2,lbl:'辣+13.4%·R2',ban:['megahorn']},
    {...plain,s:1,sd:2,spct:4,sreg:'johto',lbl:'闪+4%·R0'},
    plain,plain,plain,{...plain,t:17,k:16,pct:20,lbl:'涩+20%·R0'}
  ];
  const target={id:484,tier:3};
  const request=elitePublicRequest(target,ids,builds);
  const copy=JSON.parse(JSON.stringify(request));
  assert.deepEqual(copy.team.map(m=>m.id),ids);
  assert.deepEqual(copy.team.map(m=>m.level),Array(6).fill(100));
  const [first,second,,,,last]=copy.team;
  assert.equal(first.rank,2);
  assert.deepEqual(first.up,{atk:13.0377});
  assert.equal(first.h,'spa');
  assert.deepEqual(first.ban,['megahorn']);
  assert.equal(second.shiny,true);
  assert.equal(second.shinyBonus,4);
  assert.deepEqual(last.up,{spa:25});
  assert.equal(last.h,'atk');
  assert.equal(copy.night,true);
  assert.equal(elitePublicRequest({id:483,tier:3},ids,builds).night,false);
  assert.equal(prepare(copy).allies[0].moves.some(m=>m.key==='megahorn'),false);
  request.team[0].ban.length=0;
  assert.deepEqual(builds[0].ban,['megahorn']);
  assert.equal(elitePublicRequest(target,ids,builds.slice(1)),null);
  assert.equal(elitePublicRequest(target,ids,[{...builds[0],lbl:'R2'},...builds.slice(1)]),null);
  assert.equal(elitePublicRequest(target,ids,[plain,{...builds[1],spct:undefined},...builds.slice(2)]),null);
  assert.equal(elitePublicRequest({...target,tier:0},ids,builds),null);
});

test('the original engine reproduces every raw taste step for both offensive stats',
  {skip:process.env.BOX_TEAM_NATIVE!=='1'},async()=>{
    const {createEngine}=await import('../../sim/core/engine.mjs');
    const {tasteSteps}=await import('./elite-frontier.mjs');
    const {g}=await createEngine({autoUpdate:false});
    const steps=tasteSteps(g.TASTES);
    assert.equal(steps.length,18);
    for(const [t,{k,n,pct}] of steps.entries()){
      for(const [flavor,stat] of [['辣','atk'],['涩','spa']]){
        const builds=ids.map(()=>({...plain,t,k,pct,lbl:flavor+'+'+pct+'%·R0'}));
        const {team}=elitePublicRequest({id:150,tier:1},ids,builds);
        assert.equal(team[0].up?.[stat]??0,n);
      }
    }
  });

function* archive(){
  const capture=withDexRelease(data('capture-union-v1'),data('capture-dex-101'));
  const bosses=withEliteRelease(data('legend-challenges').bosses,data('legend-elite-v1'));
  for(const boss of bosses){
    yield [guideTarget('boss',boss,'0'),capture.normal[boss.foeId]??boss.normal];
    for(const [diff,bucket] of Object.entries(boss.elites??{}))yield [guideTarget('boss',boss,diff),bucket];
    if(capture.shiny[boss.foeId])yield [guideTarget('boss',boss,'chroma'),capture.shiny[boss.foeId]];
  }
  for(const boss of data('mega-raid-challenges').bosses){
    yield [guideTarget('mega-raid',boss,'capture'),boss.capture];
    for(const [diff,bucket] of Object.entries(boss.elites))yield [guideTarget('mega-raid',boss,diff),bucket];
    yield [guideTarget('mega-raid',boss,'chroma'),capture.shiny[boss.foeId]];
  }
  for(const region of data('league-challenges').leagues){
    for(const [tier,bucket] of Object.entries(region.elites))yield [guideTarget('league',region,tier),bucket];
  }
  for(const boss of data('chapter-mega-raids').bosses){
    for(const [diff,bucket] of Object.entries(boss.encounters))yield [guideTarget('chapter-mega-raid',boss,diff),bucket];
  }
}

test('all archived public builds convert, each target initializes and each encounter runs 1,000 trials',()=>{
  const seen=new Set(),runs=new Set();
  let variants=0,ordered=0;
  for(const [target,bucket] of archive()){
    const key=JSON.stringify(target);
    for(const squad of bucket.squads?.length?bucket.squads:bucket.top10){
      for(const v of squad.variants??[squad]){
        const order=v.orderIds??squad.ids;
        const q=elitePublicRequest(target,order,v.monBuilds);
        assert.ok(q,key);
        assert.deepEqual(q.team.map(m=>m.id),order);
        if(v.orderIds)ordered++;
        variants++;
        if(seen.has(key))continue;
        seen.add(key);
        assert.equal(q.mode,'elite');
        assert.equal(q.autoSwitch,true);
        assert.equal(q.runs,1000);
        assert.equal(q.seed,23001);
        const model=prepare(q);
        assert.equal(model.mode,target.encounter??'elite');
        if(model.mode==='league'){
          assert.equal(model.groups.length,target.id==='unova'?6:5);
          assert.equal(q.night,false);
        }else assert.equal(model.foes[0].id,target.forme??target.id);
        if(model.mode==='chapterRaid')assert.equal(model.groups[0].team[0].shiny,target.shinyFoe);
        const kind=model.mode+(target.shinyFoe?'Shiny':'');
        if(runs.has(kind))continue;
        runs.add(kind);
        const result=simulate(q);
        assert.equal(result.n,1000);
        assert.ok(result.wins>=0 && result.wins<=result.n);
        assert.equal(result.catchRate,({zone:3/255,roam:0.04,mega:0.01,chroma:0.01})[kind]??0);
      }
    }
  }
  assert.deepEqual([...runs].sort(),['chapterRaid','chapterRaidShiny','chroma','elite','league','mega','roam','zone']);
  assert.equal(seen.size,550);
  assert.ok(ordered>0);
  console.log({targets:seen.size,variants,ordered});
});
