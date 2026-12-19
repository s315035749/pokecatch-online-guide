import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = f => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8');
const data = name => JSON.parse(read('.vitepress/data/' + name + '.json'));
const study = data('underground-reserves');
const review = data('underground-review');
const base = data('underground-daily-batches').profiles.allRobust;
const dex = data('pokemon-index');
const mons = new Map(data('pokedex-full').list.map(p => [p.id, p]));
const modes = data('core-modes-0232');
const pool = new Map([...read('guide/core-pokemon-pools.md').split('## 池 2：')[0]
  .matchAll(/^\| [^|\n]+ \| #(\d+) \| #(\d+) \|/gm)].map(m => [+m[1], +m[2]]));
const a = new Set(modes.underground.map(id => pool.get(id)));
const b = new Set(modes.boss.map(id => pool.get(id)));
const c = new Set(modes.factory.map(id => pool.get(id)));
const legendary = code => {
  const mon = mons.get(Math.abs(code));
  const entry = dex[Math.abs(code)];
  assert.ok(mon && entry, 'unknown form ' + code);
  return Boolean(entry.legendary || entry.mythical || dex[mon.num]?.legendary || dex[mon.num]?.mythical || mon.cat === 'legendary' || mon.cat === 'mythical');
};
const mega = code => mons.get(Math.abs(code)).cat === 'mega' || Boolean(mons.get(Math.abs(code)).megaTag);
function checkDay(teams) {
  assert.equal(teams.length, 10);
  const seen = new Set();
  for (const [s,row] of teams.entries()) {
    assert.equal(row.length, 3);
    assert.ok(row.filter(mega).length <= 1);
    for (const [i,code] of row.entries()) {
      const id = Math.abs(code);
      assert.ok(dex[id]);
      const key = code < 0 ? code : pool.get(id);
      assert.ok(key && !seen.has(key), 'duplicate or unknown individual ' + code);
      seen.add(key);
      const incumbent = base.teams[s].ids[i];
      if (code === incumbent) { assert.equal(study.pools[code], '1A'); continue; }
      assert.ok(legendary(incumbent), 'non-legendary graduation slot changed');
      if (code < 0) {
        assert.ok(legendary(code));
        assert.notEqual(mons.get(id).num,493);
      } else {
        assert.ok(!legendary(code) && !a.has(key) && (b.has(key) || c.has(key)));
        assert.equal(study.pools[code], b.has(key) ? '1B' : '1C');
      }
    }
  }
  assert.equal(seen.size,30);
}

test('reserve snapshot and all 22 slots match the active high-yield profile', () => {
  assert.equal(study.build, review.build);
  assert.equal(study.rosterHash, review.rosterHash);
  assert.equal(study.gameVersion,review.gameVersion);
  assert.ok(study.runs >= 24);
  assert.deepEqual(study.teams.map(t => [t.letter,t.cave,t.ids]),base.teams.map(t => [t.id,t.key,t.ids]));
  assert.equal(study.slots.length,22);
  assert.deepEqual(new Set(study.slots.map(s => s.target)),new Set(base.teams.flatMap(t => t.ids).filter(legendary)));
  checkDay(study.teams.map(t=>t.ids));
});

test('each substitution is legal in a full day and paired with its actual baseline', () => {
  const options = new Set();
  for (const s of study.slots) {
    const original=study.teams[s.team];
    assert.equal(original.ids[s.position],s.target);
    assert.ok(s.choices.some(x=>x.id === -s.target));
    assert.ok(s.choices.some(x=>x.id>0));
    assert.equal(new Set(s.choices.map(x=>x.id)).size,s.choices.length);
    for (const choice of s.choices) {
      options.add(choice.id);
      checkDay(study.teams.map((t,i)=>i===s.team?t.ids.with(s.position,choice.id):t.ids));
      assert.ok(choice.lo<=choice.delta && choice.hi>=choice.delta);
      assert.ok(Math.abs(choice.eq-original.eq-choice.delta)<.021);
    }
  }
  assert.ok([...options].some(id=>id===71811 || id===71421));
  assert.ok(!options.has(71502));
});

test('combined day variants obey exclusions, slot counts and the 23-hour budget', () => {
  assert.deepEqual(study.plans.map(x=>x.tag),['four','noSpecial','missing','noLegend']);
  for(const plan of study.plans){
    checkDay(plan.ids);
    const changed=plan.ids.flatMap((t,s)=>t.filter((id,i)=>id!==base.teams[s].ids[i]));
    assert.equal(changed.length, ['four','noSpecial'].includes(plan.tag)?4:22);
    if(changed.length===4)assert.deepEqual(plan.ids.flatMap((t,s)=>base.teams[s].ids.filter((id,i)=>id!==t[i])),[73821,73831,71501,73841]);
    if(plan.tag==='noSpecial')assert.ok(!changed.some(i=>legendary(i)&&mega(i)));
    if(plan.tag==='noLegend')assert.ok(!plan.ids.flat().some(legendary));
    assert.equal(plan.normal,changed.filter(i=>i<0).length);
    assert.equal(plan.shiny,changed.filter(i=>i>0).length);
    assert.equal(plan.recalls,0);
    assert.ok(plan.max<=1380 && plan.minutes>0 && Math.abs(plan.eq-study.eq-plan.delta)<.021);
  }
});
