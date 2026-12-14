// Compute conditional locations independently of the date and the current save.
const labels = {
  morning: ['清晨', 'Morning'], day: ['白天', 'Day'], night: ['夜晚', 'Night'],
  spring: ['仅春', 'Spring'], summer: ['仅夏', 'Summer'], autumn: ['仅秋', 'Autumn'], winter: ['仅冬', 'Winter'],
  clear: ['无特殊天气', 'Clear'], rain: ['下雨', 'Rain'], storm: ['雷暴', 'Storm'],
  sun: ['大晴天', 'Sunny'], snow: ['下雪', 'Snow'], blizzard: ['暴风雪', 'Blizzard'],
  sand: ['沙暴', 'Sandstorm'], fog: ['起雾', 'Fog'], ash: ['火山灰', 'Ash'],
  breeze: ['微风', 'Breeze'], gale: ['狂风', 'Gale'], low: ['低潮', 'Low tide'], high: ['高潮', 'High tide']
};

const quests = {
  'rotom-tv': ['森之洋馆电视', 'Old Chateau TV'], 'rotom-fan': ['旋转洛托姆', 'Fan Rotom'],
  'rotom-heat': ['加热洛托姆', 'Heat Rotom'], 'rotom-wash': ['清洗洛托姆', 'Wash Rotom'],
  'rotom-frost': ['结冰洛托姆', 'Frost Rotom'], 'rotom-mow': ['切割洛托姆', 'Mow Rotom'],
  spiritomb: ['花岩怪', 'Spiritomb'], 'axew-nest': ['牙牙巢穴', 'Axew Nest'], 'egg:636': ['燃烧虫蛋', 'Larvesta Egg']
};

// Merge alternatives only if all remaining constraints are identical. For
// example, night AND rain must not be flattened into night OR rain.
export function groupWindows(rows, axes) {
  if (!rows.length) return [];
  if (!axes.length) return [[]];
  const [axis, ...rest] = axes;
  const branches = new Map();
  for (const value of axis.values) {
    const next = axis.key === 'phase' && value === 'night'
      ? rest.map(a => a.nightValues ? { ...a, values: a.nightValues } : a) : rest;
    const suffix = groupWindows(rows.filter(row => row[axis.key] === value), next);
    if (!suffix.length) continue;
    const key = JSON.stringify(suffix);
    if (!branches.has(key)) branches.set(key, { values: [], suffix });
    branches.get(key).values.push(value);
  }
  return [...branches.values()].flatMap(({ values, suffix }) => {
    if (values.length === axis.values.length && !axis.required) return suffix;
    return suffix.map(tail => [[axis.key, values], ...tail]);
  });
}

function describe(key, values, domain, types) {
  if (key === 'rotation') {
    return ['每日轮换：' + values.map(v => types[v].zh).join('或') + '系',
      'Daily rotation: ' + values.map(v => types[v].en).join(' or ')];
  }
  if (key === 'phase' && values.join() === 'morning,day') return labels.day;
  if (key === 'phase' && domain.length === 3 && values.join() === 'day') return ['白天，不含清晨', 'Day excluding morning'];
  if (key === 'weather' && values.includes('clear') && values.length === domain.length - 1 && values.length > 1) {
    const skip = labels[domain.find(v => !values.includes(v))];
    return [skip[0] + '除外', 'Except ' + skip[1].toLowerCase()];
  }
  return [0, 1].map(lang => values.map(v => labels[v][lang]).join(lang ? ' or ' : '或'));
}

function routeVariants(key, daily, habitat) {
  const variants = [{ spots: [], gifts: {}, conditions: [] }];
  for (const spot of daily) {
    const zone = spot.zones.find(z => key === z || key?.startsWith(z + '|'));
    if (!zone) continue;
    const conditions = spot.honey ? [['甜甜蜜树轮换至此处时', 'When the daily Honey Tree is here']]
      : spot.zones.length > 1 ? [['丑丑鱼每日轮换至此处时', 'When the daily Feebas spot is here']] : [];
    // A singleton schedule selects this route on any build date. The engine
    // applies the correct cloak for the terrain when adding the honey pool.
    variants.push({ spots: [{ ...spot, zones: [zone], rare: undefined }], gifts: {}, conditions });
  }
  for (const k of Object.keys(habitat || {})) {
    if (!k.startsWith('quest:')) continue;
    const quest = k.slice(6);
    const name = quests[quest];
    if (!name) throw new Error('Unknown Pokédex quest: ' + quest);
    const label = ['完成' + name[0] + '任务后', 'After the ' + name[1] + ' quest'];
    variants.push({ spots: [], gifts: { [quest]: true }, conditions: [label] });
  }
  return variants;
}

