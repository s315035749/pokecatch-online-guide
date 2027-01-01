// Browser-safe reference data shared by the guide and the Pokédex generator.
import previousMarket from '../shared/trade-market-029.json' with { type: 'json' };
import market292 from '../shared/trade-market-0292.json' with { type: 'json' };
import market31 from '../shared/trade-market-031.json' with { type: 'json' };
import market311 from '../shared/trade-market-0311.json' with { type: 'json' };
import market313 from '../shared/trade-market-0313.json' with { type: 'json' };
import market32 from '../shared/trade-market-032.json' with { type: 'json' };
import market33 from './reference-trade-033.json' with { type: 'json' };
import market331 from '../shared/trade-market-0331.json' with { type: 'json' };
import market332Before from '../shared/trade-market-0332-before.json' with { type: 'json' };
import market332 from '../shared/trade-market-0332.json' with { type: 'json' };
import market341 from '../shared/trade-market-0341.json' with { type: 'json' };
import publishedMarket from '../shared/trade-market-data.json' with { type: 'json' };
import { marketBoardRules, playerOfferRules, shinyPlayerSteps } from './reference-trade.mjs';
export { shinySystemRate, shinyAskPool, shinyPlayerEstimate } from './reference-trade.mjs';

const text = (zh, en) => ({ zh, en });
const pct = value => `${Number((value * 100).toFixed(2))}%`;

// Keep historical snapshots out of the current engine checks.
const tradeLimits = {
  shiny: 0.2, offers: 3, wishes: 5, dailyCaps: [2, 2, 1],
  bonusLeagues: ['johto', 'sinnoh', 'kalos'], timeZone: 'Europe/Paris'
};
const trade024 = {
  ...tradeLimits, sourceVersion: '0.6.24', build: 'b2fa474af7',
  sha256: '1cf3568bf000c556d0b9baf07ad5ae28a37100ba61f7427cfe7155f10c643666',
  offerWeights: { perSpecies: 6, max: 25 }, lifetime: { minutes: 10, max: 30 },
  heldPreference: 0.4, mystery: 0.2
};
const trade0241 = {
  ...tradeLimits, sourceVersion: '0.6.241', build: 'f2c4ba62a1',
  sha256: '0f1c482e35197abe0cb1c630a6d5632dd1fa3feb19394e2be1d9802e7da5d40b',
  offerWeights: { perSpecies: 2, max: 8 }, lifetime: { minutes: 30, max: 90 },
  heldPreference: 0.1, mystery: 0.02
};

export const tradeHistory = [trade0241, trade024];
export const worldTrade = {
  ...tradeLimits, sourceVersion: '0.6.245', build: '293b5bb7e4',
  sha256: 'c9ec8e40412167bd6f3612986f3a731c07fc3675cab1ab9c7845dbc0a9d51258',
  offerWeights: { perSpecies: 2, max: 8 }, lifetime: { minutes: 30, max: 90 },
  heldPreference: 0.1, mystery: 0.02, wishRate: 0.032,
  wishLimitScope: 'total', reserveShinyOnPost: false, showIneligibleWishes: false
};

// WISH_MAX stays at 5. The builds differ in how they count wishes and pending offers.
const trade247 = {
  ...worldTrade, sourceVersion: '0.6.247', build: 'c3fc96bd86',
  sha256: 'f62bce8f3018c1f487ab814b31eec93289ce42dfe7df10678ab6a69c46b8dcaf',
  wishLimitScope: 'perColor', reserveShinyOnPost: true, showIneligibleWishes: true
};

const trade026 = {
  ...trade247, sourceVersion: '0.6.26', build: '289ea66b06',
  sha256: 'c2ff35abc47c852f00fb3233e79e9e4648ee45a4e54d2f880c50e55350f5a1b8',
  shinyAccept: [0.03, 0.01], shinyLack: 0.67, shinyNet: 0.33,
  formWishes: true, separateBoards: true
};

const trade026b = {
  ...trade026, build: 'b1a1792659',
  sha256: 'a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca'
};
const trade027 = {
  ...trade026b, ...playerOfferRules, sourceVersion: '0.6.27', build: '725f2cd2bb',
  sha256: '2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8'
};

// The market supersedes both old board interpolation and one-shot player rolls.
// Only the separate Trade Market page describes this build's exchange rules.
const trade029 = {
  ...tradeLimits, sourceVersion: '0.6.29', build: '921f27e475',
  sha256: '3e8639af06550ec5b03af6c80d4e9af0a927f6b4a508e0dd8b318085b6e6d713',
  tradeMarket: true, formWishes: true, separateBoards: true,
  wishLimitScope: 'perColor', reserveShinyOnPost: true, showIneligibleWishes: true,
  offerWeights: { perSpecies: marketBoardRules.PER_SPECIES, max: marketBoardRules.PER_MAX },
  lifetime: { minutes: marketBoardRules.LIFE, max: marketBoardRules.LIFE_MAX },
  heldPreference: marketBoardRules.HELD, mystery: marketBoardRules.MYSTERY_SHARE,
  wishRate: marketBoardRules.WISH_RATE, shinyAccept: marketBoardRules.SHINY_ACCEPT,
  shinyMin: previousMarket.rules.SHINY_MIN, shinyLife: previousMarket.rules.SHINY_LIFE,
  playerFee: playerOfferRules.playerFee
};

