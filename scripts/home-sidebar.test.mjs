import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import test from 'node:test';
import { resolveConfig } from 'vitepress';
import { themeForPage } from '../docs/.vitepress/theme/utils/homeSidebar.mjs';

const docs = new URL('../docs/', import.meta.url);
const { site } = await resolveConfig(fileURLToPath(docs));
const links = theme => theme.sidebar.flatMap(group => group.items.map(item => item.link));

for (const locale of ['root', 'en', 'ja']) {
  const prefix = locale === 'root' ? '' : locale + '/';
  const guide = '/' + prefix + 'guide/';
  const route = guide + 'growth-route';
  const theme = site.locales[locale].themeConfig;

  test(locale + ' homepage omits only Growth Route, preserving sibling order and groups', () => {
    const original = links(theme);
    assert.equal(original.filter(link => link === route).length, 1);
    const home = themeForPage(theme, prefix + 'index.md');
    assert.deepEqual(links(home), original.filter(link => link !== route));
    assert.deepEqual(home.sidebar.map(group => group.text), theme.sidebar.map(group => group.text));
    const training = home.sidebar.find(group => group.items.some(item => item.link === guide + 'core-growth'));
    assert.deepEqual(training.items.map(item => item.link),
      ['core-growth', 'tower-priority', 'shiny-trade'].map(slug => guide + slug));
    assert.deepEqual(links(theme), original);
  });

  test(locale + ' direct and contextual pages retain the full sidebar after a home visit', () => {
    themeForPage(theme, prefix + 'index.md');
    for (const page of ['guide/growth-route.md', 'guide/core-growth.md', 'guide/index.md']) {
      assert.equal(themeForPage(theme, prefix + page), theme);
      assert.ok(links(theme).includes(route));
    }
    assert.match(readFileSync(new URL(prefix + 'guide/growth-route.md', docs), 'utf8'), /<GrowthRouteView\s*\/>/);
  });
}

if (process.env.HOME_SIDEBAR_DIST) {
  for (const prefix of ['', 'en/', 'ja/']) {
    test((prefix || 'root') + ' rendered sidebar filters only the homepage', () => {
      const sidebarLinks = page => {
        const html = readFileSync(resolve(process.env.HOME_SIDEBAR_DIST, prefix + page + '.html'), 'utf8');
        const nav = html.match(/<nav\b[^>]*id="VPSidebarNav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
        assert.ok(nav, page);
        return [...nav.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(match => match[1]);
      };
      const home = sidebarLinks('index');
      const direct = sidebarLinks('guide/growth-route');
      assert.deepEqual(sidebarLinks('guide/core-growth'), direct);
      assert.equal(direct.filter(link => link.endsWith('/guide/growth-route')).length, 1);
      assert.deepEqual(home, direct.filter(link => !link.endsWith('/guide/growth-route')));
    });
  }
}
