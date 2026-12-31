// VitePress uses the same sidebar for desktop navigation and the mobile drawer.
export function themeForPage(theme, relativePath) {
  if (!['index.md', 'en/index.md', 'ja/index.md'].includes(relativePath)) return theme;

  const hidden = '/' + relativePath.replace('index.md', 'guide/growth-route');
  const sidebar = theme.sidebar.map(group => {
    if (!group.items?.some(item => item.link === hidden)) return group;
    return { ...group, items: group.items.filter(item => item.link !== hidden) };
  });
  return { ...theme, sidebar };
}
