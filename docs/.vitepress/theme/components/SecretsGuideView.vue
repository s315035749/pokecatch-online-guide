<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, withBase } from 'vitepress';
import pokemonIndex from '../../data/pokemon-index.json';
import megaGuide from '../../data/mega-guide.json';
import care from '../../data/farming-day-care.json';
import { secondEgg, eggColor } from '../../../../shared/manaphy-egg.mjs';
import {
  deoxysForms, deoxysSteps, genesectDrives, genesectSteps, hasGuideFixes, patternRegions, patternWeights,
  questTrades, questTradeSteps, raidOnly, specialNotes, tradeHistory, tradeHistorySteps, tradeInfoFor,
  patternWishStep, shinyPlayerEstimate, wantedPatterns, worldTradePatterns, zoneChangeDays
} from '../../../../scripts/reference-special.mjs';
import PokemonSlot from './PokemonSlot.vue';
import { secretCategory, type SecretCategoryKey } from '../utils/pageContext';
import { guideJa, jaName } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';

const { isJa, t, tf, isEn, localePath } = useLocale();

type CategoryMeta = {
  key: Exclude<SecretCategoryKey, 'all'>;
  title: string;
  titleEn: string;
};

interface SecretItem {
  id: string;
  category: Exclude<SecretCategoryKey, 'all'>;
  title: string;
  titleEn: string;
  region: string;
  regionEn: string;
  location: string;
  locationEn: string;
  cipherType?: string;
  cipherTypeEn?: string;
  cipherText?: string;
  cipherMeaning?: string;
  cipherMeaningEn?: string;
  prereq: string;
  prereqEn: string;
  method: string[];
  methodEn: string[];
  noteId?: string;
  note?: string;
  noteEn?: string;
  link?: string;
  linkLabel?: string;
  linkLabelEn?: string;
  statusTag?: { label: string; labelEn: string; tone: 'ok' | 'warn' | 'neutral' | 'purple' };
  pokemonIds: number[];
}

const CATEGORIES: CategoryMeta[] = [
  { key: 'riddles', title: '石碑门扉谜题', titleEn: 'Tablet door riddles' },
  { key: 'mechanics', title: '隐藏机关与遮蔽剧情', titleEn: 'Hidden mechanisms & veiled events' },
  { key: 'collection', title: '特殊条件收集与形态', titleEn: 'Special collections & forms' },
  { key: 'easter', title: '隐藏成就、机制与彩蛋', titleEn: 'Hidden achievements & Easter eggs' }
];

const BRAILLE_MAP: { ch: string; br: string }[] = [
  { ch: 'A', br: '⠁' }, { ch: 'B', br: '⠃' }, { ch: 'C', br: '⠉' }, { ch: 'D', br: '⠙' },
  { ch: 'E', br: '⠑' }, { ch: 'F', br: '⠋' }, { ch: 'G', br: '⠛' }, { ch: 'H', br: '⠓' },
  { ch: 'I', br: '⠊' }, { ch: 'J', br: '⠚' }, { ch: 'K', br: '⠅' }, { ch: 'L', br: '⠇' },
  { ch: 'M', br: '⠍' }, { ch: 'N', br: '⠝' }, { ch: 'O', br: '⠕' }, { ch: 'P', br: '⠏' },
  { ch: 'Q', br: '⠟' }, { ch: 'R', br: '⠗' }, { ch: 'S', br: '⠎' }, { ch: 'T', br: '⠞' },
  { ch: 'U', br: '⠥' }, { ch: 'V', br: '⠧' }, { ch: 'W', br: '⠺' }, { ch: 'X', br: '⠭' },
  { ch: 'Y', br: '⠽' }, { ch: 'Z', br: '⠵' }
];

type Pair = { zh: string; en: string };
const { worldTrade, tradeSteps, systemOfferSteps, playerOfferSteps } = tradeInfoFor(megaGuide.gameVersion, megaGuide.build);
const guideFixes = hasGuideFixes(megaGuide);
function dayCareNote() {
  const { slots, points, xpMinutes } = care;
  const [second, third, fourth] = slots.map(n => n.toLocaleString('en-US'));
  return {
    note: `寄放栏起初有 1 格。培育屋累计达到 ${second}、${third}、${fourth} 点时，依次开放第 2、3、4 格。寄放每只每 ${xpMinutes} 分钟 ${points.xp} 点，树果按标示的加速时长每分钟 ${points.berry} 点，孵蛋每颗 ${points.egg} 点。旧档已购买的栏位保留。`,
    noteEn: `Start with 1 deposit slot. Slots 2, 3 and 4 open at ${second}, ${third} and ${fourth} total Day Care points. Earn ${points.xp} point per Pokémon every ${xpMinutes} minutes, ${points.berry} per minute listed on a berry used to speed up egg production, and ${points.egg} per egg hatched. Previously purchased slots stay open.`
  };
}
const kalosDexUpdate = megaGuide.gameVersion === '0.6.26' || guideFixes;
const holidayGift = Object.hasOwn(pokemonIndex, 90125);
const useMarket = worldTrade.tradeMarket === true;
const percent = (rate: number) => Number((rate * 100).toFixed(2));

// The board and the player's listing use different pools. Keep the original
// step objects so each shared explanation is shown exactly once.
const commonTradeSteps = tradeSteps.filter((step: Pair) => !systemOfferSteps.includes(step) && !playerOfferSteps.includes(step));
const boardSteps = playerOfferSteps.length ? [
  { zh: '系统报价的保留时长和请求概率只用于生成交换板上的报价。玩家主动发布的异色挂单另算等待时间和接受概率。',
    en: 'Offer lifetimes and request chances on the board apply only to board generation. Your own Shiny listings use a separate wait time and acceptance roll.' },
  ...systemOfferSteps
] : systemOfferSteps;
const playerRates = worldTrade.shinyAsk && playerOfferSteps.length ? playerExamples() : null;
function playerExamples() {
  const { shinyAsk: [empty, full], playerWait: wait } = worldTrade;
  // A valid base wait enables the in-game hint. It does not change the roll.
  const estimate = (registered: number, baseMinutes = wait.min) =>
    shinyPlayerEstimate(worldTrade, { registered, total: 100, baseMinutes });
  const rows = [0, 10, 25, 50, 75, 90, 100].map(coverage => {
    const { chance, hint } = estimate(coverage);
    return { coverage, chance: percent(chance), hint };
  });
  const { minutes, expires, readyShare } = estimate(50, wait.max);
  const minimum = Number((estimate(0).minutes * (1 - wait.jitter)).toFixed(2));
  const formula = {
    zh: `接受判定概率 = ${percent(empty)}% − ${percent(empty - full)}% × 同档异色完成度。完成度 = 已登记异色的合格物种数 ÷ 合格物种总数，不用全图鉴进度。`,
    en: `Acceptance chance = ${percent(empty)}% − ${percent(empty - full)}% × Shiny coverage in this tier. Divide eligible species with a Shiny registration by all eligible species in the tier. Do not use overall Pokédex progress.`
  };
  const timing = {
    zh: `异色挂单有效期从 ${wait.max / 60} 小时延长至 ${expires / 60} 小时。浮动后最短等待时间为 ${minimum} 分钟。浮动前要等 ${minutes} 分钟时，约有 ${percent(readyShare)}% 的机会排到过期前的接单时间。这不是成交率。`,
    en: `Shiny listings now last ${expires / 60} hours instead of ${wait.max / 60} hour. The shortest randomized wait is ${minimum} minutes. At ${minutes} minutes before variation, about ${percent(readyShare)}% of listings get a time before expiry. That is not the completion rate.`
  };
  return { rows, formula, timing };
}

const listingSteps: Pair[] = playerRates ? [
  ...playerOfferSteps.slice(0, 2),
  { zh: '计算完成度时，计入送出的物种。神秘异色优先选你缺少的异色，候选不足时仍可能抽到重复的异色。',
    en: 'Coverage includes the species you offer. A Mystery Shiny favors missing Shinies but can still be a duplicate if the preferred pool is empty.' },
  playerRates.formula,
  ...playerOfferSteps.slice(2, 4),
  playerRates.timing,
  ...playerOfferSteps.slice(4),
  { zh: '发布前先看“需求”。“没人想要”或没有神秘异色候选时，不显示接受提示，也不会安排接单。建议换个目标。“需求低”仍可能成交。',
    en: 'Check Demand before posting. “Nobody will want it” or no eligible Mystery Shiny means no scheduled trade and no acceptance hint. Try another target. “Low demand” can still lead to a trade.' },
  { zh: '“没有训练家接受你的交换”表示被拒绝，仍计 1 次。接单前撤回不计次，但不退手续费。',
    en: '“No trainer accepted your offer” means rejection and costs one trade. Withdrawing before the scheduled time saves the trade but not the fee.' },
  { zh: '只剩最后 1 次时，建议先看系统报价。接受系统报价时，游戏不会再按挂单概率判定。官方仍可能调整这些参数。',
    en: 'With one trade left, check the board first. Taking a board offer skips the listing acceptance roll. These settings may change in later updates.' }
] : [];
const offerGroups = [
  { title: playerRates ? { zh: '交换板、愿望单和每日限额', en: 'Board offers, wishes and daily limits' } : null, steps: commonTradeSteps },
  { title: { zh: '系统异色报价（0.6.26 起）', en: 'Shiny offers on the board (since 0.6.26)' }, steps: boardSteps },
  { title: { zh: '玩家主动发布异色挂单（0.6.27 起）', en: 'Posting your own Shiny offer (since 0.6.27)' }, steps: listingSteps }
].filter(group => group.steps.length);
const offerSteps: Pair[] = offerGroups.flatMap(group => group.steps);

function stepGroups(id: string, steps: string[], shown: number) {
  if (id !== 'world-trade' || offerGroups.length === 1) {
    return [{ title: null, start: 1, steps: steps.slice(0, shown) }];
  }
  return offerGroups.map(group => {
    const offset = offerSteps.indexOf(group.steps[0]);
    return { title: group.title, start: offset + 1, steps: steps.slice(offset, Math.min(shown, offset + group.steps.length)) };
  }).filter(group => group.steps.length);
}
// Pre-upgrade indexes only contain form names, not localized Plate names.
const legacyPlates: Record<string, Pair> = {
  fire: { zh: '火球石板', en: 'Flame Plate' }, water: { zh: '水滴石板', en: 'Splash Plate' },
  grass: { zh: '碧绿石板', en: 'Meadow Plate' }, electric: { zh: '雷电石板', en: 'Zap Plate' },
  ice: { zh: '冰柱石板', en: 'Icicle Plate' }, fighting: { zh: '拳头石板', en: 'Fist Plate' },
  poison: { zh: '剧毒石板', en: 'Toxic Plate' }, ground: { zh: '大地石板', en: 'Earth Plate' },
  flying: { zh: '蓝天石板', en: 'Sky Plate' }, psychic: { zh: '神奇石板', en: 'Mind Plate' },
  bug: { zh: '玉虫石板', en: 'Insect Plate' }, rock: { zh: '岩石石板', en: 'Stone Plate' },
  ghost: { zh: '妖怪石板', en: 'Spooky Plate' }, dragon: { zh: '龙之石板', en: 'Draco Plate' },
  dark: { zh: '恶颜石板', en: 'Dread Plate' }, steel: { zh: '钢铁石板', en: 'Iron Plate' }
};
const plateForms = Object.values(pokemonIndex)
  .filter(p => p.num === 493 && p.id !== 493)
  .map(p => ({ ...p, plate: (p as { plate?: Pair }).plate ?? legacyPlates[p.types[0]] }));
const fairyArceus = plateForms.find(p => p.types.includes('fairy'));

function plateRows(lang: keyof Pair) {
  const groups: string[] = [];
  for (let i = 0; i < plateForms.length; i += 4) {
    const labels = plateForms.slice(i, i + 4).map(p => lang === 'zh'
      ? `${p.plate.zh}（${p.formZh}）` : `${p.plate.en} (${p.formEn})`);
    groups.push(lang === 'zh' ? labels.join('、') + '。' : labels.join(', ') + '.');
  }
  return groups;
}

function localizedSteps(steps: Pair[]) {
  return { method: steps.map(s => s.zh), methodEn: steps.map(s => s.en) };
}

const arceusSteps = localizedSteps(['facbf5cb7b', '8d943327fc'].includes(megaGuide.build) ? [
  { zh: '只有普通色本体可以使用石板。选择“给予石板”会消耗石板并永久改变形态。普通色每种形态限持有一只。',
    en: 'Only non-Shiny base Arceus can use a Plate. Give Plate consumes the Plate and permanently changes its form. You can own one non-Shiny Arceus of each form.' },
  { zh: '解锁地下通道后，当届已捕获本体或持有全 18 种普通色形态，即可在第二盾击破后挑战精英 I–V。第二盾及时击破，捕获期延长 24 小时。',
    en: 'Unlock the Underground and catch Arceus this event or own all 18 non-Shiny forms. Once the second shield falls, you can challenge Elite I–V. Breaking it in time adds 24 hours to the catch window.' },
  { zh: '每届重打精英，过 V 后可捕获一只异色阿尔宙斯，每球 1%。从当周三种属性中选一种，确认后不能更改。',
    en: 'Clear Elite V again each event to catch one Shiny Arceus at 1% per ball. Choose one of the three weekly types. Your choice is permanent.' }
] : [
  { zh: '在本体详情中选择“给予石板”。石板会被消耗，阿尔宙斯永久变为对应属性，不能卸下石板复原。每种形态限持有 1 只。',
    en: 'Select Give Plate on the base form’s summary. This consumes the Plate and permanently changes the form. You cannot remove the Plate to revert the change. Limit one per form.' }
]);

function patternRows(language: 'zh' | 'en') {
  const index = pokemonIndex as Record<string, { nameZh: string; nameEn: string }>;
  return patternRegions.map(region => {
    const groups = region.tiers.map((ids: number[], i: number) => {
      const names = ids.map(id => {
        const mon = index[String(id)];
        const label = language === 'en' ? mon.nameEn : mon.nameZh;
        return `${label} #${id}`;
      });
      const chance = patternWeights[i] * 100 / ids.length;
      return names.map(name => `${name} ${chance}%`).join(' / ');
    });
    return `${region[language]}: ${groups.join(' · ')}`;
  });
}

