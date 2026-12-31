import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { babelParse, compileScript, parse, walk } from 'vue/compiler-sfc';
import { marketMoodsJa, tradeSearchKey } from '../docs/.vitepress/theme/utils/ja-home.mjs';
import { TRADE_MARKET_TIERS } from '../shared/trade-market.mjs';

const components = ['HomeView', 'DailyShinyRaidBanner', 'FriendSafariBanner', 'LegendaryRaidBanner',
  'TradeMarketBanner', 'TradeMarketView', 'TradeMarketDemand', 'TradeMarketPicker', 'TradeMarketRules'];
const slots = text => (text.match(/\{\w+\}/g) ?? []).sort();
const rates = text => (text.match(/\d+(?:\.\d+)?%|\d+\.\d+|\d+\/\d+/g) ?? []).sort();

// Check the templates as well as setup(), including collapsed rules and failure states.
for (const name of components) {
  test(name + ' supplies Japanese text with the original placeholders', () => {
    const filename = name + '.vue';
    const source = readFileSync(new URL('../docs/.vitepress/theme/components/' + filename, import.meta.url), 'utf8');
    const { descriptor, errors } = parse(source, { filename });
    assert.deepEqual(errors, []);
    const script = compileScript(descriptor, { id: 'ja-home', inlineTemplate: true });
    const ast = babelParse(script.content, { sourceType: 'module', plugins: ['typescript'] });
    let checked = 0;
    walk(ast, { enter(node) {
      if (node.type !== 'CallExpression') return;
      const callee = node.callee;
      const fn = callee.callee?.name === '_unref' ? callee.arguments[0].name : callee.name;
      if (!['t', 'tf'].includes(fn) || node.arguments[0]?.type !== 'StringLiteral') return;
      const zh = node.arguments[0].value;
      const arg = node.arguments[fn === 't' ? 2 : 3];
      const ja = arg?.object?.name === 'marketMoodsJa' ? marketMoodsJa[arg.property.name] : arg?.value;
      assert.ok(ja?.trim(), zh);
      assert.deepEqual(slots(ja), slots(zh), zh);
      if (name === 'TradeMarketRules') assert.deepEqual(rates(ja), rates(zh), zh);
      checked++;
    } });
    assert.ok(checked > 0);
  });
}

test('short Japanese forecast labels cover the published tiers', () => {
  assert.deepEqual(TRADE_MARKET_TIERS.map(tier => marketMoodsJa[tier.key]), ['静か', 'いつも通り', 'にぎやか', '大にぎわい']);
});

test('trade search accepts kana, form names and full-width IDs without merging distinct forms', () => {
  for (const query of ['ヒートロトム', 'ひーとろとむ', 'ﾋｰﾄﾛﾄﾑ']) {
    assert.equal(tradeSearchKey(query), 'ヒートロトム');
    assert.notEqual(tradeSearchKey(query), tradeSearchKey('ウォッシュロトム'));
  }
  assert.equal(tradeSearchKey('＃０４７９０１'), '#047901');
  assert.equal(tradeSearchKey('アンノーン（Ｂ）'), tradeSearchKey('あんのーん(b)'));
  assert.equal(tradeSearchKey('ﾋﾞﾋﾞﾖﾝ'), tradeSearchKey('びびよん'));
  assert.equal(tradeSearchKey('洛托姆'), '洛托姆');
  assert.equal(tradeSearchKey('Heat Form'), 'heat form');
});
