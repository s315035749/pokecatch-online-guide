import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { extractMegaOfficial } from './mega-official.mjs';

// Select an isolated checkout or point its engine at a separate read-only cache.
// Explicit inputs must run the tests even if files are missing (fail, don't skip).
const root = process.env.MEGA_OFFICIAL_ROOT;
const file = path => root ? pathToFileURL(resolve(root, path)) : new URL(`../../${path}`, import.meta.url);
const engine = file('sim/core/engine.mjs');
const cacheDir = process.env.MEGA_TEST_CACHE;
const bundle = cacheDir ? resolve(cacheDir, 'app.js') : file('cache/app.js');
const offline = { skip: !root && !cacheDir && (!existsSync(engine) || !existsSync(bundle)) };

// Snapshots of JSON.stringify(idsByBoss) from independent offline engine runs.
// Numeric object keys canonicalize the bosses, but list positions are significant.
const legacyHash = '8bb9947ccb4609725eff53ed8dd110abcf4128a2bdbe723d5be2e2d344114b55';
const expandedHash = '1004ae079dcc3c6a22f56eb664b39a5d6340db12aaee4b958e53d9f430fc7820';
const revisedHash = '9c43444241a5516643927d8749b1ee605c5f33b56bdd25a626276327d631d41f';
const expected = {
  '293b5bb7e4': ['0.6.245', 7, legacyHash],
  c3fc96bd86: ['0.6.247', 7, legacyHash],
  '289ea66b06': ['0.6.26', 12, expandedHash],
  b1a1792659: ['0.6.26', 12, expandedHash],
  '725f2cd2bb': ['0.6.27', 12, expandedHash],
  '921f27e475': ['0.6.29', 12, expandedHash],
  '34d9d7d808': ['0.6.292', 12, expandedHash],
  '3414d6b575': ['0.6.31', 12, expandedHash],
  '3d4b31f6fd': ['0.6.311', 12, expandedHash],
  '9e78ef7b17': ['0.6.313', 12, expandedHash],
  '85caf67db8': ['0.6.33', 12, revisedHash],
  e2057e16bb: ['0.6.332', 12, revisedHash],
  '2211e63b0a': ['0.6.341', 12, revisedHash],
  '89eb0ac82c': ['0.6.342', 12, revisedHash],
  ab134b0fa7: ['0.6.351', 12, revisedHash],
  facbf5cb7b: ['0.6.401', 12, '31e3785cc8d28924f6384c90535a201f99cb3f112e2313f9a1507553966915d8'],
  '8d943327fc': ['0.6.41', 12, '31e3785cc8d28924f6384c90535a201f99cb3f112e2313f9a1507553966915d8'],
  d26d21e3d6: ['0.6.32', 12, expandedHash]
};

let fixture;
async function load() {
  if (!fixture) {
    const { createEngine } = await import(engine.href);
    const { g, manifest } = await createEngine({ autoUpdate: false, cacheDir });
    fixture = { g, options: { manifest, appSrc: readFileSync(bundle, 'utf8') } };
  }
  return fixture;
}

test('a claimed build cannot authorize a fabricated recommendation table', () => {
  assert.throws(() => extractMegaOfficial({}, { appSrc: 'tips:[]', manifest: { build: '289ea66b06' } }),
    /Unknown reference build/);
  assert.throws(() => extractMegaOfficial({}, { appSrc: '' }), /missing engine manifest/);
});