function versionTag(version: string): SecretItem['statusTag'] {
  return { label: `v${version}`, labelEn: `v${version}`, tone: 'neutral' };
}

function megaSteps(): Pair[] {
  const chapters = megaGuide.chapterRaids.filter(raid => raid.dropPolicy === 'perColor');
  const { dropRate, pity, migration } = chapters[0];
  const sources = megaGuide.stones.flatMap(stone => stone.sources);
  const spots = sources.filter(source => source.channel === 'spot');
  const spot = spots[0];
  const heracross = sources.find(source => source.channel === 'wild' && source.stoneKey === 'heracronite')!;
  const capture = megaGuide.mechanics.normalCapture as { ballsPerWin: number; rate: number } & (
    { tier: number; retryTier: number } | { stage: 7; battleTier: number; unlocksTier: number }
  );
  const tiers = ['', 'I', 'II', 'III', 'IV', 'V'];
  const colors = [
    { zh: '普通石', en: 'Regular', curve: pity!.normal },
    { zh: '异色石', en: 'Shiny', curve: pity!.shiny }
  ];
  const checks = spot.pity;
  type Pity = { base: number; firstBoost: number; step: number; guarantee: number };
  const { wildPity, geodePity, official } = megaGuide.mechanics as {
    wildPity?: Record<string, Pity & { expectedDefeats: number }> | null;
    geodePity?: (Pity & { expectedOpens: number }) | null;
    official?: { perBoss: number; build: string; version: string };
  };
  const wild = Object.values(wildPity ?? {}).sort((a, b) => b.base - a.base);
  return [
    { zh: `章节团体战：通关卡洛斯联盟后，旧地区的 ${chapters.length} 场天气团体战每小时判定是否开放。受天气影响的附加地点不一定有首领。天气结束后，剩余离线时间回到原章节。`,
      en: `Chapter raids: after the Kalos League, ${chapters.length} weather raids in earlier regions check availability hourly. Extra locations with the same weather may not host the boss. Remaining offline time returns to the original chapter when the weather ends.` },
    { zh: '每个首领按颜色分开计数。只计仍缺该色石时战胜同色首领的场次，战败不计，掉石只重置该色。使用中的石也算持有。获得普通石后首领必为异色，两色齐全后不再掉石。',
      en: 'Each boss counts wins separately by color. Only wins against that color while missing its stone count. Losses do not count. A drop resets only that color. Stones in use count as owned. With the regular stone, the boss is always Shiny. Drops stop once you own both colors.' },
    ...colors.map(({ zh, en, curve }) => ({
      zh: `${zh}：从零开始，前 ${curve.after} 胜每胜掉率为 ${percent(dropRate)}%，从第 ${curve.after + 1} 胜起每胜加 ${percent(curve.step)} 个百分点。平均 ${curve.expectedWins.toFixed(2)} 胜，最迟第 ${curve.guarantee} 胜必掉。`,
      en: `${en} stone: starting from zero, each of the first ${curve.after} wins has a ${percent(dropRate)}% drop chance. Add ${percent(curve.step)} percentage point per win from win ${curve.after + 1}. Average: ${curve.expectedWins.toFixed(2)} wins. Guaranteed by win ${curve.guarantee}.`
    })),
    { zh: `旧档仅在缺少该首领的分色记录时，用历史总胜场作为普通计数，异色计数取总胜场的 ${percent(migration!.shinyShare)}% 向下取整。已有记录即使为零也保留，下次按继承值加 1 判定。`,
      en: `Only if an older save lacks color counts for that boss, regular starts at total wins and Shiny at ${percent(migration!.shinyShare)}% of those wins rounded down. Existing counts, including zero, stay unchanged. The next win uses the inherited count plus one.` },
    { zh: '超级路卡利欧例外：Ch.90 精练之塔剧情给普通石。联盟后可尔妮战固定异色，胜利必得尚未持有的异色石，不受天气和保底影响。',
      en: 'Mega Lucario is the exception. The Ch.90 Tower of Mastery story gives regular Lucarionite. After the League, Korrina always uses Shiny Mega Lucario. Victory guarantees the missing Shiny stone regardless of weather or pity.' },
    { zh: `定点拾取：${spots.length} 颗石各自计数，同一颗石不分颜色。符合联盟、地点、队伍、时段和天气要求才做有效判定。首次无需等待，之后同一颗石至少间隔 ${spot.gap} 场战斗，等得更久也不补判。`,
      en: `Fixed pickups: each of the ${spots.length} stones has one counter shared by both colors. Only checks that meet the League, location, party, time and weather requirements count. The first check needs no wait. Later checks for that stone require at least ${spot.gap} battles between them. Waiting longer does not bank extra checks.` },
    ...(checks ? [{ zh: `从零开始，前 ${checks.after} 次有效判定每次有 ${percent(spot.rate!)}% 概率出现拾取点，从第 ${checks.after + 1} 次起每次加 ${percent(checks.step)} 个百分点。平均 ${checks.expectedChecks.toFixed(2)} 次有效判定，最迟第 ${checks.guarantee} 次必出现。`,
      en: `From zero, each of the first ${checks.after} eligible checks has a ${percent(spot.rate!)}% chance to spawn a pickup. Add ${percent(checks.step)} percentage points per check from check ${checks.after + 1}. Average: ${checks.expectedChecks.toFixed(2)} eligible checks. Guaranteed by check ${checks.guarantee}.` }] : []),
    { zh: '未出现时只增加该石的计数。拾取点出现时立即清零，拾取时不再判定。该石待拾取或两色齐全时暂停判定，不影响其他石。',
      en: 'A miss increments only that stone’s counter. It resets when the pickup appears. Collecting it grants no extra check. Pending pickups and owning both colors block checks for that stone only.' },
    { zh: '旧档保留该石已有的定点计数和待拾取颜色。缺少计数时，已获得任一颜色就从零开始；两色都没有才沿用该石的旧判定次数，缺失按零计，不用总战斗数。',
      en: 'Older saves keep existing pickup counters and pending colors. If the counter is missing, owning either color starts it at zero. With neither color, use that stone’s old check count or zero if absent, never total battles.' },
    ...(wild.length ? [
      { zh: '野生掉石：只计符合条件的击败。未出石累计一次，出石清零。喷火龙 X、Y 共用计数，保底不指定石种或颜色。',
        en: 'Wild drops: each eligible defeat without a stone adds one miss. A drop resets the count. Charizard X and Y share one counter. The guarantee does not specify a stone or color.' },
      ...wild.map(p => ({
        zh: `基础掉率 ${percent(p.base)}%，第 ${p.firstBoost} 次起每次加 ${percent(p.step)} 个百分点。平均击败 ${p.expectedDefeats.toFixed(2)} 只，最迟第 ${p.guarantee} 只出石。`,
        en: `Base chance: ${percent(p.base)}%. Add ${percent(p.step)} percentage points per defeat from defeat ${p.firstBoost}. Average: ${p.expectedDefeats.toFixed(2)} defeats. Guaranteed by defeat ${p.guarantee}.`
      }))
    ] : [{ zh: '野生掉石：每次符合条件的击败独立判定，没有保底。', en: 'Wild drops: each eligible defeat rolls independently, without pity.' }]),
    { zh: `通关卡洛斯联盟后，只有白天（含清晨）在城都 Ch.16 的 33 号道路或 Ch.21 的 42 号道路击败野生赫拉克罗斯，才有机会掉石，基础掉率为 ${percent(heracross.rate!)}%。朋友狩猎在虫系或格斗系轮换日的夜晚能遇到赫拉克罗斯，但不掉石。`,
      en: `After the Kalos League, wild Heracross can drop its stone at a base rate of ${percent(heracross.rate!)}% only by day (including morning) on Johto Route 33 (Ch.16) or Route 42 (Ch.21). Night encounters in Friend Safari on Bug or Fighting days cannot drop the stone.` },
    ...(geodePity ? [{
      zh: `通关卡洛斯联盟后，至尊晶洞出石基础概率为 ${percent(geodePity.base)}%，第 ${geodePity.firstBoost} 个起每个加 ${percent(geodePity.step)} 个百分点。平均开 ${geodePity.expectedOpens.toFixed(2)} 个，最迟第 ${geodePity.guarantee} 个出石。三石共用计数，出石清零。`,
      en: `After the Kalos League, Supreme Geodes start at ${percent(geodePity.base)}%. Add ${percent(geodePity.step)} percentage points per opening from geode ${geodePity.firstBoost}. Average: ${geodePity.expectedOpens.toFixed(2)} openings. Guaranteed by geode ${geodePity.guarantee}. Any of the three stones resets the shared counter.`
    }] : []),
    { zh: '传说超级团体战：通关卡洛斯联盟并持有对应基础种后，可在巴黎时间周二挑战。当周首领以游戏内活动页为准。',
      en: 'Legendary Mega Raids: clear the Kalos League and own the matching base species to battle on Tuesday (Paris time). Check the in-game event page for this week’s boss.' },
    ...(official?.build === megaGuide.build && official.version === megaGuide.gameVersion ? [{
      zh: `每位首领有 ${official.perBoss} 只官方推荐宝可梦，来自精英通关队伍，名单不代表求解排名。`,
      en: `Each boss has ${official.perBoss} official suggestions from successful Elite teams. The list is not a solver ranking.`
    }] : []),
    ...(capture && 'stage' in capture ? [
    'pity' in capture ? { zh: megaGuide.mechanics.normalCaptureZh, en: megaGuide.mechanics.normalCaptureEn }
    : { zh: `先挑战独立的普通形态捕获战，战斗参数与精英 ${tiers[capture.battleTier]} 相同。胜利后可投 ${capture.ballsPerWin} 球，捕获率为 ${percent(capture.rate)}%。失败须重打捕获战，没有保底。捕获成功才解锁精英 ${tiers[capture.unlocksTier]}，不发超级石。`,
      en: `Start with a separate capture battle using Elite ${tiers[capture.battleTier]} battle stats. Each win gives ${capture.ballsPerWin} throw with a ${percent(capture.rate)}% chance to catch the normal form. Retry the capture battle after a miss. There is no guaranteed catch. Only a successful catch unlocks Elite ${tiers[capture.unlocksTier]}. No Mega Stone is awarded.` },
      { zh: '精英 I、II、IV 各给 1 枚主属性至尊宝石，III 给头像框。V 给副属性至尊宝石并解锁独立的异色捕获战。旧档已领精英 I 捕获奖励的首领保留原进度。',
        en: 'Elite I, II and IV each award a primary-type Supreme Gem. III awards a profile frame. V awards a secondary-type Supreme Gem and unlocks a separate Shiny capture battle. Older saves keep progress for bosses with a claimed Elite I catch reward.' },
      ...(guideFixes ? [{
        zh: '0.6.27 起，首次通关精英 III 即可获得头像框，无需在活动当天打开头像框页。奖励顺序和战斗参数不变。',
        en: 'Since 0.6.27, your first Elite III clear grants the profile frame even if you never open the frame page that day. Reward order and battle stats are unchanged.'
      }] : [])
  ] : capture ? [{ zh: `每次击败精英 ${tiers[capture.tier]} 后可投 ${capture.ballsPerWin} 球，普通形态捕获率为 ${percent(capture.rate)}%。失败只记胜利，必须重新击败精英 ${tiers[capture.retryTier]} 才能再投，没有保底。捕获成功才获得普通形态并解锁精英 II，不发超级石。`,
      en: `Each Elite ${tiers[capture.tier]} win gives ${capture.ballsPerWin} throw with a ${percent(capture.rate)}% chance to catch the regular form. A failed throw records only the win. Defeat Elite ${tiers[capture.retryTier]} again to retry. There is no guaranteed catch. Only a successful catch grants the form and unlocks Elite II. No Mega Stone is awarded.` },
    { zh: '精英 II、IV 各给 1 枚主属性至尊宝石，III 给相框。V 给副属性至尊宝石并解锁独立的异色捕获战，仍需另行捕获。',
      en: 'Elite II and IV each award a primary-type Supreme Gem. III awards a frame. V awards a secondary-type Supreme Gem and unlocks a separate Shiny capture battle. You still need to catch the Shiny form.' }] : [])
  ];
}

