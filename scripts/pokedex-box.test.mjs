import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { createSSRApp, shallowRef } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { boxDex, dexCounts, dexImageState } from '../docs/.vitepress/theme/utils/pokedexBox.mjs';

const display = { caught: [1, 47902, 20101, 70061, 73831, 90025], seen: [2, 479, 47901, 66604, 20127, 90225] };

test('no snapshot and an empty snapshot are distinct, and changing Box never mutates the source', () => {
  const original = structuredClone(display);
  assert.equal(dexImageState(undefined)(1), undefined);
  assert.equal(dexImageState({ caught: [], seen: [] })(1), 'unknown');
  const lookup = dexImageState(display);
  assert.deepEqual([1, 2, 3].map(lookup), ['caught', 'seen', 'unknown']);
  assert.equal(dexImageState({ caught: [], seen: [1] })(1), 'seen');
  assert.equal(lookup(1), 'caught');
  assert.deepEqual(display, original);
});

test('forms credit their base only, with caught taking precedence over seen', () => {
  const state = dexImageState(display);
  assert.deepEqual([479, 47901, 47902, 47903].map(state), ['caught', 'seen', 'caught', 'unknown']);
  assert.deepEqual([666, 66604, 66605].map(state), ['seen', 'seen', 'unknown']);
  assert.deepEqual([201, 20101, 20127, 20102].map(state), ['caught', 'caught', 'seen', 'unknown']);
  const base = dexImageState({ caught: [479, 201, 49317, 64602, 17201], seen: [47901] });
  assert.deepEqual([47901, 20101, 493, 49301, 646, 64601, 172].map(base),
    ['seen', 'unknown', 'caught', 'unknown', 'caught', 'unknown', 'caught']);
});

test('Mega, Primal and seasonal entries keep their exact IDs', () => {
  const state = dexImageState(display);
  assert.deepEqual([6, 70061, 70062, 383, 73831].map(state), ['unknown', 'caught', 'unknown', 'unknown', 'caught']);
  assert.deepEqual([25, 90025, 90225].map(state), ['unknown', 'caught', 'seen']);
});

// Compile the actual views and sprite in memory. Inject the incoming Box ref at
// the shared hook boundary so this test also works before the importer lands.
const dir = new URL('../docs/.vitepress/theme/', import.meta.url);
const files = await readdir(new URL('../docs/public/sprites/pokemon/', import.meta.url));
const result = await build({
  stdin: { contents: "export {default as View} from './components/PokedexView.vue'; export * from './utils/dexProgress'; export {pokedexRegion} from './utils/pageContext';", resolveDir: fileURLToPath(dir) },
  bundle: true, write: false, format: 'esm', platform: 'node', define: { 'import.meta.env.BASE_URL': '"/guide/"' },
  plugins: [{ name: 'pokedex', setup(builder) {
    builder.onResolve({ filter: /^vue$/ }, () => ({ path: import.meta.resolve('vue'), external: true }));
    builder.onResolve({ filter: /^(vitepress|\.\.\/utils\/(useBox|pokedexSprites\.data))$/ }, ({ path }) => ({ path, namespace: 'stub' }));
    builder.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) => {
      if (path.endsWith('.data')) return { contents: 'export const data=' + JSON.stringify(files) };
      if (path.endsWith('useBox')) return { contents: "import {inject} from 'vue'; export const useBox=()=>({box:inject('box')})" };
      return { contents: "import {inject} from 'vue'; export const useData=()=>({lang:{value:inject('lang')},site:{value:{base:'/guide/'}}}); export const withBase=p=>'/guide'+p" };
    });
    builder.onLoad({ filter: /\.vue$/ }, async ({ path }) => {
      const { descriptor, errors } = parse(await readFile(path, 'utf8'), { filename: path });
      assert.deepEqual(errors, []);
      const script = compileScript(descriptor, { id: 'test', genDefaultAs: 'component' });
      const template = compileTemplate({ id: 'test', filename: path, source: descriptor.template.content,
        compilerOptions: { bindingMetadata: script.bindings } });
      assert.deepEqual(template.errors, []);
      return { contents: [script.content, template.code, 'component.render = render; export default component;'].join('\n'), loader: 'ts' };
    });
  } }]
});
const page = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
async function render(box, view, lang, query = '', fromBox = !!box, shiny = false) {
  const app = createSSRApp(page.View);
  app.provide('lang', lang);
  app.provide('box', shallowRef(box));
  page.pokedexRegion.value = 'kanto';
  app.mixin({ created() {
    if (this.$.type.__name === 'PokedexView') Object.assign(this.$.setupState, { view, query, fromBox, shiny });
  } });
  return renderToString(app);
}

test('Holiday Pikachu is a gift and has no Shiny variant in either language', async () => {
  for (const [lang, label] of [['zh-CN', '活动赠送'], ['en-US', 'Event gift']]) {
    for (const shiny of [false, true]) {
      const html = await render(null, 'cards', lang, '#90125', false, shiny);
      assert.ok(html.includes(label), label);
      assert.match(html, /\/pokemon\/25\.png/);
      assert.doesNotMatch(html, /\/shiny\/25\.png|捕获 0%|Catch 0%/);
    }
  }
});

