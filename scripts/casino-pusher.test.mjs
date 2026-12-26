import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { createEngine } from '../../sim/core/engine.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';
import { extractCoinPusher } from './casino-pusher.mjs';

const src = readFileSync(new URL('../../cache/app.js', import.meta.url), 'utf8');
const reference = verifyReferenceBuild(src);
const { g, manifest } = await createEngine({ autoUpdate: false });
assert.equal(manifest.build, reference.build);
const p = extractCoinPusher(src, g);
const engine = g.CoinPusher;
const current = referenceFeatures(reference).pusherSkyEvery === 50;

test('verified layout, Kalos League gate and separate display and payout events', () => {
  assert.deepEqual(extractCoinPusher(src), p);
  assert.deepEqual([p.cost, p.skyEvery, p.slot, p.eligibleThreshold, p.cooldownMs], [10, current ? 50 : 100, 2, 3300, 1400]);
  assert.deepEqual(p.binWidths, current ? [24, 80, 64, 80, 24] : [30, 66, 80, 66, 30]);
  assert.deepEqual([p.resetOn, p.awardOn], ['display', 'prizeSlot']);
  assert.deepEqual(p.colorPolicy, { shinyFirst: .1, fillMissing: true, stopWhenComplete: true });
  const gate = src.match(/,([\w$]+)=\(\)=>!![\w$]+\.regionDone\("kalos"\);[\w$]+\.CasinoPushOn=/);
  assert.ok(gate && src.includes(`==="push"&&!${gate[1]}()`));
});

test('rejects forged rules, mismatched builds and incorrect in-memory layouts', () => {
  for (const changed of [src.replace('SKY:{every:', 'SKY:{every:1'), src.replace('=3300,', '=3301,'),
    src.replace('.mc=(', '.changed=('), src.replace('BINS:[{k:"lost",w:', 'BINS:[{k:"lost",w:1')]) {
    assert.throws(() => extractCoinPusher(changed), /Unknown reference build: SHA-256/);
  }
  assert.throws(() => extractCoinPusher(src, { CONFIG: g.CONFIG, BUILD: 'unknown' }), /build mismatch/);
  const fake = { CONFIG: g.CONFIG, BUILD: g.BUILD, CoinPusher: { DEF: { ...engine.DEF, BINS: [] } } };
  assert.throws(() => extractCoinPusher(src, fake), /layout mismatch/);
});

// 在已核验的主包中截取原始计数分支。仅替代界面和存储依赖，普通天降由引擎 path 判定。
const local = src.slice(src.indexOf('="alakazite"', src.indexOf('.CasinoPushOn=')));
const owned = local.match(/([\w$]+)=\(\)=>!!([\w$]+)\.Mega\?\.found\(([\w$]+),!1\)&&\2\.Mega\.found\(\3,!0\)/);
const busy = local.match(/([\w$]+)=\(\)=>([\w$]+)\.coins\.concat\(\2\.air\)\.some\([^)]+\)\|\|([\w$]+)\.some\([^)]+\)\|\|([\w$]+)\.some\([^)]+\)/);
const drop = local.match(/if\(([\w$]+)\.sky\)\{[^{}]+\}(else if\(![\w$]+\(\)&&![\w$]+\(\)&&!([\w$]+)\)\{const [\w$]+=([\w$]+)\(\)\.push\|\|=\{\};[^;]+?\.mc>=([\w$]+)&&\([\w$]+\.mc=0,([\w$]+)\(\),[^;]+?slot:([\w$]+)\.DEF\.SKY\.megaSlot,x:([\w$]+)\.W[^;]+?\)\})return/);
assert.ok(owned && busy && drop);
const counter = new Script(`
  const ${owned[3]} = 'alakazite', ${owned[0]}, ${busy[0]};
  const ${busy[2]} = board, ${busy[3]} = falling, ${busy[4]} = queued;
  const ${drop[3]} = cooldown, ${drop[4]} = () => save, ${drop[5]} = threshold, ${drop[6]} = () => {};
  const ${drop[7]} = engine, ${drop[8]} = engine.DEF;
  function play() {
    const ${drop[1]} = engine.path(board, engine.DEF.W / 2);
    if (${drop[1]}.sky) { regular++; } ${drop[2]}
    return ${drop[1]}.sky;
  }
  let regular = 0, sky, n = 0;
  do { sky = play(); n++; } while (n < limit && sky?.kind !== 'mega');
  ({ n, regular, count: save.push?.mc, kind: sky?.kind, slot: sky?.slot });
`);

