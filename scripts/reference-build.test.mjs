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
const target = {
  version: '0.6.27', build: '725f2cd2bb',
  sha256: '2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8'
};

test('both 0.6.26 builds share features but their manifests are not interchangeable', () => {
  assert.deepEqual(referenceFeatures(v26b), referenceFeatures(v26a));
  assert.deepEqual(referenceFeatures(v26b), {
    separateNormalCapture: true, pusherSkyEvery: 50,
    shinySystemOffers: true, shinyPlayerOffers: false
  });
  assert.deepEqual(referenceFeatures(target), { ...referenceFeatures(v26b), shinyPlayerOffers: true });
  for (const invalid of [
    { version: v26a.version, build: v26a.build },
    { ...v26a, build: v26b.build }, { ...v26b, version: target.version },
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
  const known = [v26a, v26b, target].find(entry => entry.build === manifest.build);
  if (known) assert.deepEqual(expected, known);
  const verified = verifyReferenceBuild(bytes, { ...manifest, version: g.CONFIG.VERSION });
  assert.deepEqual(verified, expected);
  assert.deepEqual(verifyReferenceBuild(bytes), expected);
  assert.deepEqual(verifyReferenceBuild(bytes.toString('utf8'), expected), expected);
  const trade = g.CONFIG.WORLD_TRADE;
  assert.deepEqual(referenceFeatures(verified), {
    separateNormalCapture: g.CONFIG.MEGA_RAID.REWARDS[1] === 'gem',
    pusherSkyEvery: g.CoinPusher.DEF.SKY.every,
    shinySystemOffers: Array.isArray(trade.SHINY_ACCEPT),
    shinyPlayerOffers: Array.isArray(trade.SHINY_ASK)
  });
  const other = expected.version === target.version ? v26b : target;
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