const mega = localizedSteps(megaSteps());
const SECRETS: SecretItem[] = [
  // 1. 石碑门扉谜题（6 处）
  {
    id: 'riddle-regirock',
    category: 'riddles',
    title: '雷吉洛克（#377）石碑门',
    titleEn: 'Regirock (#377) Tablet Door',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: '沙漠遗迹（Ch.37 111号道路附近）',
    locationEn: 'Desert Ruins (near Ch.37 Route 111)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠁ ⠋⠊⠛⠓⠞⠊⠝⠛ ⠏⠕⠅⠑⠍⠕⠝',
    cipherMeaning: 'A Fighting Pokémon（一只格斗属性宝可梦）',
    cipherMeaningEn: 'A Fighting Pokémon',
    prereq: '获得丰缘平衡徽章',
    prereqEn: 'Earn the Hoenn Balance Badge',
    method: [
      '将任意一只格斗属性宝可梦放入冒险队伍。',
      '进入沙漠遗迹石碑房间，点击「展示宝可梦」并选择该格斗属性宝可梦。',
      '门永久开启，即可挑战雷吉洛克。'
    ],
    methodEn: [
      'Put any Fighting-type Pokémon in your adventure party.',
      'Enter the Desert Ruins tablet room, click "Show Pokémon", and select that Fighting-type Pokémon.',
      'The door opens permanently, unlocking the Regirock encounter.'
    ],
    note: '选错宝可梦无惩罚，可重复尝试。',
    noteEn: 'No penalty for picking the wrong Pokémon; you may retry freely.',
    pokemonIds: [377]
  },
  {
    id: 'riddle-regice',
    category: 'riddles',
    title: '雷吉艾斯（#378）石碑门',
    titleEn: 'Regice (#378) Tablet Door',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: '小岛横穴（105-106号水路附近）',
    locationEn: 'Island Cave (near Routes 105–106)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠺⠁⠊⠞',
    cipherMeaning: 'Wait（等待）',
    cipherMeaningEn: 'Wait',
    prereq: '获得丰缘拳击徽章',
    prereqEn: 'Earn the Hoenn Knuckle Badge',
    method: [
      '进入小岛横穴石碑房间，不要选择展示宝可梦。',
      '点击「等待」按钮，保持在房间内等待满 120 秒（2 分钟）。',
      '倒计时结束后门会自动开启。'
    ],
    methodEn: [
      'Enter the Island Cave tablet room without showing any Pokémon.',
      'Click the "Wait" button and stay in the room for 120 seconds (2 minutes).',
      'Once the timer completes, the door opens automatically.'
    ],
    pokemonIds: [378]
  },
  {
    id: 'riddle-registeel',
    category: 'riddles',
    title: '雷吉斯奇鲁（#379）石碑门',
    titleEn: 'Registeel (#379) Tablet Door',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: '古代墓穴（120号道路附近）',
    locationEn: 'Ancient Tomb (near Route 120)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠁ ⠋⠇⠽⠊⠝⠛ ⠏⠕⠅⠑⠍⠕⠝',
    cipherMeaning: 'A Flying Pokémon（一只飞行属性宝可梦）',
    cipherMeaningEn: 'A Flying Pokémon',
    prereq: '获得丰缘羽毛徽章',
    prereqEn: 'Earn the Hoenn Feather Badge',
    method: [
      '将任意一只飞行属性宝可梦放入冒险队伍。',
      '进入古代墓穴石碑房间，点击「展示宝可梦」并选择该飞行属性宝可梦。',
      '门永久开启，即可挑战雷吉斯奇鲁。'
    ],
    methodEn: [
      'Put any Flying-type Pokémon in your adventure party.',
      'Enter the Ancient Tomb tablet room, click "Show Pokémon", and select that Flying-type Pokémon.',
      'The door opens permanently, unlocking the Registeel encounter.'
    ],
    pokemonIds: [379]
  },
  {
    id: 'riddle-regigigas',
    category: 'riddles',
    title: '雷吉奇卡斯（#486）神殿门',
    titleEn: 'Regigigas (#486) Temple Door',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: '雪峰神殿（冰河徽章附近）',
    locationEn: 'Snowpoint Temple (near Icicle Badge)',
    cipherType: '盲文',
    cipherTypeEn: 'Braille',
    cipherText: '⠞⠓⠑ ⠞⠓⠗⠑⠑ ⠛⠊⠁⠝⠞⠎',
    cipherMeaning: 'The three giants（三尊巨人）',
    cipherMeaningEn: 'The three giants',
    prereq: '通关神奥联盟，且已捕获丰缘三神柱',
    prereqEn: 'Clear Sinnoh League & catch Regirock, Regice, and Registeel',
    method: [
      '在冒险队伍中同时携带雷吉洛克（#377）、雷吉艾斯（#378）与雷吉斯奇鲁（#379）。',
      '进入雪峰神殿石碑房间，点击「展示宝可梦」并选择三者中任意一只。',
      '系统校验全队集齐三神柱后开启神殿大门。'
    ],
    methodEn: [
      'Carry Regirock (#377), Regice (#378), and Registeel (#379) together in your adventure party.',
      'Enter the Snowpoint Temple tablet room, click "Show Pokémon", and select any of the three.',
      'Once the game verifies all three giants in your party, the temple door opens.'
    ],
    pokemonIds: [486, 377, 378, 379]
  },
  {
    id: 'riddle-keldeo',
    category: 'riddles',
    title: '凯路迪欧（#647）石碑门',
    titleEn: 'Keldeo (#647) Tablet Door',
    region: '合众',
    regionEn: 'Unova',
    location: '雪花湿地',
    locationEn: 'Moor of Icirrus',
    cipherType: '未知图腾文字',
    cipherTypeEn: 'Unown Script',
    cipherText: 'THE THREE SWORDS',
    cipherMeaning: 'The three swords（三把圣剑）',
    cipherMeaningEn: 'The three swords',
    prereq: '通关合众联盟，且已捕获三圣剑',
    prereqEn: 'Clear Unova League & catch the Three Swords of Justice',
    method: [
      '在冒险队伍中同时携带勾帕路翁（#638）、代拉基翁（#639）与毕力吉翁（#640）。',
      '进入雪花湿地石碑房间，点击「展示宝可梦」并选择三者中任意一只。',
      '系统校验全队集齐三圣剑后开启门扉。'
    ],
    methodEn: [
      'Carry Cobalion (#638), Terrakion (#639), and Virizion (#640) together in your party.',
      'Enter the Moor of Icirrus tablet room, click "Show Pokémon", and select any of the three.',
      'The door opens once all three Swords of Justice are verified in your party.'
    ],
    note: '石碑以像素风未知图腾字母图形显示英文。',
    noteEn: 'The tablet renders English text using pixel-art Unown glyph sprites.',
    pokemonIds: [647, 638, 639, 640]
  },
  {
    id: 'riddle-landorus',
    category: 'riddles',
    title: '土地云（#645）祠堂门',
    titleEn: 'Landorus (#645) Shrine Door',
    region: '合众',
    regionEn: 'Unova',
    location: '丰饶之祠',
    locationEn: 'Abundant Shrine',
    cipherType: '未知图腾文字',
    cipherTypeEn: 'Unown Script',
    cipherText: 'THE WIND AND THE LIGHTNING',
    cipherMeaning: 'The wind and the lightning（风与雷电）',
    cipherMeaningEn: 'The wind and the lightning',
    prereq: '通关合众联盟，且已捕获龙卷云与雷电云',
    prereqEn: 'Clear Unova League & catch Tornadus and Thundurus',
    method: [
      '在冒险队伍中同时携带龙卷云（#641）与雷电云（#642）。',
      '进入丰饶之祠石碑房间，点击「展示宝可梦」并选择其中任意一只。',
      '门开启后可挑战土地云，并解锁后续 14 号道路现形镜掉落。'
    ],
    methodEn: [
      'Carry Tornadus (#641) and Thundurus (#642) together in your party.',
      'Enter the Abundant Shrine tablet room, click "Show Pokémon", and select either one.',
      'Opening the door unlocks Landorus and subsequent Reveal Glass drops on Route 14.'
    ],
    pokemonIds: [645, 641, 642]
  },

  // 2. 隐藏机关与遮蔽剧情
  {
    id: 'mech-black-market',
    category: 'mechanics',
    title: '火箭队黑市（游戏城海报机关）',
    titleEn: 'Team Rocket Black Market (Poster Switch)',
    region: '全地区',
    regionEn: 'All Regions',
    location: '活动 › 游戏城背景墙',
    locationEn: 'Activities › Game Corner Back Wall',
    prereq: '解锁游戏城且处于官方开放期',
    prereqEn: 'Unlock Game Corner while Black Market is enabled',
    statusTag: { label: '当前版本已关闭', labelEn: 'Disabled in Current Build', tone: 'warn' },
    method: [
      '进入「游戏城」，观察舞台上方写有“大奖：柜台兑换多边兽”的海报（每隔 7 秒轻微晃动）。',
      '点击海报将其掀起，此时提示“咦？海报没贴牢……后面有个按钮！”。',
      '在 5 秒内点击海报背后的红色开关按钮，触发火箭队手下对话后即解锁「社交 › 黑市」。'
    ],
    methodEn: [
      'Inside the Game Corner, watch the Porygon prize poster above the stage (it subtly shakes every 7 seconds).',
      'Click the poster to peel it back and reveal a hidden button behind it.',
      'Click the red switch within 5 seconds to trigger the Rocket Grunt scene and unlock "Social › Black Market".'
    ],
    note: '当前版本黑市已关闭，游戏内会提示“海报后面的通道被砌死了 / 黑市关门了”。',
    noteEn: 'The Black Market is closed in the current version; the game reports the passage behind the poster is bricked shut.',
    pokemonIds: [137]
  },
  {
    id: 'mech-silph-scope',
    category: 'mechanics',
    title: '宝可梦塔幽灵与嘎啦嘎啦显形',
    titleEn: 'Pokémon Tower Ghosts & Marowak Reveal',
    region: '关都',
    regionEn: 'Kanto',
    location: 'Ch.5 宝可梦塔 ↔ Ch.6 火箭队基地',
    locationEn: 'Ch.5 Pokémon Tower ↔ Ch.6 Team Rocket Hideout',
    prereq: '推进主线至 Ch.5 宝可梦塔',
    prereqEn: 'Reach Ch.5 Pokémon Tower',
    method: [
      '初次进入 Ch.5 宝可梦塔时，幽灵系野生宝可梦与山顶的 Lv.45 嘎啦嘎啦处于隐蔽遮蔽状态。',
      '在 Ch.6 火箭队基地取得「西尔佛检视镜」。',
      '返回 Ch.5 宝可梦塔，幽灵系宝可梦显形后可捕获。击败塔顶的剧情幽灵后获赠 Lv.30 卡拉卡拉。其他普通野生路线不需要检视镜。'
    ],
    methodEn: [
      'On your first visit to Ch.5 Pokémon Tower, wild Ghost-types and the summit Lv.45 Marowak are veiled.',
      'Get the Silph Scope at the Ch.6 Team Rocket Hideout.',
      'Return to Ch.5 Pokémon Tower to reveal and catch Ghost types. Defeat the story ghost at the summit for a Lv.30 Cubone. Other regular wild routes do not require the Scope.'
    ],
    pokemonIds: [92, 93, 105, 104]
  },
  {
    id: 'mech-devon-scope',
    category: 'mechanics',
    title: '119 / 120 / 123 号道路隐形变隐龙',
    titleEn: 'Hidden Kecleon on Routes 119 / 120 / 123',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: 'Ch.38 119号 / 120号 / 123号道路',
    locationEn: 'Ch.38 Routes 119 / 120 / 123',
    prereq: '推进主线至 Ch.38 羽毛徽章',
    prereqEn: 'Reach Ch.38 (Feather Badge)',
    method: [
      '变隐龙（#352）在上述三条道路默认隐形，不会出现在常规遇敌中。',
      '在 Ch.38 的 120号道路触发大吾展示得文侦测镜的剧情。',
      '解锁后即可在 119、120、123 号道路遇到变隐龙。紫堇市游戏城兑换是另一条获取途径。'
    ],
    methodEn: [
      'Kecleon (#352) stays invisible on Routes 119, 120, and 123 and does not spawn normally.',
      'Meet Steven on Ch.38 Route 120 to trigger the Devon Scope event.',
      'Then look for Kecleon on Routes 119, 120 and 123. The Mauville Game Corner is a separate redemption option.'
    ],
    link: '/reference/casino', linkLabel: '查看游戏城兑换', linkLabelEn: 'View Game Corner prizes',
    pokemonIds: [352]
  },
  {
    id: 'mech-shoal-tide',
    category: 'mechanics',
    title: '浅滩洞窟潮汐与「冰之间」',
    titleEn: 'Shoal Cave Tides & Ice Room',
    region: '丰缘',
    regionEn: 'Hoenn',
    location: 'Ch.40 浅滩洞窟 · 冰之间',
    locationEn: 'Ch.40 Shoal Cave · Ice Room',
    prereq: '推进至 Ch.40 心灵徽章',
    prereqEn: 'Reach Ch.40 (Mind Badge)',
    method: [
      '浅滩洞窟的潮汐每 3 小时在涨潮与退潮之间切换一次（地图和顶部状态栏会显示下次退潮时间）。',
      '仅在「退潮」时段可进入隐藏区域「冰之间」。',
      '退潮进入冰之间可遇到冰系宝可梦，并有 10% 概率掉落丑丑鱼的进化道具「美丽鳞片」。'
    ],
    methodEn: [
      'Shoal Cave tides alternate between High Tide and Low Tide every 3 hours (countdown shown on map/HUD).',
      'The hidden Ice Room is only accessible during Low Tide.',
      'Inside the Ice Room you can encounter Ice-types and farm Prism Scale (10% drop) to evolve Feebas.'
    ],
    pokemonIds: [361, 363, 349, 350]
  },
  {
    id: 'mech-roadblock',
    category: 'mechanics',
    title: '挡路机关与暴鲤龙静态剧情',
    titleEn: 'Roadblock Encounters & Red Gyarados',
    region: '关都 / 城都',
    regionEn: 'Kanto / Johto',
    location: 'Ch.5 12号道路、Ch.18 36号道路、Ch.21 愤怒之湖',
    locationEn: 'Ch.5 Route 12, Ch.18 Route 36, Ch.21 Lake of Rage',
    prereq: '推进至对应主线章节',
    prereqEn: 'Reach the corresponding story chapters',
    method: [
      '卡比兽（#143）：关都 Ch.5 12号道路（与 16 号道路）触发静态对战后捕获。',
      '树才怪（#185）：城都 Ch.18 36号道路挡路的“奇怪的树”，触发战斗后捕获。',
      '红色暴鲤龙（#130）：城都 Ch.21 愤怒之湖在雷暴天气下触发，必定为异色（Lv.58）。'
    ],
    methodEn: [
      'Snorlax (#143): Static roadblock battle on Kanto Ch.5 Route 12 (and Route 16).',
      'Sudowoodo (#185): Static "weird tree" encounter on Johto Ch.18 Route 36.',
      'Red Gyarados (#130): Guaranteed Shiny static encounter (Lv.58) at Ch.21 Lake of Rage during Storm weather.'
    ],
    pokemonIds: [143, 185, 130]
  },

  {
    id: 'world-trade',
    category: 'mechanics',
    region: '全地区', regionEn: 'All regions',
    location: '世界交换板', locationEn: 'World Trade board',
    prereq: '报价可见不代表可以成交，仍须满足物种、地区和任务条件。',
    prereqEn: 'Visible offers still require species, region and quest eligibility.',
    statusTag: versionTag(worldTrade.sourceVersion),
    ...(useMarket ? {
      title: '交易市场：普通交换、异色交换和愿望单',
      titleEn: 'Trade Market: regular trades, Shiny trades and wishes',
      link: '/reference/trade-market', linkLabel: '查看行情和交换需求', linkLabelEn: 'Check market conditions and trade demand'
    } : {
      title: playerRates ? '世界训练家交换：系统报价、异色挂单和神秘异色' : '世界训练家交换：报价、神秘异色和每日限额',
      titleEn: playerRates ? 'World Trainer trades: board offers, Shiny listings and Mystery Shinies' : 'World Trainer trades: offers, Mystery Shinies and daily limits'
    }),
    ...localizedSteps(offerSteps),
    pokemonIds: []
  },
  {
    id: 'quest-trade',
    category: 'mechanics',
    title: '任务宝可梦：换入、送出和异色限制',
    titleEn: 'Quest Pokémon: receiving, sending and Shiny restrictions',
    region: '全地区', regionEn: 'All regions',
    location: '世界交换板', locationEn: 'World Trade board',
    prereq: '以下限制仅针对任务宝可梦。',
    prereqEn: 'These restrictions apply specifically to quest Pokémon.',
    ...localizedSteps(questTradeSteps),
    pokemonIds: [442, 479, 636, 610, 17201, 132]
  },
  // 3. 特殊条件收集与形态
  {
    id: 'col-deoxys',
    category: 'collection',
    title: '代欧奇希斯（#386）普通形态分配与异色周轮换',
    titleEn: 'Deoxys (#386): regular encounters and weekly Shiny forms',
    region: '丰缘', regionEn: 'Hoenn',
    location: '诞生之岛', locationEn: 'Birth Island',
    prereq: '持有诞生之岛船票。异色轮换按 UTC 周一计算，不按巴黎周二计算。',
    prereqEn: 'Obtain an Aurora Ticket. Shiny forms rotate on Monday UTC, not Tuesday in Paris.',
    ...localizedSteps(deoxysSteps),
    pokemonIds: deoxysForms.map(form => form.id)
  },
  {
    id: 'col-genesect',
    category: 'collection',
    title: '盖诺赛克特（#649）卡带与异色捕获战',
    titleEn: 'Genesect (#649): Drives and Shiny capture battles',
    region: '合众', regionEn: 'Unova',
    location: 'P2 实验室', locationEn: 'P2 Laboratory',
    prereq: '先捕获本体，再挑战本体精英。',
    prereqEn: 'Catch base Genesect before its Elite challenges.',
    ...localizedSteps(genesectSteps),
    pokemonIds: [649, ...genesectDrives.map(d => d.id)]
  },
  {
    id: 'col-spiritomb',
    category: 'collection',
    title: '花岩怪（#442）108 个灵魂封印',
    titleEn: 'Spiritomb (#442) & 108 Spirits',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: 'Ch.52 209号道路 · 灵魂之塔',
    locationEn: 'Ch.52 Route 209 · Hallowed Tower',
    prereq: '捕齐全部 16 种幽灵宝可梦图鉴，推进至神奥 Ch.52，收集 108 个灵魂',
    prereqEn: 'Register all 16 Ghost-type species in Pokédex, reach Sinnoh Ch.52 & collect 108 Souls',
    method: [
      '先捕获下列 16 种指定的幽灵系宝可梦（鬼斯、鬼斯通、耿鬼、梦妖、梦妖魔、勾魂眼、怨影娃娃、诅咒娃娃、夜巡灵、彷徨夜灵、黑夜魔灵、脱壳忍者、飘飘球、随风球、雪妖女、洛托姆）。',
      '在神奥普通野战中战胜幽灵系宝可梦，每场有 20% 概率掉落 1 个灵魂。定点战、训练家战、传说区域不计。可在夜晚前往 Ch.50 森之洋馆或 Ch.52 迷失塔。',
      '集齐 108 个灵魂后，夜晚前往 Ch.52 灵魂之塔挑战 Lv.30 花岩怪。完成任务后不再掉落灵魂。夜晚可在 209号道路遇到花岩怪，Ch.102 朋友狩猎则需轮到幽灵系或恶系。'
    ],
    methodEn: [
      'First register Gastly, Haunter, Gengar, Misdreavus, Mismagius, Sableye, Shuppet, Banette, Duskull, Dusclops, Dusknoir, Shedinja, Drifloon, Drifblim, Froslass and Rotom.',
      'Win regular wild battles against Ghost types in Sinnoh for a 20% chance of one Soul per battle. Static battles, Trainers and Legendary zones do not count. Try Ch.50 Old Chateau or Ch.52 Lost Tower at night.',
      'With 108 Souls, visit Ch.52 Hallowed Tower at night to fight Lv.30 Spiritomb. Souls stop dropping after the quest. Find Spiritomb on Route 209 at night or on Ghost or Dark days in Ch.102 Friend Safari.'
    ],
    note: '未集齐 16 种幽灵图鉴前不会掉灵魂；未满 108 颗灵魂或白天时段均无法触发灵魂之塔静态战。',
    noteEn: 'Souls do not drop before all 16 Ghost-types are registered; Tower battle requires Night and 108 Souls.',
    link: '/guide/farming?tab=soul',
    linkLabel: '查看神奥各图刷花岩怪灵魂效率排行 →',
    linkLabelEn: 'View Spiritomb Soul Farming Efficiency Table →',
    pokemonIds: [442]
  },
  {
    id: 'col-rotom',
    category: 'collection',
    title: '洛托姆（#479）及 5 种电器形态',
    titleEn: 'Rotom (#479) & 5 Appliance Forms',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: 'Ch.50 森之洋馆 + 5 处神奥特定地点',
    locationEn: 'Ch.50 Old Chateau + 5 Sinnoh Locations',
    prereq: '需先在森之洋馆捕获基础洛托姆',
    prereqEn: 'Catch base Rotom in Old Chateau first',
    method: [
      '第 1 步（本体）：在「夜晚」前往 Ch.50 森之洋馆，触发电视机静态遭遇捕获 Lv.20 洛托姆（#479）。',
      '先捕获 #479 后，在以下地点满足天气和时段条件时，有 25% 概率触发对应电器形态的定点战：',
      '• 旋转（风扇 #47904）：Ch.50 山谷发电厂 + 雷暴。',
      '• 清洗（洗衣机 #47902）：Ch.53 213号道路 + 下雨或雷暴。',
      '• 切割（割草机 #47905）：Ch.53 自豪的后院 + 白天。',
      '• 结冰（冰箱 #47903）：Ch.56 217号道路 + 夜晚 + 暴风雪。',
      '• 加热（微波炉 #47901）：Ch.66 227号道路 + 大晴天或火山灰。',
      '完成各自任务后才开放对应的野生遭遇。加热形态在 227号道路白天需大晴天或火山灰，夜晚仅限火山灰。电器形态可在培育屋孵出同形态。'
    ],
    methodEn: [
      'Step 1 (Base): Visit Ch.50 Old Chateau at Night to battle & catch Lv.20 Rotom (#479).',
      'After catching #479, meet each location’s conditions for a 25% chance of its static appliance encounter:',
      '• Fan (#47904): Ch.50 Valley Windworks + Storm.',
      '• Wash (#47902): Ch.53 Route 213 + Rain or Storm.',
      '• Mow (#47905): Ch.53 Trophy Garden + Day.',
      '• Frost (#47903): Ch.56 Route 217 + Night + Blizzard.',
      '• Heat (#47901): Ch.66 Route 227 + Sunny or Volcanic Ash.',
      'Each quest unlocks its own wild encounters. On Route 227, wild Heat Rotom requires Sun or Ash by day and Ash at night. Appliance forms hatch in their own form at the Day Care.'
    ],
    pokemonIds: [479, 47901, 47902, 47903, 47904, 47905]
  },
  {
    id: 'col-unown',
    category: 'collection',
    title: '未知图腾（#201）全 28 形态刷新规律',
    titleEn: 'Unown (#201) — All 28 Form Spawn Rules',
    region: '城都 / 神奥',
    regionEn: 'Johto / Sinnoh',
    location: '城都 · 阿露福遗迹 / 神奥 · 随意遗迹',
    locationEn: 'Johto · Ruins of Alph / Sinnoh · Solaceon Ruins',
    prereq: '解锁任意一座遗迹路线',
    prereqEn: 'Unlock either Ruins zone',
    method: [
      kalosDexUpdate ? '持有任一形态即可在游戏图鉴总进度圈计入未知图腾。登记任一异色形态即可点亮城都异色图鉴，多个字母只计 1 种。' : '城都图鉴按 A 形态（#201）判定，其他形态不能代替 A。',
      '各形态的出现条件如下：',
      '• 全天基础（15 种）：A ~ O（其中 K ~ O 仅在白天出现，夜间会被 P ~ T 替代）。',
      '• 夜晚专属（5 种）：P ~ T。',
      '• 下雨 / 雷暴天气（4 种）：U ~ X。',
      '• 雷暴天气专属（4 种）：Y、Z、!、?（随意遗迹白天明确屏蔽 ! 与 ?）。'
    ],
    methodEn: [
      kalosDexUpdate ? 'Owning any form counts Unown on the Pokédex progress ring. Any Shiny form also counts toward the Johto Shiny Dex, once across all letters.' : 'Only Unown A (#201) counts for this species in the Johto Pokédex.',
      'Time and weather determine which forms can appear:',
      '• Base Pool (15): A–O (K–O spawn during Day only; replaced by P–T at Night).',
      '• Night Exclusive (5): P–T.',
      '• Rain / Storm Weather (4): U–X.',
      '• Storm Exclusive (4): Y, Z, !, ? (! and ? are blocked at Day in Solaceon Ruins).'
    ],
    note: '集齐全部 28 种形态可解锁城都成就边框「未知图腾」。',
    noteEn: 'Collecting all 28 forms unlocks the Johto achievement border.',
    pokemonIds: [201]
  },
  {
    id: 'col-spiky-pichu',
    category: 'collection',
    title: '刺刺耳皮丘（#17201）培育屋 1% 隐藏形态',
    titleEn: 'Spiky-eared Pichu (#17201) — 1% Day Care Form',
    region: '城都 / 培育屋',
    regionEn: 'Johto / Day Care',
    location: '培育屋孵蛋（皮卡丘 / 雷丘亲代）',
    locationEn: 'Day Care Hatching (Pikachu / Raichu Parent)',
    prereq: '在培育屋放入皮卡丘（#025）或雷丘（#026）',
    prereqEn: 'Deposit Pikachu (#025) or Raichu (#026) at Day Care.',
    statusTag: { label: '单存档限 1 只 · 不可交易', labelEn: '1 Per Save · Untradeable', tone: 'warn' },
    method: [
      '皮卡丘（#025）或雷丘（#026）在培育屋产下的皮丘蛋，每次有 1% 概率孵出刺刺耳皮丘（#17201）。',
      '刺刺耳皮丘不可进化，也不能在培育屋产蛋。',
      '每份存档只能持有 1 只，不可在线交易。重复孵出时转为家族经验。'
    ],
    methodEn: [
      'Pichu eggs laid by Pikachu (#025) or Raichu (#026) at Day Care have a 1% chance to hatch Spiky-eared Pichu (#17201).',
      'Spiky-eared Pichu cannot evolve and cannot lay eggs at Day Care.',
      'You can keep one per save and cannot trade it online. Duplicate hatches give family XP.'
    ],
    noteId: 'day-care-prices',
    ...dayCareNote(),
    pokemonIds: [17201, 25, 26, 132]
  },
  {
    id: 'col-manaphy',
    category: 'collection',
    title: '玛纳霏（#490）与霏欧纳（#489）',
    titleEn: 'Manaphy (#490) & Phione (#489)',
    region: '神奥',
    regionEn: 'Sinnoh',
    location: 'Ch.59 220号 / Ch.60 223号 / Ch.66 226号水路',
    locationEn: 'Ch.59 Route 220 / Ch.60 Route 223 / Ch.66 Route 226',
    prereq: specialNotes(490)!.zh,
    prereqEn: specialNotes(490)!.en,
    method: [
      '每次经过上述任一水路，有 70% 概率触发道具事件。满足条件后首次触发必得第一颗玛纳霏的蛋，送入培育屋孵化。',
      secondEgg.zh, eggColor.zh,
      '将孵出的玛纳霏（或霏欧纳）放进培育屋与百变怪配对，下出的蛋必定为霏欧纳（#489）。'
    ],
    methodEn: [
      'Each visit to one of these routes has a 70% chance of an item event. The first eligible event guarantees a Manaphy Egg. Hatch it at Day Care.',
      secondEgg.en, eggColor.en,
      'Breeding Manaphy (or Phione) with Ditto always produces Phione (#489) Eggs.'
    ],
    pokemonIds: [490, 489]
  },
  {
    id: 'col-larvesta',
    category: 'collection',
    title: '燃烧虫（#636）沙海太阳蛋',
    titleEn: 'Larvesta (#636) Desert Sun Egg',
    region: '合众',
    regionEn: 'Unova',
    location: 'Ch.70 荒野名胜区',
    locationEn: 'Ch.70 Desert Resort',
    prereq: '通关合众联盟',
    prereqEn: 'Clear Unova League',
    method: [
      '击败合众联盟冠军后，在「大晴天」天气下前往 Ch.70 荒野名胜区。',
      '首次同时满足联盟和天气条件时，必得燃烧虫的蛋。此前不符合条件的到访不计。蛋送入培育屋，孵化器满时排队。',
      '完成蛋任务后，白天大晴天可在荒野名胜区遇到燃烧虫。Ch.102 朋友狩猎需在火系或虫系日的白天前往。火神蛾（#637）也需要先完成这项任务。'
    ],
    methodEn: [
      'After beating the Unova League, visit Ch.70 Desert Resort during Harsh Sunlight.',
      'The first visit meeting both the League and weather requirements guarantees a Larvesta Egg. Earlier visits do not count. The Egg queues if the Day Care incubator is full.',
      'After the Egg quest, look for Larvesta by day in the sunny Desert Resort, or by day on Fire or Bug days in Ch.102 Friend Safari. Volcarona (#637) shares the quest requirement.'
    ],
    pokemonIds: [636, 637]
  },
  {
    id: 'col-axew',
    category: 'collection',
    title: '牙牙（#610）10 颗断牙巢穴',
    titleEn: 'Axew (#610) — 10 Broken Fangs Lair',
    region: '合众',
    regionEn: 'Unova',
    location: 'Ch.73 吹寄洞穴',
    locationEn: 'Ch.73 Mistralton Cave',
    prereq: '抵达合众 Ch.73 喷射徽章',
    prereqEn: 'Reach Unova Ch.73 (Jet Badge)',
    method: [
      '每次生成 Ch.73 吹寄洞穴路线时，有 10% 概率安排 1 次断牙拾取。每次拾取 1 颗，不按步数或战斗次数判定。',
      '集齐 10 颗断牙后，在洞穴深处触发牙牙（#610）巢穴定点战。',
      '完成巢穴任务后，Ch.102 朋友狩猎需同时满足龙系日、夜晚和下雨。斧牙龙（#611）与双斧战龙（#612）沿用巢穴前置。'
    ],
    methodEn: [
      'Each time the Ch.73 Mistralton Cave route is generated, it has a 10% chance to include one Broken Fang pickup. This is not per step or battle.',
      'Collect 10 Broken Fangs to trigger the static Axew (#610) encounter in the nest.',
      'After the nest quest, visit Ch.102 Friend Safari on a Dragon day at night in Rain. Fraxure (#611) and Haxorus (#612) share the nest prerequisite.'
    ],
    pokemonIds: [610, 611, 612]
  },
  {
    id: 'col-fossils',
    category: 'collection',
    title: '化石与秘密琥珀：选择和复活地点',
    titleEn: 'Fossils and Old Amber: choices and revival locations',
    region: '关都、丰缘、神奥、合众、卡洛斯', regionEn: 'Kanto, Hoenn, Sinnoh, Unova and Kalos',
    location: '博物馆与研究所', locationEn: 'Museums and labs',
    prereq: '取得对应化石或秘密琥珀。卡洛斯可当场选择。',
    prereqEn: 'Obtain the matching fossil or Old Amber. Kalos offers an immediate choice.',
    method: [
      '关都：Ch.1 深灰博物馆取得秘密琥珀（化石翼龙）。Ch.2 月见山二选一：贝壳化石（菊石兽）或甲壳化石（化石盔）。都在 Ch.7 红莲岛研究所复活。',
      '丰缘：Ch.37 幻影之塔选择根状化石（触手百合）或爪子化石（太古羽虫），在同章得文公司复活。',
      '神奥：Ch.49 黑金炭坑博物馆选择头盖化石（头盖龙）或盾甲化石（盾甲龙），在馆内复活。',
      '合众：Ch.70 荒野名胜区选择盖子化石（原盖海龟）或羽毛化石（始祖小鸟），返回 Ch.68 七宝博物馆复活。',
      '卡洛斯：Ch.88 闪耀洞窟选择颚之化石（宝宝暴龙）或鳍之化石（冰雪龙），无需另找复活地点。'
    ],
    methodEn: [
      'Kanto: pick up Old Amber (Aerodactyl) at Ch.1 Pewter Museum. Choose the Helix Fossil (Omanyte) or Dome Fossil (Kabuto) at Ch.2 Mt. Moon. Revive them at Ch.7 Cinnabar Lab.',
      'Hoenn: choose the Root Fossil (Lileep) or Claw Fossil (Anorith) at Ch.37 Mirage Tower. Revive it at Devon Corporation in the same chapter.',
      'Sinnoh: choose the Skull Fossil (Cranidos) or Armor Fossil (Shieldon) and revive it at Ch.49 Oreburgh Mining Museum.',
      'Unova: choose the Cover Fossil (Tirtouga) or Plume Fossil (Archen) at Ch.70 Desert Resort. Return to Ch.68 Nacrene Museum for revival.',
      'Kalos: choose the Jaw Fossil (Tyrunt) or Sail Fossil (Amaura) in Ch.88 Glittering Cave. No separate revival trip is needed.'
    ],
    pokemonIds: [138, 140, 142, 345, 347, 408, 410, 564, 566, 696, 698]
  },
  {
    id: 'col-nincada', category: 'collection',
    title: '土居忍士（#290）与美丽空壳', titleEn: 'Nincada (#290) and the Shed Shell',
    region: '丰缘', regionEn: 'Hoenn', location: '进化', locationEn: 'Evolution',
    prereq: '准备两只土居忍士。', prereqEn: 'Obtain two Nincada.',
    method: ['让第一只土居忍士在 Lv.20 进化为铁面忍者，获得美丽空壳。', '对另一只土居忍士使用美丽空壳，获得脱壳忍者。一次进化不会同时得到两只。'],
    methodEn: ['Evolve one Nincada into Ninjask at Lv.20 to get a Shed Shell.', 'Use the Shed Shell on another Nincada for Shedinja. A single evolution does not give both.'],
    pokemonIds: [290, 291, 292]
  },
  {
    id: 'col-arceus',
    category: 'collection',
    title: `阿尔宙斯（#493）与 ${plateForms.length} 种石板形态`,
    titleEn: `Arceus (#493) and ${plateForms.length} Plate Forms`,
    region: '神奥', regionEn: 'Sinnoh',
    location: '世界首领（创世神殿）与地下通道',
    locationEn: 'World Boss (Hall of Origin) and Underground',
    prereq: '通关神奥联盟，解锁世界首领。',
    prereqEn: 'Clear the Sinnoh League to unlock the World Boss.',
    method: [
      '每周五 18:00（巴黎时间）开启世界首领挑战。全服玩家有 3 天时间击破 4 条护盾。破盾后的 24 小时内可尝试捕获阿尔宙斯本体，不能直接捕获石板形态。',
      '世界首领解锁后，若阿尔宙斯已出现或图鉴已有记录，可在地下通道第 25 层及以上挖墙或击败守卫获得石板。',
      ...arceusSteps.method,
      ...(fairyArceus ? [`使用${fairyArceus.plate.zh}可获得${fairyArceus.nameZh}（#${fairyArceus.id}）。制裁光砾随之变为妖精属性。`] : []),
      ...plateRows('zh')
    ],
    methodEn: [
      'The World Boss challenge starts on Fridays at 18:00 Paris time. Players have three days to break all four shield bars. The 24-hour capture window that follows is for base Arceus only.',
      'Once the World Boss is unlocked and Arceus has appeared or is registered in the Pokédex, mine walls or defeat guardians on Underground floor 25 or higher to find Plates.',
      ...arceusSteps.methodEn,
      ...(fairyArceus ? [`Use a ${fairyArceus.plate.en} to obtain ${fairyArceus.nameEn} (#${fairyArceus.id}). Judgment becomes a Fairy-type move.`] : []),
      ...plateRows('en')
    ],
    note: `集齐本体和全部石板形态（共 ${plateForms.length + 1} 种）可解锁成就头像框。见到或登记阿尔宙斯后才会显示该成就。`,
    noteEn: `Collect all ${plateForms.length + 1} forms, including base Arceus, to unlock the profile frame. The achievement is hidden until you see or register Arceus.`,
    link: '/guide/legendary-challenges?mode=world-boss', linkLabel: '查看世界首领', linkLabelEn: 'View World Boss',
    pokemonIds: [493]
  },
  {
    id: 'col-phenomena',
    category: 'collection',
    title: '合众「现象」独占与索罗亚「幻觉」',
    titleEn: 'Unova Phenomena Exclusives & Zorua Illusion',
    region: '合众',
    regionEn: 'Unova',
    location: '合众各常规探索路线 / 迷幻森林',
    locationEn: 'Unova Standard Routes / Lostlorn Forest',
    prereq: '进入合众地区',
    prereqEn: 'Enter Unova',
    method: [
      '合众普通路线每次遇敌有 5%~10% 概率触发地形「现象」，出现常规表以外的稀有宝可梦：',
      '• 草丛晃动（草原/森林/城镇）：差不多娃娃（#531）、电飞鼠（#587）。',
      '• 尘土扬起（洞穴/山地）：螺钉地鼠（#529）、龙头地鼠（#530）。',
      '• 桥面黑影（码头/桥梁）：鸭宝宝（#580）、舞天鹅（#581）。',
      '• 水面波纹（湖泊/海滩）：保姆曼波（#594）。',
      '• 幻觉伪装：野生索罗亚（#570）与索罗亚克（#571）入场会伪装成同路线其他非传说宝可梦，攻击或触发特效后解除幻觉现出真身。'
    ],
    methodEn: [
      'Each encounter on standard Unova routes has a 5%–10% chance to trigger a terrain Phenomenon:',
      '• Rustling Grass (Plains/Forest/Town): Audino (#531), Emolga (#587).',
      '• Swirling Dust (Cave/Mountain): Drilbur (#529), Excadrill (#530).',
      '• Wing Shadows (Dock/Bridge): Ducklett (#580), Swanna (#581).',
      '• Rippling Water (Lake/Beach): Alomomola (#594).',
      '• Illusion: Wild Zorua (#570) & Zoroark (#571) disguise themselves as another local non-Legendary until hit.'
    ],
    pokemonIds: [531, 587, 529, 530, 580, 581, 594, 570, 571]
  },
  {
    id: 'col-moon-season',
    category: 'collection',
    title: '月相双岛与四季轮换形态',
    titleEn: 'Lunar Twin Islands & Seasonal Forms',
    region: '神奥 / 合众',
    regionEn: 'Sinnoh / Unova',
    location: '满月岛 / 新月岛 / 合众各户外路线',
    locationEn: 'Fullmoon Island / Newmoon Island / Unova Routes',
    prereq: '通关神奥联盟 / 进入合众地区',
    prereqEn: 'Clear Sinnoh League / Enter Unova',
    method: [
      '克雷色利亚（#488）：通关神奥联盟后，仅在「满月」夜晚开放满月岛。',
      '达克莱伊（#491）：需先拥有克雷色利亚，且仅在「新月」夜晚开放新月岛。',
      '四季鹿（#585）与萌芽鹿（#586）：随游戏内春、夏、秋、冬四季轮换对应形态；部分合众野生池也会按季节切换。'
    ],
    methodEn: [
      'Cresselia (#488): After clearing Sinnoh League, Fullmoon Island opens only during a Full Moon night.',
      'Darkrai (#491): Requires owning Cresselia; Newmoon Island opens only during a New Moon night.',
      'Deerling (#585) & Sawsbuck (#586): Rotate Spring/Summer/Autumn/Winter forms with in-game seasons.'
    ],
    pokemonIds: [488, 491, 585, 586]
  },
  {
    id: 'col-kalos-zygarde-cells',
    category: 'collection',
    title: '基格尔德（#718）100 个细胞收集',
    titleEn: 'Zygarde (#718) — 100 Zygarde Cells',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: '卡洛斯全探索路线 → 终结洞窟',
    locationEn: 'Kalos Standard Routes → Terminus Cave',
    prereq: '同时拥有哲尔尼亚斯（#716）与伊裴尔塔尔（#717）',
    prereqEn: 'Own both Xerneas (#716) and Yveltal (#717)',
    ...localizedSteps([
      { zh: `哲尔尼亚斯（#716）：${specialNotes(716)!.zh}`, en: `Xerneas (#716): ${specialNotes(716)!.en}` },
      { zh: `伊裴尔塔尔（#717）：${specialNotes(717)!.zh}`, en: `Yveltal (#717): ${specialNotes(717)!.en}` },
      specialNotes(718)!,
      { zh: '定点、训练家、道馆、活动、对战塔、精英、传说区域和游走战都不掉细胞。',
        en: 'Static, Trainer, Gym, event, Battle Tower, Elite, Legendary zone and roaming battles do not drop Cells.' },
      { zh: '只刷细胞，优先选 Ch.85。想兼刷黑鲁加进化石，可在通关卡洛斯联盟后选夜间的 Ch.89。各章每场有效野战的掉率相同，区别在于走同样的步数能打多少场。',
        en: 'For Cells alone, try Ch.85. To also hunt Houndoominite after clearing the Kalos League, try Ch.89 at night. The chance per eligible win is the same. What varies is how many wild battles fit into the same number of steps.' },
      { zh: '0.6.24 本地模拟：比较 12 个章节，白天满培养、夜间未升阶两组各跑每章 36 轮。两组都是 Ch.85 每千步预期收益最高，约 10.1 至 10.2 个细胞。按样本估算，集齐 100 个平均约需 154 轮，没有保底。',
        en: 'Local simulation (0.6.24): 12 chapters, 36 runs each with a fully trained daytime party and another 36 at Rank 0 at night. Ch.85 led both samples at an expected 10.1 to 10.2 Cells per 1,000 steps. That works out to about 154 runs for 100 Cells on average, not a guarantee.' }
    ]),
    pokemonIds: [716, 717, 718]
  },
  {
    id: 'col-kalos-horde-carbink',
    category: 'collection',
    title: '卡洛斯群聚对战与小碎钻（#703）→ 蒂安希（#719）',
    titleEn: 'Kalos Horde Encounters & Carbink (#703) → Diancie (#719)',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: 'Ch.89 镜穴',
    locationEn: 'Ch.89 Reflection Cave',
    prereq: '进入卡洛斯地区',
    prereqEn: 'Reach Kalos',
    method: [
      '卡洛斯符合条件的普通野生遭遇有 2.5% 概率触发 5 只一组的群战。这不是小碎钻的遇见率，其他宝可梦也可能成群出现。',
      '在 Ch.89 镜穴遇到小碎钻（#703）时必为群战。先捕获并持有小碎钻，才能挑战镜穴的蒂安希（#719）。'
    ],
    methodEn: [
      'Eligible regular wild encounters in Kalos have a 2.5% chance to trigger a horde of five. This is not the chance of finding Carbink. Other species can also form hordes.',
      'Carbink (#703) appears only in hordes in Ch.89 Reflection Cave. Catch and keep one to unlock Diancie (#719) there.'
    ],
    pokemonIds: [703, 719]
  },
  {
    id: 'col-kalos-furfrou',
    category: 'collection',
    title: '多丽米亚（#676）9 种口味造型',
    titleEn: 'Furfrou (#676) — 9 Pokéblock Trims',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: 'Ch.87 5号道路 → 宝可梦资料卡',
    locationEn: 'Ch.87 Route 5 → Pokémon Summary',
    prereq: '在 Ch.87 5号道路捕获多丽米亚',
    prereqEn: 'Catch Furfrou on Ch.87 Route 5',
    method: [
      '捕获多丽米亚（#676）后喂食能量方块，改变其最高喜爱口味与讨厌口味组合。',
      '不同的「最高喜爱 / 讨厌」口味配对会将其切换为对应 9 种特殊造型（#67601–#67609），具体对应关系可在图鉴大全的多丽米亚条目查看。'
    ],
    methodEn: [
      'Catch Furfrou (#676) on Ch.87 Route 5 and feed it Pokéblocks to adjust its dominant liked and disliked flavors.',
      'Each dominant liked/disliked flavor pair transforms it into one of 9 special trims (#67601–#67609); check the Pokédex entries for exact pairs.'
    ],
    pokemonIds: [676]
  },
  {
    id: 'col-kalos-vivillon-goodra',
    category: 'collection',
    title: '彩粉蝶（#666）时区花纹与黏美龙（#706）天气进化',
    titleEn: 'Vivillon (#666) Time-Zone Patterns & Goodra (#706) Weather Evo',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: 'Ch.102 朋友狩猎场 / 进化界面',
    locationEn: 'Ch.102 Friend Safari / Evolution',
    prereq: '进入卡洛斯地区',
    prereqEn: 'Reach Kalos',
    method: [
      `从 v0.6.22 起，首次触发花纹判定时按设备时区绑定分区。距上次绑定满 ${zoneChangeDays} 天且设备时区所属分区改变，下次判定才会更新。仅更改同一分区内的时区不会更新。`,
      '本地野生和粉蝶蛹 Lv.12 进化按以下花纹权重分配。这些比例只表示抽到各花纹的概率，不是遇见率或交换报价比例。',
      ...patternRows('zh'),
      ...(worldTrade.formWishes ? [patternWishStep.zh] : []),
      `世界训练家可提供全球 ${worldTradePatterns.length} 种常规花纹，包括本体（#666）和其他分区的花纹，不限于本地野生池。`,
      `“想要的物种”按花纹筛选时保留 ${wantedPatterns.length} 种常规花纹。实际可选项还取决于物种、地区和任务资格。幻彩花纹（#${raidOnly[0]}）和球球花纹（#${raidOnly[1]}）仅限普通团体战轮换，不在这两个候选池内，登记后也不能点选。`,
      '持有任一花纹即可在游戏图鉴总进度圈计入彩粉蝶。登记多种异色花纹也只为卡洛斯异色图鉴增加 1 种。',
      'Ch.102 朋友狩猎每天轮换一种属性。直接遇到彩粉蝶需虫系或飞行系日的白天。虫系日夜晚雷暴还可能遇到野生进化型。粉蝶蛹 Lv.12 进化不受轮换影响。',
      '黏美儿（#705）需在「雨天、雷暴或雾天」天气下达到 Lv.50 才可进化为黏美龙（#706）。',
      '双剑鞘（#680）使用暗之石进化为盾牌形态（#681），使用觉醒之石进化为刀剑形态（#68101）。'
    ],
    methodEn: [
      `Since v0.6.22, the first pattern roll binds your region to your device time zone. A later roll updates it only after ${zoneChangeDays} days and only if the zone now maps to another region. Moving within a region does not reset it.`,
      'Local wild Vivillon and Lv.12 Spewpa evolutions use these pattern weights. They are not encounter rates or World Trade offer rates.',
      ...patternRows('en'),
      ...(worldTrade.formWishes ? [patternWishStep.en] : []),
      `World Trainers can offer all ${worldTradePatterns.length} regular patterns worldwide, including the base form (#666) and patterns outside your local wild pool.`,
      `The Wanted Species pattern filter keeps ${wantedPatterns.length} regular patterns. Actual choices still depend on species, region and quest eligibility. Fancy (#${raidOnly[0]}) and Poké Ball (#${raidOnly[1]}) rotate in normal raids only. Neither pool includes them, even after registration.`,
      'Owning any pattern counts Vivillon on the Pokédex progress ring. All registered Shiny patterns together count as one Kalos Shiny Dex entry.',
      'Ch.102 Friend Safari rotates one type daily. Direct encounters require daytime on Bug or Flying days. Wild evolutions can also appear on Bug nights during a Storm. Lv.12 Spewpa evolution ignores the rotation.',
      'Sliggoo (#705) evolves into Goodra (#706) at Lv.50 only during Rain, Storm, or Fog weather.',
      'Doublade (#680) uses Dusk Stone for Shield Forme (#681) and Dawn Stone for Blade Forme (#68101).'
    ],
    pokemonIds: [666, 706, 681]
  },
  {
    id: 'col-kalos-inkay',
    category: 'collection',
    title: '好啦鱿（#686）翻转进化为乌贼王（#687）',
    titleEn: 'Evolve Inkay (#686) into Malamar (#687) by flipping its card',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: '好啦鱿的资料卡',
    locationEn: 'Inkay’s Pokémon card',
    prereq: '好啦鱿达到 Lv.30 或以上，且未进阶',
    prereqEn: 'Inkay at Lv.30 or higher, Rank 0',
    method: [
      '打开好啦鱿的资料卡。电脑上按住 ↻，绕卡片中心拖动半圈，直到卡片倒过来。',
      '支持方向感应的手机上，点 ↻，按提示把手机倒过来。也可以直接点提示框的「倒过来」。',
      '卡片翻转后，点「进化」。只升级不会触发这次进化。'
    ],
    methodEn: [
      'Open Inkay’s card. On desktop, hold ↻ and drag halfway around the center of the card until it turns upside down.',
      'On a phone with an orientation sensor, tap ↻ and turn the phone upside down when prompted, or tap “Turn over” in the prompt.',
      'Once the card flips, select Evolve. Leveling up alone won’t trigger this evolution.'
    ],
    pokemonIds: [686, 687]
  },
  {
    id: 'col-kalos-mega-encounters',
    category: 'collection',
    title: '卡洛斯超级石、章节 Mega 遭遇与周二传说超级团体战',
    titleEn: 'Kalos Mega Stones, Chapter Mega Encounters & Tuesday Mega Raids',
    region: '卡洛斯',
    regionEn: 'Kalos',
    location: 'Ch.86 / Ch.87 / Ch.90 / Ch.96 剧情 + 联盟后章节 + 周二团体战',
    locationEn: 'Ch.86 / Ch.87 / Ch.90 / Ch.96 Story + Post-League Chapters + Tuesday Raids',
    prereq: '推进卡洛斯剧情并通关卡洛斯联盟',
    prereqEn: 'Progress Kalos story and clear the Kalos League',
    statusTag: versionTag(megaGuide.gameVersion),
    method: [
      '剧情必得超级石：Ch.86 获关都御三家对应超级石；Ch.87 串连地洞击败不可捕获的定点超级大嘴娃（#73031）获大嘴娃进化石；Ch.90 获路卡利欧进化石；Ch.96 冠军之路击败不可捕获的定点超级班基拉斯（#72481）获班基拉斯进化石。超级大嘴娃与超级班基拉斯均为必胜首领战，战败会团灭并阻塞章节推进。',
      '超级进化要用对应颜色的超级石，并保留等阶。放生已用石的非传说超级进化个体，会失去该个体和培养结果，只返还对应颜色的石，不返还基础个体。8 种无石形态不适用。',
      ...mega.method
    ],
    methodEn: [
      'Story Mega Stones: Kanto starter Mega Stone in Ch.86; Mawilite by defeating the uncatchable Mega Mawile (#73031) in Ch.87 Connecting Cave; Lucarionite in Ch.90; and Tyranitarite by defeating the uncatchable Mega Tyranitar (#72481) on Ch.96 Victory Road. Both Mega Mawile and Mega Tyranitar are mandatory chapter bosses — losing causes a defeat and blocks chapter progression.',
      'Mega Evolution requires a matching-color stone and preserves rank. Releasing a non-Legendary Mega that used a stone permanently loses the individual and its training. Only the matching stone returns, not the base Pokémon. The eight stone-free forms are excluded.',
      ...mega.methodEn
    ],
    link: '/reference/mega',
    linkLabel: '查看超级进化、84 个颜色槽和团体战 →',
    linkLabelEn: 'View Mega Evolution, 84 stone color slots and raids →',
    pokemonIds: [73031, 72481, 74481]
  },

  // 4. 隐藏成就、机制与彩蛋
  {
    id: 'east-badge-polish',
    category: 'easter',
    title: '擦拭徽章隐藏边框「擦得锃亮」',
    titleEn: 'Badge Polishing Hidden Border ("Sparkling Clean")',
    region: '全地区',
    regionEn: 'All Regions',
    location: '训练家卡 › 徽章盒',
    locationEn: 'Trainer Card › Badge Case',
    prereq: '任意地区集齐 8 枚徽章',
    prereqEn: 'Collect all 8 Badges in any region',
    statusTag: { label: '隐藏边框', labelEn: 'Hidden Border', tone: 'purple' },
    method: [
      '打开个人「训练家卡」，点击任意已集齐 8 枚徽章的地区徽章盒，进入擦拭界面。',
      '徽章共有 4 档光泽度：暗淡 → 普通 → 闪亮 → 闪闪发光（不擦每周会下降 1 档）。',
      '用鼠标或手指反复擦拭同地区的全部 8 枚徽章，使 8 枚同时达到「闪闪发光」，即自动解锁隐藏边框「擦得锃亮」（Faut que ça biche）。'
    ],
    methodEn: [
      'Open your Trainer Card and click any completed 8-badge case to enter Badge Polishing.',
      'Badges have 4 shine tiers: Dull → Normal → Shiny → Sparkling (decays 1 tier per week).',
      'Polish all 8 badges in one region to "Sparkling" simultaneously to unlock the hidden border ("Faut que ça biche").'
    ],
    pokemonIds: [25]
  },
  {
    id: 'east-tastes',
    category: 'easter',
    title: '宝可方块隐藏口味解密（???）',
    titleEn: 'Pokéblock Hidden Flavor Mechanics (???)',
    region: '合众',
    regionEn: 'Unova',
    location: '宝可梦资料卡 › 口味',
    locationEn: 'Pokémon Card › Taste',
    prereq: '抵达合众地区解锁口味系统',
    prereqEn: 'Reach Unova to unlock Flavor system',
    method: [
      '每只宝可梦固定有 1 个喜欢的口味（对应能力 +10%）和 1 个讨厌的口味（对应能力 -20%），初始全部显示为「???」。',
      '喂食 1 颗「彩虹宝可方块」即可揭晓其喜恶口味；再次喂彩虹方块可重新随机抽取。',
      '喂食对应颜色的宝可方块可提高相应属性。最多提升 2 项属性，加成合计上限为 +20%。'
    ],
    methodEn: [
      'Each Pokémon has 1 Favorite flavor (+10% stat) and 1 Disliked flavor (-20% stat), initially hidden as "???".',
      'Feed 1 Rainbow Pokéblock to reveal them; feeding another rerolls them.',
      'Feed matching Pokéblocks to boost up to two stats. The combined bonus is capped at +20%.'
    ],
    note: '一旦把宝可梦与其他玩家在线交易，接收方的口味记录会重置回「???」。',
    noteEn: 'Trading a Pokémon online resets its discovered Taste record back to "???" for the recipient.',
    pokemonIds: [384]
  },
  {
    id: 'east-shuckle-bidoof',
    category: 'easter',
    title: '壶壶与大牙狸 Lv.101 隐藏神技彩蛋',
    titleEn: 'Shuckle & Bidoof Lv.101 Easter Egg Moves',
    region: '城都 / 神奥',
    regionEn: 'Johto / Sinnoh',
    location: '图鉴 / 宝可梦资料卡 › 招式表',
    locationEn: 'Pokédex / Summary › Moves',
    prereq: 'v0.5.13 更新日志埋入的彩蛋',
    prereqEn: 'Changelog v0.5.13 Easter Egg',
    statusTag: { label: '暂不可学（上限 Lv.100）', labelEn: 'Unobtainable (Cap Lv.100)', tone: 'neutral' },
    method: [
      'v0.5.13 更新日志提示“A secret awaits Shuckle and Bidoof…”。两者在 Lv.101 各有 1 个专属彩蛋技能：',
      '• 壶壶（#213）：Lv.101 学会「剧毒」。',
      '• 大牙狸（#399）：Lv.101 学会专属招式「成为神」—— 一般属性物理招式，威力 999、命中 100。'
    ],
    methodEn: [
      'Changelog v0.5.13 hinted "A secret awaits Shuckle and Bidoof…". Both have a secret Lv.101 move:',
      '• Shuckle (#213): Learns Toxic at Lv.101.',
      '• Bidoof (#399): Learns "Become God" at Lv.101 — 999 Power, 100% Accuracy Normal physical move.'
    ],
    note: '目前等级上限为 100 级，正常流程无法学会这两招，可在招式表预览。',
    noteEn: 'The level cap is 100, so neither move can be learned in normal play (visible in the move list only).',
    pokemonIds: [213, 399]
  },
  {
    id: 'east-pikasquette',
    category: 'easter',
    title: "独一无二稀有度：Pika'Squette（#90025）",
    titleEn: "Unique Rarity: Pika'Squette (#90025)",
    region: '特殊',
    regionEn: 'Special',
    location: '全图鉴特殊编号 #90025',
    locationEn: 'Pokédex Special Entry #90025',
    prereq: '非正常捕获流程获取',
    prereqEn: 'Not obtainable through normal gameplay',
    statusTag: { label: 'Unique 稀有度', labelEn: 'Unique Rarity', tone: 'purple' },
    method: [
      '特殊个体 Pika\'Squette（#90025），基于皮卡丘（#025）。',
      '带有粉色「独一无二」稀有度标记，具有独立立绘与异色立绘。',
      '独一无二宝可梦不会在野外刷新，不可放入培育屋繁殖，也无法在黑市或交换板交易。'
    ],
    methodEn: [
      "Pika'Squette (#90025) is a special form of Pikachu (#025).",
      'Features a pink "Unique" rarity tag and custom regular + shiny artwork.',
      'Unique Pokémon never spawn in the wild and cannot be bred, sold on the Black Market, or traded.'
    ],
    note: '另：刺刺耳皮丘（#17201）虽属普通稀有度，v0.6.21 起同样为单存档限持 1 只且不可在线交易，重复孵出的蛋转为家族经验。',
    noteEn: 'Note: Although Spiky-eared Pichu (#17201) has Common rarity, since v0.6.21 it is also limited to 1 per save and untradeable online, with duplicate hatched eggs converting into family XP.',
    pokemonIds: [90025]
  },
  {
    id: 'east-christmas-gifts',
    category: 'easter',
    title: '圣诞礼物活动（12 月 6 日~25 日）',
    titleEn: 'Christmas Gifts Event (Dec 6–25)',
    region: '全地区',
    regionEn: 'All Regions',
    location: '团体战页面顶部横幅',
    locationEn: 'Banner at the top of Raids',
    prereq: '活动期间有有效的每日活动数据，或登录在线账号',
    prereqEn: 'Have current daily event data or sign in during the event',
    statusTag: { label: '限时活动', labelEn: 'Seasonal Event', tone: 'ok' },
    method: [
      '12 月 6 日起，每天巴黎时间 00:00 更新。到团体战页面顶部领取礼物。',
      ...(holidayGift ? ['巴黎时间 2026 年 12 月 25 日零点起，重新加载游戏即可领取当天的普通色圣诞皮卡丘（#90125，Lv.30）。'] : []),
      '奖励包含神奇糖果、经验糖果、游戏币、金币、能量方块，以及部分日期的「冬日异色蛋」。',
      '冬日异色蛋领取后立即孵化。使用每日活动数据时，优先抽取本次活动未送过的宝可梦，再优先选择尚未持有异色的家族。挂单中的异色也算持有。',
      ...(kalosDexUpdate ? ['联通卡洛斯后，冬日异色蛋还可能抽到冰雪龙（#698）和冰宝（#712）家族。仅抵达卡洛斯还不够，实际候选以当天活动数据为准。'] : [])
    ],
    methodEn: [
      'Gifts refresh at midnight in Paris starting Dec 6. Claim them from the banner at the top of Raids.',
      ...(holidayGift ? ['From midnight on Dec 25, 2026 (Paris time), reload the game to claim a non-Shiny Lv. 30 Holiday Pikachu (#90125).'] : []),
      'Rewards include Rare Candies, Exp. Candies, Coins, Pokédollars, Pokéblocks, and on select days a shiny winter Egg.',
      'Winter Shiny Eggs hatch immediately. With daily event data, the draw favors Pokémon not yet awarded during the event, then families whose Shiny you do not own. Shinies listed for trade count as owned.',
      ...(kalosDexUpdate ? ['Once Kalos is linked, the Amaura (#698) and Bergmite (#712) families can also appear in winter Shiny Eggs. Reaching Kalos alone is not enough. The daily event data determines the actual pool.'] : [])
    ],
    note: '未领的礼物可在巴黎时间 12 月 31 日结束前补领。',
    noteEn: 'Claim missed gifts by the end of Dec 31, Paris time.',
    pokemonIds: holidayGift ? [90125] : []
  }
];