const trade0292 = {
  ...trade029, sourceVersion: '0.6.292', build: '34d9d7d808',
  sha256: '34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919'
};
const trade031 = {
  ...trade029, sourceVersion: '0.6.31', build: '3414d6b575',
  sha256: 'b82d7dc96753ce27c48ac7cf2aa835ca52eeb3adaf22f505b231b7c0f81ebb4a'
};

const trade0311 = {
  ...trade029, sourceVersion: '0.6.311', build: '3d4b31f6fd',
  sha256: '6a18c941ea91839108b61f8265e666a5a07daf7dd65d783c345e4c0da5f42d57'
};

const trade0313 = {
  ...trade029, sourceVersion: '0.6.313', build: '9e78ef7b17',
  sha256: 'ed54d3cde596c9e0a5de48061fb86935bd22705a10fcb1f356622d1901241d35'
};
const trade032 = {
  ...trade029, sourceVersion: '0.6.32', build: 'd26d21e3d6',
  sha256: 'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5'
};
const trade033 = {
  ...trade029, sourceVersion: '0.6.33', build: '85caf67db8',
  sha256: 'b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad',
  shinyMin: market33.rules.SHINY_MIN, shinyOffers: market33.rules.SHINY_OFFERS
};
const trade0331 = {
  ...trade029, sourceVersion: '0.6.331', build: '3590dc75ba',
  sha256: 'b8edcb91214f91a62c02ff50515eb1cf3e59629691310c64c46f9fdcbf5aab4e',
  shinyMin: market331.rules.SHINY_MIN, shinyOffers: market331.rules.SHINY_OFFERS
};
const trade0332 = {
  ...trade029, sourceVersion: '0.6.332', build: 'e2057e16bb',
  sha256: 'c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734',
  shinyMin: market332.rules.SHINY_MIN, shinyOffers: market332.rules.SHINY_OFFERS
};
const trade0341 = {
  ...trade029, sourceVersion: '0.6.341', build: '2211e63b0a',
  sha256: '69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2',
  shinyMin: market341.rules.SHINY_MIN, shinyOffers: market341.rules.SHINY_OFFERS,
  shinyMore: market341.rules.SHINY_MORE, shinyMystery: market341.rules.SHINY_MYST
};
const trade0342 = {
  ...trade0341, sourceVersion: '0.6.342', build: '89eb0ac82c',
  sha256: '9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'
};
// All 769 price rows match 0.6.342. The mystery demand indicator
// now has two outcomes (2 or 3) and uses a single threshold.
const mystery35 = { ...market341.rules.SHINY_MYST, POP: 2 / 3 };
const trade035 = {
  ...trade0342, sourceVersion: '0.6.35', build: '4683d5b759',
  sha256: '443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682',
  shinyMystery: mystery35
};
const trade0351 = {
  ...trade0342, sourceVersion: '0.6.351', build: 'ab134b0fa7',
  sha256: 'a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4',
  shinyMystery: mystery35
};
// 0.6.401 has its own verified snapshot, independent of the live market file.
const trade0401 = {
  ...trade0351, sourceVersion: '0.6.401', build: 'facbf5cb7b',
  sha256: '95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'
};
const trade041 = {
  ...trade0401, sourceVersion: '0.6.41', build: '8d943327fc',
  sha256: 'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9'
};
const markets = [trade029, trade0292, trade031, trade0311, trade0313, trade032, trade033, trade0331, trade0332, trade0341, trade0342, trade035, trade0351, trade0401, trade041];
// A build alone selects the published snapshot. The first .332 had a distinct SHINY_NEW.
const trade0332Before = { ...trade0332, sha256: '6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367' };
const alternateMarkets = new Map([
  trade0332Before,
  { ...trade0313, sha256: 'a96e0042545ac8c59bfdeeff892e53608acd6b16f5d583c1a91e30823ef021b5' },
  { ...trade032, sha256: '84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40' }
].map(market => [market.sha256, market]));
const snapshots = new Map([previousMarket, market292, market31, market311, market313, market32, market33, market331, market332, market341].map(data => [data.build, data]));
// .342 matches the archived .341 field for field except for source identity.
// Keep the historical fixtures independent of the live market switch.
for (const rule of [trade0342, trade035, trade0351]) {
  snapshots.set(rule.build, {
    ...market341, version: rule.sourceVersion, build: rule.build, sha256: rule.sha256,
    rules: { ...market341.rules, SHINY_MYST: rule.shinyMystery }
  });
}
// The engine applies BASE_STATS before WorldTrade.score reads Game.DEX.
// Compare the regenerated table to this independent reference in full. Only
// four regular prices and two rarity tiers changed. Shiny prices are separate.
const regular401 = new Map([
  [184, 0.7115826906440617], [289, 4.178569794048356],
  [308, 0.782147812117377], [660, 0.7680020089204495]
]);
const verified351 = snapshots.get(trade0351.build);
snapshots.set(trade0401.build, {
  version: trade0401.sourceVersion, build: trade0401.build, sha256: trade0401.sha256,
  rules: verified351.rules,
  species: verified351.species.map(([id, tier, score, base]) => [
    id, id === 287 || id === 288 ? 1 : tier, regular401.get(id) ?? score, base
  ]),
  lastRegion: verified351.lastRegion, lastRegionSince: verified351.lastRegionSince,
  lastRegionIds: verified351.lastRegionIds, shinyScores: verified351.shinyScores,
  noShiny: verified351.noShiny, quest: verified351.quest, noRequest: verified351.noRequest
});
// Rebuilt from the 0.6.41 engine. The 769 species and all rules match .401.
// Keep the snapshot independent of the live table and compare every field at sync.
snapshots.set(trade041.build, {
  ...snapshots.get(trade0401.build), version: trade041.sourceVersion, build: trade041.build, sha256: trade041.sha256
});
if (![trade0342, trade035, trade0351, trade0401, trade041].some(rule => rule.build === publishedMarket.build &&
    rule.sourceVersion === publishedMarket.version && rule.sha256 === publishedMarket.sha256)) {
  throw new Error('交易市场：发布快照来源不符。');
}
export function marketSource(version, build, sha256) {
  const { worldTrade } = tradeInfoFor(version, build, sha256);
  return worldTrade === trade0332Before ? worldTrade : tradeByBuild.get(worldTrade.build).worldTrade;
}
export function marketSnapshot(build, sha256) {
  if (build === trade0332Before.build && sha256 === trade0332Before.sha256) return market332Before;
  const snapshot = snapshots.get(build);
  if (sha256 !== undefined && snapshot?.sha256 !== sha256 && alternateMarkets.get(sha256)?.build !== build) return undefined;
  return snapshot;
}

