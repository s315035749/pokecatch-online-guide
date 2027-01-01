import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { parse as parseJS } from '@babel/parser';
import { createGuideTranslator } from '../docs/.vitepress/theme/utils/ja-guide.mjs';

const read = p => readFileSync(new URL('../docs/' + p, import.meta.url), 'utf8').replaceAll('\r', '');
const data = name => JSON.parse(read('.vitepress/data/' + name + '.json'));
const profiles = JSON.parse(read('.vitepress/theme/utils/ja-guide.dex.json'));
const dictPath = process.env.JA_GUIDE_DICT || fileURLToPath(new URL('../docs/.vitepress/data/ja-dict.json', import.meta.url));
const glossary = existsSync(dictPath) && JSON.parse(readFileSync(dictPath, 'utf8'));
const needsPack = { skip: !glossary && 'Run with the F175 dictionary or set JA_GUIDE_DICT' };
const components = ["CasinoGuideView","HoneyTreePool","HoneyTreeSchedule","MegaAttemptCost","MegaFormResult","MegaGuideView","OfficialMegaRaidTips","PokedexGameGrid","PokedexSprite","PokedexView","QuickDexModal","SecretsGuideView","TypeBadgeGrid"];

function inspect(node, calls) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'CallExpression') {
    const name = node.callee.property?.name ?? node.callee.name;
    if (name === 't' || name === 'tf') {
      const args = node.arguments;
      const expected = name === 'tf' ? 4 : 3;
      assert.equal(args.length, expected, JSON.stringify(args[0]?.value));
      if (args[0].type === 'StringLiteral' && args.at(-1).type === 'StringLiteral') {
        const variables = s => (s.match(/\{\w+\}/g) || []).sort();
        assert.deepEqual(variables(args.at(-1).value), variables(args[0].value), args[0].value);
      }
      calls.push(name);
    }
  }
  for (const [k,v] of Object.entries(node)) if (k !== 'loc') inspect(v, calls);
}

test('all reference components compile and supply the Japanese argument and placeholders', () => {
  const calls = [];
  for (const id of components) {
    const filename = id + '.vue';
    const { descriptor, errors } = parse(read('.vitepress/theme/components/' + filename), { filename });
    assert.deepEqual(errors, []);
    const script = compileScript(descriptor, { id });
    const template = compileTemplate({ id, filename, source: descriptor.template.content, compilerOptions: { bindingMetadata: script.bindings } });
    assert.deepEqual(template.errors, []);
    for (const code of [script.content, template.code]) inspect(parseJS(code, { sourceType: 'module', plugins: ['typescript'] }), calls);
  }
  assert.ok(calls.length > 700, String(calls.length));
});

