<script setup>
import {computed,ref,watch} from 'vue';
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {useBox} from '../utils/useBox';
import {useEliteEarnings} from '../utils/useEliteEarnings';
import {ladders,progressFor,prerequisite,stageRequest,summarize} from '../utils/eliteEarnings.mjs';
import {boxSimulation} from '../utils/boxTeam/simulationLink.mjs';
import PokedexSprite from './PokedexSprite.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import BoxDayCareNotice from './BoxDayCareNotice.vue';
import BoxTieNotice from './BoxTieNotice.vue';
import EliteBoxResult from './EliteBoxResult.vue';

const {t,tf,localePath,regionName,pokeName,typeName}=useLocale();
const {box,error,revision}=useBox();
const {results,active,count,total,threshold,split,region,input,forme,loading,unavailable,failure,run,stop}=useEliteEarnings(box,revision);
const search=ref(''),filter=ref('all'),kind=ref(''),selected=ref(null);
const regions=ladders.filter(r=>r.kind==='league').map(r=>r.id);
const roman=['—','I','II','III','IV','V'];
const group=k=>({boss:t('精英首领','Bosses'),mega:t('超级团战','Mega Raids'),league:t('地区联盟','Leagues')})[k];
const boxUrl=computed(()=>withBase(localePath('/tools/box')));
const known=computed(()=>!!box.value?.eliteProgress);
const getId=id=>id===386?forme.value:id;
const label=row=>row.kind==='league'?regionName(row.region)+t('联盟',' League'):pokeName(getId(row.id));
const setup=computed(()=>{
  const owned=new Set(box.value?.mons.map(m=>m.id));
  return ladders.map(row=>({...row,...progressFor(box.value,row),name:label(row),gate:prerequisite(row,box.value,owned)}));
});
const order=computed(()=>setup.value.toSorted((a,b)=>Number(!!a.gate)-Number(!!b.gate)||Number(a.best===5)-Number(b.best===5)));
const rows=computed(()=>order.value.map(row=>summarize(row,results.value,threshold.value)));
const gateText=k=>({missing:t('Box 未持有本体','Base Pokémon not in Box'),forms:t('需集齐四形态','Missing forms'),capture:t('需先团战捕获','Raid catch needed'),
  under:t('需解锁地下通道','Unlock Underground first'),region:t('需通关该地区','Clear this region first'),kalos:t('需通关卡洛斯','Clear Kalos first')})[k];