export function hasGuideFixes({ gameVersion, build }) {
  return [trade027, ...markets].some(r => r.sourceVersion === gameVersion && r.build === build);
}

export function checkTradeSource(source) {
  const expected = alternateMarkets.get(source?.sha256) ?? tradeByBuild.get(source?.build)?.worldTrade;
  if (!expected || source.build !== expected.build || source.sourceVersion !== expected.sourceVersion || source.sha256 !== expected.sha256) {
    throw new Error('世界训练家交换：来源指纹不符，请重新核验版本、构建和 SHA-256。');
  }
  return expected;
}

export function mysteryRate({ shiny, wish, anyShiny, formSwap }, rules = worldTrade) {
  return shiny && !wish && !anyShiny && !formSwap ? rules.mystery : 0;
}

function tradeComparison(rules) {
  const { sourceVersion: v, offerWeights: w, lifetime: l, heldPreference, shiny } = rules;
  const eligible = pct(mysteryRate({ shiny: true }, rules));
  if (rules.shinyAccept) {
    return text(
      `${v}：每种报价的权重参数为 ${w.perSpecies}，上限为 ${w.max}；时长参数为 ${l.minutes} 分钟，最长 ${l.max} 分钟。初选时如有合适候选，按 ${pct(heldPreference)} 的概率优先索要已持有物种。非愿望报价的基础异色概率为 ${pct(shiny)}，符合条件的异色报价中有 ${eligible} 为神秘异色。`,
      `${v}: offer weight per species ${w.perSpecies}, cap ${w.max}; lifetime parameter ${l.minutes} minutes, maximum ${l.max}. The initial request favors an owned species ${pct(heldPreference)} of the time when eligible candidates exist. Non-wish offers have a base ${pct(shiny)} Shiny roll. Of eligible Shiny offers, ${eligible} are Mystery Shinies.`
    );
  }
  return text(
    `${v}：每种报价的权重参数为 ${w.perSpecies}，上限为 ${w.max}；时长参数为 ${l.minutes} 分钟，最长 ${l.max} 分钟。有合适候选时，优先索要已持有物种的概率为 ${pct(heldPreference)}。非愿望报价的基础异色概率为 ${pct(shiny)}，符合条件的异色报价中有 ${eligible} 为神秘异色。`,
    `${v}: offer weight per species ${w.perSpecies}, cap ${w.max}; lifetime parameter ${l.minutes} minutes, maximum ${l.max}. With suitable candidates, requests favor a species you own ${pct(heldPreference)} of the time. Non-wish offers have a base ${pct(shiny)} Shiny roll. Of eligible Shiny offers, ${eligible} are Mystery Shinies.`
  );
}
export const tradeHistorySteps = tradeHistory.map(tradeComparison);
const oldWishRate = 0.25;
function shinyOfferSteps(rules) {
  const [empty, full] = rules.shinyAccept;
  return [
    text(`系统生成异色报价时，先看当前交换板同档候选物种的异色登记比例。若有可索要的已持有异色，或已选中“任意异色”，保留这类请求的概率随登记比例从 ${pct(empty)} 线性降至 ${pct(full)}，登记一半时为 ${pct((empty + full) / 2)}。`,
      `For a Shiny offer, the board checks your Shiny registrations among eligible species in that tier. If a tradable Shiny you own can be requested or the offer rolled “any Shiny”, the chance to use that request falls linearly from ${pct(empty)} to ${pct(full)} as coverage rises, reaching ${pct((empty + full) / 2)} halfway.`),
    text('其余情况会取消“任意异色”，优先索要你缺少的同档异色。同种换形态时先找你缺少的其他形态。候选不足时，可能保留原请求或不生成报价。',
      'Otherwise, the board cancels “any Shiny” and favors a missing Shiny in the same tier. Form swaps check other missing forms first. With too few candidates, the original request may stand or the offer may be dropped.'),
    text(`若同档还有未登记的异色，系统还会尝试把对方提供的宝可梦换成你缺少的异色。优先索要缺失异色的分支按 ${pct(rules.shinyLack)} 尝试，保留可满足请求的分支按 ${pct(rules.shinyNet)} 尝试。愿望报价、同种换形态和神秘异色不参与。这些条件概率不是最终出现率或成交率。`,
      `If that tier still has missing Shinies, the board may switch what the trainer gives you to a missing Shiny. The chance to try is ${pct(rules.shinyLack)} on the branch that favors asking for a missing Shiny and ${pct(rules.shinyNet)} on the other branch. Wish offers, form swaps and Mystery Shinies are excluded. These conditional rolls are not final offer or trade success rates.`)
  ];
}

