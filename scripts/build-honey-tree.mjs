const DAY = 86_400_000;

// Use the game's dated schedule, including collisions between rare rotations.
// A yearly horizon keeps ordinary daily syncs stable and the site self-contained.
export function buildHoneyTree(g, year = new Date().getUTCFullYear()) {
  const spot = g.CONFIG.DAILY_SPOTS.find(s => s.honey);
  if (!spot?.zones.length || !spot.pool) throw new Error('Missing Honey Tree rotation');
  const locations = [];
  const index = new Map();
  for (const [ci, chapter] of g.STORY.CHAPTERS.entries()) {
    for (const step of chapter.steps) {
      if (step.kind !== 'route' || !step.wild || !spot.zones.includes(step.name)) continue;
      const zh = g.I18N['zh-Hans'][step.name];
      const en = g.I18N.en[step.name];
      if (!zh || !en || index.has(step.name)) throw new Error(`Invalid Honey Tree route: ${step.name}`);
      index.set(step.name, locations.length);
      locations.push({ chapter: ci + 1, zh, en, cloak: g.Adventure.capeOf(412, step) });
    }
  }
  if (index.size !== spot.zones.length) throw new Error('Incomplete Honey Tree routes');

  const firstDay = Date.UTC(year, 0, 1) / DAY;
  const endDay = Date.UTC(year + 5, 0, 1) / DAY;
  const days = Array.from({ length: endDay - firstDay }, (_, offset) => {
    const zone = g.Adventure.spotOn(spot, firstDay + offset);
    if (!index.has(zone)) throw new Error(`Unknown Honey Tree route: ${zone}`);
    return index.get(zone);
  });
  const total = Object.values(spot.pool).reduce((sum, weight) => sum + weight, 0);
  const pool = Object.entries(spot.pool)
    .map(([id, weight]) => ({ id: Number(id), percent: weight * 100 / total }))
    .sort((a, b) => b.percent - a.percent);
  return { firstDay, days, locations, pool, share: spot.share };
}