test('seven pages keep source components and the two tables retain IDs, item keys and counts', () => {
  for (const slug of ['pokedex','casino','mega','secrets','honey-tree','evolutions','legendary-obtaining']) {
    const page = prefix => read(prefix + 'reference/' + slug + '.md');
    const zh = page(''), ja = page('ja/');
    assert.match(ja, /[ァ-ヶぁ-ゖ]/);
    for (const m of zh.matchAll(/<([A-Z]\w+)/g)) assert.ok(ja.includes('<' + m[1]), m[1]);
    const cells = s => s.replace(/<span hidden>.*?<\/span>/g, '').split('\n').filter(l => l.startsWith('| '));
    const before = cells(zh), after = cells(ja);
    assert.equal(after.length, before.length);
    for (let i=0; i<before.length; i++) {
      const tokens = line => line.match(/\(#\d+\)|\d+(?:\.\d+)?%|^\| \d+ \||\x60[\w-]+\x60/g) || [];
      assert.deepEqual(tokens(after[i]), tokens(before[i]), before[i]);
    }
    if (slug === 'evolutions') {
      assert.equal(after.filter(x => /^\| .+? \(#\d+\) \| .+? \(#\d+\) \|/.test(x)).length, 375);
      assert.equal(after.filter(x => /^\| \d{5} \|/.test(x)).length, 159);
      assert.match(ja, /つながりのヒモ/);
    }
    if (slug === 'legendary-obtaining') {
      assert.equal(after.filter(x => /^\| \d+ \|/.test(x)).length, 56);
      if (['facbf5cb7b', '8d943327fc'].includes(data('mega-guide').build)) {
        const raids = after.filter(x => x.includes('エリートVをクリアすると色違いの捕獲戦が解放されます'));
        assert.equal(raids.length, 8);
        for (const row of raids) assert.match(row, /基本捕獲率は1%。.*251球目から1球ごとに0\.1ポイント上昇し、上限は100%/);
      } else assert.equal(after.filter(x => x.includes('エリートV撃破')).length, 8);
    }
  }
});

test('translated data covers all displayed dex, evolution, habitat, move, item, casino and raid inputs', needsPack, () => {
  const missing = new Set();
  const ja = createGuideTranslator(glossary, s => { missing.add(s); return s; });
  const walk = data => {
    if (typeof data === 'string') ja(data);
    else if (data && typeof data === 'object') for (const [k,v] of Object.entries(data)) {
      if (!/En$|^en$|^flavorZh$|^genusZh$/.test(k)) walk(v);
    }
  };
  const {list} = data('pokedex-full');
  for (const p of list) {
    assert.ok(glossary.pokemon[p.id], String(p.id));
    assert.ok(profiles[p.num][0]);
    if (p.flavorZh) assert.ok(profiles[p.num][1]);
    walk(p);
  }
  for (const name of ['mega-guide','honey-tree','casino','official-mega-raid-tips']) walk(data(name));
  assert.deepEqual([...missing], []);
  assert.equal(ja('通关卡洛斯联盟'), 'カロスリーグ制覇');
  assert.match(ja('Ch.102 朋友狩猎（每日轮换：草或毒系，白天，下雨）'), /くさまたはどくタイプ/);
  assert.match(ja('道具：连接线'), /つながりのヒモ/);
  // The last 3% pachinko drop in 0.6.354 is rowap-berry (Baie Pommo).
  assert.equal(ja('雾莲果 (3%)'), 'レンブのみ (3%)');
});


test('including steps assembled from the current puzzle and quest data', needsPack, () => {
  // Evaluate the source data definitions only. Exclude router, view and lifecycle code.
  const file = '.vitepress/theme/components/SecretsGuideView.vue';
  const setup = parse(read(file)).descriptor.scriptSetup.content.split('const query = ref')[0];
  const source = setup.replace(/^import .*from '(?!.*(?:json|reference-special\.mjs|manaphy-egg\.mjs)').*';/gm, '')
    .replace(/^const .* = useLocale\(\);/m, '');
  const module = {};
  const result = buildSync({
    stdin: {
      contents: source + '\nmodule.exports = { CATEGORIES, SECRETS, offerGroups, tradeHistorySteps };',
      loader: 'ts', resolveDir: fileURLToPath(new URL('../docs/.vitepress/theme/components/', import.meta.url))
    },
    bundle: true, format: 'cjs', write: false
  });
  runInNewContext(result.outputFiles[0].text, { module });
  const translate = createGuideTranslator(glossary, s => assert.fail('Missing Japanese step: ' + s));
  assert.ok(module.exports.SECRETS.length >= 20);
  const inkay = module.exports.SECRETS.find(item => item.pokemonIds.includes(686));
  assert.ok(inkay?.pokemonIds.includes(687));
  for (const [steps, flip, evolve] of [
    [inkay.method, '倒过来', '进化'],
    [inkay.methodEn, 'Turn over', 'Evolve'],
    [inkay.method.map(translate), 'さかさまにする', '進化']
  ]) {
    const text = steps.join(' ');
    assert.ok(text.includes('↻') && text.includes(flip) && text.lastIndexOf(evolve) > text.indexOf(flip), text);
  }
  for (const item of module.exports.SECRETS) {
    assert.ok(translate(item.title));
    assert.equal(item.method.map(translate).filter(Boolean).length, item.method.length);
  }
  JSON.stringify(module.exports, (key, value) => {
    if (typeof value === 'string' && !/En$|^en$|^cipherText$/.test(key)) translate(value);
    return value;
  });
});
