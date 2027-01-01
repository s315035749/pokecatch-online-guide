import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { getTradeDemand, getTradeMarket, getTradeOfferStages, TRADE_SPECIES, TRADE_MARKET_BUILD, TRADE_MARKET_VERSION } from '../shared/trade-market.mjs';

// Compile the actual components, locale utilities and market snapshot in memory.
// Only VitePress's page context is substituted; tests never need a cache or a game session.
const entry = fileURLToPath(new URL('../docs/.vitepress/theme/components/TradeMarketView.vue', import.meta.url));
const bundle = await build({
  entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node',
  define: { 'import.meta.env.BASE_URL': JSON.stringify('/test/') },
  plugins: [{ name: 'market-view', setup(builder) {
    builder.onResolve({ filter: /^vue$/ }, () => ({ path: import.meta.resolve('vue'), external: true }));
    builder.onResolve({ filter: /^vitepress$/ }, () => ({ path: 'page', namespace: 'mock' }));
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: `
      import { inject } from 'vue';
      export const useData = () => ({ lang: { value: inject('lang') }, site: { value: { base: '/test/' } } });
      export const withBase = path => '/test' + path;
    ` }));
    builder.onLoad({ filter: /TradeMarket\w+\.vue$/ }, async ({ path }) => {
      const { descriptor, errors } = parse(await readFile(path, 'utf8'), { filename: path });
      assert.deepEqual(errors, []);
      const script = compileScript(descriptor, { id: 'test', genDefaultAs: 'component' });
      const template = compileTemplate({ filename: path, source: descriptor.template.content, id: 'test',
        compilerOptions: { bindingMetadata: script.bindings } });
      assert.deepEqual(template.errors, []);
      return { contents: `${script.content}\n${template.code}\ncomponent.render = render; export default component;` };
    });
  } }]
});
const { default: View } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const golden = Date.parse('2026-12-19T15:00:00Z');
async function render({ lang = 'zh-CN', now = null, pair = {}, picker } = {}) {
  const app = createSSRApp(View);
  app.provide('lang', lang);
  app.mixin({ created() {
    const state = this.$.setupState;
    switch (this.$.type.__name) {
      case 'TradeMarketView': state.now = now; break;
      case 'TradeMarketDemand': Object.assign(state, pair); break;
      case 'TradeMarketPicker': picker?.(state, this.$props); break;
    }
  } });
  return (await renderToString(app)).replace(/<!--.*?-->/g, '');
}

test('三语静态首屏无过时倒计时，收集工具链接保留语言和站点前缀', async () => {
  assert.equal(TRADE_MARKET_BUILD, {
    '0.6.342': '89eb0ac82c', '0.6.35': '4683d5b759', '0.6.351': 'ab134b0fa7', '0.6.401': 'facbf5cb7b', '0.6.41': '8d943327fc'
  }[TRADE_MARKET_VERSION]);
  const zh = await render();
  const en = await render({ lang: 'en-US' });
  const ja = await render({ lang: 'ja-JP' });
  assert.match(ja, /href="\/test\/ja\/guide\/shiny-trade"/);
  assert.ok(ja.includes(`マーケットのルール ${TRADE_MARKET_VERSION} · ${TRADE_MARKET_BUILD}`));
  assert.ok(zh.includes(`市场规则预览 ${TRADE_MARKET_VERSION} · ${TRADE_MARKET_BUILD}`));
  assert.ok(en.includes(`Market rules preview ${TRADE_MARKET_VERSION} · ${TRADE_MARKET_BUILD}`));
  assert.match(zh, /6%、13%、80%.*0\.9%、0\.9%、12%.*整单成交率/);
  assert.match(en, /6%, 13% or 80%.*0\.9%, 0\.9% or 12%.*entire listing/);
  assert.match(zh, /15% 的机会保留原奖励.*取消神秘状态/);
  assert.match(en, /15% chance to stay.*removes mystery status/);
  assert.match(zh, /同时挂 3 笔异色.*0\.45、0\.8、2\.5.*18 个整天.*20、8、12 分钟.*第 120 分钟/s);
  assert.match(en, /All three can be Shiny.*0\.45, 0\.8 and 2\.5.*18 full days.*20, 8 or 12 minutes.*minute 120/s);
  assert.match(zh, /收货时若原目标.*再选一次.*需求和计时/);
  assert.match(en, /at delivery.*picks again once without changing demand or timing/);
  assert.match(zh, /主动挂单目标失效.*收货失败.*退回原个体和手续费/);
  assert.match(en, /delivery fails.*original Pokémon back.*refund/);
  assert.match(await render({ now: golden, pair: { giveId: 1, wantId: 4 } }), /提前撤单不退费.*游戏确认框.*到期未成交退回宝可梦和手续费/);
  assert.match(await render({ lang: 'en-US', now: golden, pair: { giveId: 1, wantId: 4 } }), /Early withdrawal forfeits the fee.*confirmation dialog.*at expiry/);
  assert.match(zh, /href="\/test\/guide\/shiny-trade"/);
  assert.match(en, /href="\/test\/en\/guide\/shiny-trade"/);
  assert.match(en, /Bulbasaur/);
  assert.match(zh, /指定异色.*无需先登记普通色.*未知图腾/);
  assert.match(zh, /第 175 分钟兜底/);
  if (TRADE_MARKET_BUILD === '89eb0ac82c') {
    assert.match(zh, /低于 1\/3 为需求低/);
    assert.match(en, /Below 1\/3 is low/);
  } else {
    assert.match(zh, /达到 2\/3 为需求高，低于 2\/3 都是有需求，即使比例为零/);
    assert.match(en, /At least 2\/3 means high demand.*even zero, means moderate demand/);
    assert.doesNotMatch(zh + en, /低于 1\/3 为需求低|Below 1\/3 is low/);
  }
  assert.match(zh, /单次判定为 2%.*乘 10\.8%/);
  assert.match(en, /Each check uses 2% plus 10\.8%/);
  assert.doesNotMatch(zh, /必须登记过该形态|已登记普通和异色|符合普通登记|发单前确认目标形态或本体已有普通登记/);
  assert.match(en, /without registering its regular form first.*Unown/);
  assert.match(en, /final fallback at minute 175/);
  assert.doesNotMatch(en, /regularly registered Shiny|requires regular registration|check regular registration/);
  assert.match(zh, /彩粉蝶、粉蝶蛹和粉蝶虫一起退出优先池/);
  assert.match(en, /skips Vivillon, Spewpa and Scatterbug/);
  assert.doesNotMatch(en, /[\u4e00-\u9fff]/);
  assert.doesNotMatch(zh + en, /role="timer"|SHINY_ASK|undefined|NaN/);
  for (const phrase of ['到期未成交', '巴黎当地午夜', '3 个挂单位置', '18 种常规花纹', '系统报价', '普通登记', '家族容量', '地区联通']) assert.ok(zh.includes(phrase), phrase);
});

