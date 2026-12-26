<script setup>
import { computed, ref, nextTick } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteUrl, shinySpriteUrl } from '../utils/sprite';
import { caves } from '../utils/undergroundPublic.mjs';
import data from '../../data/core-lineups.json';
import ug from '../../data/underground-public.json';

const { t, pokeName, localePath } = useLocale();
const tabs = ['9 + 5', '9 + 7', '9 + 5 + X'];
const tab = ref(0);
const plan = computed(() => tab.value === 1 ? data.strong : data.small);
const catches = computed(() => [...plan.value.captures].sort((a,b) => Number(a.blue)-Number(b.blue)));
const allBattles = computed(() => [...catches.value, ...plan.value.extra]);
const groups = computed(() => [
  {key:'base', title:t('起步核心池','Starter pool'), ids:data.initial},
  {key:'plus', title:t('精英配队补员','Elite teammates'), ids:plan.value.more},
  {key:'caught', title:t('异色神兽','Shiny Legendaries'), ids:catches.value.map(r=>r.id)},
  {key:'finish', title:t('地下补充成员','Other Underground members'), ids:plan.value.other}
]);
const starter = data.starter;
const extra = [...new Set(data.options.flatMap(x => x.plus))];
const image = id => id < 0 ? pokemonSpriteUrl(-id) : shinySpriteUrl(id);
const name = id => (id < 0 ? t('普通色 · ','Regular · ') : '') + pokeName(Math.abs(id),
  ({64601:'暗黑酋雷姆',64602:'焰白酋雷姆',55501:'达摩狒狒·达摩',48701:'起源骑拉帝纳'})[Math.abs(id)]);
const pct = r => (r.wins*100/r.n).toFixed(r.n===5000 ? 2 : 1)+'%';
const money = x => x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const rowFor = id => allBattles.value.find(r=>r.id===id);
const role = id => rowFor(id)?.blue ? 'plus' : 'base';
const plays = id => allBattles.value.filter(r=>r.ids.includes(id)&&r.loan!==id);
const pairFor = id => data.options.find(x=>x.plus.includes(id)).plus.find(k=>k!==id);
const optional = ref(null);
async function choose(i) {
  tab.value=i;
  await nextTick();
  if (i===2) optional.value.scrollIntoView({block:'nearest'});
}
const dialog = ref(null);
const mode = ref(''), member=ref(0), test=ref(null);
const screens = Object.keys(ug.days).filter(key=>key.startsWith('growth/A/')).sort();
const screen = ref(screens[0]);
const day = computed(()=>ug.days[screen.value]);
const cave = k=>t(['淹没洞窟','熔岩洞窟','结晶洞窟','幽暗洞窟','远古洞窟','普通坑道'][k],
  ['Flooded','Volcanic','Crystal','Dark','Ancient','Galleries'][k]);
const frequency = id=>screens.filter(s=>ug.days[s].trips.some(k=>ug.trips[k].ids.some((i,pos)=>i===id&&pos!==ug.trips[k].guest))).length;
const header = computed(()=>({
  rewards:t('起步池奖励','Starter rewards'), day:t('地下毕业派遣','Underground dispatches'),
  compare:t('单场击败率','Win rate')
})[mode.value] || t('成员用途','Member roles'));
const squadRows = computed(()=>{
  if(mode.value==='day')return day.value.trips.map((key,i)=>{
    const r=ug.trips[key];
    return {label:t('第 '+(1+Math.floor(i/2))+' 波','Wave '+(1+Math.floor(i/2)))+' · '+cave(caves.indexOf(r.theme)),
      ids:r.ids, loan:r.ids[r.guest], meta:'F'+r.fromFloor+' → F'+r.floor.toFixed(1)+' · '+Math.round(r.minutes)+t(' 分钟',' min')+' · '+money(r.eq)};
  });
  if(mode.value==='compare'){
    const r=test.value;
    return [r.before,r.after].map((s,i)=>({...s,label:r.plus ? (i?t('加练队','With extras'):t('基线队','Baseline')) :
      name(s.ids[r.after.ids.indexOf(member.value)])}));
  }
  if(mode.value==='rewards')return starter.catches;
  const card=rowFor(member.value);
  return [...(card?[card]:[]),...plays(member.value)];
});
function tag(id,loan){
  if(id===loan) return ['loan',t('好友借入','Loan')];
  if(mode.value==='day')return ['',t('自有','Owned')];
  if(data.initial.includes(id))return ['base',t('起步池','Starter')];
  if(plan.value.more.includes(id))return ['plus',t('精英补员','Elite')];
  if(extra.includes(id))return ['opt',t('可选','Extra')];
  return ['help',t('神兽助战','Legendary')];
}
const swap = computed(()=>test.value?.swaps?.find(c=>c.mon===member.value));
async function show(kind,id=0,r=null){
  mode.value=kind;member.value=id;test.value=r;
  await nextTick();
  dialog.value.showModal();dialog.value.scrollTop=0;
}
</script>