function routeAxes(g, node, habitat, safari) {
  const climate = g.DAYTIME.indoorNode(node) ? null : g.WEATHER.climateOf(node);
  const seasons = g.DAYTIME.SEASONS.map(s => s.key);
  const skies = ['clear', ...Object.keys(climate || {}).filter(k => climate[k] > 0)];
  return [
    { key: 'rotation', values: safari ? safari.types : [null], required: Boolean(safari) },
    { key: 'season', values: seasons.some(k => habitat?.[k]) ? seasons : [seasons[0]] },
    { key: 'phase', values: !habitat || habitat.morning ? ['morning', 'day', 'night'] : ['day', 'night'] },
    { key: 'weather', values: skies, nightValues: skies.filter(k => !g.CONFIG.WEATHER.TYPES[k]?.daylight) }
  ];
}

// The explicit zonePool phase/weather override skips seasonal logic. Use the
// offline simulator's phase/season controls instead and keep only active rows.
export function createWildDirectory(g, types) {
  const { Adventure, CONFIG, DAYTIME, Game, FORMS } = g;
  const patterns = [...FORMS.formsOf(666)].filter(id => !g.Raids.RAID_FORMS[666].includes(id));
  const female = new Map(FORMS.LIST.filter(f => f.female).map(f => [f.base, f.id]));
  return function wildLocations(node, ci) {
    const daily = CONFIG.DAILY_SPOTS;
    const safariDays = CONFIG.SAFARI_DAYS;
    const safari = Adventure.isSafari(node) ? safariDays : null;
    const key = Adventure.habitatKey(node);
    const habitat = g.HABITATS[key];
    const axes = routeAxes(g, node, habitat, safari);
    const [rotations, seasons, phases, weathers] = axes.map(axis => axis.values);
    const nightSkies = axes.find(axis => axis.key === 'weather').nightValues;
    const originalPhase = DAYTIME.forced;
    const baseline = new Set();
    const result = [];
    try {
      for (const { spots, gifts, conditions } of routeVariants(key, daily, habitat)) {
        CONFIG.DAILY_SPOTS = spots;
        const hits = new Map(); // Group by exact ID and encounter method.
        const state = { ...Game.S, adv: { ...Game.S.adv, gifts } };
        Game.sandbox(state, () => {
          for (const rotation of rotations) {
            if (safari) CONFIG.SAFARI_DAYS = { ...safari, types: [rotation] };
            for (const season of seasons) {
              if (seasons.length > 1) DAYTIME.forceSeason(season);
              for (const phase of phases) {
                if ((node.day && phase === 'night') || (node.night && phase !== 'night')) continue;
                DAYTIME.force(phase);
                const skies = phase === 'night' ? nightSkies : weathers;
                for (const weather of skies) {
                  const scene = { ...node, weather: weather === 'clear' ? null : weather };
                  const slot = { rotation, season, phase, weather };
                  for (const entry of Adventure.zonePool(scene, ci, false, null, true)) {
                    if (!entry.on || !(entry.pct > 0)) continue;
                    // Sex and Vivillon pattern are resolved after rolling the species.
                    // Aggregate the latter first, then expand only non-raid patterns.
                    const species = FORMS.baseOf(entry.id) === 666 ? 666 : entry.id;
                    const ids = female.has(species) ? [species, female.get(species)] : [species];
                    for (const id of ids) {
                      const signature = [rotation, season, phase, weather, id].join(':');
                      if (baseline.has(signature)) continue;
                      if (!conditions.length) baseline.add(signature);
                      const evolved = Boolean(entry.evolved);
                      const method = id + ':' + evolved;
                      if (!hits.has(method)) hits.set(method, { id, rows: [], evolved });
                      hits.get(method).rows.push(slot);
                    }
                  }
                }
              }
            }
          }
        });
        for (const { id, rows, evolved } of hits.values()) {
          const qualifiers = [...conditions];
          if (node.tide) qualifiers.push(labels[node.tide]);
          if (node.veil?.ids?.includes(id) || node.veil?.types?.some(type => Game.DEX[id].types.includes(type))) {
            const requirement = {
              'silph-scope': ['取得西尔佛检视镜后', 'With the Silph Scope'],
              'devon-scope': ['取得得文侦测镜后', 'With the Devon Scope']
            }[node.veil.after];
            if (!requirement) throw new Error('Unknown capture requirement: ' + node.veil.after);
            qualifiers.push(requirement);
          }
          if (evolved) qualifiers.push(['野生进化型', 'Wild evolved form']);
          if (id === 666) qualifiers.push(['花纹受世界分区限制', 'Pattern depends on world region']);
          for (const window of groupWindows(rows, axes)) {
            const parts = [...qualifiers, ...window.map(([key, values]) => describe(key, values, axes.find(a => a.key === key).values, types))];
            for (const form of id === 666 ? patterns : [id]) {
              result.push({ id: form, zh: parts.map(p => p[0]).join('，'), en: parts.map(p => p[1]).join(', ') });
            }
          }
        }
      }
      return result;
    } finally {
      CONFIG.DAILY_SPOTS = daily;
      CONFIG.SAFARI_DAYS = safariDays;
      DAYTIME.force(originalPhase);
      if (seasons.length > 1) DAYTIME.forceSeason(null);
    }
  };
}
