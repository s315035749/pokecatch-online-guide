import { createHash } from 'node:crypto';

// Configuration observed in the offline engines. Never order dotted versions:
// 0.6.26 has two builds, and 0.6.247 predates both of them.
const features245 = {
  separateNormalCapture: false, pusherSkyEvery: 100,
  shinySystemOffers: false, shinyPlayerOffers: false, tradeMarket: false
};
const features247 = { ...features245, separateNormalCapture: true };
const features26 = { ...features247, pusherSkyEvery: 50, shinySystemOffers: true };
// Player listings predate the market. Only the non-market listings use SHINY_ASK.
const features27 = { ...features26, shinyPlayerOffers: true };
const features29 = { ...features27, tradeMarket: true };

const references = [
  {
    version: '0.6.245', build: '293b5bb7e4',
    sha256: 'c9ec8e40412167bd6f3612986f3a731c07fc3675cab1ab9c7845dbc0a9d51258',
    features: features245
  },
  {
    version: '0.6.247', build: 'c3fc96bd86',
    sha256: 'f62bce8f3018c1f487ab814b31eec93289ce42dfe7df10678ab6a69c46b8dcaf',
    features: features247
  },
  {
    version: '0.6.26', build: '289ea66b06',
    sha256: 'c2ff35abc47c852f00fb3233e79e9e4648ee45a4e54d2f880c50e55350f5a1b8',
    features: features26
  },
  {
    version: '0.6.26', build: 'b1a1792659',
    sha256: 'a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca',
    features: features26
  },
  {
    version: '0.6.27', build: '725f2cd2bb',
    sha256: '2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8',
    features: features27
  },
  {
    version: '0.6.29', build: '921f27e475',
    sha256: '3e8639af06550ec5b03af6c80d4e9af0a927f6b4a508e0dd8b318085b6e6d713',
    features: features29
  },
  {
    version: '0.6.292', build: '34d9d7d808',
    sha256: '34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919',
    features: features29
  },
  {
    version: '0.6.31', build: '3414d6b575',
    sha256: 'b82d7dc96753ce27c48ac7cf2aa835ca52eeb3adaf22f505b231b7c0f81ebb4a',
    features: features29
  },
  {
    version: '0.6.311', build: '3d4b31f6fd',
    sha256: '6a18c941ea91839108b61f8265e666a5a07daf7dd65d783c345e4c0da5f42d57',
    features: features29
  },
  {
    version: '0.6.313', build: '9e78ef7b17',
    sha256: 'ed54d3cde596c9e0a5de48061fb86935bd22705a10fcb1f356622d1901241d35',
    features: features29
  },
  {
    version: '0.6.313', build: '9e78ef7b17',
    sha256: 'a96e0042545ac8c59bfdeeff892e53608acd6b16f5d583c1a91e30823ef021b5',
    features: features29
  },
  {
    version: '0.6.32', build: 'd26d21e3d6',
    sha256: 'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5',
    features: features29
  },
  {
    version: '0.6.32', build: 'd26d21e3d6',
    sha256: '84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40',
    features: features29
  },
  {
    version: '0.6.33', build: '85caf67db8',
    sha256: 'b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad',
    features: features29
  },
  {
    version: '0.6.331', build: '3590dc75ba',
    sha256: 'b8edcb91214f91a62c02ff50515eb1cf3e59629691310c64c46f9fdcbf5aab4e',
    features: features29
  },
  {
    version: '0.6.332', build: 'e2057e16bb',
    sha256: '6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367',
    features: features29
  },
  {
    version: '0.6.332', build: 'e2057e16bb',
    sha256: 'c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734',
    features: features29
  },
  {
    version: '0.6.341', build: '2211e63b0a',
    sha256: '69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2',
    features: features29
  },
  {
    version: '0.6.342', build: '89eb0ac82c',
    sha256: '9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b',
    features: features29
  },
  {
    version: '0.6.35', build: '4683d5b759',
    sha256: '443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682',
    features: features29
  },
  {
    version: '0.6.351', build: 'ab134b0fa7',
    sha256: 'a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4',
    features: features29
  },
  {
    version: '0.6.40', build: '4e68b45bee',
    sha256: '279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b',
    features: features29
  },
  {
    version: '0.6.401', build: 'facbf5cb7b',
    sha256: '95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336',
    features: features29
  },
  {
    version: '0.6.41', build: '8d943327fc',
    sha256: 'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9',
    features: features29
  }
];

// Pass the full result of verifyReferenceBuild, not a version or a manifest.
export function referenceFeatures(reference) {
  const ref = references.find(entry => entry.sha256 === reference?.sha256 &&
    entry.build === reference.build && entry.version === reference.version);
  if (!ref) throw new Error('Unknown reference build for feature lookup');
  return { ...ref.features };
}

export function verifyReferenceBuild(appSrc, { version, build, appUrl, sha256: expectedSha256 } = {}) {
  const sha256 = createHash('sha256').update(appSrc).digest('hex');
  const ref = references.find(entry => entry.sha256 === sha256);
  if (!ref) throw new Error(`Unknown reference build: SHA-256 ${sha256}`);
  if (version !== undefined && version !== ref.version) {
    throw new Error(`Reference version mismatch: expected ${ref.version}, got ${version}`);
  }
  if (build !== undefined && build !== ref.build) {
    throw new Error(`Reference build mismatch: expected ${ref.build}, got ${build}`);
  }
  if (expectedSha256 !== undefined && expectedSha256 !== sha256) {
    throw new Error('Reference SHA-256 mismatch');
  }
  if (appUrl !== undefined && appUrl !== `https://pokecatch-online.app/bundle/app.${sha256.slice(0, 10)}.js`) {
    throw new Error('Reference manifest appUrl mismatch');
  }
  return { version: ref.version, build: ref.build, sha256 };
}
