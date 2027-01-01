import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import * as vue from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';
import { boxKey, pickBox } from '../docs/.vitepress/theme/utils/box.mjs';
import { shinyKey, shinySourceKey } from '../docs/.vitepress/theme/utils/shinyTrade.mjs';

// Run the actual view setup, useBox and storage listeners with a synthetic browser per test.
const file = new URL('../docs/.vitepress/theme/components/ShinyTradeView.vue', import.meta.url);
const { descriptor } = parse(readFileSync(file, 'utf8'), { filename: file.pathname });
const script = compileScript(descriptor, { id: 'shiny-trade' });
const bundle = buildSync({
  stdin: { contents: script.content, resolveDir: fileURLToPath(new URL('.', file)) },
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['vue', 'vitepress', './BoxBookmarkVersion.vue'],
  define: { 'import.meta.env.BASE_URL': JSON.stringify('/test/') }
});
const load = new Function('module', 'require', 'window', 'localStorage', bundle.outputFiles[0].text);
const snapshot = shinyDex => JSON.stringify({ ...pickBox({ mons: [{ id: 25, shiny: true, level: 50 }] }), shinyDex });

function browser(t, entries = {}, lang = 'zh-CN') {
  const values = new Map(Object.entries(entries));
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const window = Object.assign(new EventTarget(), { localStorage });
  const mod = { exports: {} };
  const vitepress = { useData: () => ({ lang: vue.ref(lang), site: vue.ref({ base: '/test/' }) }), withBase: path => '/test' + path };
  load(mod, id => ({ vue, vitepress })[id], window, localStorage);
  const renderer = vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {} });
  let app;
  t.after(() => app.unmount());
  async function visit() {
    app?.unmount();
    app = renderer.createApp({ ...mod.exports.default, render: () => null });
    const view = app.mount({}).$.setupState;
    await vue.nextTick();
    return view;
  }
  async function replace(text, sameTab = false) {
    if (text === null) values.delete(boxKey);
    else values.set(boxKey, text);
    window.dispatchEvent(sameTab ? new Event(boxKey) : Object.assign(new Event('storage'), { key: boxKey }));
    await vue.nextTick();
  }
  async function otherTab(key, text) {
    if (key === null) values.clear();
    else values.set(key, text);
    window.dispatchEvent(Object.assign(new Event('storage'), { key }));
    await vue.nextTick();
  }
  return { values, visit, replace, localStorage, otherTab };
}

test('existing marks take priority until explicitly switched, and Box never writes manual progress', async t => {
  const { values, visit, replace } = browser(t, { [shinyKey]: '[11]', [boxKey]: snapshot([70061,70062]) });
  let view = await visit();
  assert.equal(view.fromBox, false);
  assert.equal(view.pick.id, 13);
  view.selectSource('box');
  view.toggle(6);
  assert.deepEqual([...view.known], [6]);
  assert.equal(values.get(shinyKey), '[11]');
  assert.equal(values.get(shinySourceKey), 'box');
  view = await visit();
  assert.equal(view.pick.id, 10);
  view.selectSource('manual');
  view.toggle(11);
  await replace(snapshot([11]));
  assert.equal(values.get(shinyKey), '[]');
  assert.equal((await visit()).fromBox, false);
});

test('first import and replacement rerank, reset the selected row and keep both filters across visits', async t => {
  const { values, visit, replace } = browser(t, {}, 'en-US');
  let view = await visit();
  assert.equal(view.fromBox, false);
  await replace(snapshot([20101,20127]), true);
  assert.equal(view.fromBox, true);
  assert.equal(view.boxPath, '/test/en/tools/box');
  view.regionIndex = 1;
  view.tier = 'uncommon';
  await vue.nextTick();
  view.selectGroup(1);
  view.page = 2;
  view.selected = 3;
  const old = view.pick.id;
  await replace(snapshot([152,153,154]));
  assert.notEqual(view.pick.id, old);
  assert.deepEqual([view.page, view.selected, view.preferredGain], [1, 0, null]);
  assert.deepEqual([...view.known], [152,153,154]);
  view = await visit();
  assert.deepEqual([view.region.key, view.tier, view.count], ['johto', 'uncommon', 3]);
  assert.equal(values.has(shinyKey), false);
});

