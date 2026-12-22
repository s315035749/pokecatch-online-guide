import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';
import { compileScript, parse } from 'vue/compiler-sfc';
import { nextTick, reactive, ref } from 'vue';
import tree from '../docs/.vitepress/data/honey-tree.json' with { type: 'json' };
import { nextVisits } from '../docs/.vitepress/theme/utils/honeyTree.ts';

// Exercise the component's actual computed state with the published data, without a browser clock.
function setup(name, props = {}) {
  const file = new URL('../docs/.vitepress/theme/components/' + name + '.vue', import.meta.url);
  const require = createRequire(file);
  const { descriptor } = parse(readFileSync(file, 'utf8'), { filename: file.pathname });
  const script = compileScript(descriptor, { id: name });
  const { code } = transformSync(script.content, {
    loader: 'ts', format: 'cjs', define: { 'import.meta.env.BASE_URL': JSON.stringify('/') }
  });
  const stubs = {
    vue: { ...require('vue'), onMounted() {} },
    vitepress: {}, './PokemonSlot.vue': {}, '../utils/quickDex': {}, '../utils/sprite': {},
    '../utils/pageContext': { casinoTab: ref('slots') },
    '../utils/i18n': { useLocale: () => ({ isEn: ref(false), t: zh => zh, tf: zh => zh }) }
  };
  const mod = { exports: {} };
  new Function('module', 'require', code)(mod, id => stubs[id] ?? require(id));
  return mod.exports.default.setup(props, { expose() {} });
}

test('the slot estimate pays only for whole spins and counts already owned Coins', () => {
  const view = setup('CasinoGuideView');
  view.budgetWan.value = 501;
  const { spins, left, estCoins } = view.calcResult.value;
  assert.deepEqual([spins, left, estCoins], [200, 10000, 4621]);
  for (const group of view.targetGroups.value) {
    for (const item of group.items) {
      view.pickTarget(item.key);
      assert.ok(view.calcResult.value.estCoins >= item.coins, item.key);
    }
  }
  view.pickTarget('kanto-137');
  view.ownedCoins.value = 600;
  assert.equal(view.missing.value, 0);
  assert.equal(view.suggestedWan.value, 0);
  view.budgetWan.value = '';
  assert.equal(view.validBudget.value, false);
});

test('the same shop is never listed as an alternative route', () => {
  const view = setup('CasinoGuideView');
  view.prizeFilter.value = 'exchange';
  assert.deepEqual(view.filteredCasinos.value.flatMap(c => c.prizes.map(p => p.id)), [233, 474, 707]);
  view.prizeFilter.value = 'other';
  const maractus = view.filteredCasinos.value.flatMap(c => c.prizes).find(p => p.id === 556);
  assert.match(maractus.routes[0].en, /Friend Safari/);
});

test('the Honey Tree pool follows Paris dates and resets unavailable weather on a route change', async () => {
  const route = tree.locations.findIndex(loc => loc.en === 'Route 215');
  const day = tree.firstDay + tree.days.indexOf(route);
  const props = reactive({ visits: nextVisits(tree, day) });
  const view = setup('HoneyTreePool', props);
  assert.equal(view.location.value.en, 'Route 215');
  assert.equal(view.sunnyExample.value, false);
  view.preview('Floaroma Meadow');
  await nextTick();
  view.mode.value = 'sun';
  assert.equal(view.pool.value.find(row => row.id === 42101).local, '1.482%');
  view.preview();
  await nextTick();
  assert.equal(view.mode.value, 'base');
  props.visits = nextVisits(tree, day + 1);
  assert.equal(view.location.value.en, props.visits[0].en);
  props.visits = [];
  assert.equal(view.visit.value, undefined);
});
