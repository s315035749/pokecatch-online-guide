import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import vue from '@vitejs/plugin-vue';
import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {example,nodeSolver} from './box-factory-example.mjs';
import {openRequest,recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';
import {moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {candyGuide,candyModelVersion} from '../docs/.vitepress/theme/utils/candySimulation.mjs';
import {fixture,historical} from './candy-guide-fixture.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import guide from '../docs/.vitepress/data/candy-guide-f43.json' with {type:'json'};
import dex from '../docs/.vitepress/data/pokemon-index.json' with {type:'json'};

let server,Report,Settings,Payout,Types;
const solver=nodeSolver();
before(async()=>{
  // Only the VitePress page and router come from the test harness. Pass complete
  // production Box results directly into the real Vue components.
  server=await createServer({
    root:fileURLToPath(new URL('..',import.meta.url)),
    configFile:false,ssr:{noExternal:['vitepress']},server:{middlewareMode:true,hmr:false,ws:false,watch:null},
    optimizeDeps:{noDiscovery:true},plugins:[vue(),{
      name:'factory-locale', enforce:'pre',
      resolveId(id){if(id==='vitepress')return '\0factory-locale';},
      load(id){
        if(id==='\0factory-locale')return "import {inject} from 'vue';export const useData=()=>inject('page'),withBase=x=>x,useRouter=()=>({});";
      }
    }]
  });
  const load=async name=>(await server.ssrLoadModule('/docs/.vitepress/theme/components/'+name+'.vue')).default;
  Report=await load('CandyBoxResult');
  Settings=await load('CandyBoxSettings');
  Types=await load('CandyFactoryTypes');
  Payout=await load('CandyFactoryPayout');
});
after(async()=>{await solver.close();await server?.close();});
async function render(component,props,lang='zh-CN'){
  const app=createSSRApp({render:()=>h(component,props)});
  app.provide('page',{lang:{value:lang}});
  return (await renderToString(app)).replace(/<!--.*?-->/g,'').replace(/ data-v-[a-f0-9]+/g,'').replace(/\s+/g,' ');
}

test('only the theme needs input, including for a new run after an active one',async()=>{
  const q=example();
  for(const box of [q.box,{...q.box,factoryIndices:[]}]){
    let change;
    const onChange=value=>{change=value;};
    const html=await render(Settings,{box,onChange});
    assert.equal(change.target,null);
    assert.equal(change.context.simulation,true);
    assert.deepEqual(change.context.candyOriginal,{3:['leaf-storm']});
    assert.match(html,/通关卡洛斯联盟后的对手池/);
    assert.match(html,/data-candy="type"/);
    assert.doesNotMatch(html,/data-candy="(entry|time|date|assume)"|<input|<select|aria-pressed="true"/);
    const busy=await render(Settings,{box,selection:{theme:'water'},onChange},'en-US');
    assert.equal(change.target.type,'water');
    assert.equal(change.target.fromFloor,1);
    assert.match(change.target.date,/^\d{4}-\d{2}-\d{2}$/);
    assert.equal(typeof change.night,'boolean');
    assert.equal(change.context.snapshot,'new-day');
    assert.equal(change.context.factoryRunning,false);
    assert.match(busy,/opponent pool after the Kalos League/);
    if(box.factoryIndices)assert.match(busy,/current run ends/);
  }
});

test('both sources offer the same 18 type buttons, only public teams show average floors',async()=>{
  for(const lang of ['zh-CN','en-US']){
    const box=await render(Settings,{box:example().box,selection:{theme:'water'}},lang);
    const buttons=html=>[...html.matchAll(/<button [^>]*data-type="([^"]+)" aria-pressed="([^"]+)"[^>]*>(.*?)<\/button>/g)]
      .map(([,type,pressed,body])=>[type,pressed,body.match(/<span class="cf-type-name">(.*?)<\/span>/)[1]]);
    const personal=buttons(box);
    assert.deepEqual(personal.map(([key])=>key),guide.types.map(row=>row.type));
    assert.equal(new Set(personal.map(([, ,name])=>name.match(/<path d="([^"]+)"/)[1])).size,18);
    assert.deepEqual(personal.filter(([,pressed])=>pressed==='true').map(([key])=>key),['water']);
    assert(box.includes(lang==='zh-CN'?'请选择游戏内显示的属性':'Select the type shown in game'));
    assert.doesNotMatch(box,/cf-floor|factory-yield|<select|<img/);
    const html=await render(Types,{modelValue:'water',results:candyGuide(guide),historical:candyGuide(guide).water.historical},lang);
    assert.deepEqual(buttons(html),personal);
    assert.deepEqual([...html.matchAll(/class="cf-floor">([\d.]+)/g)].map(m=>Number(m[1])),
      guide.types.map(row=>Number(row.r5.avg.toFixed(2))));
    const partial=await render(Types,{modelValue:'grass',results:candyGuide(fixture())},lang);
    assert.equal(buttons(partial).length,18);
    assert.equal([...partial.matchAll(/待验证|Pending/g)].length,17);
  }
});

test('public factory cards include both flavor effects, displayed team order and source',async()=>{
  const {default:Factory}=await server.ssrLoadModule('/docs/.vitepress/theme/components/CandyFactoryView.vue');
  for(const lang of ['zh-CN','en-US']){
    const html=await render(Factory,{},lang);
    const en=lang==='en-US';
    assert.doesNotMatch(html,/R0|裸 R0|Bare R0|Candy Factory build|糖果工厂练度/);
    const grass=candyGuide(guide).grass;
    assert(html.includes('v'+grass.sample.version)&&html.includes('v'+grass.rewardVersion));
    assert(html.includes(grass.historical ? (en?'Two-run daily estimate':'每日两趟估算')
      : (en?'Daily average over two runs':'每日两趟平均实收')));
    assert(html.includes(en?'Auto-switch on':'自动替换开'));
    assert.match(html,/team-sim-link/);
    assert(html.includes('v'+candyModelVersion) && html.includes('v0.6.35'));
    assert(html.includes(en?'All 18 teams await retesting':'18 队均待复测'));
    assert(html.includes(en?'a separate run':'另算单趟'));
    assert(html.includes('202,500') && html.includes('810,000'));
    const cards=html.split('class="cf-lineup"')[1].split('role="listitem"').slice(1);
    assert.equal(cards.length,6);
    for(const [i,m] of candyGuide(guide).grass.team.entries()){
      assert(cards[i].includes('Lv.100')&&cards[i].includes('>R5<'));
      assert(cards[i].includes('class="ps-slot-no">'+(i+1)+'</span>'));
      assert(cards[i].includes(dex[m.id][en?'nameEn':'nameZh']));
      assert(cards[i].includes((en?'Shiny Dex':'异色图鉴')+' +20%'));
      assert(cards[i].includes('+20%')&&cards[i].includes('−20%'));
    }
  }
});

test('public factory renders a synthetic partial export and blocks a mismatched model',async t=>{
  // Change only Vite's isolated in-memory test module and put it back after rendering.
  const {default:table}=await server.ssrLoadModule('/docs/.vitepress/data/candy-guide-f43.json');
  const {default:Factory}=await server.ssrLoadModule('/docs/.vitepress/theme/components/CandyFactoryView.vue');
  const snapshot={...table};
  t.after(()=>{delete table.appSha;Object.assign(table,snapshot);});
  Object.assign(table,fixture());
  for(const lang of ['zh-CN','en-US']){
    const html=await render(Factory,{},lang);
    assert.match(html,/>R4<.*?Lv\.99/);
    assert.match(html,/17.125%/);
    assert.match(html,/9.25%/);
    assert.match(html,/9.01%/);
    assert.match(html,/183,300,000 XP/);
    assert.match(html,/95 ?(层|F) <strong>75%/);
    assert(html.includes(lang==='en-US'?'Auto-switch off':'自动替换关'));
    assert(html.includes(lang==='en-US'?'Disable Overheat':'禁用 过热'));
    assert.match(html,/team-sim-link/);
    assert.doesNotMatch(html,/0.6.232|0.6.245/);
  }
  table.appSha='0'.repeat(64);
  const mismatch=await render(Factory,{});
  assert.match(mismatch,/暂不可带队/);
  assert.doesNotMatch(mismatch,/team-sim-link/);
  table.types=[];
  const empty=await render(Factory,{});
  assert.match(empty,/还在验证中/);
  assert.doesNotMatch(empty,/team-sim-link|factory-yield|cf-copy/);
});

test('a type selection cannot override a fully unavailable Box',async()=>{
  const box=example().box;
  box.mons.forEach(m=>{m.away=true;});
  let change;
  const html=await render(Settings,{box,selection:{theme:'water'},onChange:v=>{change=v;}});
  assert.equal(change.target,null);
  assert.match(html,/没有可用成员/);
});

test('legacy theme survives remount, a stamped selection expires on the next Paris day',async()=>{
  let change,restored;
  await render(Settings,{box:example().box,selection:{theme:'water',date:'2000-01-01'},
    onChange:v=>{change=v;},onSelection:v=>{restored=v;}});
  assert.deepEqual(restored,{theme:'water',selectedOn:change.target.date});
  assert.equal(change.target.type,restored.theme);
  assert.notEqual(change.target.date,'2000-01-01');
  await render(Settings,{box:example().box,selection:restored,onChange:v=>{change=v;}});
  assert.equal(change.target.type,'water');
  const expired=await render(Settings,{box:example().box,selection:{...restored,selectedOn:'2000-01-01'},
    onChange:v=>{change=v;}});
  assert.equal(change.target,null);
  assert.doesNotMatch(expired,/aria-pressed="true"/);
});

test('public estimates use the selected two-run totals and own sample size',async()=>{
  for(const [type,runs,rare,mean] of [['water',6,'56.67','90.5'],['dark',12,'54.17','89.58']]){
    const team=candyGuide(historical)[type];
    const html=await render(Payout,{candy:team.daily2,floors:team.avg,runs:team.sample.trials,historical:true});
    assert(html.includes('历史样本 · '+runs+' 趟'));
    assert(html.includes('data-reward="rare">'+rare+'</strong></dd>'));
    assert(html.includes('<strong>'+mean+'</strong>层'));
  }
  const sample=candyGuide(fixture()).grass;
  const html=await render(Payout,{candy:sample.daily2,floors:sample.avg,runs:sample.sample.trials,days:sample.sample.days});
  assert.match(html,/每日两趟平均实收/);
  assert.match(html,/30 天 · 60 趟/);
  assert.doesNotMatch(html,/历史|模拟/);
});

test('factory move comparison separates restores from the all-moves baseline in all locales',async()=>{
  await (await server.ssrLoadModule('/docs/.vitepress/theme/utils/i18n.ts')).loadJapanese();
  // Same move on two different cards. The team order differs from the imported order.
  for(const [restore,disable,keep] of [[true,false,false],[true,true,false],[false,true,false],
    [false,false,true],[false,false,false]]){
    const request=example();
    request.box.mons[3].ban=restore?['leaf-storm']:[];
    request.box.mons[1].ban=keep?['leaf-storm']:[];
    const {mons}=openRequest(request).box;
    const team=[3,1].map(i=>({...mons[i],key:request.revision+':'+i}));
    if(disable||keep)team[1].ban=['leaf-storm'];
    const baseline={rare:10,xl:25.5625,big:4};
    const selected={...baseline,n:4,mean:23,highest:24,claims:[]};
    if(disable||keep)Object.assign(selected,{rare:11.1875,xl:24.4375});
    const plan={team,order:team.map(m=>m.key),baseline,selected,delta:{}};
    const report=recommendationReport(request,{target:request.target,autoSwitch:true,finalists:[plan],recommendation:plan});
    for(const [lang,base,note] of [
      ['zh-CN','招式全开','恢复效果未逐招验证'],
      ['en-US','All moves enabled','not tested individually'],
      ['ja-JP','全わざ有効時','わざごとに検証していません']
    ]){
      const html=await render(Report,{report},lang);
      const cards=html.split('role="listitem"').slice(1);
      assert.equal(cards.length,2);
      assert.equal(cards[0].includes('data-action="restore"'),restore);
      assert.equal(cards[1].includes('data-action="disable"'),disable||keep);
      assert.equal(html.split('<details>')[0].includes(note),restore);
      assert.equal(html.includes('>'+base+'</th>'),restore||disable);
      const rows=Array.from(html.matchAll(/data-change="(\w+)".*?<td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td>/g),m=>m.slice(1));
      assert.deepEqual(rows,restore||disable?[
        ['rare','10',disable?'11.19':'10',disable?'+1.19':'0'],
        ['xl','25.56',disable?'24.44':'25.56',disable?'-1.13':'0'],
        ['big','4','4','0']
      ]:[]);
    }
  }
});

test('imported comparison shows a loss, the all-open arm and unavailable controls in three locales',async()=>{
  await (await server.ssrLoadModule('/docs/.vitepress/theme/utils/i18n.ts')).loadJapanese();
  const request=example();
  const team=[{...openRequest(request).box.mons[3],key:'11:3'}];
  const selected={n:100,rare:10,xl:27.125,big:0,mean:21,highest:24,claims:[]};
  for(const [lang,label,warning,invalid] of [['zh-CN','较导入时','神奇糖果更多','无法对比'],
    ['en-US','Change','earned more Rare Candy','could not be compared'],['ja-JP','読込時との差','多く獲得','比較できません']]){
    const plan={team,order:['11:3'],baseline:selected,selected,delta:{},gain:0,
      original:{n:100,rare:11.5,xl:29,big:0}};
    const report=recommendationReport(request,{target:request.target,autoSwitch:true,finalists:[plan],recommendation:plan});
    const html=await render(Report,{report},lang);
    assert(html.includes(label)&&html.includes(warning));
    assert.match(html,/<details open>/);
    assert.match(html,/>-1[.]5<.*?>-1[.]88</);
    assert(html.includes('v'+candyModelVersion));
    assert.equal(html.includes('v0.6.401')&&candyModelVersion!=='0.6.401',candyModelVersion==='0.6.342');
    delete plan.original;
    plan.invalidOriginal=true;
    const missing=await render(Report,{report},lang);
    assert(missing.includes(invalid)&&!missing.includes(warning));
  }
});

test('both water dates and switches show one input order with the actual move settings and payout',async()=>{
  for(const date of ['2026-12-25','2027-02-17'])for(const auto of [true,false]){
    const q=example(date,auto);
    const {r5}=guide.types.find(x=>x.type==='water');
    assert(r5.ids.some(id=>!q.box.mons.some(m=>m.id===id)));
    const report=await solver.start(q).result;
    assert.equal(report.status,'complete');
    const {team,selected,condition}=report.recommendation;
    const zh=await render(Report,{report}),en=await render(Report,{report},'en-US');
    assert.match(zh,/本次搜索推荐/);
    assert(en.includes('Water · '+date));
    assert(en.includes(auto?'Auto-switch on':'Auto-switch off'));
    assert(en.includes('data-switch="'+(auto?'on':'off')+'"'));
    assert(en.includes(selected.n+' simulated runs'));
    assert.doesNotMatch(en,/Bench in party order|Reserve order|orders tested|verification runs| · (Day|Night)\b/);
    const members=en.split('role="listitem"').slice(1);
    assert.equal(members.length,team.length);
    for(const [i,mon] of team.entries()){
      assert(members[i].includes('class="ps-slot-no">'+(i+1)+'</span>'));
      assert(members[i].includes('>R'+mon.rank+'<') && members[i].includes('Lv.'+mon.level));
      assert(members[i].includes(dex[mon.id].nameEn));
      assert.equal(members[i].includes('data-action="disable"'),mon.ban.length>0);
      if(mon.id===103)assert(members[i].includes('Disable Leaf Storm'));
    }
    for(const k of ['rare','xl','big'])assert(zh.includes('data-reward="'+k+'">'+Number(selected[k].toFixed(2))+'<'));
    for(const f of [48,49,50]){
      assert(zh.includes('data-floor="'+f+'"'));
      assert(en.includes(selected.reach[f].count+' / '+selected.n));
    }
    assert.equal(selected.outcomes.reduce((n,r)=>n+r.count,0),selected.n);
    if(auto&&date==='2026-12-25'){
      for(const toFloor of [48,49,50]){
        const batch=simulateBatch({...condition,team,toFloor,runs:1,seed:23001});
        const s=summarize(condition,[batch]);
        assert.deepEqual([s.mean,s.rare,s.xl,s.big],toFloor<50?[toFloor,15,51,17]:[50,20,51,22]);
      }
    }
  }
});

test('partial team, translated move, measured change and no fabricated reserves',async()=>{
  const q=example();
  q.box.mons=[q.box.mons[1]];
  const mon=q.box.mons[0];
  mon.ban=moveOptions(mon).filter(k=>db.moves[k].type==='grass');
  const report=await solver.start(q).result;
  assert.equal(report.status,'complete');
  const p=report.recommendation;
  assert.deepEqual(p.changes,[{key:'11:0',restore:['leaf-storm']}]);
  const zh=await render(Report,{report}),en=await render(Report,{report},'en-US');
  assert.match(zh,/恢复 飞叶风暴/);
  assert.match(en,/Enable Leaf Storm/);
  assert.match(en,/1\/6/);
  assert.match(en,/data-floor="10"/);
  assert.doesNotMatch(en,/data-floor="50"/);
  assert.equal((en.match(/role="listitem"/g)??[]).length,1);
  assert.doesNotMatch(en,/Reserve order|Bench in party order|<td>—<\/td>/);
  const disabled=Array.from(en.matchAll(/data-action="disable"[^>]*>Disable ([^<]+)/g),m=>m[1].trim());
  assert.deepEqual(disabled.map(move=>move.toLowerCase().replaceAll(' ','-')),p.team[0].ban);
  assert(!disabled.includes('Leaf Storm'));
  assert(en.includes('+'+Number(p.delta.xl.toFixed(2))));
  assert(!en.includes('undefined'));
});

test('a rejected change shows neither a move instruction nor a gain comparison',async()=>{
  const q=example();
  q.box.mons=q.box.mons.slice(0,1);
  const report=await solver.start(q).result;
  const plan=report.recommendation;
  assert(plan.proposed.length>0);
  assert.deepEqual(plan.changes,[]);
  assert.deepEqual(plan.team[0].ban,[]);
  const html=await render(Report,{report});
  assert.doesNotMatch(html,/data-action=|data-change=|仅作对照|保留当前禁招/);
  assert(html.includes('data-reward="rare">'+Number(plan.baseline.rare.toFixed(2))+'<'));
});

test('when no run earns candy, explain the first payout instead of showing distant floors',async()=>{
  const q=example();
  q.box.mons=[{...q.box.mons[0],id:25,level:1}];
  const report=await solver.start(q).result;
  assert.equal(report.recommendation.selected.xl,0);
  const html=await render(Report,{report});
  assert.match(html,/首次领奖需通过第 5 层/);
  assert.doesNotMatch(html,/data-floor=|data-action=/);
});