function buildTradeSteps(rules, systemOfferSteps, playerOfferSteps) {
  const { offers, wishes, wishRate, shiny, bonusLeagues, dailyCaps: [first, second, third] } = rules;
  const steps = [
    text(`最多同时发布 ${offers} 条报价。系统按供需评分生成报价，显示条数不固定。保留时间随机，优先索要的概率不是成交率。`,
      `Post up to ${offers} offers at once. Supply and demand affect how many offers appear. Lifetimes vary. A preference for owned species is not a trade success rate.`),
    rules.formWishes
      ? text(`愿望单最多可加普通 ${wishes} 个、异色 ${wishes} 个。同一形态每种颜色可加一次。同一物种的不同形态分别占用名额。一种颜色已满，仍可添加另一种颜色的愿望。`,
        `Your wish list holds up to ${wishes} regular wishes and ${wishes} Shiny wishes. Add each form once per color. Different forms of the same species take separate slots. Filling one color does not use slots in the other.`)
      : rules.wishLimitScope === 'perColor'
      ? text(`愿望单最多可加普通 ${wishes} 个、异色 ${wishes} 个。同一物种的普通和异色可各加一次。一种颜色已满，仍可添加另一种颜色的愿望。`,
        `Your wish list holds up to ${wishes} regular wishes and ${wishes} Shiny wishes. You can add the same species once in each color. Filling one color does not use slots in the other.`)
      : text(`愿望单中普通和异色合计最多 ${wishes} 个。同一物种的普通和异色可各加一次，分别占用一个名额。`,
        `Your wish list holds up to ${wishes} wishes in total across both colors. Regular and Shiny wishes for the same species each take one slot.`),
    rules.formWishes
      ? text('愿望单可按形态和颜色分别添加。异色愿望须先登记该形态或本体的普通个体，并符合异色交换条件。选择本体时，报价也可能给出其他形态。',
        'Add wishes by form and color. A Shiny wish requires a regular registration for that form or its base species and Shiny trade eligibility. A base-species wish can also match other forms.')
      : text(`愿望单按物种选择，不能指定彩粉蝶的花纹。发布报价时，“想要的物种”可选 ${wantedPatterns.length} 种常规花纹，不含幻彩和球球花纹。仍须满足地区和任务等交换条件。`,
        `Wishes are for a species, not a specific Vivillon pattern. When posting an offer, Wanted Species allows ${wantedPatterns.length} regular patterns, excluding Fancy and Poké Ball. Region, quest and other trade requirements still apply.`)
  ];
  if (rules.formWishes) steps.push(patternWishStep);
  if (rules.separateBoards) {
    steps.push(text('地区尚未联通时，两侧各自生成报价，只从当前侧符合条件的候选中选择。切换地区不会重置每日异色额度。联通后共用交换板。',
      'Before the regions are linked, each side generates its own offers from eligible candidates on that side. Switching sides does not reset daily Shiny limits. Linked regions share one board.'));
  }
  if (rules.showIneligibleWishes) {
    steps.push(text('不再符合条件的旧愿望仍可显示，方便移除。移除后，须重新符合条件才能添加。',
      'Old wishes that no longer qualify can still appear so you can remove them. You can only add them again if they qualify.'));
  }
  steps.push(
    text(`额外愿望报价的尝试门槛从 ${pct(oldWishRate)} 降至 ${pct(wishRate)}。异色愿望还要乘以 ${shiny}。只有符合条件的愿望才参与判定，通过后也可能无法生成有效报价。`,
      `The threshold for attempting an extra wish offer fell from ${pct(oldWishRate)} to ${pct(wishRate)}. Multiply it by ${shiny} for a Shiny wish. Only eligible wishes get a roll, and a successful roll may still yield no valid offer.`),
    text('普通报价也可能包含目标物种。愿望门槛不能用来推算目标物种的出现率或成交率。',
      'Regular offers can also include the requested species. The wish threshold does not predict the chance of seeing it or completing a trade.'),
    tradeComparison(rules),
    ...systemOfferSteps,
    text('只有已判为异色的报价才可能是神秘异色。愿望报价、索要任意异色、同种换形态均不参与。不能按全部可见报价计算神秘异色比例。',
      'Only offers already rolled Shiny qualify for a Mystery roll. Wishes, requests for any Shiny and same-species form swaps are excluded. The rate does not apply to all visible offers.'),
    text(`异色交换按巴黎日期重置。三个稀有度档位每天分别限 ${first}、${second}、${third} 次。城都、神奥、卡洛斯联盟每通关一个，第一档增加 1 次，最多 ${first + bonusLeagues.length} 次。`,
      `Shiny trade limits reset at midnight in Paris. The three rarity tiers allow ${first}, ${second} and ${third} daily. Each Johto, Sinnoh or Kalos League clear adds one to the first tier, up to ${first + bonusLeagues.length}.`)
  );
  if (rules.reserveShinyOnPost) {
    steps.push(
      text('每条有效异色挂单立即占用同一稀有度档的 1 次当日额度，不影响其他档。该档只剩 1 次时，挂单后可用次数为 0，不能再挂单或接单交换该档异色宝可梦。',
        'Each active Shiny offer immediately reserves one daily trade in its rarity tier. Other tiers are unaffected. If only one trade remains, posting leaves zero available to post or accept another Shiny offer in that tier.')
    );
    if (rules.shinyAsk) steps.push(...playerOfferSteps);
    else steps.push(
      text('成交时才计入完成次数，不会重复扣减额度。旧挂单到期时，若该档当日额度已用完，交换不会成交，原宝可梦会退回。',
        'Only completed trades count toward the daily limit. Completion does not use a second slot. If the tier’s daily limit has been reached when an old offer comes due, the trade is canceled and your original Pokémon is returned.')
    );
  }
  return steps;
}

