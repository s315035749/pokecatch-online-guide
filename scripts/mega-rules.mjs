// Offline rules shared by the Pokédex and the Mega guide. No generated guide input.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createWildDirectory } from './pokedex-habitats.mjs';

export function extractCoinPusher(src) {
  // Follow the counter comparison back to its local constant, not a particular minifier name.
  const branches = [...src.matchAll(/\.mc=\([\w$]+\.mc\|\|0\)\+1,[\w$]+\.mc>=([\w$]+)&&\([\w$]+\.mc=0,[^;]{1,100}kind:"mega",slot:[\w$]+\.DEF\.SKY\.megaSlot/g)];
  const defs = [...src.matchAll(/COIN:(\d+),HOLE:\[[^;]{1,600}?SKY:\{every:(\d+),slots:\[[^;]{1,120}?megaSlot:(\d+)/g)];
  if (branches.length !== 1 || defs.length !== 1) throw new Error('Ambiguous Coin Pusher definition or mc branch');
  const [branch] = branches;
  const local = src.slice(src.lastIndexOf('="alakazite"', branch.index), branch.index);
  const values = [...local.matchAll(/(?:,|const |let )([\w$]+)=(\d+)(?=[,;])/g)].filter(m => m[1] === branch[1]);
  const eligibleThreshold = Number(values[0]?.[2]);
  const [, cost, skyEvery, slot] = defs[0].map(Number);
  if (values.length !== 1 || eligibleThreshold !== 3300 || cost !== 10 || skyEvery !== 100 || slot !== 2 ||
      !/if\([\w$]+\.sky\)\{[^{}]+\}else if\(![\w$]+\(\)&&![\w$]+\(\)&&![\w$]+\)\{[^;]+;[\w$]+$/.test(local) ||
      !local.includes('.coins.concat(') || !local.includes('.sky?.kind==="mega"') ||
      !/\.item==="mega"\)\{const [^;]+Math\.random\(\)<\.1\);[\w$]+\?\.give\(/.test(src.slice(branch.index, branch.index + 44000))) {
    throw new Error('Coin Pusher rules changed: verify Alakazite before generating guides');
  }
  return { cost, skyEvery, eligibleThreshold, slot, awardOn: 'prizeSlot',
    blockedStates: ['sky', 'bothOwned', 'board', 'air', 'queued', 'awarding'],
    colorPolicy: { shinyFirst: .1, fillMissing: true, stopWhenComplete: true } };
}

export function advanceCoinPusher(policy, count, state = {}) {
  if (policy.blockedStates.some(key => state[key])) return { count, display: false };
  return count + 1 >= policy.eligibleThreshold ? { count: 0, display: true } : { count: count + 1, display: false };
}

// Ownership must include equipped stones, not just ready inventory.
export function stoneColor(policy, normal, shiny, roll) {
  if (normal && shiny) return null;
  if (normal) return 'shiny';
  return !shiny && roll < policy.shinyFirst ? 'shiny' : 'normal';
}

// Another build with the same version number has a different Elite I reward.
export function readMegaApp() {
  const { build } = JSON.parse(readFileSync(new URL('../../cache/manifest.json', import.meta.url), 'utf8'));
  const src = readFileSync(new URL('../../cache/app.js', import.meta.url), 'utf8');
  if (build !== '293b5bb7e4' || createHash('sha256').update(src).digest('hex') !==
      'c9ec8e40412167bd6f3612986f3a731c07fc3675cab1ab9c7845dbc0a9d51258') {
    throw new Error('Expected Mega rules from 0.6.245 / 293b5bb7e4');
  }
  return src;
}

// The engine exports the base and gap, but keeps the ramp beside the qd initializer.
export function extractSpotPity(src, mega) {
  const defs = [...src.matchAll(/const ([\w$]+)=([.\d]+),([\w$]+)=(\d+),([\w$]+)=\{FROM:(\d+),STEP:([.\d]+)\},([\w$]+)=[\w$]+=>\{const [^;]{1,100}\.qd\|\|=\{\};/g)];
  if (defs.length !== 1) throw new Error('Missing or ambiguous Mega spot pity');
  const [def] = defs;
  const [, rateVar, rate, gapVar, gap, pityVar, after, step, dryVar] = def;
  const local = src.slice(def.index, def.index + 6000);
  const formula = local.match(/=([\w$]+)=>Math\.min\(1,([\w$]+)\+Math\.max\(0,([\w$]+)\(\1\)\+1-([\w$]+)\.FROM\)\*\4\.STEP\)/);
  if (+rate !== mega.SPOT_RATE || +gap !== mega.SPOT_GAP || +after !== 30 || +step !== .005 ||
      !local.includes(`SPOT_RATE:${rateVar},SPOT_GAP:${gapVar},spot:`) ||
      formula?.[2] !== rateVar || formula[3] !== dryVar || formula[4] !== pityVar ||
      !local.includes('.fixedRoll("spot:"+')) {
    throw new Error('Mega spot pity changed: verify the discovery check before generating guides');
  }
  return curve(+rate, +after, +step, 'discoveryCheck');
}

export function extractNormalCapture(src, config) {
  const tiers = Object.entries(config.MEGA_RAID.REWARDS).filter(([, reward]) => reward === 'capture');
  const tier = Number(tiers[0]?.[0]);
  const rate = config.ELITE.CHROMA.CATCH;
  // Four shake checks settle one ball. A miss returns a victory before the tier award.
  const branches = [...src.matchAll(/\.eliteBest\([\w$]+\.zone\)<[\w$]+\.elite&&[\w$]+\.eliteReward\([\w$]+\.elite,[\w$]+\.zone\)==="capture"\)\{([^}]{1,350}success:!1.{1,250}?\.battle=null,[^;]{1,50}?)\}const /g)];
  const miss = branches[0]?.[1] ?? '';
  const throwOnce = /^const ([\w$]+)=[\w$]+\.ELITE\.CHROMA\.CATCH,([\w$]+)=Math\.pow\(\1,\.25\);let ([\w$]+)=0;for\([\w$]+\.S\.stats\.throws\+\+;\3<4&&[\w$]+\(\)<\2;\)\3\+\+;if\(\3<4\)return /;
  if (tiers.length !== 1 || tier !== 1 || rate !== .01 || branches.length !== 1 || !throwOnce.test(miss) ||
      !miss.includes('.stats.wins++') || !miss.includes('type:"victory"') ||
      miss.includes('.zone.won') || miss.includes('eliteWin')) {
    throw new Error('Mega Elite capture changed: verify throws and tier progression');
  }
  return { tier, ballsPerWin: 1, rate, retryTier: tier };
}

function curve(base, after, step, rollUnit = 'missingColorWin') {
  if (!(step > 0 && base > 0 && base <= 1 && Number.isInteger(after) && after >= 0)) throw new Error('Invalid Mega pity');
  const checks = rollUnit === 'discoveryCheck';
  const rows = [];
  let survival = 1, expected = 0;
  for (let n = 1; ; n++) {
    const rate = Math.min(1, base + Math.max(0, n - after) * step);
    expected += survival;
    survival *= 1 - rate;
    // Rounding the cumulative chance must not move the guarantee forward.
    const cumulative = rate === 1 ? 1 : Math.min(1 - Number.EPSILON, 1 - survival);
    rows.push({ [checks ? 'check' : 'win']: n, rate, cumulative });
    if (rate === 1) return { after, step, guarantee: n, [checks ? 'expectedChecks' : 'expectedWins']: expected, rows };
  }
}

export function chapterDry(raid, historicalWins, existing) {
  if (!raid.migration) return null;
  const wins = Math.max(0, Math.floor(+historicalWins || 0));
  return existing ?? { n: wins, s: Math.floor(wins * raid.migration.shinyShare) };
}

function chapterRule(g, raid) {
  const { GEM, SHINY, PITY, EVENT } = g.CONFIG.MEGA_CHAPTER;
  const fixed = raid.gem != null;
  const dropRate = raid.gem ?? GEM;
  return {
    key: raid.key, chapter: g.MegaChapters.chapterOf(raid.key) + 1,
    battleAt: raid.at[0], weatherOnlyAt: [...raid.at.slice(1)], weather: raid.when ?? null,
    offWindowWeather: ({ storm: 'rain', blizzard: 'snow' })[raid.when] ?? null,
    threshold: EVENT, dropRate, dropPolicy: fixed ? 'fixed' : 'perColor',
    bossColorRule: raid.shiny ? { shinyOnly: true } : { shinyOnly: false, shinyBeforeNormal: SHINY, shinyAfterNormal: 1 },
    migration: fixed ? null : { missingOnly: true, shinyShare: SHINY },
    pity: fixed ? null : {
      normal: curve(dropRate, PITY.FROM, PITY.STEP),
      shiny: curve(dropRate, PITY.SHINY_FROM, PITY.SHINY_STEP)
    }
  };
}

export function matchesAt(at, name, region) {
  return !at || at.some(x => x === name || x === `${region}:${name}` || x === `${region}:*`);
}

function eligibleLocations(g, types) {
  const directory = createWildDirectory(g, types);
  const routes = [];
  for (const [ci, ch] of g.STORY.CHAPTERS.entries()) {
    const steps = ch.steps.filter(s => s.kind === 'route');
    for (const [i, step] of steps.entries()) {
      if (!step.wild) continue;
      const node = { ...step, ch: ci, lv: step.lv || g.STORY.routeBand(ci, i, steps.length) };
      routes.push({ chapter: ci + 1, region: ch.reg || 'kanto', node });
    }
  }
  return (drop, spot = false) => routes.flatMap(route => {
    const { node, region, chapter } = route;
    if (!matchesAt(spot ? [drop.at] : drop.at, node.name, region)) return [];
    const location = { chapter, region, name: node.name };
    if (spot) return [location];
    if (drop.when && g.DAYTIME.indoorNode(node)) return [];
    route.pool ??= directory(node, chapter - 1);
    const windows = route.pool.flatMap(entry => !drop.fam.includes(entry.id) ? [] : entry.encounterWindows.flatMap(w => {
      const phase = w.phase.filter(p => !['day','night'].includes(drop.when) || (p === 'morning' ? 'day' : p) === drop.when);
      const weather = w.weather.filter(sky => !drop.when || ['day','night'].includes(drop.when) || sky === drop.when);
      if (!phase.length || !weather.length) return [];
      return [{ id: entry.id, phase, weather, rotation: w.rotation, season: w.season, requires: w.requires, sourceKind: w.sourceKind }];
    }));
    return windows.length ? [{ ...location, windows }] : [];
  });
}

export function buildMegaRules(g, { appSrc, types } = {}) {
  appSrc ??= readMegaApp();
  if (g.CONFIG.VERSION !== '0.6.245') throw new Error('Unexpected Mega engine version');
  const normalCapture = extractNormalCapture(appSrc, g.CONFIG);
  const spotPity = extractSpotPity(appSrc, g.Mega);
  types ??= Object.fromEntries(g.CONFIG.SAFARI_DAYS.types.map(t => [t, { zh: t, en: t }]));
  const coinPusher = extractCoinPusher(appSrc);
  const stonePolicy = { limitPerColor: 1, countsUsed: true, duplicateHandling: 'trimReadyAndFillMissingShinyOnLoad',
    colorPolicy: { ...coinPusher.colorPolicy, shinyFirst: g.Mega.SHINY_FIRST },
    releaseRefund: { requiresUsed: true, matchingColor: true, legendary: false, returnsBase: false, losesTraining: true } };
  const chapterRaids = Array.from(g.MegaChapters.RAIDS, raid => chapterRule(g, raid)).sort((a,b) => a.chapter - b.chapter);
  const sourcesByKey = Object.fromEntries(g.MEGA_GEMS.map(({ key }) => [key, []]));
  function add(stoneKey, channel, rollUnit, details) {
    const { when = null, ...rest } = details;
    const source = { stoneKey, channel, rollUnit, conditions: { afterLeague: channel === 'story' ? null : 'kalos', when },
      color: 'both', colorRule: 'fillMissing', rate: 1, ...rest };
    sourcesByKey[stoneKey].push(source);
  }
  for (const [ci, ch] of g.STORY.CHAPTERS.entries()) {
    for (const step of ch.steps) {
      const gifts = [[null, step.gift], ...Object.entries(step.byStarter || {}).map(([id, v]) => [+id, v.gift]), [null, step.reward]];
      for (const [starter, gift] of gifts) for (const key of gift?.items || []) {
        if (!sourcesByKey[key]) continue;
        add(key, 'story', 'once', { chapter: ci + 1, location: step.name, flag: gift.key, once: step.once,
          starterFlag: step.byStarter?.starter, starter: step.byStarter?.starter ? starter || 1 : null,
          boss: step.id, choices: [...gift.items], color: 'normal', colorRule: 'fixed' });
      }
    }
  }
  const findLocations = eligibleLocations(g, types);
  for (const drop of g.Mega.DROPS) {
    const locations = findLocations(drop);
    if (!locations.length) throw new Error(`No encounters for ${drop.gem}`);
    const candidates = [].concat(drop.gem);
    for (const key of candidates) add(key, 'wild', 'eligibleDefeat', { locations, familyIds: [...drop.fam],
      allowedAt: drop.at ? [...drop.at] : null, when: drop.when, rate: drop.rate, candidates, tag: drop.tag || key });
  }
  const { after, step, guarantee, expectedChecks } = spotPity;
  for (const spot of g.Mega.SPOTS) add(spot.gem, 'spot', 'discoveryCheck', { locations: findLocations(spot, true),
    team: [...spot.team], when: spot.when, rate: g.Mega.SPOT_RATE, gap: g.Mega.SPOT_GAP, blocksPending: true,
    pity: { after, step, guarantee, expectedChecks }, counterKey: spot.gem, resetOn: 'spawn',
    migration: { missingOnly: true, from: 'q', to: 'qd', zeroIfOwned: true, pendingTo: 'wait' } });
  for (const raid of chapterRaids) {
    const { key, chapter, battleAt, weather, dropRate, dropPolicy, bossColorRule, weatherOnlyAt } = raid;
    add(key, 'chapter_raid', 'missingColorWin', { chapter, location: battleAt, weatherOnlyAt, when: weather, rate: dropRate,
      dropPolicy, bossColorRule, color: bossColorRule.shinyOnly ? 'shiny' : 'both', colorRule: 'boss' });
  }
  const ug = g.CONFIG.UNDERGROUND;
  for (const [id, key] of Object.entries(g.Mega.RANK_GEMS)) add(key, 'milestone', 'rank', { id: +id, rank: ug.RANK_MAX, colorRule: 'matching', retroactive: true });
  const tower = g.Mega.TOWER_GEM;
  for (const color of ['normal','shiny']) add(tower.key, 'milestone', 'towerBest', { color, floor: color === 'normal' ? tower.floor : tower.shiny, colorRule: 'fixed', retroactive: true });
  add('kangaskhanite', 'milestone', 'hatched', { id: 115, colorRule: 'matching', retroactive: true });
  add('audinite', 'milestone', 'eggsWhileNursing', { id: g.Mega.NURSE, eggs: g.Mega.NURSE_EGGS, colorRule: 'matching', separateCounters: true });
  for (const key of ug.MEGA_STONES.KEYS) add(key, 'geode', 'openSupreme', { rate: ug.MEGA_STONES.RATE, candidates: [...ug.MEGA_STONES.KEYS] });
  add('alakazite', 'casino', 'prizeSlot', { coinPusher });
  const daily = cfg => ({ baseRuns: 1, extraAfter: [...cfg.MORE], partySize: cfg.TEAM });
  const partyRules = { candy: daily(g.CONFIG.CANDY_RUN), bloc: daily(g.CONFIG.BLOC_BOSS) };
  return { sourcesByKey, chapterRaids, stonePolicy, coinPusher, partyRules, spotPity, normalCapture };
}
