// Canonical order in 0.6.35 CONFIG.UNDERGROUND.THEMES. Persisting the numeric
// keys in this order also makes them independent of the user's bay order.
export const themeKeys = Object.freeze([
  'flooded', 'volcanic', 'crystal', 'dark', 'ancient', 'galleries',
  'lush', 'industrial', 'frozen', 'ossuary', 'hideout', 'meteor'
]);

const index = new Map(themeKeys.map((key, i) => [key, i]));
function maskOf(keys) {
  let mask = 0;
  for (const key of keys) {
    const i = index.get(key);
    if (i === undefined) throw new RangeError('UNKNOWN_THEME');
    if (mask & (1 << i)) throw new RangeError('CONFLICTING_THEMES');
    mask |= 1 << i;
  }
  return mask;
}

const labels = Array.from({length: 1 << themeKeys.length}, (_, mask) =>
  themeKeys.flatMap((_, i) => mask & (1 << i) ? [i] : []).join(','));
export function screenKey(keys) {
  return labels[maskOf(keys)];
}

// Underground.send excludes every displayed cave and every next cave already
// reserved by a busy bay. Within an entire wave all draws are without
// replacement. Every unordered subset has the same number of permutations.
const transitions = new Map();
export function nextScreens(visibleKeys, sentKeys = visibleKeys) {
  if (!visibleKeys.length || visibleKeys.length > 4) throw new RangeError('SLOT_COUNT');
  const visible = maskOf(visibleKeys);
  const sent = sentKeys === visibleKeys ? visible : maskOf(sentKeys);
  if (sent & ~visible) throw new RangeError('UNAVAILABLE_THEME');
  const key = (visible << themeKeys.length) | sent;
  if (transitions.has(key)) return transitions.get(key);
  const available = themeKeys.map((_, i) => 1 << i).filter(bit => !(visible & bit));
  const screens = [];
  function choose(first, left, mask) {
    if (!left) {
      screens.push(Object.freeze(themeKeys.filter((_, i) => mask & (1 << i))));
      return;
    }
    for (let i = first; i <= available.length - left; i++) {
      choose(i + 1, left - 1, mask | available[i]);
    }
  }
  choose(0, sentKeys.length, visible ^ sent);
  transitions.set(key, Object.freeze(screens));
  return screens;
}
