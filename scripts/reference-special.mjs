// Browser-safe reference data shared by the guide and the Pokédex generator.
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
  heldPreference: 0.1, mystery: 0.02, wishRate: 0.032
};

export function checkTradeSource(source) {
  if (!source || source.sourceVersion !== worldTrade.sourceVersion || source.build !== worldTrade.build || source.sha256 !== worldTrade.sha256) {
    throw new Error(`世界训练家交换：来源指纹不符，请重新核验 ${worldTrade.sourceVersion} / ${worldTrade.build}。`);
  }
}

export function mysteryRate({ shiny, wish, anyShiny, formSwap }, rules = worldTrade) {
  return shiny && !wish && !anyShiny && !formSwap ? rules.mystery : 0;
}

function tradeComparison(rules) {
  const { sourceVersion: v, offerWeights: w, lifetime: l, heldPreference, shiny } = rules;
  const eligible = pct(mysteryRate({ shiny: true }, rules));
  return text(
    `${v}：每种报价的权重参数为 ${w.perSpecies}，上限为 ${w.max}；时长参数为 ${l.minutes} 分钟，最长 ${l.max} 分钟。有合适候选时，优先索要已持有物种的概率为 ${pct(heldPreference)}。非愿望报价的基础异色概率为 ${pct(shiny)}，符合条件的异色报价中有 ${eligible} 为神秘异色。`,
    `${v}: offer weight per species ${w.perSpecies}, cap ${w.max}; lifetime parameter ${l.minutes} minutes, maximum ${l.max}. With suitable candidates, requests favor a species you own ${pct(heldPreference)} of the time. Non-wish offers have a base ${pct(shiny)} Shiny roll. Of eligible Shiny offers, ${eligible} are Mystery Shinies.`
  );
}
export const tradeHistorySteps = tradeHistory.map(tradeComparison);
const oldWishRate = 0.25;
const [first, second, third] = worldTrade.dailyCaps;
export const tradeSteps = [
  text(`最多同时发布 ${worldTrade.offers} 条报价，心愿单最多 ${worldTrade.wishes} 项。系统按供需评分生成报价，显示条数不固定。保留时间随机，优先索要的概率不是成交率。`,
    `Post up to ${worldTrade.offers} offers at once and list ${worldTrade.wishes} wishes. Supply and demand affect how many offers appear. Lifetimes vary. A preference for owned species is not a trade success rate.`),
  text(`额外愿望报价的尝试门槛从 ${pct(oldWishRate)} 降至 ${pct(worldTrade.wishRate)}。异色愿望还要乘以 ${worldTrade.shiny}。只有符合条件的愿望才参与判定，通过后也可能无法生成有效报价。`,
    `The threshold for attempting an extra wish offer fell from ${pct(oldWishRate)} to ${pct(worldTrade.wishRate)}. Multiply it by ${worldTrade.shiny} for a Shiny wish. Only eligible wishes get a roll, and a successful roll may still yield no valid offer.`),
  text('普通报价也可能包含目标物种。愿望门槛不能用来推算目标物种的出现率或成交率。',
    'Regular offers can also include the requested species. The wish threshold does not predict the chance of seeing it or completing a trade.'),
  tradeComparison(worldTrade),
  text('只有已判为异色的报价才可能是神秘异色。愿望报价、索要任意异色、同种换形态均不参与。愿望可指定颜色，不能按全部可见报价计算神秘异色比例。',
    'Only offers already rolled Shiny qualify for a Mystery roll. Wishes, requests for any Shiny and same-species form swaps are excluded. Wishes can specify color, so the rate does not apply to all visible offers.'),
  text(`异色交换按巴黎日期重置。三个稀有度档位每天分别限 ${first}、${second}、${third} 次。城都、神奥、卡洛斯联盟每通关一个，第一档增加 1 次，最多 ${first + worldTrade.bonusLeagues.length} 次。`,
    `Shiny trade limits reset at midnight in Paris. The three rarity tiers allow ${first}, ${second} and ${third} daily. Each Johto, Sinnoh or Kalos League clear adds one to the first tier, up to ${first + worldTrade.bonusLeagues.length}.`)
];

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

export function validateTradeEngine(g) {
  if (g.CONFIG?.VERSION !== worldTrade.sourceVersion) {
    throw new Error(`世界训练家交换：请核对游戏版本，预期 ${worldTrade.sourceVersion}。`);
  }
  const expected = {
    PER_SPECIES: worldTrade.offerWeights.perSpecies, PER_MAX: worldTrade.offerWeights.max,
    LIFE: worldTrade.lifetime.minutes, LIFE_MAX: worldTrade.lifetime.max,
    HELD: worldTrade.heldPreference, BOARD_SHINY: worldTrade.shiny, MYSTERY_SHARE: worldTrade.mystery,
    OFFERS: worldTrade.offers, WISH_MAX: worldTrade.wishes, WISH_RATE: worldTrade.wishRate
  };
  for (const [key, value] of Object.entries(expected)) {
    const actual = g.CONFIG.WORLD_TRADE?.[key];
    if (actual !== value) throw new Error(`WORLD_TRADE.${key}：预期 ${value}，实际 ${actual}。`);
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
const deoxysShiny = text('通过精英 V 后，异色挑战按普通、攻击、防御、速度循环，每周一 00:00 UTC 切换。战胜后再打捕获战，各形态分别记录战胜和捕获。',
  'After Elite V, the Shiny challenge rotates Normal, Attack, Defense and Speed each Monday at 00:00 UTC. Win to open the capture battle. Wins and catches are tracked per form.');
const genesectBase = text('盖诺赛克特本体通过精英 V 后，先战胜异色本体，再打捕获战。只有捕获异色本体后才可能开放卡带形态的异色捕获战。',
  'Clear Elite V on base Genesect, win its Shiny challenge, then catch it in the capture battle. Drive forms require the Shiny base catch.');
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
