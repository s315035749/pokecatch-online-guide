// F175 tests are display-only. No solver, battle or player import is run here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse as parseJS } from '@babel/parser';
import { parse, compileScript, compileStyle, compileTemplate } from 'vue/compiler-sfc';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';
import { blocStageText } from '../docs/.vitepress/theme/utils/ja-candy.mjs';

const read = path => readFileSync(new URL('../docs/' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const components = ['CandyFactoryView', 'CandyFactoryTypes', 'CandyFactoryPayout', 'CandyBoxSettings',
  'CandyBoxResult', 'BlocBossView', 'BlocBossPicker', 'BlocBossPayout', 'BlocBoxTarget', 'BlocBoxResult', 'BlocReport'];

test('Japanese pages retain the English fragment, layout and exact view registration', () => {
  for (const [slug, title] of [['candy-factory', 'アメ工場'], ['bloc-boss', 'ポロックボス']]) {
    const path = 'guide/' + slug + '.md';
    const en = read('en/' + path);
    assert.equal(read('ja/' + path).trim(), en.replace(/^# .*? (?=\{#)/m, '# ' + title + ' ').trim());
    assert.equal(read('ja/' + path).match(/<\w+View \/>/)[0], read(path).match(/<\w+View \/>/)[0]);
  }
});

function checkCalls(node, file) {
  if (!node || typeof node !== 'object') return 0;
  if (node.type === 'CallExpression') {
    const name = node.callee.property?.name ?? node.callee.name;
    if (name === 't' || name === 'tf') {
      const args = node.arguments;
      const label = file + ' ' + (args[0]?.value ?? 'dynamic label');
      assert.equal(args.length, name === 't' ? 3 : 4, label);
      if (args[0].type === 'StringLiteral') {
        const ja = args.at(-1).value;
        assert.ok(ja, label);
        if (name === 'tf') {
          const vars = s => (s.match(/\{\w+\}/g) ?? []).sort();
          assert.deepEqual(vars(ja), vars(args[0].value), label);
          assert.deepEqual(vars(ja), vars(args[1].value), label);
        }
      }
      return 1;
    }
  }
  return Object.values(node).reduce((n, child) => n + checkCalls(child, file), 0);
}

test('all 11 views compile in both modes and include Japanese placeholders', () => {
  for (const name of components) {
    const filename = name + '.vue';
    const { descriptor, errors } = parse(read('.vitepress/theme/components/' + filename), { filename });
    assert.deepEqual(errors, []);
    const script = compileScript(descriptor, { id: name });
    const js = code => parseJS(code, { sourceType: 'module', plugins: ['typescript'] });
    const calls = checkCalls(js(script.content), name);
    for (const ssr of [false, true]) {
      const view = compileTemplate({ id: name, filename, ssr, ssrCssVars: [], scoped: true, source: descriptor.template.content });
      assert.deepEqual(view.errors, []);
      assert.ok(calls + checkCalls(js(view.code), name) > 0, name);
    }
    for (const style of descriptor.styles) {
      const result = compileStyle({ filename, id: name, source: style.content, scoped: style.scoped });
      assert.deepEqual(result.errors, []);
    }
  }
});

test('weekend half ranks are still distinct from levels and whole ranks', () => {
  for (const [row, labels] of [
    [{ lv: 70, r: 0 }, ['Lv.70', 'Lv.70', 'Lv.70']],
    [{ lv: 100, r: 1.5 }, ['I+ 阶', 'Rank I+', 'ランクI+']],
    [{ lv: 100, r: 10 }, ['X 阶', 'Rank X', 'ランクX']]
  ]) {
    assert.deepEqual(labels.map((_, i) => blocStageText(row, (...args) => args[i])), labels);
  }
});

// Standalone branch and integrated branch share this strict locale contract.
// A missing Japanese argument deliberately fails, instead of falling back to English.
const locale = `
  import { inject } from 'vue';
  export function useLocale() {
    const i = inject('language');
    const t = (zh,en,ja) => {
      if (i===2 && !ja) throw Error('Missing translation for '+zh);
      return [zh,en,ja][i];
    };
    const tf = (zh,en,values,ja) => t(zh,en,ja).replace(/\\{(\\w+)\\}/g,(_,k)=>values[k]);
    return { t,tf, typeName:()=>t('水','Water','みず'), pokeName:()=>t('卡比兽','Snorlax','カビゴン') };
  }
  export const useDomainI18n = () => ({ trMove:zh=>({'强力鞭打':'パワーウィップ'})[zh] });
`;

test('synthetic results render multilingual rewards, all-moves baseline, partial ranks and both endings', async t => {
  const server = await createServer({
    root: fileURLToPath(new URL('../',import.meta.url)), configFile:false,
    server:{middlewareMode:true,hmr:false,watch:null,ws:false}, optimizeDeps:{noDiscovery:true},
    plugins:[vue(),{
      name:'ja-candy-contract', enforce:'pre',
      resolveId(id,from) {
        if (/\/(?:Candy|Bloc)/.test(from ?? '') && ['../utils/i18n','../utils/domainI18n'].includes(id)) return '\0locale';
        if (id==='./BoxSwitchState.vue') return '\0switch';
        if (id==='./TrainingCard.vue') return '\0member';
      },
      load(id) {
        if (id==='\0locale') return locale;
        if (id==='\0switch') return `import {h} from 'vue'; export default {props:['enabled'],
          render(){return h('span',{'data-switch':this.enabled?'on':'off'})}}`;
        if (id==='\0member') return 'export default {render:()=>null}';
      }
    }]
  });
  t.after(()=>server.close());
  const load=async name=>(await server.ssrLoadModule('/docs/.vitepress/theme/components/'+name+'.vue')).default;
  const Candy=await load('CandyBoxResult');
  const Bloc=await load('BlocBoxResult');
  const Report=await load('BlocReport');
  const settings = { team:[{key:'a',id:143}], changes:[{key:'a',restore:['power-whip']}] };
  const candy = { target:{type:'water',date:'2027-02-17'},autoSwitch:false,recommendation:{...settings,
    baseline:{rare:0,xl:3,big:0},delta:{rare:0,xl:1,big:0},
    selected:{rare:0,xl:4,big:0,mean:5,n:2,highest:5,claims:[{floor:5,paid:2}],reach:{5:{count:2,rate:1}},
      outcomes:[{last:5,count:2,rare:0,xl:4,big:0}]}} };
  const bloc = { target:{id:143,flavor:'all'},recommended:{...settings,baseline:{blocks:6,rainbow:1},
    selected:{blocks:7,rainbow:1,colors:{atk:1,def:2,spa:1,spd:2,spe:1},n:4,reach:[1,1,1,1,1,1,1,.75]}} };
  const result = { n:2,avgStage:6.5,avgDamage:12345,avgTurns:120,bloc:{
    blocks:7,rainbow:1,low:6,high:7,median:6.5,cap:17,knockouts:1,moves:[['power-whip',1]],
    rows:[{stage:6,lv:100,r:1,ended:1,ko:1,hp:.25},{stage:7,lv:100,r:1.5,ended:1,ko:0,hp:.1}],
    lowest:{trial:1,stage:6,total:12340,finish:{move:'power-whip',knocked:2},turns:90,hpLeft:.25,firstKo:3},
    highest:{trial:2,stage:7,total:12350,survivors:3,hpLeft:.1}
  }};
  for(const i of [0,1,2]){
    const render=async (view,props)=>{
      const html=await renderToString(createSSRApp({render:()=>h(view,props)}).provide('language',i));
      assert.doesNotMatch(html,/undefined|NaN|\{\w+\}/);
      return html;
    };
    const first=await render(Candy,{report:candy});
    if(i===2)assert.match(first,/<th scope="col"[^>]*>全わざ有効時<\/th>/);
    assert.ok(first.includes(['第 10 层','floor 10','10階'][i]));
    assert.match(first,/data-reward="xl"[^>]*>4</);
    assert.match(first,/data-change="xl"[^>]*>.*?>3<.*?>4<.*?>\+1</);
    assert.match(first,/data-switch="off"/);
    const second=await render(Bloc,{report:bloc});
    assert.ok(second.includes(['至少 I+ 阶','≥ Rank I+','ランクI+以上'][i]));
    assert.ok(second.includes(['不变','unchanged','変化なし'][i]));
    assert.match(second,/75%/);
    const report=await render(Report,{result,pct:p=>100*p+'%'});
    assert.ok(report.includes(['强力鞭打','Power Whip','パワーウィップ'][i]));
    assert.ok(report.includes(['仍有 3 只','3 still standing','3匹が残って'][i]));
    assert.ok(report.includes(['最后 2 只','last 2','最後の2匹'][i]));
    if(i===2)assert.doesNotMatch(first+second+report,/原设置|元の設定|Rank |Before|模拟|场均|方块|队员/);
  }
});