const query = ref('');
// New rules carry their own Japanese copy, independently of the shared reference dictionary.
const wish: SecretItem = {
  id: 'jirachi-wish', category: 'mechanics', pokemonIds: [385],
  title: '基拉祈（#385）的每日心愿', titleEn: 'Jirachi (#385) · Daily wish',
  region: '每天一次', regionEn: 'Once a day',
  location: '巴黎时间零点刷新', locationEn: 'Resets at midnight in Paris',
  prereq: '拥有基拉祈即可许愿，不占培育屋辅助位。', prereqEn: 'Own Jirachi. No Day Care support slot is needed.',
  method: [
    '点屏幕上飞过的基拉祈，或打开它的资料页点「许愿」。关闭动态效果时直接用资料页。',
    '原先担任辅助的基拉祈会保留等阶回到电脑。多只也只能每天许愿一次，按最高等阶随机获得一份奖励。资料页可查看当前奖池和概率。',
    'R1 起可能获得晶洞（需森林徽章），R2 起有神奇糖果，R3 起可能让正在孵化的蛋立即就绪，R4 起有机会获得异色宝可梦。',
    '许愿前先检查培育屋。升级只作用于未封顶的寄放者，加速孵化只作用于已有的蛋。'
  ],
  methodEn: [
    'Tap Jirachi as it flies by, or make a wish on its profile. Use the profile when animations are off.',
    'Jirachi returns from a support slot to the PC with its rank intact. All copies share one random daily reward. The highest rank counts. See the current prizes and odds on the profile.',
    'Possible rewards include a geode from R1 (Forest Badge required), Rare Candies from R2, instant hatch readiness from R3 and a shiny Pokémon from R4.',
    'Check Day Care before wishing. Level gains only affect guests below their caps. Instant hatching only affects eggs already incubating.'
  ]
};
const wishJa = {
  title: 'ジラーチ（#385）の毎日の願い', region: '1日1回', location: 'パリ時間の午前0時に更新',
  prereq: 'ジラーチを持っていれば願い事ができます。育て屋のサポート枠は使いません。',
  method: [
    '画面を飛ぶジラーチをタップするか、詳細画面で願い事をします。演出をオフにしている場合は詳細画面から行います。',
    'サポートだったジラーチはランクを保ってボックスに戻ります。報酬は毎日ランダムに1つ。何匹持っていても1日1回で、最高ランクが適用されます。報酬の候補と確率は詳細画面で確認できます。',
    'R1からジオード（フォレストバッジが必要）、R2からふしぎなアメ、R3からタマゴの即時ふか準備、R4から色違いのポケモンが候補に加わります。',
    '願う前に育て屋を確認しましょう。レベルアップは上限未満の預けたポケモンだけ、ふか時間の短縮は既にあるタマゴだけが対象です。'
  ]
};
const entries = [...SECRETS, wish];
function displayNote(item: SecretItem) {
  if (item.id === 'col-phenomena') return t(
    '通关卡洛斯联盟后，让差不多娃娃（#531）在培育屋寄放或担任辅助。累计孵出任意 25 枚蛋可获对应颜色的差不多娃娃进化石。想产自己的蛋，先把它设为唯一寄放者，再让百变怪负责产蛋。',
    'After the Kalos League, keep Audino (#531) as a guest or support while hatching any 25 eggs for the matching color of Audinite. For its own eggs, make Audino the only guest and use Ditto for laying.',
    'カロスリーグ制覇後、タブンネ（#531）を預けるかサポートにしてタマゴを計25個かえすと、同じ色のタブンネナイトを入手できます。タブンネのタマゴを狙うなら、預けるのはタブンネだけにしてメタモンをセットします。'
  );
  return isJa?.value ? guideJa(item.note || '') : isEn.value ? item.noteEn || item.note : item.note;
}
function japanese(item: SecretItem) {
  if (item === wish) return wishJa;
  return {
    title:guideJa(item.title), region:guideJa(item.region), location:guideJa(item.location),
    prereq:guideJa(item.prereq), method:item.method.map(guideJa)
  };
}
const layingTip = computed(() => t(
  '。把百变怪放进专属产蛋位，留出蛋位。要提高异色率，可改把异色百变怪放在辅助位，需停留 4 小时。',
  ' Put Ditto in its dedicated laying slot and leave room for an egg. For higher shiny odds, use shiny Ditto in a support slot instead for at least 4 hours.',
  '。メタモンを専用枠に入れ、タマゴ枠を空けます。色違い確率を上げるなら、代わりに色違いのメタモンをサポートにして4時間以上置きます。'
));
const activeCategory = secretCategory;
const revealed = ref<Record<string, number>>({});

