// Run after vitepress build. Check the HTML that arrives before any imports.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve(process.argv[2] || resolve(import.meta.dirname, '../docs/.vitepress/dist'));
function pending(tag, label) {
  assert.match(tag, /\sdisabled(?:\s|>)/, label);
  assert.match(tag, /\sdata-pc-pending(?:\s|>)/, label);
}

for (const lang of ['', 'en/']) {
  for (const [page, section] of [
    ['index', 'data-feature="home/daily"'],
    ['guide/underground', 'class="source"'],
    ['reference/pokedex', 'class="dex-view-switch pc-seg"'],
    ['guide/legendary-challenges', 'class="pc-seg lc-mode"']
  ]) {
    const key = lang + page;
    const html = readFileSync(resolve(dist, key + '.html'), 'utf8');
    const feature = page === 'index' ? section : 'data-feature="' + page + '"';
    const title = html.match(/<button\b[^>]*>/g).find(tag => tag.includes(feature));
    assert.ok(title, key + ' missing release history');
    pending(title, key + ' release history');
    assert.doesNotMatch(html, /<a\b[^>]*\sdata-pc-pending\b/, key + ' anchors must still navigate');
    if (page !== 'index') {
      const start = html.indexOf(section);
      assert.notEqual(start, -1, key + ' missing view');
      const buttons = html.slice(start).match(/<button\b[^>]*>/g);
      pending(buttons[0], key + ' selected tab');
      pending(buttons[1], key + ' alternative tab');
    }
    console.log(key, 'protected');
  }
}
