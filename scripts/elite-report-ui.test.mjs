import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import vue from '@vitejs/plugin-vue';
import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {example,nodeSolver} from './box-elite-example.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';

let server,Report;
before(async()=>{
  // Supply the page locale and local sprite lists normally loaded by VitePress.
  const sprites=new URL('../docs/public/sprites/pokemon/',import.meta.url);
  server=await createServer({
    root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,ssr:{noExternal:['vitepress']},
    server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true},
    plugins:[vue(),{name:'report-page-data',enforce:'pre',
      resolveId(id){if(id==='vitepress'||id.endsWith('Sprites.data'))return '\0'+id;},
      load(id){
        if(id==='\0vitepress')return "import {inject} from 'vue';export const useData=()=>({lang:inject('lang')}),withBase=s=>s";
        if(id.startsWith('\0')&&id.endsWith('Sprites.data')){
          const path=id.includes('shiny')?new URL('shiny/',sprites):sprites;
          return 'export const data='+JSON.stringify(readdirSync(path).filter(f=>f.endsWith('.png')));
        }
      }
    }]});
  Report=(await server.ssrLoadModule('/docs/.vitepress/theme/components/EliteBattleReport.vue')).default;
});
after(()=>server?.close());
const team=[248,94,212,47,442,130].map(id=>defaultMember(id));
const ordinary={mode:'zone',target:150,night:false,tier:0,runs:100,seed:2026,team};
async function render(condition,stats,lang='zh-CN',members=condition.team){
  const app=createSSRApp({render:()=>h(Report,{condition,stats,team:members},{
    setup:()=>h('details','SETUP'),member:({i})=>h('em','SLOT-'+i)
  })}).provide('lang',{value:lang});
  const html=(await renderToString(app)).replace(/<!--.*?-->/g,'').replace(/ data-v-[a-f0-9]+/g,'');
  assert.doesNotMatch(html,/NaN|Infinity|undefined|Losses by opponent|战败时的对手|<button/);
  assert.equal(html.match(/SETUP/g)?.length,1);
  const cards=html.match(/<article\b.*?<\/article>/g);
  assert.equal(cards.length,members.length);
  cards.forEach((card,i)=>assert.deepEqual(card.match(/SLOT-\d+/g),['SLOT-'+i]));
  assert.ok(html.indexOf('SETUP')<html.indexOf('<article'));
  return {html,cards,text:html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')};
}

test('standalone Mewtwo shows damage, survival, four capture metrics and a single setup in order',async()=>{
  const stats=simulate(ordinary);
  const {html,text,cards}=await render(ordinary,{...stats,avgFainted:undefined});
  assert.match(text,/击败率 96.0% 胜 \/ 负 96 \/ 4 场均伤害 19,170 全场平均回合 19.8 平均阵亡 3.55 只/);
  // Normal Mewtwo has a 3/255 starting rate. Summing the survival probabilities
  // with pity from throw 251 gives 82.144996 throws before accounting for losses.
  assert.match(text,/基础捕捉率 1\.1765% 单次挑战时间（4×） 1 分 57 秒 期望捕捉挑战次数 85\.6 期望捕捉总挑战时间 2 小时 47 分 SETUP 胜场平均回合 [0-9.]+ 伤害范围 18,099–19,316/);
  assert.equal(html.match(/class="capture"/g).length,1);
  assert.match(cards[0],/班基拉斯.*3,795.*SLOT-0.*19.8%.*11.0%/);
  assert.match(cards[1],/耿鬼.*2,260.*SLOT-1.*11.8%.*0.0%/);
  assert.doesNotMatch(text,/1×|胜后捕捉率|100 次至少|仅计首领战/);
});

test('deep samples preserve one-victory resolution and two decimals for mean rounds',async()=>{
  const stats={n:10000,wins:1915,rate:1915/10000,avgDamage:66515,avgTurns:19.59,avgFainted:5.68};
  const {text}=await render(ordinary,stats);
  assert.match(text,/击败率 19[.]15% .*平均回合 19[.]59 平均阵亡 5[.]68 只/);
});

test('Box condition, repeated species and a supplied faint count stay aligned with formation slots',async()=>{
  const q={...ordinary,mode:'elite',encounter:'chroma',team:[team[0],{...team[0],shiny:true}]};
  const stats={n:100,wins:50,rate:.5,avgSteps:9,catchRate:.01,directDefeats:0,avgDamage:10,
    avgTurns:2,avgFainted:0,min:0,max:12,damage:[800,200],alive:[70,90]};
  const {text,cards}=await render(q,stats,'en-US');
  assert.match(text,/Avg. fainted 0 Base catch rate 1% Time per attempt \(4×\) 10 s Expected attempts to catch 200.0 Expected total battle time to catch 37 min 19 s/);
  assert.doesNotMatch(text,/Boss battles only/);
  assert.match(cards[0],/Tyranitar.*SLOT-0.*80.0%.*70.0%/);
  assert.doesNotMatch(cards[0],/shiny\.svg/);
  assert.match(cards[1],/Tyranitar.*shiny\.svg.*SLOT-1.*20.0%.*90.0%/);
});

test('league runs retain total knockouts and final survival, non-captures omit all timing',async()=>{
  for(const settings of [{mode:'league',target:'kanto',tier:1},{mode:'elite',encounter:'league',target:'unova',tier:1},
    {mode:'elite',tier:1},{mode:'elite',encounter:'chapterRaid',target:70181,shinyFoe:false}]){
    const q={...ordinary,...settings};
    const {html,text}=await render(q,simulate(q),'en-US');
    assert.doesNotMatch(html,/class="capture"|4×/);
    if(q.mode==='league'||q.encounter==='league')assert.match(text,/Clear rate .*Clears \/ losses .*Avg. knockouts .*end of each run/);
    else assert.match(text,/Win rate .*Wins \/ losses/);
  }
});

test('zero wins, no damage and old scores do not invent time, shares or member data',async()=>{
  const q={...ordinary,team:[defaultMember(25,1)]};
  const stats=simulate(q);
  const {text}=await render(q,stats);
  assert.match(text,/样本无胜场 期望捕捉总挑战时间 —/);
  assert.ok(stats.total>0&&stats.avgDamage<.5);
  assert.match(text,/场均伤害 &lt;1 .*伤害占比 100\.0% 存活率 0\.0%/);
  const hard={...q,mode:'elite',tier:5,seed:23501};
  const none=await render(hard,simulate(hard));
  assert.match(none.text,/胜场平均回合 —/);
  assert.match(none.text,/伤害范围 0–0 .*伤害占比 0\.0% 存活率 0\.0%/);
  const legacy=await render(q,{n:100,wins:20,rate:.2,avgDamage:7,avgTurns:3,catchRate:3/255});
  assert.match(legacy.text,/平均阵亡 — .*单次挑战时间（4×） — 期望捕捉挑战次数 410\.7 期望捕捉总挑战时间 —/);
  assert.match(legacy.text,/此结果缺少队员统计/);
  assert.doesNotMatch(legacy.text,/胜场平均回合/);
  assert.doesNotMatch(legacy.text,/伤害范围|伤害占比|存活率/);
});

test('Box verification and a same-seed simulation render identical ordered reports',async t=>{
  const solver=nodeSolver();
  t.after(()=>solver.close());
  for(const target of [{id:150,encounter:'zone',tier:0},{id:'unova',encounter:'league',tier:1}]){
    const q={...example(),mode:'elite',target,maxOrders:3,context:{simulation:true}};
    const {plans:[plan]}=await solver.start(q).result;
    const req=boxSimulation(q,plan);
    const verified=await render(plan.condition,plan.selected,'zh-CN',req.team);
    const standalone=await render(req,simulate(req));
    assert.equal(verified.html,standalone.html);
    assert.match(verified.text,/全场平均回合/);
    assert.match(verified.text,/胜场平均回合/);
  }
});

test('the Box report distinguishes winning rounds from overall attempts and the capture clock',async()=>{
  const q={...ordinary,mode:'elite',encounter:'chroma'};
  const s={n:100,wins:50,rate:.5,avgSteps:9,catchRate:.01,directDefeats:0,avgDamage:10,
    avgTurns:5,avgWinTurns:8.25,avgFainted:0};
  const {text}=await render(q,s,'en-US');
  assert.match(text,/Avg. rounds per attempt 5.0/);
  assert.match(text,/Avg. rounds per win 8.25/);
  assert.match(text,/Expected total battle time to catch 37 min 19 s/);
});