<template>
<div class="lineups">
  <div class="bar">
    <strong>{{ t('合计培养','Total trained') }} {{plan.count}}{{ tab===2?' + X':'' }}{{t(' 只','')}}</strong>
    <div class="switch" role="group" :aria-label="t('核心池方案','Core plans')">
      <button v-for="(label,i) in tabs" :key="label" :aria-pressed="tab===i" @click="choose(i)">
        {{label}}<small>{{ [t('当前基线','Baseline'),t('提胜率','Higher odds'),t('按需补员','Optional')][i] }}</small>
      </button>
    </div>
  </div>
  <div class="guide"><i/>{{ t('地下毕业成员','Underground roster') }} · {{ t('点头像查看阵容，满足解锁条件后可自由选择目标。','Select a portrait for teams. Choose any target once unlocked.') }}</div>
  <div class="map">
    <div class="sources">
      <section v-for="g in groups" :key="g.key" class="panel source" :class="g.key">
        <div class="bar">
          <strong>{{g.title}} · {{g.ids.length}}</strong>
          <button v-if="g.key==='base'" class="link" @click="show('rewards')">{{t('查看起步奖励','Starter rewards')}} ›</button>
          <span v-if="g.key==='plus' && tab!==1">{{t('点右侧异色目标对比击败率','Select a Shiny target to compare win rates')}}</span>
          <span v-if="g.key==='caught'"><b class="red">{{t('未用补员','No extras')}} {{catches.filter(x=>!x.blue).length}}</b> · <b class="blue">{{t('补员参战','With Elite teammates')}} {{catches.filter(x=>x.blue).length}}</b></span>
        </div>
        <div v-if="g.key==='plus' && tab!==1" class="pairs">
          <div v-for="k in g.ids" :key="k" class="match">
            <button class="owner" :class="{finalist:data.all.includes(k)}" @click="show('member',k)">
              <img :src="image(k)" alt="">{{name(k)}}
            </button>
            <span aria-hidden="true">→</span>
            <div class="bosses">
              <button v-for="x in data.blue.filter(r=>r.mon===k)" :key="x.id" :aria-label="name(k)+' → '+name(x.id)" :title="name(x.id)+' · '+pct(x.before)+' → '+pct(x.after)" @click="show('compare',k,x)">
                <img :src="image(x.id)" alt="">
              </button>
            </div>
          </div>
        </div>
        <div v-else class="cards">
          <button v-for="k in g.ids" :key="k" class="tile" :class="[g.key==='caught'?role(k):'', {finalist:data.all.includes(k)}]" @click="show('member',k)">
            <img :src="image(k)" alt="">{{name(k)}}
          </button>
        </div>
        <div v-if="g.key==='base'" class="stats">
          <span>{{t('可抓异色神兽','Shiny catches')}}<b>{{starter.catches.length}}</b></span>
          <span>{{t('地下毕业神兽','For Underground')}}<b>{{starter.hits.length}} / {{catches.length}}</b></span>
          <span>{{t('可领奖励','Rewards')}}<b>{{starter.score}} / {{starter.total}}</b></span>
        </div>
      </section>
    </div>
    <div class="results">
      <section class="summary panel">
        <div class="bar"><strong>{{t('地下通道','Underground')}}</strong>{{t('毕业 · 自由借位','Endgame · Loans allowed')}}</div>
        <div class="price">{{money(data.eq)}}</div>
        {{t('预计全天碎片等值','Expected daily shard equivalent')}}
        <div class="stats">
          <span>{{t('自有并集','Owned')}}<b>{{data.all.length}}</b></span>
          <span>{{t('每日派遣','Daily trips')}}<b>10</b></span>
          <span>{{t('每天借用','Daily loans')}}<b>8–9</b></span>
        </div>
        <button class="go" @click="show('day')">{{t('查看 15 种开局派遣阵容','View all 15 openings')}} ›</button>
      </section>
      <section class="panel">
        <div class="bar"><strong>{{t('重点异色挑战','Shiny targets')}}</strong>{{t('单场击败率','Win rate')}}</div>
        <button class="result" v-for="k in plan.focus" :key="k" @click="show('member',k)">
          <img :src="image(k)" alt=""><span>{{name(k)}}</span><b>{{pct(rowFor(k))}}</b> ›
        </button>
        <details>
          <summary>{{t('其他异色捕获阵容','Other Shiny teams')}}</summary>
          <button class="result" v-for="x in allBattles.filter(r=>r.n&&!plan.focus.includes(r.id))" :key="x.id" @click="show('member',x.id)">
            <img :src="image(x.id)" alt=""><span>{{name(x.id)}}</span><b>{{pct(x)}}</b> ›
          </button>
        </details>
      </section>
    </div>
  </div>
  <section v-if="tab===2" class="panel opt" ref="optional">
    <div class="bar"><strong>{{t('可选补员','Optional teammates')}} · 9 + 5 + X</strong>
      <span>{{t('地下毕业无需加练 · 击败率另测各 500 场','Not required for Underground · Separate tests of 500 battles per team')}}</span>
    </div>
    <div class="bonus">
      <div v-for="k in extra" :key="k" class="match">
        <div class="owner"><img :src="image(k)" alt=""><span>{{name(k)}}<small v-if="pairFor(k)">{{t('与','With ')}}{{name(pairFor(k))}}{{t('同队','')}}</small></span></div>
        <span aria-hidden="true">→</span>
        <div class="bosses">
          <button v-for="x in data.options.filter(x=>x.plus.includes(k))" :key="x.id" @click="show('compare',k,x)">
            <img :src="image(x.id)" alt=""><span>{{name(x.id)}}<b>{{pct(x.before)}} → {{pct(x.after)}}</b></span>
          </button>
        </div>
      </div>
    </div>
  </section>
  <p>{{t('精英队按满级、进阶 5、异色图鉴 +6%、固定口味、全招开启和自动替换计算。每队至多借一只，击败后单球捕获率 1%。未标普通色的成员均为异色。','Elite teams use max level, rank 5, +6% Shiny Dex, fixed tastes, all moves and auto-switching. Up to one loan per team. A win gives one throw at 1%. Members are Shiny unless marked regular.')}}</p>
  <p>{{t('地下按满练、图鉴 +20%、最高亲密度计算，15 种开局等权，每队 1,024 场。','Underground uses max training, +20% Dex and max friendship. All 15 openings carry equal weight, with 1,024 trials per team.')}} · <a :href="withBase(localePath('/guide/underground'))">{{t('地下通道','Underground')}}</a></p>
  <dialog ref="dialog" aria-labelledby="core-heading" @close="mode='';test=null">
    <div class="bar title"><strong id="core-heading">{{mode==='member'?name(member):mode==='compare'?name(test.id)+' · '+header:header}}</strong><button :aria-label="t('关闭','Close')" @click="dialog.close()">×</button></div>
    <div class="body">
      <template v-if="mode==='rewards'">
        <strong>{{starter.score}} / {{starter.total}} · {{starter.stones}} {{t('颗进阶石','rank gems')}} + {{starter.catches.length}} {{t('只异色神兽','Shiny catches')}}</strong>
        <p>{{t('只练起步 9 只，每队可借一只，已捕获神兽不参战。首通进阶石来自普通精英 193 颗、团战 22 颗、联盟 30 颗。','Only the nine starters and up to one loan per team. Captured Legendaries do not fight. First-clear gems include 193 from Elite, 22 from raids and 30 from Leagues.')}}</p>
      </template>
      <template v-if="mode==='day'">
        <select class="pc-select" :aria-label="t('开局四洞','Opening caves')" v-model="screen">
          <option v-for="key in screens" :key="key" :value="key">{{[...ug.days[key].screen].map(k=>cave(+k)).join(' · ')}}</option>
        </select>
        <p>{{money(day.eq)}} · {{t('借用','Loans')}} {{day.loans}}</p>
      </template>
      <template v-if="mode==='compare'">
        <strong class="delta">{{pct(test.before)}} → {{pct(test.after)}}</strong>
        <p v-if="!test.plus">{{t('只替换一个位置，其他五只和编队顺序不变。','Only one slot changes. The other five members keep their positions.')}}</p>
        <p v-else>{{test.plus.map(name).join(' + ')}} · {{test.plus.length>1?t('两只同队，整队提升只计算一次。','Use both together. Count the team improvement once.'):t('比较加练前后两支完整队伍。','Compares both full teams.')}}</p>
      </template>
      <p v-if="mode==='member'">{{data.all.includes(member)?t('地下毕业出场','Underground openings')+' · '+frequency(member)+' / 15':t('精英配队成员','Elite teammate')}}</p>
      <details v-for="(s,i) in squadRows" :key="mode+'-'+i" :open="mode==='compare'||mode==='day'||(mode==='member'&&i===0)" class="team">
        <summary><img v-if="s.id" :src="image(s.id)" alt=""><span>{{s.label||name(s.id)}}</span><b v-if="s.n">{{pct(s)}}</b></summary>
        <div class="party">
          <div class="tile" v-for="id in s.ids" :key="id" :class="tag(id,s.loan)[0]">
            <img :src="image(id)" alt="">{{name(id)}}<small>{{tag(id,s.loan)[1]}}</small>
          </div>
        </div>
        <p v-if="s.meta">{{s.meta}}</p>
        <p v-if="s.caught!=null">{{t('击败','Wins')}} {{s.wins}} / {{s.n}} · {{t('投球','Throws')}} {{s.wins}} · {{t('捕获','Caught')}} {{s.caught}}</p>
      </details>
      <p v-if="mode==='compare'&&swap">{{t('加练队单独换下','Replacing ')}}{{name(member)}}{{t('，改用',' with ')}}{{name(swap.replacement)}} · {{pct({wins:swap.wins,n:test.after.n})}}</p>
      <p v-if="mode==='compare'">{{t('本组对照另测各 500 场，和主表样本不同。','These 500 battles per team are separate from the main results.')}}</p>
    </div>
  </dialog>