const searchInput = ref<HTMLInputElement>();
const searchTerms = computed(() => query.value.toLowerCase().split(/\s+/).filter(Boolean));

const visibleGroups = computed(() => {
  const terms = searchTerms.value;
  return CATEGORIES.filter((cat) => activeCategory.value === 'all' || activeCategory.value === cat.key)
    .map((cat) => {
      const items = entries.filter((item) => {
        if (item.category !== cat.key) return false;
        if (!terms.length) return true;
        const haystack = [
          item.title,
          item.titleEn,
          item.region,
          item.regionEn,
          item.location,
          item.locationEn,
          ...item.pokemonIds.flatMap(id => {
            const mon = (pokemonIndex as Record<number, { nameZh: string; nameEn: string }>)[id];
            return [`#${id}`, mon.nameZh, mon.nameEn];
          }),
          ...(item.id === 'col-arceus' ? plateForms.flatMap(p => [`#${p.id}`, p.nameZh, p.nameEn]) : []),
          ...(item.id === 'world-trade' ? [item.linkLabel || '', item.linkLabelEn || '',
            ...offerGroups.flatMap(({ title }) => title ? [title.zh, title.en] : [])] : []),
          item.cipherType || '',
          item.cipherTypeEn || '',
          item.cipherText || '',
          item.cipherMeaning || '',
          item.cipherMeaningEn || '',
          item.prereq,
          item.prereqEn,
          item.note || '',
          item.noteEn || '',
          ...item.method,
          ...item.methodEn,
          ...(item.id === 'col-spiky-pichu' ? [layingTip.value] : []),
          displayNote(item),
          ...(isJa?.value ? [...Object.values(japanese(item)).flat(),
            guideJa(item.cipherMeaning || ''),...item.pokemonIds.map(jaName)] : [])
        ]
          .join(' ')
          .toLowerCase();
        return terms.every(term => haystack.includes(term));
      }).map(item => {
        const ja = isJa?.value ? japanese(item) : undefined;
        return {
          ...item,
          titleMatch: terms.some(term => [item.title, item.titleEn, ja?.title].join(' ').toLowerCase().includes(term)),
          title: ja?.title ?? (isEn.value ? item.titleEn : item.title),
          region: ja?.region ?? (isEn.value ? item.regionEn : item.region),
          location: ja?.location ?? (isEn.value ? item.locationEn : item.location),
          prereq: ja?.prereq ?? (isEn.value ? item.prereqEn : item.prereq),
          steps: ja?.method ?? (isEn.value ? item.methodEn : item.method),
          note: displayNote(item),
          shown: revealed.value[item.id] ?? 0
        };
      });
      items.sort((a, b) => Number(b.titleMatch) - Number(a.titleMatch));
      return { ...cat, items };
    })
    .filter((g) => g.items.length > 0)
    .sort((a, b) => Number(b.items[0].titleMatch) - Number(a.items[0].titleMatch));
});

