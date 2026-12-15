import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readMegaApp } from './mega-rules.mjs';

const engine = new URL('../../sim/core/engine.mjs', import.meta.url);
const offline = { skip: !existsSync(engine) || !existsSync(new URL('../../cache/app.js', import.meta.url)) };
let game;

async function loadGame() {
  if (!game) {
    readMegaApp();
    const { createEngine } = await import(engine.href);
    const { g } = await createEngine({ autoUpdate: false });
    g.Game.load();
    game = g;
  }
  return game;
}

function withProgress({ Game, STORY }, done, run) {
  const save = Game.freshState();
  // Unlocking the chapter after the League also counts as clearing it, even without a badge.
  const league = STORY.chaptersOf('kalos').filter(i => STORY.CHAPTERS[i].league);
  save.adv = { unlocked: done ? STORY.CHAPTERS.length - 1 : league[0], badges: [] };
  save.mega = { g: {}, s: {}, r: {} };
  Game.sandbox(save, () => {
    assert.equal(Game.regionDone('kalos'), done);
    run(save);
  });
}

test('Heracronite rolls only for the correct region, species, route, time and progress', offline, async () => {
  const g = await loadGame();
  const safari = g.CONFIG.SAFARI_DAYS.zone;
  for (const [done, id, region, zone, phase, expected] of [
    [true, 214, 'johto', 'Route 33', 'day', 1],
    [true, 214, 'johto', 'Route 42', 'day', 1],
    [true, 214, 'johto', 'Route 42', 'night', 0],
    [true, 214, 'kalos', safari, 'night', 0],
    [true, 214, 'kalos', safari, 'day', 0],
    [true, 214, 'sinnoh', 'Route 218', 'day', 0],
    [true, 214, 'kanto', 'Route 33', 'day', 0],
    [false, 214, 'johto', 'Route 33', 'day', 0],
    [true, 215, 'johto', 'Route 33', 'day', 0]
  ]) {
    withProgress(g, done, ({ mega }) => {
      // Check eligible rolls, not lucky drops.
      g.Mega.drop(id, zone, region, new Set([phase]));
      assert.equal(mega.n?.heracronite ?? 0, expected, `${done} ${id} ${region} ${zone} ${phase}`);
    });
  }
});

test('Static rewards require the full team and count battles since the previous roll', offline, async t => {
  const g = await loadGame();
  t.mock.method(g.Game, 'fixedRoll', () => .99);
  assert.equal(g.Mega.SPOTS.length, 6);
  for (const { gem, at, when, team } of g.Mega.SPOTS) {
    const [region, zone] = at.split(':');
    withProgress(g, false, ({ mega }) => {
      g.Mega.spot(zone, region, new Set([when]), team);
      assert.equal(mega.q?.[gem], undefined);
    });
    withProgress(g, true, save => {
      g.Mega.spot('other', region, new Set([when]), team);
      g.Mega.spot(zone, 'other', new Set([when]), team);
      const visit = (ids, conditions) => g.Mega.spot(zone, region, new Set(conditions), ids);
      const count = () => save.mega.q?.[gem] ?? 0;
      for (const id of team) visit(team.filter(other => other !== id), [when]);
      if (when) visit(team, []);
      assert.equal(count(), 0, gem);
      assert.equal(save.mega.qb?.[gem], undefined);
      assert.equal(save.mega.qd?.[gem], undefined);
      save.stats.battles = 1;
      visit(team, [when]);
      assert.equal(count(), 1, gem);
      save.stats.battles = 15;
      visit(team, [when]);
      assert.equal(count(), 1, gem);
      save.stats.battles = 16;
      assert.equal(save.mega.qd[gem], 1);
      assert.equal(save.mega.qb[gem], 1);
      visit(team, [when]);
      assert.equal(count(), 2, gem);
      assert.equal(save.mega.qb[gem], 16);
      save.stats.battles += 150;
      visit(team, [when]);
      assert.equal(count(), 3);
      assert.equal(save.mega.qd[gem], 3);
    });
  }
});

function visitSpot(g, spot) {
  const [region, zone] = spot.at.split(':');
  return g.Mega.spot(zone, region, new Set([spot.when]), spot.team);
}

