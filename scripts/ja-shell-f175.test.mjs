import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { releases } from '../shared/feature-releases.mjs';
import { releasesJa } from '../shared/feature-releases-ja.mjs';
import { localizedPath, publicSuffix } from '../docs/.vitepress/theme/utils/ja-shell.mjs';

const read = file => readFileSync(file, 'utf8');
const base = '/pokecatch-online-guide/';
const paths = readdirSync(new URL('../docs/en/', import.meta.url), { recursive: true })
  .filter(p => p.endsWith('.md')).map(p => p.replaceAll('\\', '/').replace(/\.md$/, ''));

test('all language and base combinations keep page slugs and stable anchors', () => {
  for (const root of [base, '/']) for (const from of ['', 'en/', 'ja/']) for (const to of ['', '/en', '/ja']) {
    for (const route of paths) {
      const target = to + '/' + (route === 'index' ? '' : route) + '?tab=gold#scope';
      assert.equal(localizedPath(root + from + route + '?tab=gold#scope', to, root), target);
      assert.equal(localizedPath(target, to, root), target);
    }
  }
  assert.equal(localizedPath('/ja/en/ja/', '/en'), '/en/');
  assert.equal(localizedPath('en', '/ja'), '/ja/');
  assert.equal(localizedPath('https://example.org/en/', '/ja'), 'https://example.org/en/');
  assert.equal(localizedPath('/energy', '/ja'), '/ja/energy');
});

test('language menu copies only public filters and semantic anchors', () => {
  assert.equal(publicSuffix('?mode=mega-raid&boss=25&tab=gold&box=abc&token=no&q=free%20text', '#scope'),
    '?mode=mega-raid&boss=25&tab=gold#scope');
  assert.equal(publicSuffix('?id=25&data=secret&uid=10&from=%7B%7D', '#box=secret'), '?id=25');
  assert.equal(publicSuffix('?from=team&cat=casino&form=25', '#sec-geode-shop'), '?from=team&cat=casino&form=25#sec-geode-shop');
  assert.equal(publicSuffix('?from=untrusted&q=abc&box=1', ''), '');
  assert.equal(publicSuffix('?id=free&mode=foo%2Fbar', '#%7Bfile%7D'), '');
});

test('Japanese histories cover every feature/version and preserve explicit figures', () => {
  assert.deepEqual(Object.keys(releasesJa), Object.keys(releases));
  for (const [key, entries] of Object.entries(releases)) {
    assert.deepEqual(Object.keys(releasesJa[key]), entries.map(r => r.version), key);
    for (const { version, zh } of entries) {
      const text = releasesJa[key][version];
      assert.match(text, /[ぁ-んァ-ン]/, key + ' ' + version);
      for (const number of zh.match(/\d[\d,.]*\d|\d/g) ?? []) {
        assert.ok(text.includes(number), key + ' ' + version + ' missing ' + number);
      }
    }
  }
});

test('Japanese sidebar mirrors every enabled English guide link', () => {
  const source = read(new URL('../docs/.vitepress/config.mts', import.meta.url)).replace(/^\s*\/\/.*$/gm, '');
  const links = prefix => Array.from(source.matchAll(new RegExp("link: '/" + prefix + "/([^']+)'", 'g')), m => m[1]);
  assert.deepEqual(links('ja'), links('en'));
  assert.ok(links('ja').length > 0);
  for (const path of links('ja')) assert.ok(paths.includes(path), path);
});

if (process.env.JA_SHELL_DIST) test('production SSR and first-load JS respect the language boundary', () => {
  const dist = resolve(process.env.JA_SHELL_DIST);
  for (const [prefix, lang] of [['', 'zh-CN'], ['en/', 'en-US'], ['ja/', 'ja-JP']]) {
    const html = read(resolve(dist, prefix + 'index.html'));
    assert.ok(html.includes('lang="' + lang + '"'));
    const chunks = resolve(dist, 'assets/chunks');
    const index = readdirSync(chunks).find(f => f.startsWith('@localSearchIndex' + (prefix.slice(0, -1) || 'root') + '.'));
    const guide = read(resolve(dist, prefix + 'guide/farming.html'));
    const title = guide.match(/<span class="pc-feature-heading">([^<]+)/)?.[1].trim();
    assert.ok(title && index && read(resolve(chunks, index)).includes(title), lang + ' missing guide title in local search');
    const files = Array.from(html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="[^"]*?\/(assets\/[^"]+\.js)"/g), m => m[1]);
    assert.ok(files.some(f => f.includes('/app.')));
    assert.ok(!files.some(f => /feature-releases-ja|ja-dict|pokedex-full|LegendaryChallengesView/.test(f)));
    for (const file of files) assert.ok(!read(resolve(dist, file)).includes(releasesJa['home/daily']['1.0.0']), file);
    console.log(lang, files.length, files.reduce((n, f) => n + statSync(resolve(dist,f)).size, 0), 'bytes');
  }
  for (const route of paths) {
    const html = read(resolve(dist, 'ja/' + route + '.html'));
    assert.ok(html.includes('lang="ja-JP"'), route);
    for (const label of ['言語を切り替える', 'モバイルメニュー', '言語と表示モード', '攻略を検索']) {
      assert.ok(html.includes('aria-label="' + label + '"'), route + ' ' + label);
    }
    const root = html.match(/<script[^>]+src="([^"]*?)assets\/app\./)?.[1];
    assert.ok(root, route);
    for (const prefix of ['', 'en/']) {
      assert.ok(html.includes('href="' + root + prefix + (route === 'index' ? '' : route) + '"'), route);
    }
    if (releases[route]) assert.ok(html.includes('data-feature="' + route + '"'), route);
  }
});