</div>
</template>

<style scoped>
.lineups{--edge:var(--vp-c-divider);--soft:var(--vp-c-bg-soft);--red:#d6495c;--blue:#3379cf;--green:#08766c;--purple:#8c65bd;--muted:var(--vp-c-text-2);font-size:13px;line-height:1.5;font-variant-numeric:tabular-nums}
.dark .lineups{--red:#ff929b;--blue:#76baff;--green:#65ddbe;--purple:#c09afa}
.bar,.owner,.switch,.bosses,.bosses button,.guide,.result,.team summary{display:flex;align-items:center;gap:6px}
.bar{justify-content:space-between;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.bar strong{font-size:16px;color:var(--vp-c-text-1)}
.switch{gap:3px;padding:4px;border-radius:10px;background:var(--soft)}
.switch button{font-size:14px;font-weight:700;padding:6px 14px;border-radius:8px}
small{display:block;font-size:11px;font-weight:500;line-height:1.4}
.switch [aria-pressed=true]{background:#134c73;color:white}
.guide{margin:12px 0;flex-wrap:wrap}
.guide i{background:#2eab821c;border:1px solid #74b6a4;width:13px;height:13px;border-radius:4px}
.map{display:grid;grid-template-columns:minmax(0,1.95fr) minmax(275px,1fr);gap:44px;align-items:start}
.panel{position:relative;border-radius:14px;border:1px solid var(--edge);background:var(--vp-c-bg);padding:13px;min-width:0}
.panel+.panel,.panel.opt{margin-top:12px}
.panel>.bar{margin-bottom:9px}
.base,.plus,.opt{border-width:2px}
.base{border-color:var(--red)!important}
.plus{border-color:var(--blue)!important}
.opt{border-color:var(--purple)}
.base strong,.red{color:var(--red)}
.plus strong,.blue,.link,summary{color:var(--blue)}
.opt strong{color:var(--purple)}
.cards,.party,.bonus{display:grid;gap:5px;grid-template-columns:repeat(auto-fit,minmax(74px,1fr))}
.cards .tile,.party .tile,.owner,.bosses button{background:var(--soft);border-radius:8px;line-height:1.35;font-weight:600;font-size:12px;min-width:0;border:1px solid transparent;overflow-wrap:anywhere}
.tile{text-align:center;display:flex;flex-direction:column;align-items:center;padding:4px 2px;gap:3px}
.caught .cards{grid-template-columns:repeat(auto-fit,minmax(65px,1fr))}
.caught .tile,.party .tile.base,.party .tile.plus{border-width:2px}
.cards .finalist,.owner.finalist,.party .tile.help{background:#2eab821c;border-color:#60b99966}
.lineups img{width:42px;height:42px;object-fit:contain;flex-shrink:0;image-rendering:pixelated;margin:0}
.stats{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;padding:9px 0;margin-top:10px;border-radius:8px;font-size:12px;background:#cf445310}
.stats span+span{border-left:1px solid var(--edge)}
.stats b,.bosses b{display:block}
.stats b{font-size:18px;line-height:1.4;color:var(--red);margin-top:3px}
.match{display:grid;grid-template-columns:124px 15px 1fr;align-items:center;gap:7px}
.pairs .match+.match{margin-top:6px}
.owner{padding:2px 5px;text-align:left}
.bosses{flex-wrap:wrap;gap:4px}
.bosses button{padding:1px 3px;border-color:var(--edge);text-align:left}
.bosses img{width:36px;height:36px}
.bosses b,.result b,.team b,.delta{color:var(--green)}
.bonus{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.bonus .match{padding:8px;border-radius:10px;background:#8964bf0d}
.bonus .owner{background:none;color:var(--purple)}
.bonus .bosses button{padding-right:7px}
.sources,.results{min-width:0;position:relative}
.source{--reach:22px}
.source.base,.source.plus{--reach:23px}
.source:after,.source:before,.summary:before{content:"";position:absolute;left:100%;width:calc(var(--reach) + 1px);top:50%;height:2px;background:#47968d}
.source:before{left:calc(100% + var(--reach));width:2px;top:-16px;bottom:-2px;height:auto}
.source:first-child:before{top:80px}
.source:last-child:before{bottom:50%}
.summary:before{left:-23px;top:82px;width:23px}
.summary:after{content:"";position:absolute;left:-10px;top:77px;border:6px solid transparent;border-left:10px solid #47968d}
.summary{background:linear-gradient(120deg,#102f4b,#155678);color:#e0f1ff;border:none;padding:17px}
.summary .bar,.summary .bar strong,.summary .stats b{color:white}
.price,.delta{font-size:24px;line-height:1.25}
.price{color:#ffda8d;font-size:31px;font-weight:800}
.summary .stats{--edge:#ffffff38;background:none;border-top:1px solid var(--edge);border-radius:0}
.go{width:100%;background:#c7f7e6;color:#134f4a;border-radius:9px;padding:9px 4px;font-weight:700;margin-top:6px}
.result,.team summary{padding:6px 0;text-align:left;width:100%;font-weight:620;gap:7px}
.result,.team,.results details{border-top:1px solid var(--edge)}
.result span,.team summary span{flex:1;min-width:0}
.result b,.team b{font-size:16px}
.lineups summary{cursor:pointer;font-weight:650}
.results summary{padding-top:9px}
.results details[open] summary{padding-bottom:9px}
.lineups p{color:var(--muted);font-size:12px;line-height:1.6;margin:10px 0}
.lineups button:hover{box-shadow:0 0 0 1.5px var(--blue)}
.lineups :is(button,summary,select):focus-visible{outline:3px solid var(--blue);outline-offset:2px}
.lineups dialog{background:var(--vp-c-bg);border:1px solid var(--edge);border-radius:15px;color:var(--vp-c-text-1);width:min(790px,96vw);max-width:96vw;max-height:85dvh;padding:0;margin:auto;overscroll-behavior:contain}
dialog::backdrop{background:#10233999}
.title{position:sticky;top:0;background:var(--vp-c-bg);border-bottom:1px solid var(--edge);padding:10px 16px;flex-wrap:nowrap}
.title button{min-width:32px;font-size:24px;border-radius:50%;background:var(--soft)}
.body{padding:12px 16px}
.body select{width:100%;max-width:100%}
.body .party{grid-template-columns:repeat(6,minmax(0,1fr));margin:6px 0 10px}
.body .party .loan{background:#dea32426;border-color:#d8a438}
.body .party .opt{background:#9769d122;border-color:var(--purple)}
.team summary:after{content:'+'}
.team[open] summary:after{content:'−'}
@container pool (min-width:901px){
  .source.base .cards{grid-template-columns:repeat(9,minmax(0,1fr))}
  .caught .cards{grid-template-columns:repeat(11,minmax(0,1fr))}
  .cards .tile{font-size:11px;text-wrap:balance}
}
@container pool (max-width:900px){
  .map,.bonus{grid-template-columns:1fr}
  .map{gap:26px}
  .sources{margin-right:14px}
  .source{--reach:10px}.source.base,.source.plus{--reach:11px}
  .source:first-child:before{top:50%}.source:last-child:before{bottom:-14px}
  .summary:before{left:65%;top:-14px;width:calc(35% - 2px)}
  .summary:after{top:-13px;left:calc(65% - 6px);border:7px solid transparent;border-top:11px solid #47968d}
}
@container pool (max-width:580px){
  .panel{padding:10px}
  .switch{width:100%}.switch button{padding:7px 1px;flex:1;font-size:13px}
  .cards,.caught .cards{grid-template-columns:repeat(auto-fit,minmax(56px,1fr))}
  .cards .tile,.owner{font-size:11px}
  .match{grid-template-columns:72px 11px 1fr;gap:4px}
  .owner{flex-direction:column;justify-content:center;gap:2px;text-align:center;padding:4px 1px}
  .lineups img{width:36px;height:36px}
  .stats{font-size:11px}.stats b{font-size:16px}
  .bosses button{padding:1px 2px}
  .bonus .match{padding:6px 3px}
  .bonus .bosses button{font-size:11px}
}
@media(max-width:670px){.body .party{grid-template-columns:repeat(3,minmax(0,1fr))}.title,.body{padding:10px}}
.lineups{container:pool / inline-size}
</style>