test('Spot pity uses the next eligible check and resets on spawn, not pickup', offline, async t => {
  const g = await loadGame();
  let roll;
  t.mock.method(g.Game, 'fixedRoll', (_, index, lane) => lane ? .9 : roll);
  for (const spot of g.Mega.SPOTS) {
    const key = spot.gem;
    for (const [check, rate] of [[30,.01], [31,.015], [32,.02], [226,.99], [227,.995], [228,1]]) {
      for (const hit of rate === 1 ? [true] : [false, true]) withProgress(g, true, save => {
        const { mega } = save;
        mega.qd = { [key]: check - 1 };
        roll = rate + (hit ? -1e-8 : 1e-8);
        assert.equal(!!visitSpot(g, spot), hit, `${key} check ${check}`);
        assert.equal(mega.qd[key], hit ? 0 : check);
        assert.equal(mega.q[key], 1);
        if (!hit) return;
        assert.equal(mega.wait[key], 0);
        save.stats.battles += 150;
        assert.equal(visitSpot(g, spot), null);
        assert.equal(mega.qd[key], 0);
        assert.equal(g.Mega.take(key).shiny, false);
        assert.equal(mega.q[key], 1);
        assert.equal(mega.qd[key], 0);
        roll = .012;
        assert.equal(visitSpot(g, spot), null);
        assert.equal(mega.qd[key], 1);
      });
    }
  }
});

test('Old spot checks migrate once, accounting for both colors and stones in use', offline, async t => {
  const g = await loadGame();
  const spot = g.Mega.SPOTS[0], key = spot.gem;
  t.mock.method(g.Game, 'fixedRoll', () => .012);
  for (const [old, dry, owned, hit, next] of [
    [30, null, null, true, 0], [30, 0, null, false, 1], [30, 7, 'g', false, 8],
    [30, null, 'g', false, 1], [30, null, 's', false, 1], [0, 227, 's', true, 0],
    [-3, null, null, false, 1], [8.9, null, null, false, 9], [null, null, null, false, 1]
  ]) withProgress(g, true, save => {
    const { mega } = save;
    save.stats.battles = 10000;
    if (old != null) mega.q = { [key]: old };
    if (dry != null) mega.qd = { [key]: dry };
    if (owned) mega[owned][key] = [0, 1];
    const result = visitSpot(g, spot);
    assert.equal(!!result, hit);
    assert.equal(mega.qd[key], next);
    if (hit && owned) assert.equal(result.shiny, owned === 'g');
  });
});

test('A pending pickup retains its color and does not block another stone at the same location', offline, async t => {
  const g = await loadGame();
  t.mock.method(g.Game, 'fixedRoll', () => 0);
  const a = g.Mega.SPOTS.find(s => s.gem === 'medichamite');
  const b = g.Mega.SPOTS.find(s => s.gem === 'banettite');
  assert.equal(a.at, b.at);
  for (const shiny of [false, true]) withProgress(g, true, ({ mega }) => {
    mega.spot = { key: a.gem, shiny };
    assert.equal(visitSpot(g, a), null);
    assert.equal(mega.spot, undefined);
    assert.equal(mega.wait[a.gem], Number(shiny));
    assert.equal(visitSpot(g, b).key, b.gem);
    assert.equal(mega.q[a.gem], undefined);
    assert.equal(g.Mega.take(a.gem).shiny, shiny);
    assert.equal(g.Mega.take(a.gem), null);
    assert.equal(mega.q[a.gem], undefined);
    assert.equal(visitSpot(g, a).shiny, !shiny);
    assert.equal(g.Mega.take(a.gem).shiny, !shiny);
    g.Game.S.stats.battles += 15;
    assert.equal(visitSpot(g, a), null);
    assert.equal(mega.q[a.gem], 1);
  });
});

test('Old extra available stones fill only a missing shiny slot; refunds keep the original color', offline, async () => {
  const g = await loadGame();
  const { Mega } = g;
  assert.equal(Mega.GEMS.length, 42);
  for (const { key, mega: id } of Mega.GEMS) {
    for (const count of [0, 1, 2, 4]) for (const used of [0, 1]) for (const shiny of [false, true]) {
      withProgress(g, true, ({ mega }) => {
        mega.g[key] = [count, used];
        if (shiny) mega.s[key] = [0, 1];
        Mega.oneEach();
        assert.equal(Mega.ready(key, false), Math.min(1 - used, count), key);
        assert.equal(Mega.used(key, false), used, key);
        assert.equal(Mega.found(key, true), shiny || count + used > 1, key);
        const after = JSON.stringify(mega);
        Mega.oneEach();
        assert.equal(JSON.stringify(mega), after, key);
        if (used) {
          assert.equal(Mega.refund({ id, shiny: false }), key);
          assert.equal(Mega.ready(key, false), 1);
          assert.equal(Mega.refund({ id, shiny: false }), null);
        }
        if (shiny) {
          assert.equal(Mega.refund({ id, shiny: true }), key);
          assert.equal(Mega.used(key, true), 0);
          assert.equal(Mega.ready(key, true), 1);
        }
      });
    }
  }
});