// ONLINE_TRADE.QUEST includes evolved forms whose HABITATS key is on the parent.
const quests = [
  [[442], 'spiritomb', 'col-spiritomb', '花岩怪', 'Spiritomb'],
  [[479], 'rotom-tv', 'col-rotom', '森之洋馆电视', 'Old Chateau TV'],
  [[47901], 'rotom-heat', 'col-rotom', '加热洛托姆', 'Heat Rotom'],
  [[47902], 'rotom-wash', 'col-rotom', '清洗洛托姆', 'Wash Rotom'],
  [[47903], 'rotom-frost', 'col-rotom', '结冰洛托姆', 'Frost Rotom'],
  [[47904], 'rotom-fan', 'col-rotom', '旋转洛托姆', 'Fan Rotom'],
  [[47905], 'rotom-mow', 'col-rotom', '切割洛托姆', 'Mow Rotom'],
  [[636, 637], 'egg:636', 'col-larvesta', '燃烧虫蛋', 'Larvesta Egg'],
  [[610, 611, 612], 'axew-nest', 'col-axew', '牙牙巢穴', 'Axew nest'],
  [[17201], null, 'col-spiky-pichu', '刺刺耳皮丘', 'Spiky-eared Pichu']
];
export const questTrades = quests.flatMap(([ids, questKey, anchor, zh, en]) => ids.map(id => ({
  id, questKey, anchor, zh, en, oneOnly: id === 17201, normalDexRequired: id !== 17201,
  exchangeKind: id === 17201 ? 'excluded' : 'quest'
})));
export const questTradeSteps = [
  text('单人模式下，未解锁的任务报价可能可见，但不能成交。换入普通或异色都要先在普通图鉴登记对方提供的具体 ID。登记本体不能代替登记形态或进化型。',
    'In solo mode a locked quest offer can appear on the board. To receive a regular or Shiny Pokémon, register that exact ID in the regular Pokédex first. A base entry does not cover its forms or evolutions.'),
  text('送出普通个体需要该 ID 的普通登记。送出异色也可凭对应任务的完成记录取得任务资格，仍须满足其他交易条件。',
    'Sending a regular Pokémon requires its regular entry. Completing the matching quest can also qualify a Shiny for sending. Other trade restrictions still apply.'),
  ...quests.filter(([, key]) => key).map(([ids, key, , zh, en]) => {
    const label = ids.map(id => `#${id}`).join(' / ');
    return text(`${label}：${zh}（${key}）`, `${label}: ${en} (${key})`);
  }),
  text('刺刺耳皮丘（#17201）不能交换。百变怪（#132）不能交换异色。',
    'Spiky-eared Pichu (#17201) cannot be traded. Shiny Ditto (#132) is also excluded.')
];