test('系统报价收货失败和重复转经验分开说明，玩家待结算提示重试', async () => {
  const zh = await render(), en = await render({ lang: 'en-US' });
  assert.match(zh, /系统异色报价成交后，按收到方的代表物种扣同档 1 次额度/);
  assert.match(en, /A completed system Shiny trade uses one trade/);
  assert.match(zh, /接受系统报价后若无法收货，原宝可梦会保留，手续费退回，异色额度不扣/);
  assert.match(en, /accept a system offer, you keep your Pokémon and get the fee back without spending a Shiny trade/);
  assert.match(zh, /重复个体转为家族经验仍算成交。若与玩家交换时显示待结算，请回到交换界面重试/);
  assert.match(en, /duplicate converted to family XP still counts as a trade\. If a player trade is pending, retry/);
});

test('整点前后显示共享行情，限时黄金时段不重复，错误时间不显示虚构时刻', async () => {
  const before = await render({ now: golden - 1 });
  assert.match(before, /15:00 UTC · 市场火爆/);
  assert.match(before, />00:01<\/span>/);
  const during = await render({ now: golden });
  assert.match(during, /<strong>限时黄金时段<\/strong>/);
  assert.match(during, />60:00<\/span>/);
  const after = await render({ now: golden + 3600000 });
  assert.match(after, /class="mood">市场冷清/);
  assert.doesNotMatch(after, /<strong>限时黄金时段<\/strong>/);
  assert.doesNotMatch(await render({ now: golden + 86400000 }), /<strong>限时黄金时段<\/strong>/);
  assert.match(await render({ now: -1 }), /无法读取行情/);
});

test('四种需求和条件判定表：前次落空、跨小时换速、保底与无需求', async () => {
  const now = golden - 60000;
  for (const [wantId, label] of [[653, '需求低'], [704, '没人想要'], [4, '需求高'], [7, '有需求']]) {
    const html = await render({ now, pair: { wantId } });
    assert.ok(html.includes(`<strong>${label}</strong>`));
    const { stages } = getTradeOfferStages({ giveId: 1, wantId, postedAtMs: now });
    assert.equal((html.match(/<tr><td>/g) ?? []).length, stages.length);
    if (wantId === 704) assert.doesNotMatch(html, /首次判定范围/);
    if (wantId === 4) assert.match(html, /<b>保底<\/b>/);
    if (wantId === 7) {
      assert.match(html, /市场平稳 ×1<\/td><td>13%/);
      assert.match(html, /<td>0\.225%<\/td>/);
      const english = await render({ now, lang: 'en-US', pair: { wantId } });
      assert.match(english, /<td>13%<\/td>.*<td>0\.225%<\/td>/s);
      assert.match(html, /市场火爆 ×2\.5<\/td>/);
      assert.match(html, /阈值不是最终成交率/);
    }
  }
});

