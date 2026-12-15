// Static steps can share a scene with a wild route without having a habitat.
export function encounterPlace(g, node, ci) {
  return {
    region: g.STORY.regionOf(ci).key, chapter: ci + 1, location: node.name,
    locationKey: node.scene || g.Adventure.habitatKey(node) || node.name
  };
}

export function allowedWeather(g, node) {
  // climateOf uses the current chapter when ch is absent.
  const climate = g.DAYTIME.indoorNode(node) ? null : g.WEATHER.climateOf(node);
  const day = ['clear', ...Object.keys(climate || {}).filter(k => climate[k] > 0)];
  const night = day.filter(k => !g.CONFIG.WEATHER.TYPES[k]?.daylight);
  return { morning: day, day, night };
}

// One observation describes one stop, not a chapter-wide set of skies. Missing
// evidence is unknown (null); only an explicit true qualifies for a preview.
export function matchesEncounter(window, local) {
  if (!local) return null;
  let unknown = false;
  for (const key of ['region', 'chapter', 'locationKey', 'location']) {
    if (!local[key] || !window[key]) unknown = true;
    else if (local[key] !== window[key]) return false;
  }
  if (local.sourceKind && local.sourceKind !== window.sourceKind) return false;
  if (local.unlocked === false) return false;
  if (local.unlocked !== true) unknown = true;
  for (const key of ['phase', 'weather', 'season', 'rotation']) {
    if (!window[key]?.length) continue;
    if (local[key] == null) unknown = true;
    else if (!window[key].includes(local[key])) return false;
  }
  if (window.dailyZone) {
    const spot = local.spot;
    if (!Number.isInteger(local.day) || !Number.isInteger(spot?.day) || !spot.zone || !spot.sourceKind) unknown = true;
    else if (spot.day !== local.day || spot.zone !== window.dailyZone || spot.sourceKind !== window.sourceKind) return false;
  }
  if (window.questKey) {
    if (local.gifts == null) unknown = true;
    else if (Boolean(local.gifts[window.questKey]) !== (window.questStage === 'after')) return false;
  }
  if (window.caught?.length) {
    if (!local.caught) unknown = true;
    else if (!window.caught.every(id => local.caught.includes(id))) return false;
  }
  if (window.needs) {
    if (!local.items) unknown = true;
    else if ((local.items[window.needs] ?? 0) < (window.needN ?? 1)) return false;
  }
  for (const key of window.requires || []) {
    if (key === 'quest:' + window.questKey) continue;
    if (key.startsWith('tide:')) {
      if (!local.tide) unknown = true;
      else if (key !== 'tide:' + local.tide) return false;
    } else if (!local.flags) unknown = true;
    else if (!local.flags.includes(key)) return false;
  }
  return unknown ? null : true;
}
