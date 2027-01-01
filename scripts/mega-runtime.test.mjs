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

test('Johto indoor Houndour uses actual night and a horde stops at the first stone', offline, async t => {
  const g = await loadGame();
  if (!['e2057e16bb', '2211e63b0a', '89eb0ac82c', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(g.BUILD)) {
    return t.skip('Requires Johto indoor and horde rules from 0.6.332, 0.6.341, 0.6.342 or 0.6.351');
  }
  const { Game, DAYTIME, Adventure, Mega, STORY } = g;
  const key = 'houndoominite';
  let first;
  t.mock.method(Game, 'fixedRoll', (_, index, lane) => lane === 0 && index === first ? 0 : .99);
  try {
    const routes = STORY.CHAPTERS[22].steps.filter(s => ['Sous-sol', 'Tour Radio'].includes(s.name));
    assert.deepEqual(Array.from(routes, s => s.name), ['Sous-sol', 'Tour Radio']);
    for (const route of routes) {
      const node = { ...route, ch: 22 };
      assert.ok(DAYTIME.indoorNode(node));
      for (const phase of ['morning', 'day', 'night']) {
        DAYTIME.force(phase);
        assert.equal(DAYTIME.phase().key, phase);
        withProgress(g, true, state => {
          const conditions = Adventure.condsNow(node);
          assert.equal(conditions.size, 0);
          Mega.drop(228, node.name, 'johto', conditions);
          assert.equal(state.mega.n?.[key] ?? 0, phase === 'night' ? 1 : 0);
        });
      }
    }
    DAYTIME.force('night');
    for (first of [0, 2, 4, 5]) withProgress(g, true, state => {
      const drop = Mega.drop(228, 'Sous-sol', 'johto', new Set(), 5);
      assert.equal(!!drop, first < 5);
      if (drop) assert.equal(drop.key, key);
      assert.equal(state.mega.n[key], Math.min(first + 1, 5));
      assert.equal(state.mega.nd[key], drop ? 0 : 5);
    });
  } finally {
    DAYTIME.force(null);
  }
});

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
    for (const [check, rate] of typeof g.Mega.spotChance === 'function' ?
      [[30,.01], [34,.01], [35,.015], [36,.02], [230,.99], [231,.995], [232,1]] :
      [[30,.01], [31,.015], [32,.02], [226,.99], [227,.995], [228,1]]) {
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
  const threshold = typeof g.Mega.spotChance === 'function' ? 34 : 30;
  for (const [old, dry, owned, hit, next] of [
    [threshold - 1, null, null, false, threshold],
    [threshold, null, null, true, 0], [threshold, 0, null, false, 1], [threshold, 7, 'g', false, 8],
    [threshold, null, 'g', false, 1], [threshold, null, 's', false, 1], [0, threshold + 197, 's', true, 0],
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

function withRaid(g, id, run) {
  const { Game, Adventure, LegendZones, MegaRaid } = g;
  const save = Game.freshState();
  Game.sandbox(save, () => {
    const zone = LegendZones.get(id);
    const ally = Game.makeMon(zone.base, 100, { shiny: false });
    Game.receive(ally, { home: 'kalos' });
    Adventure.ensure();
    save.zoneTeams = {};
    save.eventTeams = {};
    save.adv.unlocked = g.STORY.CHAPTERS.length - 1;
    MegaRaid.force(id);
    run(save, zone, ally);
  });
}

function raidStats({ elite, power, hpPower, enemies: [boss] }) {
  const { id, level, rank, hp, hpMult, rageMax } = boss;
  return { elite, power, hpPower, id, level, rank, hp, hpMult, rageMax };
}

function checkEliteRewards({ Adventure, LegendZones, MegaRaid }, id, save, settle) {
  assert.equal(Adventure.startZone(id, 7), false);
  assert.equal(Adventure.startZone(id, 2), false);
  const gems = {};
  for (let tier = 1; tier <= 5; tier++) {
    const reward = tier === 3 ? 'frame' : 'gem';
    assert.equal(MegaRaid.nextStep(id), tier);
    assert.equal(LegendZones.eliteReward(tier, id), reward);
    assert.ok(Adventure.startZone(id, tier));
    assert.ok(!save.adv.zone.mcap);
    assert.equal(save.adv.zone.elite, tier);
    const events = settle(true, 1);
    assert.ok(!events.some(e => e.type === 'capture'));
    const win = events.find(e => e.type === 'eliteWin');
    assert.equal(win.tier, tier);
    assert.equal(win.first, true);
    assert.equal(LegendZones.eliteBest(id), tier);
    assert.equal(save.elite[id].got[tier], reward);
    if (tier === 3) {
      assert.equal(win.frame, 3);
      assert.equal(win.gem, undefined);
    } else {
      assert.ok(win.gem);
      assert.equal(win.frame, undefined);
      gems[win.gem] = (gems[win.gem] ?? 0) + 1;
    }
    assert.deepEqual({ ...save.under.gems }, gems);
    assert.equal(save.stats.throws, 2);
  }
}

test('Legendary raids: defeat, failed throw, successful retry and Elite progression', offline, async t => {
  readMegaApp();
  const { createEngine, prepareZoneTrial } = await import(engine.href);
  const { g, setSeed } = await createEngine({ autoUpdate: false });
  const { Game, Adventure, LegendZones, MegaRaid } = g;
  const separate = typeof MegaRaid.capDone === 'function';
  assert.equal(g.CONFIG.ELITE.CHROMA.CATCH, .01);
  assert.equal(g.CONFIG.MEGA_RAID.REWARDS[1], separate ? 'gem' : 'capture');
  Game.load();
  assert.equal(g.MegaRaid.BOSSES.length, 8);
  assert.equal(new Set(MegaRaid.BOSSES).size, 8);
  // The new client uses an account throw counter, independent of combat RNG.
  // Keep the actual settlement and supply one miss followed by four shakes.
  if (g.CONFIG.MEGA_RAID.PITY) {
    const original = Game.fixedRoll;
    t.mock.method(Game, 'fixedRoll', (key, index, lane) =>
      key === 'bosscatch' ? (index === 2 ? 0 : .99) : original(key, index, lane));
  }
  for (const id of g.MegaRaid.BOSSES) {
    await t.test(`Boss ${id}`, () => withRaid(g, id, (save, zone, ally) => {
      function startCapture() {
        if (separate) {
          assert.equal(MegaRaid.capDone(id), false);
          assert.equal(MegaRaid.nextStep(id), 7);
          assert.equal(LegendZones.eliteBest(id), 0);
          // eliteCan alone does not check the capture gate.
          assert.equal(Adventure.startZone(id, 1), false);
          assert.ok(Adventure.startZone(id, 7));
          assert.equal(save.adv.zone.mcap, true);
          assert.equal(save.adv.zone.elite, 1);
        } else {
          assert.ok(Adventure.startZone(id, 1));
        }
      }
      if (separate) startCapture();
      else {
        prepareZoneTrial(g, zone, id, { elite: 1 });
        assert.equal(LegendZones.eliteReward(1, id), 'capture');
      }
      // Keep the real settlement code; supply only the KO and the shake RNG seed.
      let captureStats;
      function settle(win, seed) {
        assert.ok(Adventure.step().some(e => e.type === 'battleStart'));
        const battle = save.adv.battle;
        if (separate) {
          assert.equal(battle.elite, save.adv.zone.elite);
          assert.equal(battle.enemies[0].id, id);
          assert.equal(battle.enemies[0].elite, battle.elite);
          if (battle.elite === 1) {
            const stats = raidStats(battle);
            assert.ok(Object.values(stats).every(Number.isFinite));
            if (save.adv.zone.mcap) captureStats ??= stats;
            assert.deepEqual(stats, captureStats, 'stage 7 and Elite I must use identical battle parameters');
          }
        }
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
      startCapture();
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
      if (separate) assert.equal(save.elite[id].mc.tries, 1);
      startCapture();
      const events = settle(true, 29);
      if (separate) {
        assert.ok(events.some(e => e.type === 'capture' && e.success && e.prob === .01 && e.enemy.id === id));
        assert.ok(!events.some(e => e.type === 'eliteWin'));
        const { mc, got } = save.elite[id];
        assert.equal(mc.tries, 2);
        assert.ok(mc.caught);
        assert.equal(got, undefined);
        assert.equal(Game.getMon(mc.uid).id, id);
        assert.equal(Game.getMon(mc.uid).shiny, false);
        assert.equal(MegaRaid.capDone(id), true);
        assert.equal(LegendZones.eliteBest(id), 0);
      } else {
        const hit = events.find(e => e.type === 'eliteWin');
        assert.equal(hit.tier, 1);
        assert.equal(hit.gem, undefined);
        assert.equal(Game.getMon(hit.mon).id, id);
        assert.equal(Game.getMon(hit.mon).shiny, false);
        assert.equal(LegendZones.eliteNext(id), 2);
      }
      assert.equal(save.stats.caught, before + 1);
      assert.equal(save.stats.throws, 2);
      assert.equal(save.stats.wins, 2);
      if (separate) checkEliteRewards(g, id, save, settle);
    }));

    if (separate) await t.test(`Boss ${id}: 0.6.245 Elite I capture unlocks II`, () => withRaid(g, id, save => {
      // The old save records the reward, not a separate mc entry.
      save.elite = { [id]: { t: 1, got: { 1: 'capture' } } };
      assert.equal(MegaRaid.capDone(id), true);
      assert.equal(MegaRaid.nextStep(id), 2);
      assert.equal(Adventure.startZone(id, 7), false);
      assert.equal(Adventure.startZone(id, 1), false);
      assert.ok(Adventure.startZone(id, 2));
      assert.ok(Adventure.step().some(e => e.type === 'battleStart'));
      assert.equal(save.adv.battle.elite, 2);
      assert.equal(save.stats.throws, 0);
    }));
  }
});

test('Chapter drops reset just the matching counter and leave other bosses alone', offline, async t => {
  const g = await loadGame();
  const shinyDry = typeof g.Mega.spotChance === 'function' ? 9 : 5;
  let roll = .04;
  t.mock.method(g.Game, 'fixedRoll', () => roll);
  const [a, b] = g.MegaChapters.RAIDS.filter(r => r.when);
  withProgress(g, true, ({ mega }) => {
    mega.dry = { [a.key]: { n: 30, s: shinyDry }, [b.key]: { n: 8, s: 2 } };
    assert.equal(g.MegaChapters.won(a.key, false), null);
    assert.deepEqual(mega.dry[a.key], { n: 31, s: shinyDry });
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

test('Wild X/Y share a tag; a successful roll picks an incomplete stone and fills its missing color', offline, async t => {
  const g = await loadGame();
  const current = typeof g.Mega.spotChance === 'function';
  const tag = 'charizardite', x = `${tag}-x`, y = `${tag}-y`;
  const defeat = (id = 4, phase = 'night') => g.Mega.drop(id, 'Route 3', 'kanto', new Set([phase]));
  let roll = .012;
  t.mock.method(g.Game, 'fixedRoll', (key, index, lane) => lane === 0 ? roll : .9);
  withProgress(g, true, ({ mega }) => {
    mega.n = { [tag]: 98 };
    assert.equal(defeat(4, 'day'), null);
    assert.equal(mega.n[tag], 98);
    assert.equal(defeat(5), null);
    assert.equal(mega.n[tag], 99);
    assert.equal(mega.nd?.[tag], current ? 99 : undefined);
    if (!current) roll = 0;
    assert.equal(defeat(6).key, y);
    assert.equal(mega.nd?.[tag], current ? 0 : undefined);
    roll = .012;
    assert.equal(defeat(), null);
    assert.equal(mega.nd?.[tag], current ? 1 : undefined);
    roll = 0;
    assert.equal(defeat().shiny, true);
    assert.equal(defeat().key, x);
    assert.equal(defeat().shiny, true);
    assert.equal(defeat(), null);
    assert.deepEqual({ ...mega.n }, { [tag]: 104 });
    assert.equal(mega.nd?.[tag], current ? 0 : undefined);
  });
  if (!current) return;
  for (const [old, dry, owned, expected] of [[99,0,null,1],[99,null,'g',1],[99,null,'s',1],
    [99,7,'g',8],[-3,null,null,1],[8.9,null,null,9],[400,null,null,0]]) {
    withProgress(g, true, ({ mega }) => {
      mega.n = { [tag]: old };
      if (dry != null) mega.nd = { [tag]: dry };
      if (owned) mega[owned][x] = [0,1];
      roll = .999999;
      assert.equal(!!defeat(), expected === 0);
      assert.equal(mega.nd[tag], expected);
    });
  }
});

test('Supreme geodes share one counter across three stones and ignore lower tiers', offline, async t => {
  const g = await loadGame();
  const current = typeof g.Mega.spotChance === 'function';
  const [a,b,c] = g.CONFIG.UNDERGROUND.MEGA_STONES.KEYS;
  const open = (tier = 4) => g.Underground.openGeode(tier, true).stone;
  let rate = .11;
  t.mock.method(g.Game, 'fixedRoll', (key, index, lane) => lane === 20 ? rate : .99);
  withProgress(g, true, save => {
    const u = save.under = { geodes: [0,0,0,1,12], opened: [0,0,0,0,8] };
    assert.equal(open(3), null);
    assert.equal(u.stoneDry, undefined);
    assert.equal(open(), null);
    assert.equal(u.stoneDry, current ? 9 : undefined);
    if (!current) rate = 0;
    assert.equal(open().key, c);
    assert.equal(u.stoneDry, current ? 0 : undefined);
    rate = .11;
    assert.equal(open(), null);
    assert.equal(u.stoneDry, current ? 1 : undefined);
    rate = 0;
    for (const [key, shiny] of [[c,true],[b,false],[b,true],[a,false],[a,true]]) {
      const result = open();
      assert.equal(result.key, key);
      assert.equal(result.shiny, shiny);
    }
    assert.equal(open(), null);
    assert.equal(u.stoneDry, current ? 0 : undefined);
  });
  if (!current) return;
  withProgress(g, false, save => {
    const u = save.under = { geodes: [0,0,0,0,1], stoneDry: 43 };
    assert.equal(open(), null);
    assert.equal(u.stoneDry, 0);
  });
  for (const [opened, dry, owned, expected] of [[99,0,null,1],[99,null,'g',1],[99,null,'s',1],
    [99,7,'s',8],[9,NaN,null,10],[44,null,null,0],[0,43,null,44]]) {
    withProgress(g, true, save => {
      const u = save.under = { geodes: [0,0,0,0,1], opened: [0,0,0,0,opened] };
      if (dry != null) u.stoneDry = dry;
      if (owned) save.mega[owned][a] = [0,1];
      rate = .999999;
      assert.equal(!!open(), expected === 0);
      assert.equal(u.stoneDry, expected);
      assert.equal(u.opened[4], opened + 1);
    });
  }
  for (let n = 1; n <= 45; n++) {
    const p = Math.min(1, .1 + Math.max(0, n - 9) * .025);
    for (const hit of p === 1 ? [true] : [false,true]) withProgress(g, true, save => {
      const u = save.under = { geodes: [0,0,0,0,1], stoneDry: n - 1 };
      rate = p + (hit ? -1e-8 : 1e-8);
      assert.equal(!!open(), hit, `geode ${n}`);
      assert.equal(u.stoneDry, hit ? 0 : n);
    });
  }
});

test('Lucarionite challenge is shiny-only and awards the missing stone at the fixed rate', offline, async t => {
  const g = await loadGame();
  t.mock.method(g.Game, 'fixedRoll', () => .999999);
  withProgress(g, true, ({ mega }) => {
    const k = 'lucarionite';
    mega.g[k] = [0,1];
    assert.equal(g.MegaChapters.foe(k).shiny, true);
    assert.equal(g.MegaChapters.gemChance(k, true), 1);
    assert.equal(g.MegaChapters.won(k, true).shiny, true);
    assert.equal(g.MegaChapters.won(k, true), null);
    assert.equal(g.Mega.found(k, false), true);
  });
});