export const zoneChangeDays = 30;
export const patternRegions = [
  { key: 'cn', ...text('中国大陆', 'Mainland China'), tiers: [[66603, 66616], [66605, 66619], [66615, 66608]] },
  { key: 'east', ...text('东亚（含港澳）', 'East Asia incl. Hong Kong and Macao'), tiers: [[66610], [66612], [66614]] },
  { key: 'am', ...text('美洲', 'Americas'), tiers: [[66606], [66618], [66607]] },
  { key: 'sea', ...text('东南亚、大洋洲及台湾', 'Southeast Asia, Oceania and Taiwan'), tiers: [[66601], [66611], [66617]] },
  { key: 'eu', ...text('其他时区', 'Other time zones'), tiers: [[666], [66602], [66609]] }
];
export const patternWeights = [0.6, 0.3, 0.1];
export const worldTradePatterns = patternRegions.flatMap(region => region.tiers.flat());
export const worldForms = worldTradePatterns;
export const raidOnly = [66604, 66613];
// Pattern eligibility only. The player's unlocked regions and trade requirements still apply.
export const wantedPatterns = [666, ...Array.from({ length: 19 }, (_, i) => 66601 + i)]
  .filter(id => worldTradePatterns.includes(id));

export const patternWishStep = text(
  `愿望单和“想要的物种”可选 ${wantedPatterns.length} 种常规花纹，不含幻彩和球球花纹。想指定花纹，可添加具体形态（如 #66603）。本体 #666 的愿望报价会从 ${wantedPatterns.length} 种常规花纹中随机选一种。`,
  `Wishes and Wanted Species allow ${wantedPatterns.length} regular patterns, excluding Fancy and Poké Ball. Wish for a specific alternate form such as #66603 to target its pattern. A wish offer for base #666 rolls one of the ${wantedPatterns.length} regular patterns at random.`
);

const tradeByBuild = new Map([worldTrade, trade247, trade026, trade026b, trade027].map(rules => {
  const systemOfferSteps = rules.shinyAccept ? shinyOfferSteps(rules) : [];
  const playerOfferSteps = rules.shinyAsk ? shinyPlayerSteps(rules) : [];
  const tradeSteps = buildTradeSteps(rules, systemOfferSteps, playerOfferSteps);
  return [rules.build, { worldTrade: rules, tradeSteps, systemOfferSteps, playerOfferSteps }];
}));

for (const worldTrade of markets) {
  tradeByBuild.set(worldTrade.build, { worldTrade, tradeSteps: [], systemOfferSteps: [], playerOfferSteps: [] });
}

export function tradeInfoFor(version, build, sha256) {
  // Version-only callers keep the first verified snapshot (026a for 0.6.26).
  const info = [...tradeByBuild.values()].find(entry => entry.worldTrade.sourceVersion === version);
  if (!info) throw new Error(`世界训练家交换：请核对游戏版本 ${version}。`);
  if (build === undefined) build = info.worldTrade.build;
  const exact = tradeByBuild.get(build);
  if (exact?.worldTrade.sourceVersion !== version) {
    throw new Error(`世界训练家交换：版本 ${version} 与构建 ${build} 不匹配。`);
  }
  if (sha256 !== undefined) {
    const worldTrade = checkTradeSource({ sourceVersion: version, build, sha256 });
    if (worldTrade !== exact.worldTrade) return { ...exact, worldTrade };
  }
  return exact;
}

// Keep the original named exports paired with the published 0.6.245 snapshot.
export const tradeSteps = tradeInfoFor(worldTrade.sourceVersion).tradeSteps;

function legacyTradeConfig(worldTrade) {
  const wait = worldTrade.playerWait ?? playerOfferRules.playerWait;
  const expected = {
    ON: true, BASE: wait.base, K: wait.exponent, MIN: wait.min, MAX: wait.max, JITTER: wait.jitter,
    PER_SPECIES: worldTrade.offerWeights.perSpecies, PER_MAX: worldTrade.offerWeights.max,
    LIFE: worldTrade.lifetime.minutes, LIFE_MAX: worldTrade.lifetime.max,
    HELD: worldTrade.heldPreference, BOARD_SHINY: worldTrade.shiny, MYSTERY_SHARE: worldTrade.mystery,
    SHINY_ONLINE: true, ANY_SHARE: 0.3, FORM_SWAP: 0.5,
    OFFERS: worldTrade.offers, WISH_MAX: worldTrade.wishes, WISH_RATE: worldTrade.wishRate
  };
  if (worldTrade.shinyAccept) {
    expected.SHINY_ACCEPT = worldTrade.shinyAccept;
    expected.SHINY_LACK = worldTrade.shinyLack;
    expected.SHINY_NET = worldTrade.shinyNet;
  }
  if (worldTrade.shinyAsk) {
    Object.assign(expected, {
      SHINY_ASK: worldTrade.shinyAsk, SHINY_SLOW: worldTrade.shinySlow, SHINY_MIN: worldTrade.shinyMin
    });
  }
  return expected;
}

