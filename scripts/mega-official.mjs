import { verifyReferenceBuild } from './reference-build.mjs';

const label = 'Pokémon conseillés';
const description = 'Ceux qui reviennent le plus dans les équipes qui battent ce légendaire en Élite.';

function check(ok, message) {
  if (!ok) throw new Error(`Mega official: ${message}`);
}

// tips() filters out missing Dex entries. Compare against the original lists
// in the authenticated bundle as well as the zones loaded by the engine.
function readZones(src) {
  const zones = new Map();
  const pattern = /\{mega:!0,zone:"[^"]+",id:(\d+),base:(\d+),[^{}]*?(?:weatherDamage:\{[a-z\d:.,]+\},[^{}]*?)?\btips:\[([\d,]+)\]/g;
  for (const [, id, base, tips] of src.matchAll(pattern)) {
    check(!zones.has(+id), `duplicate zone #${id}`);
    zones.set(+id, { base: +base, ids: tips.split(',').map(Number) });
  }
  check(zones.size === 8, `expected 8 Mega zones, got ${zones.size}`);
  return zones;
}

function text(value, lang, key) {
  check(typeof value === 'string' && value.trim() && !/^#\d+$/.test(value), `missing ${lang} translation for ${key}`);
  return value;
}

function nameOf(g, id, lang) {
  const base = g.FORMS.baseOf(id);
  const dex = g.Game.DEX;
  check(Number.isSafeInteger(base) && dex[base]?.id === base, `invalid base for #${id}`);
  const name = text(g.I18N_DATA?.[lang]?.pokemon?.[base]?.[0], lang, `#${base}`);
  if (base === id) return name;
  if (!g.FORMS.isMega(id)) {
    const form = g.FORMS.LIST.find(f => f.id === id);
    check(form?.base === base && [form.slug, dex[base].key].includes(dex[id].key) && form.form && form.form === dex[id].form,
      `unsupported form #${id}`);
    const label = text(g.I18N[lang][form.form], lang, form.form);
    if (label.includes(name)) return label;
    return `${name} (${label})`;
  }
  check(g.FORMS.isMega(id) && dex[id].key === `${dex[base].key}-mega`, `unsupported form #${id}`);
  const template = text(g.I18N?.[lang]?.['Méga-{name}'], lang, 'Méga-{name}');
  check(template.split('{name}').length === 2, `invalid ${lang} Mega name template`);
  return template.replace('{name}', name);
}

function sameIds(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length && expected.every((id, i) => actual[i] === id);
}

/** Preserve suggestion order and form IDs. Boss keys are not a schedule. */
export function extractMegaOfficial(g, { appSrc, manifest } = {}) {
  check(manifest?.build, 'missing engine manifest build');
  const { version, build } = verifyReferenceBuild(appSrc, manifest);
  check(g?.CONFIG?.VERSION === version, 'engine version mismatch');
  check(g.BUILD === build, 'engine build mismatch');
  const zones = readZones(appSrc.toString('utf8'));
  // Derive the list size from the authenticated zones, then check all eight against the engine.
  const perBoss = zones.values().next().value.ids.length;
  check(perBoss === 7 || perBoss === 12, `unsupported tip count ${perBoss}`);
  const raid = g.MegaRaid;
  const bosses = raid?.BOSSES;
  check(Array.isArray(bosses) && bosses.length === zones.size && new Set(bosses).size === zones.size,
    'missing or duplicate bosses');
  check(typeof raid.tips === 'function' && typeof g.LegendZones?.get === 'function', 'missing engine tips or zones');

  const idsByBoss = {};
  const pokemonById = {};
  for (const boss of bosses) {
    const source = zones.get(boss);
    check(source && g.Game.DEX[boss]?.id === boss, `unknown boss #${boss}`);
    const zone = g.LegendZones.get(boss);
    check(zone?.mega === true && zone.id === boss && zone.base === source.base && g.FORMS.baseOf(boss) === source.base,
      `zone mismatch for #${boss}`);
    const { ids } = source;
    check(ids.length === perBoss && new Set(ids).size === perBoss, `expected ${perBoss} distinct tips for #${boss}`);
    check(sameIds(zone.tips, ids), `zone tips mismatch for #${boss}`);
    for (const id of ids) {
      check(Number.isSafeInteger(id) && id > 0 && g.Game.DEX[id]?.id === id, `invalid Pokémon #${id} for #${boss}`);
      pokemonById[id] ??= { id, nameZh: nameOf(g, id, 'zh-Hans'), nameEn: nameOf(g, id, 'en') };
    }
    const tips = raid.tips(boss);
    check(sameIds(tips, ids), `engine tips mismatch for #${boss}`);
    idsByBoss[boss] = [...tips];
  }
  const tr = (lang, key) => text(g.I18N?.[lang]?.[key], lang, key);
  return {
    version, build, perBoss, idsByBoss, pokemonById,
    labelZh: tr('zh-Hans', label), labelEn: tr('en', label),
    descriptionZh: tr('zh-Hans', description), descriptionEn: tr('en', description)
  };
}