const names={
  'griseous-orb':['白金宝珠','Griseous Orb'],'prison-bottle':['惩戒之壶','Prison Bottle'],
  'burn-drive':['火焰卡带','Burn Drive'],'douse-drive':['水流卡带','Douse Drive'],
  'shock-drive':['闪电卡带','Shock Drive'],'chill-drive':['冰冻卡带','Chill Drive']
};
function prize(s){
  if(s.kind==='item')return t(...names[s.item]);
  if(s.kind==='frame')return t('头像框','Avatar frame');
  if(s.kind==='choice')return (s.type?typeName(s.type):t('自选','Choose a'))+t('传说宝石',' Legendary Gem')+(s.frame?t(' + 头像框',' + frame'):'');
  const [type,level]=s.gem.split(':');
  return typeName(type)+(level==='4'?t('至尊宝石',' Supreme Gem'):t('传说宝石',' Legendary Gem'));
}
const stateName=s=>({claimed:t('已领','Claimed'),pending:t('待选宝石','Pick gem'),unknown:t('未知','Unknown'),unclaimed:t('未领','Unclaimed')})[s];
const percent=s=>s.plan?.unavailable?t('无队','No team'):s.plan?Math.round(s.plan.selected.wins/s.plan.selected.n*100)+'%':'—';
const canAdvance=r=>r.advance;
function prizes(row){
  const counts=new Map();
  for(const s of row.ready)counts.set(prize(s),(counts.get(prize(s))??0)+1);
  return [...counts].map(([label,n])=>n===1?label:label+' × '+n).join(' / ');
}
const tabs=computed(()=>[
  ['all',t('全部','All'),()=>true],['can',t('可推进','Can advance'),canAdvance],
  ['win',t('有达标阶位','Any passing tier'),r=>r.highest>0],
  ['ready',t('可争取新奖励','New rewards'),r=>!r.gate&&r.ready.length>0],
  ['pending',t('待选宝石','Pick gems'),r=>r.pending.length>0],
  ['missing',t('尚有未领','Unclaimed'),r=>r.stages.some(s=>s.state==='unclaimed')],
  ['claimed',t('已全部领取','All claimed'),r=>r.stages.every(s=>s.state==='claimed')]
].filter(([key])=>known.value||['all','can','win'].includes(key)));
const visible=computed(()=>{
  const term=search.value.trim().toLowerCase();
  const test=tabs.value.find(([key])=>key===filter.value)?.[2]??(()=>true);
  return rows.value.filter(r=>(!kind.value||kind.value===r.kind)&&test(r)&&
    [r.name,r.id,regionName(r.region),...r.stages.map(prize)].join(' ').toLowerCase().includes(term));
});
const declared=computed(()=>rows.value.flatMap(r=>r.rewards));
const claimed=computed(()=>declared.value.filter(r=>r.state==='claimed').length);
const pending=computed(()=>declared.value.filter(r=>r.state==='pending').length);
const ready=computed(()=>rows.value.reduce((n,r)=>n+(r.gate?0:r.ready.length),0));
const current=computed(()=>selected.value&&rows.value.find(r=>r.id===selected.value.id));
const stage=computed(()=>current.value?.stages[selected.value.tier-1]);
const sim=computed(()=>stage.value?.plan?.selected&&input.value?boxSimulation(stageRequest(input.value,selected.value.id,selected.value.tier),stage.value.plan):null);
const fullUrl=computed(()=>{
  const {id,kind}=current.value;
  const query=kind==='league'?'mode=league&region='+id:'mode='+(kind==='mega'?'mega-raid':'boss')+'&boss='+id;
  return withBase(localePath('/guide/legendary-challenges'))+'?'+query+'&diff='+stage.value.tier;
});
function open(row,tier){
  selected.value=selected.value?.id===row.id&&selected.value.tier===tier?null:{id:row.id,tier};
}
watch(revision,()=>{selected.value=null;filter.value='all';});
</script>