test('挂单预付按稀有度取值，跨 UTC 午夜显示次日日期，档位不符清除费用', async () => {
  const now = Date.parse('2026-12-21T22:00:00Z');
  for (const [giveId, wantId, price] of [[10, 25, '75,000'], [11, 12, '300,000'], [1, 5, '1,125,000']]) {
    const html = await render({ now, pair: { giveId, wantId } });
    assert.ok(html.includes('挂单预付 ' + price + ' ₽'));
  }
  assert.match(await render({ now, pair: { wantId: 7 } }), /12-22 01:00 UTC/);
  assert.doesNotMatch(await render({ now, pair: { giveId: 10 } }), /class="upfront"/);
});

test('第 120 分钟的判定落空后立即保底，不显示第二次等待', async () => {
  const now = golden + 3600000;
  const pair = { giveId: 1, wantId: 4 };
  for (const lang of ['zh-CN', 'en-US']) {
    const html = await render({ lang, now, pair });
    assert.equal(html.split('<td>120:00</td>').length - 1, 1);
    assert.match(html, /19\.94%/);
    assert.match(html, lang === 'zh-CN' ? /同一时刻.*未命中立即保底/s : /Same instant.*Guaranteed if missed/s);
  }
  const separate = await render({ now, pair: { ...pair, roll: 0 } });
  assert.doesNotMatch(separate, /未命中立即保底/);
});

test('冷清档首次浮动可能使整单没有判定，空表不伪装成成交', async () => {
  const now = golden + 3600000;
  assert.equal(getTradeMarket(now).key, 'quiet');
  const pair = { giveId: 2, wantId: 123, roll: 0.975 };
  const html = await render({ now, pair });
  assert.match(html, /此情景没有判定机会/);
  assert.doesNotMatch(html, /class="timeline"/);
  assert.match(await render({ now, pair: { ...pair, roll: 0 } }), /class="timeline"/);
});

test('同档目标按实时需求降序，同分维持图鉴顺序，越界个体值不显示需求', async () => {
  const now = Date.parse('2026-12-26T20:00Z');
  for (const iv of [0, 31, 32]) {
    const ivs = Array(6).fill(iv);
    let inspected = false;
    const html = await render({ now, pair: { custom: true, ivs }, picker(state, { preferredTier }) {
      if (preferredTier === undefined) return;
      inspected = true;
      state.open = true;
      state.tier = preferredTier;
      const rows = state.matches;
      assert.ok(rows.length > 100);
      assert.ok(rows.every(row => row.tier === preferredTier));
      if (iv > 31) return assert.ok(rows.every(row => row.rank === undefined));
      const expected = rows.map(row => getTradeDemand({ giveId: 1, wantId: row.id, postedAtMs: now, ivs }).rank);
      assert.deepEqual(rows.map(row => row.rank), expected.sort((a, b) => b - a));
      for (const [i, row] of rows.entries()) {
        if (row.rank === rows[i - 1]?.rank) assert.ok(row.num >= rows[i - 1].num);
      }
    } });
    assert.ok(inspected);
    assert.equal(html.includes('同档目标按需求从高到低排列'), iv <= 31);
  }
});

test('双方使用真实候选，独立筛选名称和形态编号，排除无资格目标', async () => {
  const seen = [];
  const html = await render({ pair: { giveId: 47901, wantId: 47902 }, picker(state, { options, modelValue }) {
    const give = modelValue === 47901;
    const ids = options.map(row => row.id).sort((a,b) => a-b);
    const expected = TRADE_SPECIES.filter(row => row.shinyAllowed && (give || row.canRequest));
    assert.deepEqual(ids, expected.map(row => row.id).sort((a,b) => a-b));
    state.open = true;
    state.query = give ? 'heat form' : '#47902';
    seen.push(state.matches.map(row => row.id));
  } });
  assert.deepEqual(seen, [[47901], [47902]]);
  assert.match(html, /任务已解锁/);
  assert.match(html, /洛托姆（清洗形态）/);
  assert.match(await render({ pair: { giveId: 20101 } }), /src="\/test\/sprites\/pokemon\/20101\.png"/);
  assert.match(await render({ pair: { giveId: 66604 } }), /这个花纹不能指定为目标/);
});

test('档位不符或个体值越界时清除判定表，支持纠正输入', async () => {
  const mismatch = await render({ now: golden, pair: { giveId: 10 } });
  const invalid = await render({ now: golden, pair: { custom: true, ivs: [1, 2, 3, 4, 5, 32] } });
  assert.match(mismatch, /稀有度不同/);
  assert.match(invalid, /0 至 31/);
  assert.doesNotMatch(mismatch + invalid, /首次判定范围/);
  const valid = await render({ lang: 'en-US', now: golden, pair: { custom: true, ivs: Array(6).fill(31) } });
  assert.match(valid, /first check window/);
  assert.doesNotMatch(valid, /[\u4e00-\u9fff]/);
});
