import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { nodeSolver, example } from './box-bloc-example.mjs';
import { blocStageLabel, blocSteps, lootTable, rewards } from '../docs/.vitepress/theme/utils/blocBoxRewards.mjs';
import { requestContext, orderedTeam } from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import { simulateBatch } from '../docs/.vitepress/theme/utils/winRate.mjs';
import { blocPublicRequest } from '../docs/.vitepress/theme/utils/blocPublicSimulation.mjs';
import data from '../docs/.vitepress/data/bloc-boss.json' with { type: 'json' };
import targets from '../docs/.vitepress/data/win-targets.json' with { type: 'json' };

const solver = nodeSolver();
let server, Target, Result, Public;
before(async () => {
  // Supply VitePress and the public page's remembered choices during SSR.
  server = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true }, ssr: { noExternal: ['vitepress'] },
    plugins: [vue(), {
      name: 'bloc-ssr-locale', enforce: 'pre',
      resolveId(id, importer) {
        if (id === 'vitepress') return '\0bloc-locale';
        if (importer?.endsWith('/BlocBossView.vue') && id === '../utils/boxTeam/session') return '\0bloc-settings';
      },
      load(id) {
        if (id === '\0bloc-locale') return "import {inject} from 'vue';export function useData(){return {lang:inject('lang')}};export const withBase=p=>p,useRouter=()=>({})";
        if (id === '\0bloc-settings') return `import {inject} from 'vue';
          export function rememberFields(_, fields) {
            for (const [k, v] of Object.entries(inject('choices'))) fields[k].value = v;
          }`;
      }
    }]
  });
  const load = async name => (await server.ssrLoadModule('/docs/.vitepress/theme/components/' + name + '.vue')).default;
  Target = await load('BlocBoxTarget');
  Result = await load('BlocBoxResult');
  Public = await load('BlocBossView');
});
after(async () => {
  await solver.close();
  await server?.close();
});
const render = (component, props, lang = 'zh-CN') =>
  renderToString(createSSRApp({ render: () => h(component, props) }).provide('lang', { value: lang }));
async function solve(q) {
  const result = await solver.start(q).result;
  assert.equal(result.status, 'complete');
  return result;
}

test('public cards separate each shiny Dex bonus from taste, including before selecting a flavor', async () => {
  const boss = data.bosses.find(b => b.bossId === 214);
  for (const lang of ['zh-CN', 'en-US']) {
    for (const [tierKey, publicFlavor] of [['r5', ''], ['r5', 'def'], ['r0', 'all']]) {
      const html = await renderToString(createSSRApp(Public).provide('lang', { value: lang })
        .provide('choices', { selectedBossId: boss.bossId, tierKey, publicFlavor }));
      const cards = html.split('class="bb-team-10"')[1].split('role="listitem"').slice(1);
      const { team } = blocPublicRequest(boss, tierKey, publicFlavor || 'all');
      assert.equal(html.includes('class="team-sim-link"'), !!publicFlavor);
      assert.ok(html.includes(data.gameVersion));
      assert.doesNotMatch(html, /class="bb-build"[^>]*>[^<]*(图鉴|Dex)/);
      assert.equal(cards.length, team.length);
      for (const [i, card] of cards.entries()) {
        const m = team[i];
        assert.ok(card.includes('>R' + m.rank + '<') && card.includes('Lv.' + m.level));
        assert.equal(card.includes('training-dex'),m.shiny);
        if (!m.shiny) continue;
        assert.ok(card.includes((lang === 'en-US' ? 'Shiny Dex +' : '异色图鉴 +') + m.shinyBonus + '%'));
        assert.deepEqual([...card.matchAll(/data-stat="(\w+)"/g)].map(x=>x[1]),[m.taste,m.penalty]);
        assert.ok(card.includes('+' + m.tastePct + '%') && card.includes('−' + m.penaltyPct + '%'));
      }
    }
  }
});

