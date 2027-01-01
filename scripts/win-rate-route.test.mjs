// Replay the original fixed-rage fixtures with their published tables.
import './fixtures/battle-0342.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {prepare,simulate}=await import('../docs/.vitepress/theme/utils/winRate.mjs');
const {defaultMember}=await import('../docs/.vitepress/theme/utils/winModes.mjs');
const {fight}=await import('../docs/.vitepress/theme/utils/winCombat.mjs');
const {randomStream}=await import('../docs/.vitepress/theme/utils/winFloors.mjs');

const chapter={mode:'chapter',target:1,team:[7,1,4].map(id=>defaultMember(id,17)),night:false,seed:2026,runs:1000};
const league={...chapter,mode:'league',target:'kanto',tier:1,
  team:[150,445,376,149,448,248].map(id=>({...defaultMember(id),rank:5,shiny:true,shinyBonus:20}))};

function verify(q){
  const {route,wins}=simulate(q);
  const {battles}=route;
  assert.equal(battles.at(-1).win.n,wins);
  assert.equal(battles.reduce((sum,b)=>sum+b.loss.n,0),q.runs-wins);
  for(const b of battles){
    assert.equal(b.win.n+b.loss.n,b.entered);
    assert.equal(b.endings.reduce((sum,e)=>sum+e.n,0),b.loss.n);
    assert.ok(b.lastFoe<=b.multi&&b.multi<=b.loss.n);
    assert.equal(!!b.example,b.loss.n>0);
    if(b.example?.win&&q.mode==='chapter')assert.equal(b.example.win.trial%12,b.example.loss.trial%12);
  }
  return route;
}

test('Chapter stops separate frequency from loss rate and count only actual entrants',()=>{
  const {battles,frequent,hardest}=verify(chapter);
  const find=key=>battles.find(b=>b.key===key);
  assert.equal(frequent,'10-trainer');
  assert.equal(hardest,'11-trainer');
  const row=find(frequent);
  assert.equal(row.loss.n,72);
  assert.equal(row.entered,499);
  assert.equal(find(hardest).loss.n,43);
  assert.equal(find(hardest).entered,241);
  assert.equal(row.entered+find('10-wild').entered,
    find('9-trainer').win.n+find('9-wild').win.n);
  assert.ok(row.loss.hp/row.loss.n<row.win.hp/row.win.n);
  assert.equal(row.loss.short,37);
  assert.equal(row.endings.find(e=>e.cause==='confusion').n,2);
  assert.equal(row.example.loss.trial,12);
  assert.equal(row.example.win.trial,24);
});

test('Varying route lengths share one finale, including chapters without a gym',()=>{
  for(const [target,first,last,kind] of [[53,43,44,'gym'],[21,23,23,'static'],[94,21,21,'trainer']]){
    const q={...chapter,target,team:league.team,runs:100};
    const {battles,frequent,hardest}=verify(q);
    const final=battles.at(-1);
    assert.deepEqual([final.first,final.last,final.kind],[first,last,kind]);
    assert.equal(final.entered,q.runs);
    assert.equal(battles.filter(b=>b.final).length,1);
    assert.equal(frequent,undefined);
    assert.equal(hardest,undefined);
  }
});

test('League records named battles in order, heals before each fight and leaves unreached stages empty',()=>{
  const {battles}=verify(league);
  assert.deepEqual(battles.map(b=>b.gym),[10,11,12,13,14]);
  let entered=league.runs;
  for(const b of battles){
    assert.equal(b.entered,entered);
    for(const outcome of [b.win,b.loss]){
      assert.equal(outcome.hp,outcome.n);
      assert.equal(outcome.short,0);
    }
    entered=b.win.n;
  }
  const final=battles.at(-1);
  assert.ok(final.loss.n&&final.win.n&&final.lastFoe);
  assert.equal(final.endings[0].id,9);
  assert.ok(final.endings.some(e=>e.cause==='burn'));
  const weak=verify({...league,target:'unova',team:[defaultMember(1,1)],runs:100});
  assert.deepEqual(weak.battles.map(b=>b.entered),[100,0,0,0,0,0]);
  assert.equal(weak.battles[0].example.win,undefined);
  assert.equal(weak.hardest,weak.battles[0].key);
});

test('A double battle credits the attacker, not the first surviving opponent. Status KOs keep their cause',()=>{
  function loss(q,j){
    const model=prepare(q,q.mode==='chapter'?j%12:0);
    let end;
    const battle=fight(model,randomStream(q.seed+j),model.groups,(group,outcome,review)=>{
      if(outcome.loss)end=review;
    });
    assert.deepEqual(battle,fight(model,randomStream(q.seed+j)));
    return {...end,front:Number(battle.failure)};
  }
  const double=loss(chapter,359);
  assert.equal(double.slots,2);
  assert.equal(double.front,15);
  assert.deepEqual(double.finish,{cause:'attack',id:12,victim:1,type:'psychic',effective:true,critical:false});
  assert.deepEqual(loss(chapter,143).finish,{cause:'confusion',victim:1});
  assert.deepEqual(loss(league,80).finish,{cause:'burn',victim:448});
  assert.deepEqual(loss({...chapter,target:40,team:[defaultMember(1,65),defaultMember(7,65)]},1).finish,
    {cause:'poison',victim:7});
  assert.equal(simulate({...chapter,mode:'gym',runs:100}).route,undefined);
});