function run({ count, gauge = 0, limit = 1, both = false, cooldown = 0, where } = {}) {
  const board = engine.unpack({ gg: gauge });
  const save = count == null ? {} : { push: { mc: count } };
  const stone = { item: 'mega' };
  if (where === 'coins' || where === 'air') board[where].push(stone);
  const falling = where === 'falling' ? [{ s: stone }] : [];
  const queued = where === 'queued' ? [{ p: { sky: { kind: 'mega' } } }] : [];
  return structuredClone(counter.runInNewContext({ engine, board, save, limit, cooldown, falling, queued,
    threshold: p.eligibleThreshold, [owned[2]]: { Mega: { found: (_, shiny) => !shiny || both } } }, { timeout: 1000 }));
}

test('ordinary sky drops take priority, including an old sky gauge above the new cap', () => {
  assert.equal(run().count, 1);
  assert.equal(run({ count: 3298 }).count, 3299);
  for (const gauge of [p.skyEvery - 1, 99]) {
    const paused = run({ count: 3299, gauge });
    assert.equal(paused.regular, 1);
    assert.equal(paused.count, 3299);
    assert.deepEqual(run({ count: 3299, gauge, limit: 2 }), { n: 2, regular: 1, count: 0, kind: 'mega', slot: 2 });
  }
  assert.deepEqual(run({ limit: 3400 }), { n: current ? 3367 : 3333, regular: current ? 67 : 33, count: 0, kind: 'mega', slot: 2 });
});

test('stones in flight, queued, on the tray, a miss cooldown and owning both colors pause mc', () => {
  for (const state of [{ both: true }, { cooldown: 1 }, ...['coins', 'air', 'falling', 'queued'].map(where => ({ where }))]) {
    const result = run({ count: 3299, ...state });
    assert.equal(result.count, 3299);
    assert.notEqual(result.kind, 'mega');
  }
  assert.deepEqual(run({ count: 3299 }), { n: 1, regular: 0, count: 0, kind: 'mega', slot: 2 });
  assert.equal(run({ count: 3300 }).count, 0);
});

test('only bottom bins 2 and 4 pay; sides and lost bins return a teleport event', () => {
  const def = engine.DEF;
  let edge = 0;
  for (const [i, width] of p.binWidths.entries()) {
    assert.equal(engine.binAt(def, edge), i);
    edge += width;
    assert.equal(engine.binAt(def, edge - .01), i);
  }
  assert.equal(edge, def.W);
  for (const x of [-5, 12, 26, 62, 100, 136, 170, 219, 244, 260, 278]) {
    const board = engine.create({ FILL: 0 }, 1);
    board.coins.push({ x, y: def.D + 15, r: def.IR, k: 'it', item: 'mega', g: 'alakazite', z: 0 });
    engine.step(board);
    assert.equal(board.out.length, 1);
    const [event] = board.out;
    assert.equal(event.item, 'mega');
    const pays = (current ? [26, 62, 100, 170, 219, 244] : [62, 219]).includes(x);
    if (pays) assert.deepEqual([event.kind, event.bin, event.jetons], ['coin', x < 136 ? 1 : 3, 0]);
    else assert.equal(event.tp, true);
  }
});

test('color is chosen at payout, with a strict 10% boundary and a guaranteed missing color', () => {
  const grant = local.match(/\.item==="mega"\)\{(const [^;]+Math\.random\(\)<\.1\);[\w$]+\?\.give\([^;]+\);)/);
  assert.ok(grant);
  const script = new Script(`const ${owned[3]} = 'alakazite'; ${grant[1]}`);
  for (const [normal, shiny, roll, expected] of [[false, false, .099, true], [false, false, .1, false],
    [true, false, .99, true], [false, true, 0, false]]) {
    const grants = [];
    const Mega = { found: (_, rare) => rare ? shiny : normal, give: (...args) => grants.push(args) };
    script.runInNewContext({ [owned[2]]: { Mega }, Math: { random: () => roll } }, { timeout: 1000 });
    assert.deepEqual(grants, [['alakazite', expected]]);
  }
});