test('distinguish historical averages from current Box rules and pickup conditions in three locales', async () => {
  const target={id:143,flavor:'all'};
  const selected=rewards(lootTable(target),{n:2,counts:{7:2}});
  const team=[113,106,493].map((id,i)=>({id,key:'1:'+i,level:100,rank:0,shiny:false,shinyBonus:0,
    up:{},h:'',ban:[],source:['daycare','under','box'][i]}));
  const report={target,recommended:{selected,baseline:structuredClone(selected),team,changes:[{key:'1:0',restore:['pound']}]}};
  const box={mons:[...team,{id:49301,rank:5,shiny:false}]};
  for(const [lang,pickup,away,form,source] of [
    ['zh-CN','辅助若仍锁定','同色的阿尔宙斯','R5 形态加成','历史均值'],
    ['en-US','Day Care helper','same-color Arceus','R5 Arceus form bonuses','averages'],
    ['ja-JP','サポート役が固定中','同じ色のアルセウス','R5フォルムボーナス','での平均']
  ]){
    const guide=await renderToString(createSSRApp(Public).provide('lang',{value:lang})
      .provide('choices',{selectedBossId:143,tierKey:'r0',publicFlavor:''}));
    assert.ok(guide.includes(data.gameVersion)&&guide.includes(source));
    const result=await render(Result,{report,box},lang);
    for(const text of [targets.version,pickup,form])assert.ok(result.includes(text),text);
    assert.ok(!result.includes(away));
    assert.doesNotMatch(result,/class="edits"/);
    const ready=structuredClone(report);
    ready.recommended.team.forEach(m=>{m.source='box';});
    const home=await render(Result,{report:ready,box:{mons:ready.recommended.team}},lang);
    assert.doesNotMatch(home,/class="warning"/);
    const parked={id:49301,rank:0,shiny:false,source:'under'};
    assert.ok((await render(Result,{report:ready,box:{mons:[parked]}},lang)).includes(away));
    assert.doesNotMatch(await render(Result,{report:ready,box:{mons:[{...parked,shiny:true}]}},lang),/class="warning"/);
    ready.recommended.selected.rainbow++;
    assert.match(await render(Result,{report:ready},lang),/class="edits"/);
  }
});

test('both languages offer the public boss cards and six manual flavors without a calendar', async () => {
  for(const lang of ['zh-CN','en-US']){
    const empty=await render(Target,{flavor:''},lang);
    assert.equal(empty.match(/class="bb-boss-btn"/g).length,16);
    assert.equal(empty.match(/type="radio"/g).length,6);
    assert.doesNotMatch(empty,/aria-pressed="true"|<select| checked|type="date"/);
    const picked=await render(Target,{boss:450,flavor:'all'},lang);
    assert.equal(picked.match(/aria-pressed="true"/g).length,1);
    assert.match(picked,/value="all" checked|checked[^>]*value="all"/);
    assert.ok(picked.includes(lang==='en-US'?'Weekend mix':'周末全色'));
  }
});

test('manual boss and flavor reach the solver and changing flavor invalidates its result',async()=>{
  const input={...example('2026-12-20'),context:{simulation:true}};
  const manual=(flavor,id=450)=>({...input,target:{id,flavor}});
  for(const flavor of ['atk','def','spa','spd','spe','all']){
    const report=await solve(manual(flavor));
    assert.deepEqual(report.target,{id:450,flavor});
    assert.equal(report.final.cached,false);
    const selected=report.recommended.selected;
    if(flavor==='all'){
      for(const value of Object.values(selected.colors))assert.ok(Math.abs(value-selected.blocks/5)<1e-8);
    }else assert.equal(selected.colors[flavor],selected.blocks);
    const html=await render(Result,{report});
    assert.doesNotMatch(html,/undefined|\d{4}-\d{2}-\d{2}/);
    assert.equal(html.includes('五种起始颜色'),flavor==='all');
  }
  assert.equal((await solve(manual('all'))).final.cached,true);
  assert.equal((await solve(manual('all',143))).final.cached,false);
  for(const q of [manual(''),manual('all',0),{...manual('atk'),context:{unlocked:true}},
    {...input,target:{id:450,flavor:'spe',date:'2026-02-30'}}])
    assert.equal((await solver.start(q).result).reason,'INVALID_TARGET');
});

