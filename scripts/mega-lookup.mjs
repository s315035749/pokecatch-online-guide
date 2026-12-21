// Color is an instruction to select a form, not part of its name.
export function splitMegaQuery(text) {
  const marker = /异色|闪光|✦|普通(?!系|属性)|\b(?:shiny|normal)\b/i;
  const found = text.match(marker);
  if (!found) return { text: text.trim() };
  return { text: text.replace(marker, '').trim(), shiny: !/^(普通|normal)$/i.test(found[0]) };
}

export function chapterNumber(text) {
  const match = text.match(/^(?:ch\.?([0-9]+)|第([0-9]+)章)$/i);
  return match ? Number(match[1] ?? match[2]) : undefined;
}

// Match the time, weather and chapter on the same route. Weather here is
// a required condition, not the weather a route happens to support.
export function farmRoutes(stone, { category, chapter, phase, weather, shiny }) {
  const matches = (at, phases, required) =>
    (chapter === undefined || chapter === at) &&
    (phase === 'all' || phases.includes(phase)) &&
    (weather === 'all' || (weather === 'none' ? !required.length : required.includes(weather)));
  return stone.sources.flatMap(source => {
    const { channel, color } = source;
    if (category !== 'all' && category !== channel) return [];
    if (shiny !== undefined && color !== 'both' && color !== (shiny ? 'shiny' : 'normal')) return [];
    if (channel === 'wild') {
      const places = stone.wildLocations.filter((_, i) => {
        const location = source.locations[i];
        return location.windows.some(w => matches(location.chapter, w.phase, w.weather.includes('clear') ? [] : w.weather));
      });
      return places.length ? [{ source, places }] : [];
    }
    if (channel === 'spot' || channel === 'chapter_raid') {
      const when = source.conditions.when;
      const time = when === 'night' || when === 'day';
      const at = channel === 'spot' ? source.locations[0].chapter : source.chapter;
      return matches(at, time ? [when] : ['day', 'night'], when && !time ? [when] : []) ? [{ source }] : [];
    }
    if (phase !== 'all' || weather !== 'all') return [];
    return chapter === undefined || chapter === source.chapter ? [{ source }] : [];
  });
}
