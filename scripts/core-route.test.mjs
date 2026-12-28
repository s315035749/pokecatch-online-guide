import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../docs/' + file, import.meta.url), 'utf8');
const data = JSON.parse(read('.vitepress/data/core-route.json'));
const {members,targets,starters,helpers,underground,dex} = data;
const catchFor = id => targets.find(t => t.id === id);

test('8 + 4 has two Tyranitar and reuses 11 trained combatants', () => {
  assert.deepEqual(starters,[72481,248,376,462,55501,289,589,445]);
  assert.deepEqual(helpers,[598,103,407,226]);
  const roster = Object.keys(members).map(Number);
  assert.equal(roster.length,37);
  assert.deepEqual(new Set(roster),new Set([...starters,...helpers,...targets.map(t=>t.id),74601,-64601,-64602]));
  assert.equal(roster.filter(k=>members[k].uses).length,22);
  assert.equal(roster.filter(k=>members[k].graduate && members[k].uses).length,11);
  assert.equal(members[72481].start,248);
  assert.equal(members[248].start,248);
  assert.equal(members[598].graduate,true);
  assert.deepEqual(data.gems,[234,32,30]);
  assert.equal(data.cost.gems,555);
  assert.equal(data.cost.from5,57526268259);
});

test('Zekrom is acquired at step 7 before it can help. Escavalier needs Shelmet, not another trained slot', () => {
  const {step,low} = catchFor(644);
  assert.equal(step,7);
  assert.deepEqual(low.ids,[72081,289,445,248,462,589]);
  assert.deepEqual(low.bans,[[589,['megahorn','x-scissor','double-edge','take-down','giga-impact']]]);
  assert.deepEqual([low.wins,low.n,low.stored,low.own.wins],[549,1000,7,1]);
  assert.equal(members[589].first,7);
  assert.equal(members[589].start,588);
  assert.equal(members[589].steps[0].party,616);
  assert(!members[616]);
  assert.equal(members[644].first,12);
  assert.deepEqual(catchFor(382).high.support,[644]);
  assert.equal(catchFor(382).high.wins,924);
  assert.equal(catchFor(382).high.version,'0.6.342');
  assert.deepEqual(catchFor(717).low.bans,[[462,['thunder-wave','supersonic']]]);
});

test('Only actual single-loan teams are recommendations, with independently measured rates and sources', () => {
  assert.equal(targets.length,22);
  assert.deepEqual(targets.filter(t=>!t.low).map(t=>[t.id,t.control.wins]),[[486,933],[646,1000],[64602,708]]);
  assert.equal(targets.filter(t=>t.high.version==='0.6.341').length,17);
  for(const row of targets){
    assert.equal(row.high.n,1000);
    if(row.low)assert.equal(row.low.version,'0.6.342');
    for(const arm of [row.low,row.high].filter(Boolean)){
      assert.equal(arm.ids.length,6);
      assert.equal(new Set(arm.ids).size,6);
      assert.equal(arm.ids.filter(id=>id===arm.loan).length,1);
      assert.equal(arm.n,arm.wins+arm.losses);
      assert.equal(arm.exits+arm.notEntered,0);
      assert.equal(arm.balls,arm.wins);
      assert(arm.stored<=arm.balls && arm.wins*2>=arm.n);
      const self=arm.ids.filter(k=>k!==arm.loan);
      assert.deepEqual(arm.regions,[...new Set(self.map(k=>members[k].region))]);
      for(const k of self){
        assert(k>0 && members[k].first && members[k].first<=row.step);
        if(catchFor(k))assert(catchFor(k).step<row.step && arm.support.includes(k));
      }
    }
  }
  for(const [got,total] of Object.values(dex))assert.equal(Math.ceil(total*.3),got);
  assert.deepEqual(helpers.map(id=>targets.filter(t=>t.low?.ids.includes(id)).length),[4,6,4,3]);
  assert.deepEqual(helpers.map(id=>targets.filter(t=>t.high.ids.includes(id)).length),[1,4,2,0]);
});

test('Stage unlocks and optional example teammates stay separate', () => {
  assert.deepEqual(catchFor(64601).firstTier,[644]);
  assert.deepEqual(catchFor(64602).firstTier,[643]);
  assert.deepEqual(catchFor(48701).firstTier,[487]);
  assert.deepEqual(catchFor(72001).firstTier,[720]);
  assert.deepEqual(targets.filter(t=>t.raid).map(t=>t.id),[73821,73831,71501]);
  assert.deepEqual(catchFor(145).routeSupport,[644,646,64602]);
  assert.deepEqual(catchFor(145).low.support,[64602]);
  assert.deepEqual(catchFor(145).high.support,[]);
  for(const t of targets)for(const id of t.routeSupport)assert(catchFor(id).step<t.step);
});

test('All low-Dex targets include the four verified extensions to 1,000 trials', () => {
  for(const t of targets)assert.equal((t.low??t.control).n,1000);
  const extended=targets.filter(t=>[17,25,35,459].includes(t.step));
  assert.deepEqual(extended.map(t=>[t.step,t.low.wins,t.low.stored]),
    [[17,766,10],[25,989,10],[35,969,12],[459,985,8]]);
});

test('15 matched openings per arm use actual credited shards and separate regular forms', () => {
  const {loan,own}=underground;
  assert.deepEqual(loan.screens.map(d=>d.screen),own.screens.map(d=>d.screen));
  assert.deepEqual([loan.owned.length,own.owned.length],[26,33]);
  assert.deepEqual([loan.shards,own.shards],[1557.53,1319.87]);
  for(const plan of [loan,own]){
    assert.equal(new Set(plan.screens.map(d=>d.screen)).size,15);
    assert.equal(plan.shards,Number((plan.screens.reduce((n,d)=>n+d.shards,0)/15).toFixed(2)));
    for(const day of plan.screens){
      assert.deepEqual(day.trips.map(t=>t.wave),[1,1,2,2,3,3,4,4,5,5]);
      assert.equal(day.shards,day.trips.reduce((n,t)=>n+t.shards,0));
      assert.equal(day.loans,day.trips.filter(t=>t.guest>=0).length);
      assert(plan===loan ? [8,9].includes(day.loans) : day.loans===0);
      const used=new Set();
      for(const t of day.trips){
        assert.equal(t.ids.length,3);
        t.ids.forEach((id,i)=>{
          if(t.guest===i)assert(underground.tastes[id]);
          else {
            assert(members[id] && plan.owned.includes(id) && !used.has(id));
            used.add(id);
          }
        });
      }
    }
  }
});

test('Both languages lead to the new page without replacing the older tables', () => {
  for(const p of ['','en/']){
    const page=read(p+'guide/core-growth.md');
    assert.match(page,/8 . 4|8 只起步/);
    assert.match(page,/<CoreLineups \/>/);
    assert.match(read(p+'guide/core-pokemon-pools.md'),/\(\.\/core-growth\.md\)/);
  }
  const view=read('.vitepress/theme/components/CoreLineups.vue');
  assert(!/core-lineups\.json|94,?508/.test(view));
  assert.match(view,/core-route\.json/);
});