test('Elite I: defeat, failed throw, then a successful retry for each legendary boss', offline, async () => {
  readMegaApp();
  const { createEngine, prepareZoneTrial } = await import(engine.href);
  const { g, setSeed } = await createEngine({ autoUpdate: false });
  const { Game, Adventure, LegendZones } = g;
  Game.load();
  assert.equal(g.MegaRaid.BOSSES.length, 8);
  for (const id of g.MegaRaid.BOSSES) {
    const save = Game.freshState();
    Game.sandbox(save, () => {
      const zone = LegendZones.get(id);
      const ally = Game.makeMon(zone.base, 100, { shiny: false });
      Game.receive(ally, { home: 'kalos' });
      Adventure.ensure();
      save.zoneTeams = {};
      save.eventTeams = {};
      save.adv.unlocked = g.STORY.CHAPTERS.length - 1;
      g.MegaRaid.force(id);
      prepareZoneTrial(g, zone, id, { elite: 1 });
      assert.equal(LegendZones.eliteReward(1, id), 'capture');
      // Keep the real settlement code; supply only the KO and the shake RNG seed.
      function settle(win, seed) {
        assert.ok(Adventure.step().some(e => e.type === 'battleStart'));
        const battle = save.adv.battle;
        if (win) battle.enemies[0].hp = 0;
        else ally.hp = 0;
        setSeed(seed);
        return Adventure.step();
      }
      const before = save.stats.caught;
      const loss = settle(false, 1);
      assert.ok(loss.some(e => e.type === 'defeat'));
      assert.equal(save.stats.throws, 0);
      assert.equal(LegendZones.eliteNext(id), 1);
      assert.ok(Adventure.startZone(id, 1));
      const miss = settle(true, 1);
      assert.ok(miss.some(e => e.type === 'victory'));
      assert.ok(miss.some(e => e.type === 'capture' && !e.success && e.prob === .01));
      assert.ok(!miss.some(e => e.type === 'eliteWin'));
      assert.equal(save.stats.wins, 1);
      assert.equal(save.stats.throws, 1);
      assert.equal(save.stats.caught, before);
      assert.equal(save.mons.length, 1);
      assert.equal(LegendZones.eliteBest(id), 0);
      assert.equal(LegendZones.eliteNext(id), 1);
      assert.equal(LegendZones.eliteCan(id, 2), false);
      assert.ok(Adventure.startZone(id, 1));
      const hit = settle(true, 29).find(e => e.type === 'eliteWin');
      assert.equal(hit.tier, 1);
      assert.equal(hit.gem, undefined);
      assert.equal(Game.getMon(hit.mon).id, id);
      assert.equal(Game.getMon(hit.mon).shiny, false);
      assert.equal(save.stats.caught, before + 1);
      assert.equal(save.stats.throws, 2);
      assert.equal(save.stats.wins, 2);
      assert.equal(LegendZones.eliteNext(id), 2);
    });
  }
});

test('Chapter drops reset just the matching counter and leave other bosses alone', offline, async t => {
  const g = await loadGame();
  let roll = .04;
  t.mock.method(g.Game, 'fixedRoll', () => roll);
  const [a, b] = g.MegaChapters.RAIDS.filter(r => r.when);
  withProgress(g, true, ({ mega }) => {
    mega.dry = { [a.key]: { n: 30, s: 5 }, [b.key]: { n: 8, s: 2 } };
    assert.equal(g.MegaChapters.won(a.key, false), null);
    assert.deepEqual(mega.dry[a.key], { n: 31, s: 5 });
    roll = .039;
    assert.equal(g.MegaChapters.won(a.key, true).shiny, true);
    assert.deepEqual(mega.dry[a.key], { n: 31, s: 0 });
    assert.equal(g.MegaChapters.won(a.key, false).shiny, false);
    assert.deepEqual(mega.dry[a.key], { n: 0, s: 0 });
    assert.deepEqual(mega.dry[b.key], { n: 8, s: 2 });
  });
});

test('Weather raid wins only change the missing color; using a stone still counts as ownership', offline, async () => {
  const g = await loadGame();
  const raids = g.MegaChapters.RAIDS.filter(r => r.when);
  assert.equal(raids.length, 9);
  for (const { key } of raids) {
    for (const normal of [false, true]) for (const shiny of [false, true]) for (const used of [false, true]) {
      withProgress(g, true, ({ mega }) => {
        if (normal) mega.g[key] = used ? [0, 1] : [1, 0];
        if (shiny) mega.s[key] = used ? [0, 1] : [1, 0];
        mega.dry = { [key]: { n: 31, s: 6 } };
        mega.r[key] = 50;
        if (normal) assert.equal(g.MegaChapters.foe(key).shiny, true, key);
        for (const color of [false, true]) {
          const [same, other] = color ? ['s', 'n'] : ['n', 's'];
          const before = { ...mega.dry[key] };
          const prize = g.MegaChapters.won(key, color);
          assert.equal(mega.dry[key][other], before[other], key);
          if (color ? shiny : normal) {
            assert.equal(prize, null, key);
            assert.equal(mega.dry[key][same], before[same], key);
          } else {
            assert.equal(mega.dry[key][same], prize ? 0 : before[same] + 1, key);
          }
        }
      });
    }
  }
});