test('grid, match portraits and cards use the same states while manual progress stays independent', async () => {
  page.importDexProgress('[3]');
  for (const lang of ['zh-CN', 'en-US']) {
    const en = lang === 'en-US';
    for (const view of ['grid', 'cards']) {
      const empty = await render(null, view, lang);
      assert.doesNotMatch(empty, /dex-box-note|data-box-dex/);
      const old = await render({ mons: [{id:1}], shinyDex: [1] }, view, lang);
      assert.doesNotMatch(old, /data-box-dex/);
      assert.ok(old.includes(en ? '/guide/en/tools/box' : '/guide/tools/box'));
      const sample = { mons: [{id:1}], dexDisplay: display, shinyDex:[1] };
      const manual = await render(sample, view, lang, '', false);
      assert.doesNotMatch(manual, /data-box-dex|dex-box-note/);
      const html = await render(sample, view, lang);
      assert.ok(html.includes(en ? 'Color means owned' : '彩色为持有'));
      assert.doesNotMatch(html, /game-dex-mark|game-dex-progress-actions|Marked slots|已标格数/);
      const images = [...html.matchAll(/<img [^>]+>/g)].map(m => m[0]);
      for (const [id, state] of [[1, 'caught'], [2, 'seen'], [3, 'unknown']]) {
        assert.ok(images.some(img => img.includes('/pokemon/' + id + '.png') && img.includes('data-box-dex="' + state + '"')));
      }
      assert.equal(images.length, html.match(/data-box-dex=/g).length);
      assert.match(html, /aria-haspopup="dialog"/);
      if (view === 'grid') {
        assert.match(html, /(?:基础收集|Base collected) 1 \/ 151/);
        assert.match(manual, /id="dex-grid-mon-3"[^>]*>[\s\S]*?class="game-dex-mark"[^>]*aria-pressed="true"/);
      } else {
        assert.equal(manual.match(/class="dc-caught"/g)?.length, 1);
        // Mega Charizard X and the seasonal Pikachu are separate marked cards.
        assert.equal(html.match(/class="dc-caught"/g)?.length, 3);
        assert.equal(html.match(/class="dc-caught"/g)?.length, html.match(/data-box-dex="caught"/g)?.length);
      }
    }
  }
  const matches = await render({ mons:[{id:1}], dexDisplay: display }, 'grid', 'en-US', '#2');
  const jumpList = matches.split('class="game-dex-results"')[1].split('</div>')[0];
  assert.match(jumpList, /<img [^>]*data-box-dex="seen"/);
  assert.equal(page.exportDexProgress(), '[3]');
});

test('Shiny forms and registrations use the bonus pools, not the held portraits', async () => {
  const box = { mons:[{id:1}], shinyDex:[2,70061,20101,66601,66602,90025,150],
    dexDisplay:{...display,shiny:{caught:[70061,20101],seen:[2,66602]}} };
  const {counts,marks} = boxDex(box,true);
  assert.deepEqual([counts.kanto.base,counts.kanto.total,counts.johto.base,counts.kalos.base],[2,146,1,1]);
  assert.equal(marks.has(201),true);assert.equal(marks.has(6),false);assert.equal(marks.has(2),false);
  assert.equal(boxDex({shinyDex:[]},true).counts.kanto.base,0);
  assert.equal(boxDex({shinyDex:[]},false).counts,null);
  assert.equal(boxDex({shinyDex:[1]},true).imageState(1),undefined);
  assert.equal(dexCounts([1,1,70061,90025],false).kanto.base,1);
  for(const view of ['grid','cards']){
    const html=await render(box,view,'en-US','',true,true);
    assert.ok(html.includes('shiny/2.png'));assert.doesNotMatch(html,/game-dex-mark/);
    if(view==='grid')assert.ok(html.includes('Shiny registered 2 / 146'));
  }
});

test('an arrival evolution registers two Shinies but leaves only the evolution in the Box', async () => {
  const portraits = { caught: [65], seen: [64] };
  const box = { mons: [{ id: 65, shiny: true }], shinyDex: [64,65], dexDisplay: { ...portraits, shiny: portraits } };
  for (const lang of ['zh-CN', 'en-US']) {
    const grid = await render(box, 'grid', lang, '', true, true);
    assert.match(grid, /2 \/ 146/);
    for (const [id, state] of [[64,'seen'], [65,'caught']]) {
      const card = await render(box, 'cards', lang, '#' + id, true, true);
      for (const html of [grid, card]) {
        const images = html.match(/<img [^>]+>/g);
        assert.ok(images.some(img => img.includes('/shiny/' + id + '.png') && img.includes('data-box-dex="' + state + '"')));
      }
    }
  }
});

test('separate manual exports cannot overwrite the other palette',()=>{
  page.clearDexProgress();page.clearDexProgress(true);
  page.toggleDexCaught(4);page.toggleDexCaught(7,true);
  const normal=page.exportDexProgress(),shiny=page.exportDexProgress(true);
  assert.equal(normal,'[4]');assert.deepEqual(JSON.parse(shiny),{shiny:[7]});
  assert.throws(()=>page.importDexProgress(shiny));assert.throws(()=>page.importDexProgress(normal,true));
  page.clearDexProgress(true);page.importDexProgress(shiny,true);
  assert.equal(page.exportDexProgress(),normal);assert.equal(page.exportDexProgress(true),shiny);
});