test('all eight ordered lists match the engine and the build snapshot', offline, async () => {
  const { g, options } = await load();
  const result = extractMegaOfficial(g, options);
  assert.ok(expected[result.build], 'Missing verified Mega tips snapshot for ' + result.build);
  const [version, count, hash] = expected[options.manifest.build];
  assert.equal(result.version, version);
  assert.equal(result.build, options.manifest.build);
  assert.equal(result.perBoss, count);
  const { idsByBoss, pokemonById } = result;
  assert.equal(Object.keys(idsByBoss).length, 8);
  assert.equal(createHash('sha256').update(JSON.stringify(idsByBoss)).digest('hex'), hash);
  for (const boss of g.MegaRaid.BOSSES) {
    const ids = idsByBoss[boss];
    assert.equal(ids.length, count);
    assert.equal(new Set(ids).size, count);
    assert.deepEqual(ids, [...g.MegaRaid.tips(boss)]);
    assert.deepEqual(ids, [...g.LegendZones.get(boss).tips]);
    for (const id of ids) {
      assert.equal(pokemonById[id].id, id);
      assert.equal(pokemonById[id].nameZh, g.Game.DEX[id].name);
      assert.match(pokemonById[id].nameEn, /[A-Za-z]/);
    }
  }
  assert.equal(Object.keys(pokemonById).length, new Set(Object.values(idsByBoss).flat()).size);
  assert.equal(result.labelZh, '推荐宝可梦');
  assert.equal(result.labelEn, 'Suggested Pokémon');
  assert.match(result.descriptionZh, /精英/);
  assert.match(result.descriptionEn, /Elite/);
  if (['facbf5cb7b', '8d943327fc'].includes(result.build)) {
    assert.equal(pokemonById[55501].nameEn, 'Darmanitan (Zen Mode)');
    assert.equal(pokemonById[72001].nameEn, 'Hoopa Unbound');
    assert.equal(pokemonById[67102].nameEn, 'Florges (Orange Flower)');
    assert.equal(pokemonById[49316].nameEn, 'Arceus (Steel)');
  } else assert.equal(pokemonById[282].nameEn, 'Gardevoir');
  assert.deepEqual(pokemonById[72821], { id: 72821, nameZh: '超级沙奈朵', nameEn: 'Mega Gardevoir' });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  idsByBoss[71501].pop();
  assert.equal(g.LegendZones.get(71501).tips.length, count);
});

test('reject stale engine, manifest and modified bundle', offline, async () => {
  const { g, options } = await load();
  assert.throws(() => extractMegaOfficial({ CONFIG: { VERSION: '0.0' } }, options), /engine version mismatch/);
  assert.throws(() => extractMegaOfficial({ CONFIG: g.CONFIG, BUILD: 'stale' }, options), /engine build mismatch/);
  assert.throws(() => extractMegaOfficial(g, { ...options, manifest: { build: 'stale' } }), /build mismatch/);
  assert.throws(() => extractMegaOfficial(g, { ...options, appSrc: options.appSrc + ' ' }), /Unknown reference build/);
});

test('reject duplicate bosses, changed zones and filtered or reordered engine tips', offline, async () => {
  const { g, options } = await load();
  const bosses = [...g.MegaRaid.BOSSES];
  const [first, second] = bosses;
  const view = { BUILD: g.BUILD, CONFIG: g.CONFIG, Game: g.Game, LegendZones: g.LegendZones, MegaRaid: g.MegaRaid,
    FORMS: g.FORMS, I18N: g.I18N, I18N_DATA: g.I18N_DATA };
  const raid = changes => extractMegaOfficial({ ...view, MegaRaid: { ...g.MegaRaid, ...changes } }, options);
  assert.throws(() => raid({ BOSSES: [second, ...bosses.slice(1)] }), /duplicate bosses/);
  assert.throws(() => raid({ BOSSES: [99999, ...bosses.slice(1)] }), /unknown boss/);
  const ids = [...g.MegaRaid.tips(first)];
  for (const altered of [ids.slice(1), [...ids, ids[0]], [...ids].reverse(), [ids[1], ...ids.slice(1)]]) {
    assert.throws(() => raid({ tips: () => altered }), /engine tips mismatch/);
  }
  const changed = { ...g.LegendZones.get(first), tips: [...ids].reverse() };
  assert.throws(() => extractMegaOfficial({ ...view, LegendZones: { get: () => changed },
    MegaRaid: { ...g.MegaRaid, tips: () => changed.tips } }, options), /zone tips mismatch/);
  const dex = Object.create(g.Game.DEX);
  Object.defineProperty(dex, ids[0], { value: undefined });
  assert.throws(() => extractMegaOfficial({ ...view, Game: { DEX: dex } }, options), /invalid Pokémon/);
  assert.throws(() => extractMegaOfficial({ ...view, I18N_DATA: { 'zh-Hans': g.I18N_DATA['zh-Hans'] } }, options),
    /missing en translation/);
});