test('render both real reward distributions and ordered teams in both languages', async () => {
  for (const date of ['2026-12-20', '2026-12-22']) {
    const report = await solve(example(date));
    const { team, selected } = report.recommended;
    assert.equal(team.length, 10);
    for (const locale of ['zh-CN', 'en-US']) {
      const html = await render(Result, { report }, locale);
      assert.equal(html.match(/class="ps-slot-no"/g).length, 10);
      assert.equal(html.match(/data-flavor="/g).length, 5);
      assert.ok(html.includes(String(selected.blocks)) && html.includes(String(selected.rainbow)));
      assert.ok(html.includes(Number((100 * selected.reach[8]).toFixed(2)) + '%'));
      assert.ok(html.includes(locale === 'en-US' ? 'Party order' : '出战顺序'));
      assert.ok(!html.includes('undefined'));
      if (locale === 'en-US') assert.doesNotMatch(html.replace(/<!--.*?-->/gs, ''), /[\u4e00-\u9fff]/);
    }
    const scope = requestContext({ ...example(date), mode: 'bloc' });
    const order = [...report.recommended.order];
    function measure(order) {
      const row = orderedTeam(scope, { order });
      const batch = simulateBatch({ ...row.condition, team: row.team, seed: selected.first, runs: selected.n });
      return rewards(lootTable(report.target), batch);
    }
    assert.deepEqual(measure(order).counts, selected.counts);
    [order[3], order[9]] = [order[9], order[3]];
    const swap = measure(order);
    assert.notDeepEqual(swap.counts, selected.counts);
  }
});

test('a short roster keeps its actual level, rank, color and taste', async () => {
  const q = example();
  q.box.mons = q.box.mons.slice(0, 2);
  Object.assign(q.box.mons[0], { level: 71, rank: 2, shiny: true, up: { atk: 19 }, h: 'spa' });
  const report = await solve(q);
  const html = await render(Result, { report }, 'en-US');
  assert.ok(report.recommended.team.length <= 2);
  assert.match(html, /under ten/);
  assert.match(html, />R2<.*?Lv\.71/s);
  assert.match(html, /Shiny Dex/);
  assert.match(html, /\+17\.39% Spicy.*?−20% Dry/s);
  assert.match(await render(Result, { report }), /\+17\.39% 辣.*?−20% 涩/s);
  assert.equal(report.recommended.team.find(m => m.level === 71).up.atk, 19);
  assert.doesNotMatch(html, /slots 4–10/);
});

test('weekend indices correspond to the game ranks, including intermediate ranks', async () => {
  const target={id:518,flavor:'all'};
  const table=lootTable(target);
  const selected=rewards(table,{n:10000,counts:{13:10000}});
  const report={target,recommended:{selected,team:[],changes:[]}};
  const text=await render(Result,{report});
  assert.match(text,/至少 VI 阶/);
  assert.doesNotMatch(text,/至少 13 阶/);
  assert.match(text,/28 普通 · 5 虹色/);
  assert.match(await render(Result,{report},'en-US'),/≥ Rank VI/);
  const label=(i,f='all')=>blocStageLabel(blocSteps(f)[i],zh=>zh);
  assert.deepEqual([1,7,9,13,14,17].map(i=>label(i)),['Lv.70','I+ 阶','II+ 阶','VI 阶','VII 阶','X 阶']);
  assert.equal(label(13,'atk'),'X 阶');
  assert.equal(label(9,'atk'),'VI 阶');
  assert.deepEqual([table[14].blocks,table[14].rainbow],[30,5]);
});

test('Box taste uses the simulator percentages for full and split boosts in both languages', async () => {
  const q = example();
  q.box.mons = q.box.mons.slice(0, 2);
  Object.assign(q.box.mons[0], { up: { atk: 25 }, h: 'spa' });
  Object.assign(q.box.mons[1], { up: { spa: 12.5, def: 3 }, h: 'spe' });
  const report = await solve(q);
  const en = await render(Result, { report }, 'en-US');
  const zh = await render(Result, { report });
  assert.match(en,/\+20% Spicy.*?−20% Dry/s);
  assert.match(zh,/\+20% 辣.*?−20% 涩/s);
  assert.match(en,/\+13% Dry.*?\+3\.67% Sour.*?−20% Sweet/s);
  assert.match(zh,/\+13% 涩.*?\+3\.67% 酸.*?−20% 甜/s);
});

test('show accepted edits with real paired gains only', async () => {
  const q = example();
  q.box.mons[7].ban = ['future-sight'];
  const report = await solve(q);
  const p = report.recommended;
  assert.ok(p.selected.blocks > p.baseline.blocks);
  const html = await render(Result, { report }, 'en-US');
  assert.match(html, /Enable Future Sight/);
  assert.match(await render(Result, { report }), /恢复 预知未来/);
  assert.ok(html.includes('+' + Number((p.selected.blocks - p.baseline.blocks).toFixed(4))));
  const unchanged = await solve(example());
  assert.doesNotMatch(await render(Result, { report: unchanged }), /class="edits"/);
});