<template>
  <div class="earnings">
    <div v-if="!box" class="empty">
      <img src="../elite-earnings.svg" alt="">
      <strong>{{ t('我的队伍能打到哪一阶？','How far can my teams go?') }}</strong>
      <p>{{ error||t('导入 Box，查看精英首领、超级团战和地区联盟的五阶胜率、配队和奖励记录。','Import My Box to check teams, win rates and rewards for all five tiers of every Elite boss, Mega Raid and regional League.') }}</p>
      <a class="primary" :href="boxUrl">{{ t('导入我的 Box','Import My Box') }} →</a>
    </div>
    <template v-else>
      <section class="overview">
        <div class="line">
          <strong>{{ tf('已导入 {n} 只','{n} Pokémon imported',{n:box.mons.length}) }}</strong>
          <a :href="boxUrl">{{ t('管理 Box','Manage Box') }} →</a>
        </div>
        <div v-if="known" class="totals">
          <button @click="filter='can'"><b>{{ count?rows.filter(canAdvance).length:'—' }}<small> / {{ rows.length }}</small></b>{{ t('可推进目标','Can advance') }}</button>
          <button @click="filter='ready'"><b>{{ count?ready:'—' }}</b>{{ t('可争取奖励','New rewards') }}</button>
          <button @click="filter='pending'" :class="{attention:pending}"><b>{{ pending }}</b>{{ t('待选宝石','Gems to pick') }}</button>
          <div><b>{{ claimed }}<small> / {{ total }}</small></b>{{ t('已领奖励','Claimed') }}</div>
        </div>
        <p v-else class="notice">{{ t('旧 Box 可以测胜率。进度和奖励未知，按从 I 阶开始估算。要同步记录，请更新书签，在游戏里重新导出再导入。','This Box can simulate battles. Clears and rewards are unknown, so projections start at Tier I. Update the bookmark, export from the game and import again to sync records.') }}</p>
        <label v-if="split">{{ t('连接目标地区','Linked region') }}
          <select v-model="region"><option value="" disabled>{{ t('请选择','Choose') }}</option><option v-for="r in regions" :key="r" :value="r">{{ regionName(r) }}</option></select>
        </label>
        <div class="controls">
          <button v-if="active" class="primary" @click="stop()">{{ t('暂停','Pause') }}</button>
          <button v-else-if="count<total" class="primary" :disabled="!input||loading" @click="run(order)">{{ loading?t('读取中…','Loading…'):count?t('继续检测全部','Resume all'):t('检测全部精英','Check all Elites') }}</button>
          <strong v-else>{{ t('已完成','Complete') }}</strong>
          <label>{{ t('达标胜率','Win rate') }}
            <select v-model.number="threshold">
              <option :value="1">{{ t('有过胜场','Any win') }}</option>
              <option v-for="rate in [50,80,90,100]" :key="rate" :value="rate">≥ {{ rate }}%</option>
            </select>
          </label>
          <span class="amount">{{ count }} / {{ total }} {{ t('关','stages') }}</span>
        </div>
        <progress :value="count" :max="total" :aria-label="t('检测进度','Progress')" />
        <p v-if="failure" role="alert">{{ label(ladders.find(r=>r.id===failure.id)) }} {{ roman[failure.tier] }} · {{ t('计算中断，已保留完成的关卡，请重试。','Stopped. Completed stages are kept. Please retry.') }}</p>
        <p v-if="unavailable" role="alert">{{ t('浏览器无法保存结果，刷新后需重算。','Storage is unavailable. Reloading will lose these results.') }}</p>
        <p>{{ t('每阶快速配队后复测 100 场。从已通关的下一阶起，连续达标才计入可推进。实际开放以游戏为准。','Quick teams are verified over 100 battles per tier. Only consecutive passes from your next tier count. Check availability in game.') }}</p>
        <p v-if="active">{{ t('可切换站内页面。刷新会中止计算，已保存的关卡可继续。','You can browse this site. Reloading stops the run, but saved stages can be resumed.') }}</p>
      </section>
      <div class="filters">
        <input v-model="search" type="search" :placeholder="t('搜首领、地区或奖励','Boss, region or reward')" :aria-label="t('搜索','Search')">
        <select v-model="kind" :aria-label="t('类别','Category')"><option value="">{{ t('所有类别','All categories') }}</option><option v-for="k in ['boss','mega','league']" :key="k" :value="k">{{ group(k) }}</option></select>
        <select v-model="filter" :aria-label="t('进度筛选','Progress filter')"><option v-for="[k,name] in tabs" :key="k" :value="k">{{ name }}</option></select>
      </div>
      <div class="line helper"><span>{{ tf('共 {n} 个目标',visible.length===1?'1 target':'{n} targets',{n:visible.length}) }}</span><span>{{ t('点阶位查看奖励和编队','Select a tier for rewards and teams') }}</span></div>
      <p v-if="!visible.length">{{ t('没有匹配的目标。','No matching targets.') }} <button class="text" @click="filter='all';kind='';search=''">{{ t('清空筛选','Clear filters') }}</button></p>
      <article v-for="row in visible" :key="row.id" :data-elite="row.id">
        <div class="summary">
          <div class="identity">
            <img v-if="row.kind==='league'" src="../elite-earnings.svg" alt="">
            <PokedexSprite v-else :mon-id="getId(row.id)" alt="" />
            <div><strong>{{ row.name }}</strong><small>{{ row.kind==='league'?group('league'):regionName(row.region)+' · '+group(row.kind) }}</small></div>
          </div>
          <div class="stage-line">
            <button v-for="s in row.stages" :key="s.tier" :data-tier="s.tier" :class="{pass:s.pass,chosen:selected?.id===row.id&&selected.tier===s.tier}"
              :title="prize(s)+' · '+stateName(s.state)" :aria-expanded="selected?.id===row.id&&selected.tier===s.tier" @click="open(row,s.tier)">
              <b>{{ roman[s.tier] }}</b><strong>{{ percent(s) }}</strong><small :class="s.state">{{ stateName(s.state) }}</small>
            </button>
          </div>
          <div class="path">
            <span>{{ row.best===null?t('进度未知','Clears unknown'):row.best?t('已过 ','Cleared ')+roman[row.best]:t('未通关','No clears') }}</span>
            <b v-if="canAdvance(row)" class="reached">{{ t('可到','Reach') }} {{ roman[row.through] }}{{ !row.next||row.next.plan?'':'+' }}</b>
            <b v-else-if="row.highest" class="reached">{{ t('模拟最高','Best tested') }} {{ roman[row.highest] }}</b>
            <b v-else-if="row.done===5">{{ t('未达标','Below target') }}</b>
            <button v-if="row.done<5&&!active" class="text" :disabled="!input||loading" @click="run([row])">{{ t('测此目标','Check tiers') }}</button>
          </div>
        </div>
        <div v-if="row.gate||row.pending.length||row.ready.length" class="rewards">
          <span v-if="row.gate">{{ gateText(row.gate) }}</span>
          <button v-for="s in row.pending" :key="s.tier" class="text pending" @click="open(row,s.tier)">{{ roman[s.tier] }} · {{ stateName(s.state) }}</button>
          <span v-if="row.ready.length&&!row.gate" class="reached">{{ t('可争取','Available on clear') }} · {{ prizes(row) }}</span>
        </div>
        <div v-if="current===row" class="detail">
          <div class="line"><strong>{{ roman[stage.tier] }} · {{ prize(stage) }}</strong><b :class="stage.state">{{ stateName(stage.state) }}</b></div>
          <p v-if="stage.state==='pending'">{{ t('已通过这一阶，请在游戏的联盟奖励中选择宝石。','Already cleared. Pick your gem in the League rewards screen in game.') }}</p>
          <p v-if="stage.tier<=row.best&&stage.state==='unknown'">{{ t('已通关，缺少领取记录。','Cleared, but the reward record is missing.') }}</p>
          <p v-if="stage.state==='claimed'&&stage.tier>row.best">{{ t('这一阶有历史领奖记录，本轮进度尚未到达。','The reward is recorded from a previous run. This tier has not been reached in the current run.') }}</p>
          <p v-if="stage.pass&&stage.tier>row.through">{{ t('本阶单独达标，需先通过前面的阶位。','This tier passes in isolation. Clear the earlier tiers first.') }}</p>
          <p v-if="stage.plan?.unavailable">{{ t('该地区没有可用队员。','No eligible team in this region.') }}</p>
          <template v-if="sim">
            <BoxDayCareNotice :box="box" :order="stage.plan.order" />
            <EliteBoxResult :report="{revision,plans:[stage.plan]}" :revision="revision" :simulation="sim" />
            <BoxTieNotice v-if="stage.plan.tie" :impact="stage.plan.tie" :box="box" />
          </template>
          <div class="line"><a :href="fullUrl">{{ t('前往精英挑战','Open Elite Challenges') }} →</a><TeamSimulationLink v-if="sim" :request="sim" /></div>
        </div>
      </article>
    </template>
  </div>
