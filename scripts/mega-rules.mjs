// Offline rules shared by the Pokédex and the Mega guide. No generated guide input.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createWildDirectory } from './pokedex-habitats.mjs';
import { extractCoinPusher } from './casino-pusher.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';

import { curve, extractDropPity, chapterOffset } from './mega-pity.mjs';
export { megaPityCost } from './mega-pity.mjs';

export { extractCoinPusher };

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

export function readMegaApp(cacheDir = fileURLToPath(new URL('../../cache/', import.meta.url))) {
  const manifest = JSON.parse(readFileSync(join(cacheDir, 'manifest.json'), 'utf8'));
  if (!manifest.build) throw new Error('Missing Mega reference build in cache manifest');
  const src = readFileSync(join(cacheDir, 'app.js'), 'utf8');
  verifyReferenceBuild(src, manifest);
  return src;
}

// The engine exports the base and gap, but keeps the ramp beside the qd initializer.
export function extractSpotPity(src, mega) {
  const pity = parseSpotPity(src, mega, typeof mega.spotChance === 'function');
  verifyReferenceBuild(src);
  return pity;
}

function parseSpotPity(src, mega, current) {
  const defs = [...src.matchAll(/const ([\w$]+)=([.\d]+),([\w$]+)=(\d+),([\w$]+)=\{FROM:(\d+),STEP:([.\d]+)\},([\w$]+)=[\w$]+=>\{const [^;]{1,100}\.qd\|\|=\{\};/g)];
  if (defs.length !== 1) throw new Error('Missing or ambiguous Mega spot pity');
  const [def] = defs;
  const [, rateVar, rate, gapVar, gap, pityVar, from, step, dryVar] = def;
  const local = src.slice(def.index, def.index + 6000);
  const formula = local.match(/=([\w$]+)=>Math\.min\(1,([\w$]+)\+Math\.max\(0,([\w$]+)\(\1\)\+([12])-([\w$]+)\.FROM\)\*\5\.STEP\)/);
  if (+rate !== mega.SPOT_RATE || +gap !== mega.SPOT_GAP || +rate !== .01 || +gap !== 15 ||
      +from !== (current ? 35 : 30) || +step !== .005 ||
      !local.includes(`SPOT_RATE:${rateVar},SPOT_GAP:${gapVar},${current ? 'spotChance:' : 'spot:'}`) ||
      formula?.[2] !== rateVar || formula[3] !== dryVar || +formula[4] !== (current ? 2 : 1) || formula[5] !== pityVar ||
      !local.includes('.fixedRoll("spot:"+')) {
    throw new Error('Mega spot pity changed: verify the discovery check before generating guides');
  }
  return curve(+rate, +from + 1 - Number(formula[4]), +step, 'discoveryCheck', +gap);
}

function captureMatch(src, pattern, label) {
  const matches = [...src.matchAll(pattern)];
  if (matches.length !== 1) throw new Error(`Mega Elite capture: missing or ambiguous ${label}`);
  return matches[0];
}

// The override supplies the per-ball probability. Four successful shakes land that ball.
function verifyCaptureRoll(src, throwBall) {
  const [, roll, options, body] = captureMatch(src,
    /function ([\w$]+)\([\w$]+,[\w$]+=!1,([\w$]+)=null\)\{(.{1,800}?\.stats\.throws\+\+;.{1,350}?type:"capture",ball:[\w$]+,shakes:Math\.min\(3,[\w$]+\),success:[\w$]+),/g,
    'single ball');
  const { override, threshold } = captureMatch(body,
    /\.stats\.throws\+\+;const ([\w$]+)=(?<override>[\w$]+)\?\.prob\?\?[^,]+,(?<threshold>[\w$]+)=Math\.pow\(\1,\.25\);/g, 'shake probability').groups;
  const { check } = captureMatch(body,
    /let ([\w$]+)=0;(?:[^;]{1,100}|const [\w$]+=[^;]{1,130}"bosscatch"\):[\w$]+);for\(;\1<4&&[\w$]+\(\)<(?<check>[\w$]+);\)\1\+\+;const ([\w$]+)=\1===4,[\w$]+=\{type:"capture",ball:[\w$]+,shakes:Math\.min\(3,\1\),success:\3$/g, 'shake result').groups;
  if (roll !== throwBall || options !== override || threshold !== check || body.split('.stats.throws++').length !== 2) {
    throw new Error('Mega Elite capture changed: verify throw count and shake probability');
  }
}

function capturePity(src, { FROM, STEP }, throwBall) {
  if (FROM !== 250 || STEP !== .001) throw new Error('Mega Elite capture: unexpected pity settings');
  // Both Tuesday colors use MegaRaid.odds. Non-Mega shiny encounters keep the constant rate.
  const [, shinyThrow] = captureMatch(src,
    /([\w$]+)\([^;]{1,70},!0,\{prob:[\w$]+\.LegendZones\.get\(([\w$]+)\.zone\)\?\.mega\?[\w$]+\.MegaRaid\.odds\(\2\.zone,!0\):[\w$]+\.ELITE\.CHROMA\.CATCH,ball:"ultra-ball"\}\);return [\w$]+\?\.type==="capture"/g, 'shiny throw');
  if (shinyThrow !== throwBall) throw new Error('Mega Elite capture: different throw helpers');
  captureMatch(src,
    /([\w$]+)=\([\w$]+\?\s*([\w$]+)\?\.cx:\2\?\.mc\)\?\.tries\|\|0;return Math\.min\(1,[\w$]+\.CONFIG\.ELITE\.CHROMA\.CATCH\+\(([\w$]+)\?Math\.max\(0,\1-\3\.FROM\+1\)\*\3\.STEP:0\)\)/g, 'per-color throw probability');
  return { firstBoostThrow: FROM + 1, increment: STEP, separateColors: true };
}

function extractSeparateCapture(src, config) {
  const rate = config.ELITE.CHROMA.CATCH;
  const rewards = config.MEGA_RAID.REWARDS;
  const [unlocksTier] = config.ELITE.TIERS;
  if (rewards[1] !== 'gem' || Object.values(rewards).includes('capture') || rate !== .01 || unlocksTier !== 1) {
    throw new Error('Mega Elite capture changed: verify the separate battle and first Elite reward');
  }

  // Stage 7 borrows the tier I battle stats. It does not clear tier I.
  captureMatch(src, /const ([\w$]+)=([\w$]+)===7;if\(\1&&\(\2=1\),.{1,450}?,elite:\2,.{1,60}?\.\.\.\1\?\{mcap:!0\}/g, 'mcap stage');
  captureMatch(src, /return!!([\w$]+)\?\.mc\?\.caught\|\|\1\?\.got\?\.\[1\]==="capture"\},[^;]{1,80}\.eliteNext\([\w$]+\)\|\|\([^;]{1,40}\?6:0\):7,/g, 'capture progression');

  // The two counters are independent even though the base chance is shared.
  const [, zone, settle] = captureMatch(src, /if\(([\w$]+)\.zone\?\.mcap\)\{(.{1,450}?)\}if\(/g, 'mcap result');
  const pity = config.MEGA_RAID.PITY;
  const mcap = captureMatch(settle, pity ?
    /^const ([\w$]+)=([\w$]+)\([\w$]+,!0,\{prob:[\w$]+\.MegaRaid\.odds\((?<target>[\w$]+)\.zone\),ball:"ultra-ball"\}\);return \1\?\.type==="capture"&&(?<record>[\w$]+)\(\k<target>\.zone,\1\),/g :
    /^const ([\w$]+)=([\w$]+)\([\w$]+,!0,\{prob:[\w$]+\.ELITE\.CHROMA\.CATCH,ball:"ultra-ball"\}\);return \1\?\.type==="capture"&&(?<record>[\w$]+)\([\w$]+\.zone,\1\),/g, 'mcap throw');
  const [, result, throwBall] = mcap;
  verifyCaptureRoll(src, throwBall);
  const [, save] = captureMatch(src,
    /function ([\w$]+)\([\w$]+,([\w$]+)\)\{const [^;]{1,80}\.mc\|\|=\{\};if\(([\w$]+)\.tries=\(\3\.tries\|\|0\)\+1,!\2\.success\)return;Object\.assign\(\3,\{caught:/g, 'capture counter');
  if (mcap.groups.record !== save || !settle.includes(`${result}?.success&&(${zone}.zone.won=!0)`) ||
      !settle.includes('.stats.wins++') || !settle.includes('type:"victory"') || settle.includes('eliteWin')) {
    throw new Error('Mega Elite capture changed: verify throws and independent capture progression');
  }
  return { stage: 7, battleTier: 1, ballsPerWin: 1, rate, unlocksTier,
    ...(pity ? { pity: capturePity(src, pity, throwBall) } : {}) };
}

export function extractNormalCapture(src, config) {
  if (!config.VERSION) throw new Error('Mega Elite capture: missing engine version');
  return parseNormalCapture(src, config);
}

function parseNormalCapture(src, config, reference) {
  const rewards = config.MEGA_RAID.REWARDS;
  const separate = rewards[1] === 'gem';
  const expected = [separate ? 'gem' : 'capture', 'gem', 'frame', 'gem', 'gem'];
  if (Object.keys(rewards).length !== expected.length || expected.some((r,i) => rewards[i+1] !== r) ||
      config.ELITE.TIERS.join(',') !== '1,2,3,4,5') throw new Error('Mega Elite capture: unexpected rewards');
  const capture = separate ? extractSeparateCapture(src, config) : extractTierCapture(src, config);
  // Validate the branch itself as well as the authenticated build that supplies it.
  reference ??= verifyReferenceBuild(src, { version: config.VERSION });
  if (referenceFeatures(reference).separateNormalCapture !== separate) {
    throw new Error('Mega Elite capture: build and reward progression disagree');
  }
  return capture;
}

function extractTierCapture(src, config) {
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

export function chapterDry(raid, historicalWins, existing) {
  if (!raid.migration) return null;
  const wins = Math.max(0, Math.floor(+historicalWins || 0));
  return existing ?? { n: wins, s: Math.floor(wins * raid.migration.shinyShare) };
}

// WEATHER.roll first pools the chapter's climates, then maps the selected
// weather back to the actual battle node. Keep that ordered draw in the data.
function naturalWeather(g, raid, extraTypes) {
  if (!extraTypes.includes(raid.when)) return null;
  const node = g.MegaChapters.node(raid.key);
  const climate = g.WEATHER.climateOf(node);
  const { CHANCE, TYPES, TRANSLATE } = g.CONFIG.WEATHER;
  const weights = {};
  for (const route of g.STORY.CHAPTERS[node.ch].steps) {
    if (route.kind !== 'route' || route.indoor) continue;
    for (const [key, weight] of Object.entries(g.WEATHER.climateOf({ ...route, ch: node.ch }) || {})) {
      weights[key] = (weights[key] || 0) + weight;
    }
  }
  function choices(night) {
    const allowed = key => !night || !TYPES[key]?.daylight;
    return Object.entries(weights).filter(([key]) => allowed(key)).map(([key, weight]) => {
      const local = [key, ...(TRANSLATE[key] || [])].find(sky => climate[sky] && allowed(sky));
      return { weight, opens: local === raid.when };
    });
  }
  const [morning, , night] = g.DAYTIME.PHASES;
  return { key: 'ch' + node.ch, chance: CHANCE, dawn: morning.from, dusk: night.from,
    day: choices(false), night: choices(true) };
}

function chapterRule(g, raid, offset, extraTypes) {
  const { GEM, SHINY, PITY, EVENT } = g.CONFIG.MEGA_CHAPTER;
  const fixed = raid.gem != null;
  const dropRate = raid.gem ?? GEM;
  return {
    key: raid.key, chapter: g.MegaChapters.chapterOf(raid.key) + 1,
    battleAt: raid.at[0], weatherOnlyAt: [...raid.at.slice(1)], weather: raid.when ?? null,
    offWindowWeather: ({ storm: 'rain', blizzard: 'snow' })[raid.when] ?? null,
    threshold: EVENT, dropRate, dropPolicy: fixed ? 'fixed' : 'perColor',
    naturalWeather: naturalWeather(g, raid, extraTypes),
    bossColorRule: raid.shiny ? { shinyOnly: true } : { shinyOnly: false, shinyBeforeNormal: SHINY, shinyAfterNormal: 1 },
    migration: fixed ? null : { missingOnly: true, shinyShare: SHINY },
    pity: fixed ? null : {
      normal: curve(dropRate, PITY.FROM - offset, PITY.STEP),
      shiny: curve(dropRate, PITY.SHINY_FROM - offset, PITY.SHINY_STEP)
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
    if (drop.when && !drop.inside && g.DAYTIME.indoorNode(node)) return [];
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
  const reference = verifyReferenceBuild(appSrc);
  if (g.CONFIG.VERSION !== reference.version) throw new Error('Unexpected Mega engine version');
  if (g.BUILD !== reference.build) throw new Error('Unexpected Mega engine build');
  const normalCapture = parseNormalCapture(appSrc, g.CONFIG, reference);
  if (normalCapture.pity) {
    for (const id of g.MegaRaid.BOSSES) {
      for (const [mc, cx] of [[0, 249], [249, 248], [250, 1238], [251, 1239], [1240, 0]]) {
        g.Game.sandbox({ elite: { [id]: { mc: { tries: mc }, cx: { tries: cx } } } }, () => {
          for (const [shiny, tries] of [[false, mc], [true, cx]]) {
            const { firstBoostThrow, increment } = normalCapture.pity;
            const nextThrow = tries + 1;
            const expected = Math.min(1, normalCapture.rate + Math.max(0, nextThrow - firstBoostThrow + 1) * increment);
            if (g.MegaRaid.odds(id, shiny) !== expected) throw new Error(`Mega capture odds mismatch for #${id}`);
          }
        });
      }
    }
  }
  // The spot, chapter, wild and geode formulas must agree with the engine API.
  const current = typeof g.Mega.spotChance === 'function';
  const offset = chapterOffset(appSrc, g.CONFIG.MEGA_CHAPTER, current);
  const { wildPity, geodePity } = extractDropPity(appSrc, g, current);
  const spotPity = parseSpotPity(appSrc, g.Mega, current);
  types ??= Object.fromEntries(g.CONFIG.SAFARI_DAYS.types.map(t => [t, { zh: t, en: t }]));
  const coinPusher = extractCoinPusher(appSrc, g);
  const stonePolicy = { limitPerColor: 1, countsUsed: true, duplicateHandling: 'trimReadyAndFillMissingShinyOnLoad',
    colorPolicy: { ...coinPusher.colorPolicy, shinyFirst: g.Mega.SHINY_FIRST },
    releaseRefund: { requiresUsed: true, matchingColor: true, legendary: false, returnsBase: false, losesTraining: true } };
  // Only the later chapter selector ORs in a natural WEATHER.roll. Older
  // registered builds still use the event window alone.
  const selector = appSrc.slice(appSrc.indexOf('"mraid:"'), appSrc.indexOf('"mraid:"') + 700);
  const extraTypes = selector.match(/(\["rain","snow"\]).{1,220}\.WEATHER\.roll\(.{1,24}===\w+\.when/);
  if (!extraTypes && (selector.includes('.WEATHER.roll(') || ['0.6.332', '0.6.341', '0.6.342'].includes(reference.version))) {
    throw new Error('Check natural weather conditions for chapter raids');
  }
  const naturalTypes = extraTypes ? JSON.parse(extraTypes[1]) : [];
  const chapterRaids = Array.from(g.MegaChapters.RAIDS, raid => chapterRule(g, raid, offset, naturalTypes)).sort((a,b) => a.chapter - b.chapter);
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
    const counterKey = drop.tag || drop.gem;
    const counter = wildPity ? {
      counterKey, resetOn: 'drop', pity: summary(wildPity[drop.rate]),
      migration: { missingOnly: true, from: 'n', to: 'nd', zeroIfAnyCandidateOwned: true }
    } : {};
    for (const key of candidates) add(key, 'wild', 'eligibleDefeat', { locations, familyIds: [...drop.fam],
      allowedAt: drop.at ? [...drop.at] : null, when: drop.when, rate: drop.rate, candidates, tag: drop.tag || key, ...counter });
  }
  // Keep one full table per rate; sources carry just the summary.
  function summary({ rows, ...pity }) { return pity; }
  for (const spot of g.Mega.SPOTS) add(spot.gem, 'spot', 'discoveryCheck', { locations: findLocations(spot, true),
    team: [...spot.team], when: spot.when, rate: g.Mega.SPOT_RATE, gap: g.Mega.SPOT_GAP, blocksPending: true,
    pity: summary(spotPity), counterKey: spot.gem, resetOn: 'spawn',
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
  const geodeCounter = geodePity ? {
    counterKey: 'stoneDry', resetOn: 'drop', pity: summary(geodePity),
    migration: { from: 'opened[4]', to: 'stoneDry', subtractCurrent: true, zeroIfAnyCandidateOwned: true,
      resetBeforeLeague: true, keepFinite: true }
  } : {};
  for (const key of ug.MEGA_STONES.KEYS) add(key, 'geode', 'openSupreme', {
    rate: ug.MEGA_STONES.RATE, candidates: [...ug.MEGA_STONES.KEYS], ...geodeCounter });
  add('alakazite', 'casino', 'prizeSlot', { coinPusher });
  const daily = cfg => ({ baseRuns: 1, extraAfter: [...cfg.MORE], partySize: cfg.TEAM });
  const partyRules = { candy: daily(g.CONFIG.CANDY_RUN), bloc: daily(g.CONFIG.BLOC_BOSS) };
  return { sourcesByKey, chapterRaids, stonePolicy, coinPusher, partyRules, spotPity, wildPity, geodePity, normalCapture };
}