// Engine settings belong to another realm. SHINY_MYST contains nested arrays.
function sameSetting(value, actual) {
  if (Array.isArray(value)) return Array.isArray(actual) && actual.length === value.length &&
    value.every((n, i) => sameSetting(n, actual[i]));
  if (value && typeof value === 'object') return !!actual && typeof actual === 'object' && !Array.isArray(actual) &&
    Object.keys(value).length === Object.keys(actual).length && Object.entries(value).every(([key, v]) => sameSetting(v, actual[key]));
  return actual === value;
}

export function validateTradeEngine(g, build = g.BUILD, sha256) {
  if (!sameSetting(snapshots.get(publishedMarket.build), publishedMarket)) {
    throw new Error('交易市场：发布数据与已核快照不符。');
  }
  if (g.BUILD !== undefined && build !== g.BUILD) throw new Error('世界训练家交换：原版构建不匹配。');
  const worldTrade = marketSource(g.CONFIG?.VERSION, build, sha256);
  const marketData = marketSnapshot(worldTrade.build, sha256);
  if (worldTrade.tradeMarket && (marketData?.version !== worldTrade.sourceVersion ||
      marketData.build !== worldTrade.build || marketData.sha256 !== worldTrade.sha256)) {
    throw new Error('交易市场：共享快照与交换规则来源不符。');
  }
  const expected = worldTrade.tradeMarket
    ? { ON: true, ...marketBoardRules, ...marketData.rules }
    : legacyTradeConfig(worldTrade);
  if (worldTrade.playerFee) {
    const fee = worldTrade.playerFee;
    const online = g.CONFIG.ONLINE_TRADE;
    if (online?.SHINY_FEE !== fee.shiny || !Array.isArray(online.FEE) ||
        online.FEE.length !== fee.byTier.length || fee.byTier.some((n, i) => n !== online.FEE[i])) {
      throw new Error('ONLINE_TRADE.FEE / SHINY_FEE：请核对交换手续费。');
    }
  }
  for (const [key, value] of Object.entries(expected)) {
    const actual = g.CONFIG.WORLD_TRADE?.[key];
    if (!sameSetting(value, actual)) throw new Error(`WORLD_TRADE.${key}：预期 ${value}，实际 ${actual}。`);
  }
  for (const key of Object.keys(g.CONFIG.WORLD_TRADE)) {
    if (!Object.hasOwn(expected, key)) throw new Error(`WORLD_TRADE.${key}：当前版本没有此配置。`);
  }
  const patterns = g.FORMS.vivillonAll();
  const raids = g.Raids.RAID_FORMS[666];
  if (patterns.length !== 18 || new Set(patterns).size !== 18 || worldTradePatterns.length !== 18 ||
      patterns.some((id, i) => id !== worldTradePatterns[i] || !wantedPatterns.includes(id))) {
    throw new Error('彩粉蝶：请核对 FORMS.vivillonAll() 的 18 种常规花纹。');
  }
  if (raids.length !== raidOnly.length || raids.some((id, i) => id !== raidOnly[i] || wantedPatterns.includes(id))) {
    throw new Error('彩粉蝶：请核对仅限团体战的花纹。');
  }
}

export const deoxysForms = [
  { id: 386, ...text('普通', 'Normal') }, { id: 38601, ...text('攻击', 'Attack') },
  { id: 38602, ...text('防御', 'Defense') }, { id: 38603, ...text('速度', 'Speed') }
];
// Tower.weekKey uses Monday 00:00 UTC. The epoch was a Thursday.
export function deoxysWeek(timestamp) {
  const day = 86400000;
  const monday = Math.floor((timestamp - 4 * day) / (7 * day));
  return deoxysForms[((monday % 4) + 4) % 4];
}
export const genesectDrives = [
  { id: 64903, tier: 'I', key: 'burn-drive', ...text('火焰卡带', 'Burn Drive') },
  { id: 64901, tier: 'II', key: 'douse-drive', ...text('水流卡带', 'Douse Drive') },
  { id: 64902, tier: 'III', key: 'shock-drive', ...text('闪电卡带', 'Shock Drive') },
  { id: 64904, tier: 'IV', key: 'chill-drive', ...text('冰冻卡带', 'Chill Drive') }
];
const ordinaryDeoxys = text('持诞生之岛船票挑战。普通挑战每周先选未捕获的普通形态，之后从其余未捕获形态中随机选一个，当周不变。',
  'Use the Aurora Ticket to challenge Deoxys. Each week the regular encounter prioritizes an uncaught Normal Forme, then picks randomly from the remaining uncaught forms. The choice lasts all week.');
