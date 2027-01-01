import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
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

const v32b = { ...v32, sha256: '84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40' };
const v33 = { version: '0.6.33', build: '85caf67db8', sha256: 'b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad' };
const v331 = { version: '0.6.331', build: '3590dc75ba', sha256: 'b8edcb91214f91a62c02ff50515eb1cf3e59629691310c64c46f9fdcbf5aab4e' };
const v332 = { version: '0.6.332', build: 'e2057e16bb', sha256: '6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367' };

const v341 = { version: '0.6.341', build: '2211e63b0a', sha256: '69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2' };
const v342 = { version: '0.6.342', build: '89eb0ac82c', sha256: '9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b' };
const v35 = { version: '0.6.35', build: '4683d5b759', sha256: '443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682' };
const v351 = { version: '0.6.351', build: 'ab134b0fa7', sha256: 'a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4' };
const v40 = {
  version:'0.6.40',build:'4e68b45bee',
  sha256:'279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b'
};
const v401 = {
  version:'0.6.401',build:'facbf5cb7b',
  sha256:'95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'
};
const v41 = {
  version:'0.6.41',build:'8d943327fc',
  sha256:'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9'
};
test('verified market releases since 0.6.33 have distinct source identities', () => {
  for (const ref of [v33, v331, v332, v341, v342, v35, v351, v40, v401, v41]) {
    assert.deepEqual(referenceFeatures(ref), referenceFeatures(v32));
    for (const other of [v32, v32b, v33, v331, v332, v341, v342, v35, v351, v40, v401, v41]) {
      if (ref === other) continue;
      for (const key of ['version', 'build', 'sha256']) {
        assert.throws(() => referenceFeatures({ ...ref, [key]: other[key] }), /Unknown reference build/);
      }
    }
  }
});
const v332b = { ...v332, sha256: 'c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734' };
for (const [first, second] of [[v313, v313b], [v32, v32b], [v332, v332b]]) {
  test(`both ${first.version} bundles retain their identity under the same Build`, () => {
    assert.notEqual(first.sha256, second.sha256);
    assert.deepEqual(referenceFeatures(second), referenceFeatures(first));
    assert.throws(() => referenceFeatures({ ...second, sha256: second.sha256.slice(0, 10) }), /Unknown reference/);
    assert.throws(() => referenceFeatures({ ...second, build: v311.build }), /Unknown reference/);
  });
}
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
  assert.deepEqual(referenceFeatures(v33), referenceFeatures(v32b));
  assert.throws(() => referenceFeatures({ ...v33, sha256: v32b.sha256 }), /Unknown reference build/);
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

const app = process.env.LOCAL_GAME_CACHE_DIR ?
  new URL('app.js', pathToFileURL(resolve(process.env.LOCAL_GAME_CACHE_DIR)+sep)) :
  new URL('../../cache/app.js', import.meta.url);
test('offline bundle must match the engine, manifest and full digest', { skip: !existsSync(app) }, async () => {
  const { createEngine } = await import('../../sim/core/engine.mjs');
  const { g, manifest } = await createEngine({ autoUpdate: false, cacheDir:fileURLToPath(new URL('.',app)) });
  const bytes = readFileSync(app);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const expected = { version: g.CONFIG.VERSION, build: manifest.build, sha256 };
  assert.equal(g.BUILD, manifest.build);
  const candidates = [v26a, v26b, v27, target, v292, v31, v311, v313, v313b, v32, v32b, v33, v331, v332, v332b, v341, v342, v35, v351, v40, v401, v41].filter(entry => entry.build === manifest.build);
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
