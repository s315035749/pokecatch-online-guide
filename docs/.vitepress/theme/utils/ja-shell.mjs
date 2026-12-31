// Locale paths are site-relative. VitePress applies the deployment base once.
export function localizedPath(path, prefix, base = '/') {
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(path)) return path;
  const split = path.search(/[?#]/);
  let slug = (split < 0 ? path : path.slice(0, split)).replace(/^\/+/, '');
  const root = base.replace(/^\/+|\/+$/g, '');
  if (root && (slug === root || slug.startsWith(root + '/'))) slug = slug.slice(root.length + 1);
  slug = slug.replace(/^(?:(?:en|ja)(?:\/|$))+/, '').replace(/(^|\/)index(?:\.md|\.html)?$/, '$1');
  return prefix + '/' + slug + (split < 0 ? '' : path.slice(split));
}

// Only transfer public selectors. Never serialize search text, Box state or arbitrary URL fields.
const filterKeys = new Set(['mode', 'region', 'tab', 'cat', 'weather', 'phase', 'color', 'diff']);
const numberKeys = new Set(['id', 'boss', 'form', 'q']);
export function publicSuffix(search, hash) {
  const params = new URLSearchParams();
  for (const [k,v] of new URLSearchParams(search)) {
    if ((k === 'from' && v === 'team') || (filterKeys.has(k) && /^[a-z0-9][a-z0-9_-]{0,31}$/i.test(v)) ||
        (numberKeys.has(k) && /^\d{1,8}$/.test(v))) params.set(k, v);
  }
  const anchor = /^#[a-z0-9_-]{1,80}$/i.test(hash) ? hash : '';
  return (params.size ? '?' + params : '') + anchor;
}