const deoxysShiny = text('通过精英 V 后，异色形态每周一 00:00 UTC 按普通、攻击、防御、速度轮换。各形态分别记录捕获。从第一次胜利起，每胜投 1 球，捕获率 1%，支持离线补算。',
  'After Elite V, Shiny formes rotate through Normal, Attack, Defense and Speed each Monday at 00:00 UTC. Catches are tracked separately. Every win, including the first, gives one throw at 1%. Offline progress is supported.');
const genesectBase = text('盖诺赛克特本体通过精英 V 后可离线挑战异色本体。从第一次胜利起，每胜投 1 球，捕获率 1%。捕获异色本体后才可能开放卡带形态的异色捕获战。',
  'After Elite V, you can raid Shiny base Genesect offline. Every win, including the first, gives one throw at 1%. Drive forms require the Shiny base catch.');
const driveShiny = text('先捕获异色本体，并已捕获且仍持有对应的普通卡带形态，才会开放该形态的异色捕获战。卡带形态没有独立精英 V。',
  'Catch Shiny base Genesect and catch and keep the matching regular Drive form to open its Shiny capture battle. Drive forms have no separate Elite V.');
export const deoxysSteps = [
  text('对战塔第 40 层解锁商店兑换，用 1,000 BP 换诞生之岛船票。', 'Reach Battle Tower floor 40 and redeem the Aurora Ticket for 1,000 BP.'),
  ordinaryDeoxys, deoxysShiny,
  ...deoxysForms.map((_, i) => {
    const monday = Date.UTC(2026, 11, 21 + i * 7);
    const day = new Date(monday).toISOString().slice(0, 10);
    const form = deoxysWeek(monday);
    return text(`${day} 起的示例周：${form.zh}形态（#${form.id}）。`, `Example week starting ${day}: ${form.en} Forme (#${form.id}).`);
  })
];
export const genesectSteps = [
  text('集齐 #1 至 #649 范围内的虫系宝可梦，在 P2 实验室捕获盖诺赛克特。持有本体和相应卡带后，可挑战普通卡带形态。',
    'Collect the Bug types from #1 to #649 and catch Genesect at P2 Laboratory. Own the base and the matching Drive to challenge each regular form.'),
  ...genesectDrives.map(d => text(`本体精英 ${d.tier}：${d.zh}（#${d.id}）。`, `Base Elite ${d.tier}: ${d.en} (#${d.id}).`)),
  genesectBase, driveShiny
];

const notes = new Map([
  [490, text('通关神奥联盟后再孵化 20 颗蛋，通关前孵化的蛋不计。', 'Hatch 20 new Eggs after clearing the Sinnoh League. Earlier hatches do not count.')],
  [716, text('通关卡洛斯联盟后再孵化 50 颗蛋，通关前孵化的蛋不计。', 'Hatch 50 new Eggs after clearing the Kalos League. Earlier hatches do not count.')],
  [717, text('通关卡洛斯联盟并累计击败 30,000 只宝可梦，通关前的击败数也计入。', 'Clear the Kalos League and defeat 30,000 Pokémon in total. Earlier KOs count.')],
  [718, text('同时持有哲尔尼亚斯和伊裴尔塔尔，无需上阵。卡洛斯普通野战每胜一场有 5% 概率获得 1 个细胞，群战整场只判一次。集齐 100 个后前往终结洞窟。',
    'Own Xerneas and Yveltal together, not necessarily in your party. Each regular wild win in Kalos gives a 5% chance of one Cell, once per entire horde. Take 100 Cells to Terminus Cave.')],
  [649, genesectBase]
]);
for (const form of deoxysForms) {
  notes.set(form.id, text(`${form.zh}形态：${ordinaryDeoxys.zh}${deoxysShiny.zh}`, `${form.en} Forme: ${ordinaryDeoxys.en} ${deoxysShiny.en}`));
}
for (const d of genesectDrives) {
  notes.set(d.id, text(`本体精英 ${d.tier} 掉落${d.zh}。${driveShiny.zh}`, `Base Elite ${d.tier} gives the ${d.en}. ${driveShiny.en}`));
}
for (const q of questTrades) {
  notes.set(q.id, q.oneOnly ? text('刺刺耳皮丘不能交换。', 'Spiky-eared Pichu cannot be traded.') : text(
    `单人交换：换入（含异色）或送出普通个体须有 #${q.id} 的普通登记。完成${q.zh}任务也可取得异色送出资格。`,
    `Solo trades: register regular #${q.id} to receive either color or send a regular one. Completing the ${q.en} quest also qualifies a Shiny for sending.`));
}

/** @returns {{zh: string, en: string} | null} */
export function specialNotes(id) {
  return notes.get(Number(id)) ?? null;
}
