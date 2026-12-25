import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';

const v26a = {
  version: '0.6.26', build: '289ea66b06',
  sha256: 'c2ff35abc47c852f00fb3233e79e9e4648ee45a4e54d2f880c50e55350f5a1b8'
};
const v26b = {
  version: '0.6.26', build: 'b1a1792659',
  sha256: 'a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca'
};
const v27 = {
  version: '0.6.27', build: '725f2cd2bb',
  sha256: '2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8'
};
const v292 = { version: '0.6.292', build: '34d9d7d808', sha256: '34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919' };
const v31 = { version: '0.6.31', build: '3414d6b575', sha256: 'b82d7dc96753ce27c48ac7cf2aa835ca52eeb3adaf22f505b231b7c0f81ebb4a' };
const v311 = { version: '0.6.311', build: '3d4b31f6fd', sha256: '6a18c941ea91839108b61f8265e666a5a07daf7dd65d783c345e4c0da5f42d57' };
const v313 = { version: '0.6.313', build: '9e78ef7b17', sha256: 'ed54d3cde596c9e0a5de48061fb86935bd22705a10fcb1f356622d1901241d35' };
const v313b = { ...v313, sha256: 'a96e0042545ac8c59bfdeeff892e53608acd6b16f5d583c1a91e30823ef021b5' };
const v32 = { version: '0.6.32', build: 'd26d21e3d6', sha256: 'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5' };

test('both 0.6.313 bundles retain their identity under the same Build', () => {
  assert.notEqual(v313.sha256, v313b.sha256);
  assert.deepEqual(referenceFeatures(v313b), referenceFeatures(v313));
  assert.throws(() => referenceFeatures({ ...v313b, sha256: v313b.sha256.slice(0, 10) }), /Unknown reference/);
});
const target = {
  version: '0.6.29', build: '921f27e475',
  sha256: '3e8639af06550ec5b03af6c80d4e9af0a927f6b4a508e0dd8b318085b6e6d713'
};

test('both 0.6.26 builds share features but their manifests are not interchangeable', () => {
  assert.deepEqual(referenceFeatures(v26b), referenceFeatures(v26a));
  assert.deepEqual(referenceFeatures(v26b), {
    separateNormalCapture: true, pusherSkyEvery: 50,
    shinySystemOffers: true, shinyPlayerOffers: false, tradeMarket: false
  });
});

test('player listings use SHINY_ASK in 0.6.27 and market ticks in 0.6.29', () => {
  assert.deepEqual(referenceFeatures(v27), { ...referenceFeatures(v26b), shinyPlayerOffers: true });
  assert.deepEqual(referenceFeatures(v292), referenceFeatures(target));
  assert.deepEqual(referenceFeatures(v31), referenceFeatures(target));
  assert.deepEqual(referenceFeatures(v313), referenceFeatures(v311));
  assert.deepEqual(referenceFeatures(v32), referenceFeatures(v313));
  assert.throws(() => referenceFeatures({ ...v32, build: v313.build }), /Unknown reference build/);
  assert.throws(() => referenceFeatures({ ...v313, build: v311.build }), /Unknown reference build/);
  assert.deepEqual(referenceFeatures(target), { ...referenceFeatures(v27), tradeMarket: true });
});

test('features require a known version, build and full digest together', () => {
  for (const invalid of [
    { version: v26a.version, build: v26a.build },
    { ...v26a, build: v26b.build }, { ...v26b, version: target.version },
    { ...target, build: v27.build }, { ...v27, sha256: target.sha256 },
    { ...target, sha256: target.sha256.slice(0, 10) }, { ...target, build: 'unknown' }
  ]) assert.throws(() => referenceFeatures(invalid), /Unknown reference build/);
});

test('claimed build and digest cannot authenticate a fabricated bundle', () => {
  assert.throws(() => verifyReferenceBuild(target.sha256, target), /Unknown reference build/);
});

const app = new URL('../../cache/app.js', import.meta.url);
test('offline bundle must match the engine, manifest and full digest', { skip: !existsSync(app) }, async () => {
  const { createEngine } = await import('../../sim/core/engine.mjs');
  const { g, manifest } = await createEngine({ autoUpdate: false });
  const bytes = readFileSync(app);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const expected = { version: g.CONFIG.VERSION, build: manifest.build, sha256 };
  assert.equal(g.BUILD, manifest.build);
  const candidates = [v26a, v26b, v27, target, v292, v31, v311, v313, v313b, v32].filter(entry => entry.build === manifest.build);
  const known = candidates.find(entry => entry.sha256 === sha256);
  if (candidates.length) assert.deepEqual(expected, known);
  const verified = verifyReferenceBuild(bytes, { ...manifest, version: g.CONFIG.VERSION });
  assert.deepEqual(verified, expected);
  assert.deepEqual(verifyReferenceBuild(bytes), expected);
  assert.deepEqual(verifyReferenceBuild(bytes.toString('utf8'), expected), expected);
  const trade = g.CONFIG.WORLD_TRADE;
  const tradeMarket = Array.isArray(trade.SHINY_MOOD) && Array.isArray(trade.SHINY_TICK_FIRST);
  const legacyAsk = Array.isArray(trade.SHINY_ASK);
  if (tradeMarket) {
    assert.equal(trade.SHINY_ASK, undefined);
    assert.ok(Number.isFinite(trade.SHINY_ACCEPT));
    assert.ok(Array.isArray(trade.SHINY_TICK) && Array.isArray(trade.SHINY_TICK_P));
  }
  assert.deepEqual(referenceFeatures(verified), {
    separateNormalCapture: g.CONFIG.MEGA_RAID.REWARDS[1] === 'gem',
    pusherSkyEvery: g.CoinPusher.DEF.SKY.every,
    shinySystemOffers: Array.isArray(trade.SHINY_ACCEPT) || Number.isFinite(trade.SHINY_ACCEPT),
    shinyPlayerOffers: legacyAsk || tradeMarket,
    tradeMarket
  });
  const other = known === target ? v27 : target;
  const wrongBuild = known === v26a ? v26b : known === v26b ? v26a : other;
  const appUrl = `https://pokecatch-online.app/bundle/app.${wrongBuild.sha256.slice(0, 10)}.js`;
  assert.throws(() => verifyReferenceBuild(bytes, { ...manifest, appUrl }), /manifest appUrl mismatch/);
  assert.throws(() => verifyReferenceBuild(bytes, { ...expected, version: other.version }), /version mismatch/);
  assert.throws(() => verifyReferenceBuild(bytes, { ...manifest, build: wrongBuild.build }), /build mismatch/);
  const forged = sha256.slice(0, -1) + (sha256.endsWith('0') ? '1' : '0');
  assert.throws(() => verifyReferenceBuild(bytes, { ...expected, sha256: forged }), /SHA-256 mismatch/);
  bytes[bytes.length - 1] ^= 1;
  assert.throws(() => verifyReferenceBuild(bytes, expected), /Unknown reference build/);
});