const resultCount = computed(() => visibleGroups.value.reduce((sum, group) => sum + group.items.length, 0));

const showBraille = computed(() => visibleGroups.value.some(group =>
  group.items.some(item => item.cipherTypeEn === 'Braille')));

const route = useRoute();
const requestedId = ref<number>();
function dexTarget(item: SecretItem) {
  const id = requestedId.value;
  if (id && (item.pokemonIds.includes(id) ||
    (item.id === 'col-kalos-vivillon-goodra' && [...worldTradePatterns, ...raidOnly].includes(id)) ||
    (item.id === 'col-kalos-mega-encounters' && megaGuide.forms.some(form => form.id === id)) ||
    (item.id === 'col-arceus' && plateForms.some(p => p.id === id)) ||
    (item.id === 'quest-trade' && questTrades.some(q => q.id === id)))) return id;
  return item.pokemonIds[0];
}
async function showLinkedEntry() {
  const { hash, searchParams } = new URL(window.location.href);
  const id = Number(searchParams.get('id'));
  requestedId.value = Number.isSafeInteger(id) && id > 0 ? id : undefined;
  const anchor = hash.slice(1);
  const item = entries.find(entry => entry.id === anchor || entry.noteId === anchor);
  if (!item) return;
  clearSearch();
  revealed.value[item.id] = item.method.length;
  await nextTick();
  document.getElementById(anchor)?.scrollIntoView({ block: 'start' });
}
onMounted(() => {
  showLinkedEntry();
  window.addEventListener('hashchange', showLinkedEntry);
});
onUnmounted(() => window.removeEventListener('hashchange', showLinkedEntry));
watch(() => [route.hash, route.path], showLinkedEntry);