</template>

<style scoped>
.earnings { --tone:#08755f; --mint:color-mix(in srgb,var(--tone) 9%,var(--vp-c-bg)); --edge:var(--vp-c-divider); --sub:var(--vp-c-text-2); font-size:14px; line-height:1.55; margin:18px 0; overflow-wrap:anywhere; }
.dark .earnings { --tone:#73dfba }
.earnings a {color:var(--tone)}
.earnings a {text-decoration:none;font-weight:650}
.earnings p {margin:8px 0 0; font-size:13px; line-height:1.6;color:var(--sub)}
.earnings button,.earnings select {cursor:pointer}
.earnings :is(button,input,select):focus-visible {outline:2px solid var(--tone);outline-offset:2px}
.earnings button:disabled {opacity:.55;cursor:default}
.empty,.overview,article {border:1px solid var(--edge);border-radius:14px;padding:16px;background:var(--vp-c-bg)}
.empty,.overview {background:linear-gradient(120deg,var(--mint),var(--vp-c-bg) 85%)}
.empty {text-align:center;padding:36px 20px}
.empty img {width:52px;margin:0 auto 15px}
.empty strong {font-size:21px}
.empty p {font-size:15px;max-width:440px;margin:10px auto 20px}
.line,.controls,.filters,.rewards {display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap}
.line {justify-content:space-between}
.overview .line strong {font-size:16px}
.totals {display:grid;grid-template-columns:repeat(4,1fr);margin:18px 0;gap:8px}
.totals>* {text-align:left;color:var(--sub);font-size:13px;line-height:1.3}
.totals b {display:block;font-size:23px;color:var(--vp-c-text-1);font-variant-numeric:tabular-nums;margin-bottom:3px}
.totals small {font-size:13px;color:var(--sub);font-weight:500}
.totals button:hover b,.text,.reached,.claimed {color:var(--tone);font-weight:650}
.controls,.filters {margin-top:16px}
.controls label,.filters {font-size:13px}
.amount {font-variant-numeric:tabular-nums;margin-left:auto}
.earnings .primary {display:inline-block;padding:9px 16px;line-height:1.4;border-radius:9px;background:#125c86;color:#fff;font-weight:700}
.earnings .primary:hover {background:#0d496c}
.earnings progress {display:block;accent-color:var(--tone);width:100%;height:8px;margin-top:12px}
.earnings :is(input,select) {border:1px solid var(--edge);background:var(--vp-c-bg);border-radius:8px;min-height:38px;min-width:0;padding:6px 9px;color:inherit;font:inherit}
.earnings select {appearance:auto}
.filters input {flex:1 1 190px}
.filters select {flex:1 1 auto}
.helper {font-size:12px;color:var(--sub);margin:12px 0 8px}
article {margin:0 0 10px;padding:12px}
.summary {display:grid;grid-template-columns:minmax(135px,1fr) minmax(270px,1.8fr) minmax(88px,.56fr);gap:10px;align-items:center}
.identity {display:flex;align-items:center;gap:6px;min-width:0}
.identity img {width:48px;height:48px;object-fit:contain;image-rendering:pixelated;flex-shrink:0}
.identity small {color:var(--sub);display:block;font-size:11px}
.stage-line {display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}
.stage-line button {display:grid;gap:2px;justify-items:center;line-height:1.25;background:var(--vp-c-bg-soft);border-radius:9px;padding:6px 1px;color:var(--sub);border:1px solid transparent}
.stage-line b {font-size:11px}
.stage-line strong {color:var(--vp-c-text-1);font-size:14px;font-variant-numeric:tabular-nums}
.stage-line .pass {background:var(--mint)}
.pass strong {color:var(--tone)}
.stage-line small {font-size:10px}
.stage-line :is(.chosen,button:hover) {border-color:var(--tone)}
.path {display:flex;flex-direction:column;text-align:right;font-size:13px}
.path span {font-size:12px;color:var(--sub)}
.rewards {font-size:12px;padding:7px 3px 0;color:var(--sub)}
.detail {margin-top:12px;padding:12px 2px 0;border-top:1px solid var(--edge)}
.detail .line:last-child {margin-top:12px}
.pending,.attention b,.earnings .notice,.earnings [role=alert] {color:var(--vp-c-warning-1)}
@media (max-width:760px),(min-width:960px) and (max-width:1100px){
  .summary {grid-template-columns:1fr auto;gap:8px}
  .stage-line {grid-column:1/-1;grid-row:2}
  .path {grid-row:1;grid-column:2}
  .identity strong {font-size:14px}
  .identity img {width:40px;height:40px}
}
@media(max-width:570px){
  .overview,article {padding:10px}
  .totals {grid-template-columns:repeat(2,1fr);gap:12px;margin:14px 0}
  .totals b {font-size:20px}
  .filters {gap:6px;display:grid;grid-template-columns:1fr 1fr}
  .filters input {grid-column:1/-1}
  .controls {gap:8px;justify-content:space-between}
  .controls .amount {margin:0}
  .stage-line small {font-size:9px}
  .detail {padding-inline:0}
}
</style>
