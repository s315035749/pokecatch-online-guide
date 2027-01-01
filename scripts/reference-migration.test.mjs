import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { readMegaApp } from './mega-rules.mjs';
import { verifyReferenceBuild } from './reference-build.mjs';

const engine = new URL('../../sim/core/engine.mjs', import.meta.url);
const offline = { skip: !existsSync(engine) || !existsSync(new URL('../../cache/app.js', import.meta.url)) };
const primal = 73821;
const water = 'water:4';

// Each VM owns a new in-memory storage map. Never share saves between cases.
async function reference() {
  const appSrc = readMegaApp();
  const { createEngine } = await import(engine.href);
  const { g, manifest } = await createEngine({ autoUpdate: false });
  const { version } = verifyReferenceBuild(appSrc, manifest);
  assert.equal(version, g.CONFIG.VERSION);
  const save = g.Game.load();
  const shinyMultiplier = ['0.6.401', '0.6.41'].includes(version) ? 5 : 10;
  assert.equal(g.CONFIG.PENSION.SHINY_CANDY_MULT, shinyMultiplier);
  return { Game: g.Game, STORY: g.STORY, save, shinyMultiplier, updated: version !== '0.6.245' };
}

function dayCare({ Game, STORY, shinyMultiplier }, depositId, shiny) {
  const state = Game.freshState();
  return Game.sandbox(state, () => {
    state.adv = { unlocked: STORY.CHAPTERS.length - 1, badges: [] };
    // Kanto and Hoenn are linked on the deposit's side, opposite the active side.
    state.link = { to: 'kalos', side: 'to' };
    const mon = (uid, id, level, reg = 'kanto', shiny = false) => ({
      ...Game.makeMon(id, level, { shiny }), uid, reg
    });
    const deposit = mon('deposit', depositId, 45, 'kanto', shiny);
    const partner = mon('partner', depositId === 3 ? 70031 : 3, 40, 'hoenn');
    const seed = mon('seed', 1, 10);
    const excluded = [mon('capped', 2, 100), mon('unrelated', 4, 12), mon('opposite', 1, 10, 'kalos')];
    state.mons.push(seed, partner, ...excluded);
    state.pension.mons.push({ mon: deposit, candy: 0 });
    state.pension.tick = Game.now() - Game.pensionCandyGoal(deposit);
    assert.equal(Game.levelCap(), 100);
    assert.deepEqual([seed, partner, deposit].map(m => Game.candyXp(m)), [630, 16824, 22308]);
    const [event] = Game.pensionTick().filter(row => row.type === 'candy');
    assert.equal(event.id, depositId);
    assert.equal(event.n, shiny ? shinyMultiplier : 1);
    assert.deepEqual(excluded.map(m => [m.level, m.xp]), [[100, 0], [12, 0], [10, 0]]);
    const fed = Object.fromEntries(event.fed.map(row => [row.uid, row.amount]));
    // A shiny contribution can level up a recipient, so its XP bar need not equal the award.
    if (!shiny) {
      for (const m of [seed, partner, deposit]) assert.equal(m.xp, fed[m.uid] ?? 0, m.uid);
    }
    return { family: event.family, fed };
  });
}

test('Day Care shares XP by deposit side, family and level cap in both directions', offline, async () => {
  const ref = await reference();
  const base = dayCare(ref, 3, false);
  const mega = dayCare(ref, 70031, false);
  const shiny = dayCare(ref, 70031, true);
  if (ref.updated) {
    assert.deepEqual(base, { family: 1, fed: { seed: 210, partner: 5608, deposit: 7436 } });
    assert.deepEqual(mega, base);
    const m = ref.shinyMultiplier;
    assert.deepEqual(shiny, { family: 1, fed: { seed: 210*m, partner: 5608*m, deposit: 7436*m } });
  } else {
    assert.deepEqual(base, { family: 1, fed: { seed: 315, deposit: 11154 } });
    assert.deepEqual(mega, { family: 70031, fed: { deposit: 22308 } });
    assert.deepEqual(shiny, { family: 70031, fed: { deposit: 223080 } });
  }
});

async function olderSave() {
  const ref = await reference();
  const { Game, save } = ref;
  // The earlier correction ran, but the overpayment has not been reconciled yet.
  save.fix1512 = 1;
  save.fix1512r = 1;
  delete save.fix1512c;
  save.under = { gems: { 'fire:4': 7 }, gemsSpent: 12 };
  return {
    ...ref,
    reload() {
      Game.save();
      const loaded = Game.load();
      assert.equal(loaded.under.gems['fire:4'], 7);
      return loaded;
    }
  };
}

for (const [name, eligible, stock, recovered, left] of [
  ['no entitlement', false, 18, 15, 3],
  ['one gem due', true, 18, 14, 4],
  ['insufficient stock', false, 4, 4, 0]
]) {
  test(`Primal Kyogre overpayment: ${name}, no second debit`, offline, async () => {
    const { save, updated, reload } = await olderSave();
    save.elite = eligible ? { [primal]: {} } : {};
    save.fix1512g = 15;
    save.under.gems[water] = stock;
    const debit = updated ? recovered : 0;
    const balance = updated ? left : stock;
    const check = (state, expected) => {
      assert.equal(state.under.gems[water] ?? 0, expected);
      assert.equal(state.under.gemsSpent, 12 + debit);
      assert.equal(state.fix1512g, 15 - debit);
      assert.equal(state.fix1512t ?? 0, debit);
      assert.equal(!!state.fix1512c, updated);
    };
    const first = reload();
    check(first, balance);
    // Replenishing the stock exposes a second debit even if the first emptied it.
    first.under.gems[water] = balance + 5;
    check(reload(), balance + 5);
  });
}

for (const nursery of [false, true]) {
  test(`Primal Kyogre in ${nursery ? 'Day Care' : 'storage'}: refund rank III once, keep caught UIDs`, offline, async () => {
    const { Game, save, updated, reload } = await olderSave();
    const kyogre = (uid, rank, shiny = false) => ({ ...Game.makeMon(primal, 100, { shiny }), uid, rank });
    save.elite = { [primal]: { mc: { caught: true, uid: 'normal' }, cx: { caught: true, uid: 'shiny' } } };
    save.under.gems[water] = 2;
    save.mons.push(kyogre('normal', 1));
    save.pension.mons.push({ mon: kyogre('shiny', 2, true), candy: 0 });
    const extra = kyogre('extra', 3, nursery);
    if (nursery) save.pension.mons.push({ mon: extra, candy: 0 });
    else save.mons.push(extra);

    for (let load = 1; load <= 2; load++) {
      const state = reload();
      assert.deepEqual(Array.from(state.mons, m => m.uid), updated || nursery ? ['normal'] : ['normal', 'extra']);
      assert.deepEqual(Array.from(state.pension.mons, p => p.mon.uid), updated || !nursery ? ['shiny'] : ['shiny', 'extra']);
      assert.equal(state.under.gems[water], updated ? 8 : 2);
      assert.equal(state.under.gemsSpent, updated ? 6 : 12);
      assert.equal(state.fix1512g ?? 0, updated ? 6 : 0);
    }
  });
}