test('cleared and corrupt Boxes suppress picks until repaired, unlike an imported empty history', async t => {
  const { visit, replace } = browser(t, { [boxKey]: snapshot([11]) });
  const view = await visit();
  assert.equal(view.pick.id, 13);
  view.editing = true;
  for (const raw of [null, '{', snapshot(['11'])]) {
    await replace(raw);
    assert.equal(view.fromBox, true);
    assert.equal(view.known, null);
    assert.equal(view.editing, false);
    assert.deepEqual(view.picks, []);
    assert.equal(!!view.boxError, raw !== null);
  }
  await replace(snapshot([]), true);
  assert.equal(view.boxError, '');
  assert.equal(view.count, 0);
  assert.equal(view.pick.id, 10);
});

test('a failed preference write keeps the session usable and leaves saved manual marks intact', async t => {
  const { values, visit, localStorage } = browser(t, { [shinyKey]: '[11]', [boxKey]: snapshot([]) });
  localStorage.setItem = () => { throw new DOMException('denied', 'SecurityError'); };
  const view = await visit();
  view.selectSource('box');
  assert.equal(view.sourceSaved, false);
  assert.equal(view.pick.id, 10);
  view.selectSource('manual');
  assert.equal(view.pick.id, 13);
  assert.equal(values.get(shinyKey), '[11]');
});

for (const lang of ['zh-CN', 'en-US']) {
  test(lang + ' manual edits in another tab survive a source switch and a subsequent local edit', async t => {
    const { values, visit, replace, otherTab } = browser(t, { [shinyKey]: '[10]' }, lang);
    const view = await visit();
    assert.equal(view.fromBox, false);
    await otherTab(shinyKey, '[11,13]');
    assert.deepEqual([...view.known], [11,13]);
    await replace(snapshot([64,65]));
    view.selectSource('box');
    await vue.nextTick();
    view.page = 2;
    await otherTab(shinyKey, '[12]');
    assert.deepEqual([...view.known], [64,65]);
    assert.equal(view.page, 2);
    view.selectSource('manual');
    await vue.nextTick();
    assert.deepEqual([...view.known], [12]);
    view.toggle(15);
    assert.equal(values.get(shinyKey), '[12,15]');
    await otherTab(null);
    assert.equal(view.count, 0);
    assert.equal(view.pick.id, 10);
  });
}

test('Box reserves specific pending targets once, without changing actual progress, manual choices or base-form credit', async t => {
  const data = pendingShiny => JSON.stringify({ ...JSON.parse(snapshot([])), pendingShiny });
  const { visit, replace, values } = browser(t, { [boxKey]: data([10,10,20102]), [shinySourceKey]:'box' });
  const view = await visit();
  assert.equal(view.fromBox,true);
  assert.deepEqual([...view.pending],[10,201]);
  assert.equal(view.known.size,0);
  assert.equal(view.progress.bonus,0);
  assert.equal(view.pick.id,13);
  assert.ok(!view.picks.some(p=>p.id===10));
  view.selectSource('manual');await vue.nextTick();
  assert.equal(view.pending.size,0);assert.equal(view.pick.id,10);
  view.selectSource('box');await vue.nextTick();
  await replace(data([11]));
  const caterpie=view.picks.find(p=>p.id===10);
  assert.deepEqual(caterpie.added,[10,12]);
  assert.equal(view.stepCredit(caterpie,caterpie.steps[1]),'待交换');
  assert.equal(view.count,0);
  await replace(data([]));assert.equal(view.pick.id,10);assert.equal(view.pick.gain,3);
  await replace(snapshot([10]));assert.equal(view.count,1);assert.equal(view.pending.size,0);
  assert.equal(values.has(shinyKey),false);
});