function clearSearch() {
  query.value = '';
  activeCategory.value = 'all';
}
</script>

<template>
  <div class="secrets-wrap">
    <div class="pc-panel secrets-toolbar">
      <div class="search-row" role="search">
        <input
          ref="searchInput"
          v-model="query"
          type="search"
          class="pc-input"
          :placeholder="t('名称、编号、地区、密文或道具', 'Name, #, region, cipher or item', '名前・番号・地方・暗号・どうぐ')"
          :aria-label="t('搜索解密方法', 'Search secrets and puzzles', '謎解きを検索')"
        />
        <button v-if="query || activeCategory !== 'all'" type="button" @click="clearSearch(); searchInput?.focus()">
          {{ t('重置筛选', 'Reset filters', '絞り込みを解除') }}
        </button>
      </div>
      <div class="search-tools">
        <span role="status">{{ tf('找到 {n} 项', 'Results: {n}', { n: resultCount }, '{n}件見つかりました') }}</span>
        <details v-if="showBraille" class="braille-ref">
          <summary>{{ t('盲文对照表 A–Z', 'Braille A–Z', '点字一覧 A～Z') }}</summary>
          <div class="braille-content">
            {{ t('简体中文界面的石碑也按英文拼写转写盲文。', 'Tablets use English spelling even in Simplified Chinese.', '簡体字中国語版の石碑も英語のつづりを点字に置き換えています。') }}
            <div class="braille-grid">
              <div v-for="b in BRAILLE_MAP" :key="b.ch">
                <strong>{{ b.ch }}</strong><span>{{ b.br }}</span>
              </div>
            </div>
          </div>
        </details>
      </div>
    </div>

    <div v-if="!resultCount" class="secrets-empty">
      {{ t('没有匹配的目标。', 'No matching entries.', '一致する項目がありません。') }}
      <button type="button" @click="clearSearch(); searchInput?.focus()">
        {{ tf('清空筛选，查看全部 {n} 项', 'Clear filters and show all {n} entries', { n: entries.length }, '条件をクリアして全{n}件を見る') }}
      </button>
    </div>

    <section v-for="group in visibleGroups" :key="group.key">
      <h2 v-if="visibleGroups.length > 1" class="pc-section-title">
        {{ isJa ? guideJa(group.title) : isEn ? group.titleEn : group.title }}
        <span>{{ tf('{n} 项', 'Entries: {n}', { n: group.items.length }, '{n}件') }}</span>
      </h2>
      <article v-for="item in group.items" :key="item.id" class="secret-card" :aria-labelledby="item.id">
        <header>
          <div>
            <h3 :id="item.id" class="sc-title">{{ item.title }}</h3>
            <div class="location">
              {{ item.region }} · {{ item.location }}
            </div>
          </div>
          <div v-if="item.pokemonIds.length" class="sc-mons">
            <PokemonSlot v-for="pid in item.pokemonIds" :key="pid" :id="pid" variant="avatar" size="sm" />
          </div>
        </header>
        <div class="sc-prereq">
          <strong>{{ t('前置条件', 'Requirements', '前提条件') }}</strong>
          <span>{{ item.prereq }}{{ item.id === 'col-spiky-pichu' ? layingTip : '' }}</span>
          <strong v-if="item.statusTag" :class="item.statusTag.tone">
            {{ isJa ? guideJa(item.statusTag.label) : isEn ? item.statusTag.labelEn : item.statusTag.label }}
          </strong>
        </div>

        <div v-if="item.cipherText" class="sc-cipher">
          <span>{{ isJa ? guideJa(item.cipherType) : isEn ? item.cipherTypeEn || item.cipherType : item.cipherType }}</span>
          <strong>{{ item.cipherText }}</strong>
          <details>
            <summary>{{ t('查看释义', 'Show meaning', '意味を見る') }}</summary>
            {{ isJa ? guideJa(item.cipherMeaning) : isEn ? item.cipherMeaningEn || item.cipherMeaning : item.cipherMeaning }}
          </details>
        </div>

        <div :id="`${item.id}-steps`" class="solution" aria-live="polite">
          <template v-for="group in stepGroups(item.id, item.steps, item.shown)" :key="group.start">
            <h4 v-if="group.title" class="offer-title">{{ isJa ? guideJa(group.title.zh) : isEn ? group.title.en : group.title.zh }}</h4>
            <ol v-if="group.steps.length" class="sc-steps" :start="group.start > 1 ? group.start : undefined">
              <li v-for="(step, index) in group.steps" :key="index">
                {{ step }}
                <table
                  v-if="item.id === 'world-trade' && playerRates && offerSteps[group.start - 1 + index] === playerRates.formula"
                  class="offer-rates"
                >
                  <caption>{{ t('玩家异色挂单：有需求时的接受提示', 'Your Shiny listing: acceptance hints when there is demand', '色違いの出品に需要がある場合の成立目安') }}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{{ t('同档完成度', 'Tier coverage', '同じランクの収集率') }}</th>
                      <th scope="col">{{ t('接受概率', 'Acceptance chance', '成立確率') }}</th>
                      <th scope="col">{{ t('接受情况', 'Acceptance', '成立状況') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in playerRates.rows" :key="row.coverage">
                      <th scope="row">{{ row.coverage }}%</th>
                      <td>{{ row.chance }}%</td>
                      <td>{{ row.hint === 'sometimes' ? t('有时被接受', 'Sometimes accepted', 'ときどき成立') : t('很少被接受', 'Rarely accepted', 'まれに成立') }}</td>
                    </tr>
                  </tbody>
                </table>
              </li>
            </ol>
          </template>
          <details v-if="item.id === 'world-trade' && !useMarket && item.shown" class="note">
            <summary>{{ t('查看交换规则来源和历史版本', 'View trade sources and history', '交換ルールの出典と変更履歴を見る') }}</summary>
            <p>{{ worldTrade.sourceVersion }} · {{ worldTrade.build }} · SHA-256: {{ worldTrade.sha256 }}</p>
            <strong>{{ t('历史版本', 'Previous versions', '変更履歴') }}</strong>
            <p v-for="(source, index) in tradeHistory" :key="source.build">
              {{ isJa ? guideJa(tradeHistorySteps[index].zh) : isEn ? tradeHistorySteps[index].en : tradeHistorySteps[index].zh }}
              <br />{{ source.build }} · SHA-256: {{ source.sha256 }}
            </p>
          </details>
          <div v-if="item.note && item.shown === item.steps.length" :id="item.noteId" class="note">
            {{ item.note }}
          </div>
        </div>
        <div class="step-actions" role="group" :aria-labelledby="item.id">
          <button
            v-if="item.steps.length"
            type="button"
            :class="{ reveal: item.shown > 0 || item.steps.length === 1 }"
            :aria-controls="`${item.id}-steps`"
            :aria-expanded="item.shown > 0"
            @click="revealed[item.id] = item.shown < item.steps.length ? item.shown + 1 : 0"
          >
            {{ item.shown < item.steps.length
              ? tf('揭晓 {n}/{total} 步', 'Reveal {n}/{total}', { n: item.shown + 1, total: item.steps.length }, '{n}/{total}ステップを表示')
              : t('收起步骤', 'Hide steps', '手順を閉じる') }}
          </button>
          <button
            v-if="item.shown < item.steps.length - 1"
            type="button"
            :class="{ reveal: !item.shown }"
            :aria-controls="`${item.id}-steps`"
            @click="revealed[item.id] = item.steps.length"
          >{{ t('查看完整解法', 'Show solution', '解き方をすべて見る') }}</button>
          <button v-if="item.shown && item.shown < item.steps.length" type="button" @click="revealed[item.id] = 0">
            {{ t('收起步骤', 'Hide steps', '手順を閉じる') }}
          </button>
          <a v-if="item.pokemonIds.length" :href="withBase(localePath(`/reference/pokedex?id=${dexTarget(item)}`))">
            {{ tf('查看图鉴 #{id}', 'View Pokédex #{id}', { id: dexTarget(item) }, '図鑑を見る #{id}') }}
          </a>
          <a v-if="item.id === 'col-arceus'" :href="withBase(localePath('/guide/underground'))">
            {{ t('查看地下通道', 'View Underground', '地下通路を見る') }}
          </a>
          <a v-if="item.link" :href="withBase(localePath(item.link))">
            {{ isJa ? guideJa(item.linkLabel) : isEn ? item.linkLabelEn || item.linkLabel : item.linkLabel }}
          </a>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.secrets-wrap {
  container-type: inline-size;
  font-size: var(--pc-fs-md);
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.secrets-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 16px;
  padding: 10px 14px;
}
.search-row, .search-tools, .step-actions, .sc-mons, .secret-card header {
  display: flex;
  align-items: center;
  gap: 10px;
}
.search-row .pc-input { min-width: 0; max-width: none; height: 42px; font-size: var(--pc-fs-lg); }
.search-tools, .step-actions, .sc-mons, .secret-card header { flex-wrap: wrap; }
.search-tools, .secret-card header { justify-content: space-between; }
.search-tools, .pc-section-title span, .location, .note { color: var(--pc-muted); font-size: var(--pc-fs-sm); }
.secrets-wrap button, .secrets-wrap summary, .step-actions a {
  cursor: pointer;
  min-height: 40px;
  padding: 9px 4px;
  color: var(--accent);
  font-weight: 700;
  line-height: 1.5;
}
.secrets-wrap button { flex: none; max-width: 100%; }
.secrets-wrap :is(button, summary, a):hover { text-decoration: underline; text-underline-offset: 3px; }
.secrets-wrap summary { margin: 0; width: fit-content; }
.braille-ref[open] { flex: 1 0 100%; }
.secrets-toolbar:has(.braille-ref[open]) { grid-template-columns: minmax(0, 1fr); }
.search-tools:has(details[open]) { gap: 0; }
.braille-grid {
  margin: 10px 0 4px;
  display: grid;
  grid-template-columns: repeat(13, minmax(0, 1fr));
  gap: 2px;
}
.braille-grid div {
  display: grid;
  justify-items: center;
  padding: 4px 0;
  background: var(--pc-surface);
  color: var(--accent);
}
.braille-grid span, .sc-cipher > strong { color: var(--vp-c-text-1); font-size: var(--pc-fs-xl); }
.secrets-empty { padding-block: 18px; text-align: center; }
.secrets-empty button { display: block; margin-inline: auto; }
.secrets-wrap h2.pc-section-title {
  margin: 22px 0 10px !important;
  border: 0;
  font-size: var(--pc-fs-xl) !important;
}
.secret-card {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  align-items: start;
  gap: 0 24px;
  margin-block: 10px;
  padding: 14px 18px 8px;
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
}
.secret-card:has(.sc-steps) { border-color: var(--keyline); border-inline-start: 3px solid var(--accent); padding-inline-start: 16px; }
.secret-card header { gap: 6px 12px; }
.secret-card header > div:first-child { flex: 1 1 210px; min-width: 0; }
.secret-card :is(.sc-title, .note[id]) {
  scroll-margin-top: calc(var(--vp-nav-height, 64px) + 64px);
}
.secret-card .sc-title {
  margin: 0 !important;
  font-size: var(--pc-fs-lg) !important;
  font-weight: 800 !important;
  line-height: 1.45;
  letter-spacing: 0;
  color: var(--vp-c-text-1);
}
.location { margin-top: 4px; }
.sc-mons { gap: 4px; }
.sc-prereq { border-inline-start: 2px solid var(--keyline); padding-inline-start: 12px; }
.sc-prereq strong { margin-inline-end: 6px; color: var(--accent); font-size: var(--pc-fs-sm); }
.sc-prereq span + strong { margin-inline-start: 6px; }
.sc-prereq .warn { color: var(--pc-warn); }
.sc-prereq .ok { color: var(--pc-ok); }
.sc-prereq .purple { color: var(--pc-purple); }
.sc-prereq .neutral { color: var(--pc-muted); }
.secrets-wrap :is(a, summary, button):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sc-cipher, .solution, .step-actions { grid-column: 1 / -1; }
.sc-cipher {
  margin-top: 12px;
  padding: 4px 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 12px;
  background: var(--tint);
}
.sc-cipher > span { color: var(--accent); font-weight: 700; }
.sc-cipher > strong { flex: 1 1 190px; line-height: 1.4; }
.sc-cipher details[open] { flex-basis: 100%; padding-bottom: 6px; }
.secret-card .sc-steps {
  margin: 14px 0 8px 8px;
  padding: 0 0 0 28px;
  border-inline-start: 2px solid var(--keyline);
  line-height: 1.65;
}
.sc-steps li { max-width: 65ch; margin-block: 6px; }
.sc-steps li::marker { color: var(--accent); font-weight: 800; }
.offer-title { margin: 20px 0 0; color: var(--vp-c-text-1); font-size: var(--pc-fs-lg); }
.secret-card .offer-rates {
  display: table;
  width: 100%;
  table-layout: fixed;
  max-width: 100%;
  margin: 10px 0 14px;
  border-collapse: collapse;
  color: var(--vp-c-text-1);
  font-size: var(--pc-fs-sm);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.offer-rates caption { padding-block: 4px 8px; text-align: start; font-weight: 600; }
.offer-rates :is(th, td) { padding: 7px 8px; text-align: end; border: 1px solid var(--pc-border); }
/* The reference tables normally keep headers and the final column on one line. */
.secret-card .offer-rates :is(th, td:last-child) { white-space: normal; overflow-wrap: anywhere; }
.offer-rates :is(th, td):last-child { width: 40%; text-align: start; }
.offer-rates thead th { background: var(--tint); color: var(--vp-c-text-1); }
.offer-rates tbody th { background: inherit; font-weight: 500; }
.offer-rates tbody td:first-of-type { font-weight: 700; }
.note { padding: 4px 0 6px 10px; overflow-wrap: anywhere; }
.step-actions { margin-top: 8px; gap: 0 14px; }
.step-actions .reveal { padding-inline: 12px; border-radius: 5px; background: var(--tint); box-shadow: inset 0 -2px var(--keyline); }
.step-actions .reveal:hover { color: white; background: var(--ink); box-shadow: inset 0 -2px var(--stamp); text-decoration: none; }
.step-actions a { margin-inline-start: auto; }
@container (max-width: 700px) {
  .secrets-toolbar, .secret-card { grid-template-columns: minmax(0, 1fr); }
  .secrets-toolbar { padding: 10px 10px 0; }
  .secrets-toolbar .search-row .pc-input { font-size: 16px; }
  .search-tools { min-height: 36px; }
  .braille-grid { grid-template-columns: repeat(auto-fit, minmax(39px, 1fr)); }
  .secret-card { padding: 12px 12px 8px; }
  .secret-card:has(.sc-steps) { padding-inline-start: 10px; }
  .sc-prereq { margin-top: 10px; }
  .offer-rates :is(th, td) { padding: 6px 4px; hyphens: auto; }
  .step-actions { column-gap: 8px; }
  .step-actions a { margin-inline-start: 0; }
}
@media (max-width: 640px) {
  /* Leave room for the local nav and two rows of category filters. */
  .secret-card :is(.sc-title, .note[id]) { scroll-margin-top: calc(var(--vp-nav-height, 64px) + 150px); }
}
@media (prefers-reduced-motion: reduce) {
  .search-row .pc-input { transition: none; }
}
</style>
