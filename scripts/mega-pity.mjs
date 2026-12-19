// 'after' is the last unboosted attempt, not necessarily the client's FROM.
const units = {
  missingColorWin: ['win', 'expectedWins'], discoveryCheck: ['check', 'expectedChecks'],
  eligibleDefeat: ['defeat', 'expectedDefeats'], openSupreme: ['open', 'expectedOpens']
};

export function curve(base, after, step, rollUnit = 'missingColorWin', gap) {
  if (!(step > 0 && base > 0 && base <= 1 && Number.isInteger(after) && after >= 0 &&
        after + Math.ceil((1 - base) / step) <= 10000)) throw new Error('Invalid Mega pity');
  const [unit, mean] = units[rollUnit];
  const rows = [];
  let survival = 1, expected = 0;
  for (let n = 1; ; n++) {
    const rate = Math.min(1, base + Math.max(0, n - after) * step);
    expected += survival;
    survival *= 1 - rate;
    // Rounding a cumulative probability to one must not move the guarantee forward.
    const cumulative = rate === 1 ? 1 : Math.min(1 - Number.EPSILON, 1 - survival);
    rows.push({ [unit]: n, rate, cumulative });
    if (rate === 1) return { base, after, firstBoost: after + 1, step, rollUnit, guarantee: n,
      [mean]: expected, ...(gap == null ? {} : { gap, expectedAdditionalBattles: (expected - 1) * gap,
        guaranteedAdditionalBattles: (n - 1) * gap }), rows };
  }
}

// Conditional cost starting at the next eligible roll. A spot can roll immediately
// if there was no prior check. Subsequent checks are at least gap battles apart.
export function megaPityCost(pity, failures = 0, attempts = 1) {
  if (!Number.isSafeInteger(failures) || failures < 0 || !Number.isSafeInteger(attempts) || attempts < 1) {
    throw new RangeError('Invalid Mega pity counters');
  }
  const { base, after, step, guarantee, gap } = pity;
  const remaining = Math.max(1, guarantee - failures);
  const rateAt = n => Math.min(1, base + Math.max(0, failures + n - after) * step);
  let survival = 1, expected = 0, cumulative = 1;
  for (let n = 1; n <= remaining; n++) {
    expected += survival;
    survival *= 1 - rateAt(n);
    if (n === attempts && n < remaining) cumulative = Math.min(1 - Number.EPSILON, 1 - survival);
  }
  return { rate: rateAt(1), cumulative, guarantee: remaining, expected,
    ...(gap == null ? {} : { expectedAdditionalBattles: (expected - 1) * gap,
      guaranteedAdditionalBattles: (remaining - 1) * gap }) };
}

// These parsers run only after buildMegaRules verifies the exact bundle digest.
export function chapterOffset(src, config, current) {
  const { GEM, SHINY, PITY: p } = config;
  // Follow the same color, dry counter, threshold and step through the final roll.
  const matches = [...src.matchAll(/const ([\w$]+)=\(([\w$]+)\?([\w$]+)\(([\w$]+)\)\.s:\3\(\4\)\.n\)\+1,([\w$]+)=\2\?([\w$]+)\.SHINY_FROM:\6\.FROM,([\w$]+)=\2\?\6\.SHINY_STEP:\6\.STEP;return Math\.min\(1,[\w$]+\+Math\.max\(0,\1-\5(\+1)?\)\*\7\)/g)];
  const inclusive = !!matches[0]?.[8];
  if (matches.length !== 1 || inclusive !== current || GEM !== .03 || SHINY !== .1 ||
      p.FROM !== 30 || p.STEP !== (current ? .005 : .01) || p.SHINY_FROM !== (current ? 10 : 5) ||
      p.SHINY_STEP !== .01) throw new Error('Mega chapter pity changed');
  return Number(inclusive);
}

export function extractDropPity(src, g, current) {
  const { MEGA_STONES: stones } = g.CONFIG.UNDERGROUND;
  if (!current) {
    if (stones.PITY || g.Mega.dropChance || g.Mega.spotChance) throw new Error('Unexpected Mega pity in legacy engine');
    return { wildPity: null, geodePity: null };
  }
  // Wild thresholds live in a closure, not CONFIG. Compare the next-roll expression
  // with the local rate table; do not infer thresholds from encounter frequency.
  const defs = [...src.matchAll(/([\w$]+)=\{STEP:([.\d]+),FROM:\{\.01:(\d+),\.015:(\d+),\.03:(\d+)\}\},([\w$]+)=([\w$]+)=>\1\.FROM\[\7\.rate\]/g)];
  if (defs.length !== 1 || typeof g.Mega.dropChance !== 'function' || typeof g.Mega.spotChance !== 'function') {
    throw new Error('Missing or ambiguous Mega wild pity');
  }
  const [[, variable, step, low, mid, high, threshold]] = defs;
  const local = src.slice(defs[0].index, defs[0].index + 1500);
  const chance = local.match(/Math\.min\(1,([\w$]+)\.rate\+Math\.max\(0,[\w$]+\(\1\)\+2-([\w$]+)\(\1\)\)\*([\w$]+)\.STEP\)/);
  if (+step !== .005 || +low !== 100 || +mid !== 75 || +high !== 50 ||
      chance?.[2] !== threshold || chance[3] !== variable ||
      !local.includes('.fixedRoll("gem:"+') || !/\.nd\[[\w$]+\]=[\w$]+\+1,null;[\w$]+\.nd\[[\w$]+\]=0/.test(local)) {
    throw new Error('Mega wild pity changed');
  }
  const wildPity = Object.fromEntries([[.01,low],[.015,mid],[.03,high]].map(([base, from]) =>
    [base, curve(base, Number(from) - 1, +step, 'eligibleDefeat')]));
  for (const drop of g.Mega.DROPS) {
    if (!wildPity[drop.rate] || (Array.isArray(drop.gem) && !drop.tag)) throw new Error('Unknown Mega wild counter');
  }
  const { RATE, PITY, KEYS } = stones;
  if (RATE !== .1 || PITY?.FROM !== 10 || PITY.STEP !== .025 ||
      KEYS.join(',') !== 'aerodactylite,steelixite,sablenite' ||
      !/\.opened\?\.\[4\]\|\|0\)-1\);if\([\w$]+\(20\)>=Math\.min\(1,([\w$]+)\.RATE\+Math\.max\(0,([\w$]+)\+2-\1\.PITY\.FROM\)\*\1\.PITY\.STEP\)\)return ([\w$]+)\.stoneDry=\2\+1,null;\3\.stoneDry=0/.test(src)) {
    throw new Error('Mega Supreme geode pity changed');
  }
  return { wildPity, geodePity: curve(RATE, PITY.FROM - 1, PITY.STEP, 'openSupreme') };
}
