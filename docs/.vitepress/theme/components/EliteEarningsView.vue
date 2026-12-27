<script setup>
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import {computed,nextTick,ref,watch} from 'vue';
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {useBox} from '../utils/useBox';
import {useEliteEarnings} from '../utils/useEliteEarnings';
import {qualities,meetsQuality} from '../utils/eliteEarningsRun.mjs';
import {budgets} from '../utils/boxTeam/statistics.mjs';
import {captures,groupCaptures,captureProgress,captureSummary,ladders,ladderProgress,reward,stageRequest,summarize} from '../utils/eliteEarnings.mjs';
import {boxSimulation} from '../utils/boxTeam/simulationLink.mjs';
import PokedexSprite from './PokedexSprite.vue';
import TeamSimulationLink from './TeamSimulationLink.vue';
import BoxDayCareNotice from './BoxDayCareNotice.vue';
import BoxTieNotice from './BoxTieNotice.vue';
import EliteBoxResult from './EliteBoxResult.vue';

const {t,tf,localePath,regionName,pokeName,typeName}=useLocale();
const {box,error,revision}=useBox();
const {results,active,count,quality,calendar,total,recheck,workers,maxWorkers,threshold,split,region,input,forme,loading,unavailable,failure,run,stop}=useEliteEarnings(box,revision);
const search=ref(''),filter=ref('all'),kind=ref(''),selected=ref(null);
const chroma=computed(()=>selected.value?.tier===0);
const qualityName=q=>({quick:t('快速','Quick'),standard:t('标准','Standard'),deep:t('深度','Deep')})[q];
const regions=ladders.filter(r=>r.kind==='league').map(r=>r.id);
const roman=['—','I','II','III','IV','V'];
const group=k=>({boss:t('精英首领','Bosses'),roam:t('游走首领','Roamers'),drive:t('卡带','Drives'),mega:t('超级团战','Mega Raids'),league:t('地区联盟','Leagues')})[k];
const boxUrl=computed(()=>withBase(localePath('/tools/box')));
const known=computed(()=>!!box.value?.eliteProgress);
const getId=id=>id===386?forme.value:id;
const label=row=>row.zone?pokeName(row.id):row.kind==='league'?regionName(row.region)+t('联盟',' League'):pokeName(getId(row.id));
const setup=computed(()=>{
  const owned=new Set(box.value?.mons.map(m=>m.id));
  return ladders.map(row=>({...ladderProgress(row,box.value,owned,calendar.value),name:label(row)}));
});
const order=computed(()=>setup.value.toSorted((a,b)=>Number(!!a.gate)-Number(!!b.gate)||Number(a.best===5)-Number(b.best===5)));

const captureRows=computed(()=>box.value?captures.map(row=>({
  ...captureProgress(row,box.value,forme.value),name:label(row)
})):[]);
const shiny=computed(()=>captureRows.value.map(row=>captureSummary(row,results.value,threshold.value,calendar.value)));
const rows=computed(()=>{
  const groups=groupCaptures(shiny.value);
  return order.value.map(row=>{
    const ladder=summarize(row,results.value,threshold.value);
    const captures=groups.get(row.id)??[];
    const pending=[...ladder.stages,...captures.map(c=>c.stages[0])].filter(s=>!meetsQuality(s.plan,quality.value));
    return {...ladder,captures,remaining:pending.length};
  });
});
const size=total+captures.length;
const done=computed(()=>size-rows.value.reduce((n,r)=>n+r.remaining,0));
const dexCount=computed(()=>shiny.value.filter(r=>r.registered).length);
const gateText=k=>({dex:t('需登记该形态','Register this form'),missing:t('Box 未持有本体','Base Pokémon not in Box'),forms:t('需集齐四形态','Missing forms'),capture:t('需先团战捕获','Raid catch needed'),
  under:t('需解锁地下通道','Unlock Underground first'),region:t('需通关该地区','Clear this region first'),kalos:t('需通关卡洛斯','Clear Kalos first')})[k];
const names={
  'griseous-orb':['白金宝珠','Griseous Orb'],'prison-bottle':['惩戒之壶','Prison Bottle'],
  'burn-drive':['火焰卡带','Burn Drive'],'douse-drive':['水流卡带','Douse Drive'],
  'shock-drive':['闪电卡带','Shock Drive'],'chill-drive':['冰冻卡带','Chill Drive']
};
function rule(row,key){
  switch(key){
    case 'region':return tf('地图需通关{region}','Map requires clearing {region}',{region:regionName(row.region)});
    case 'base':return t('持有','Own ')+pokeName(row.base);
    case 'held':return t('持有该形态','Own this form');
    case 'dex':return t('该形态已登记','Form in Pokédex');
    case 'capture':return t('团战普通捕获','Normal raid capture');
    case 'under':return t('地下通道','Underground unlocked');
    case 'kalos':return t('通关卡洛斯','Clear Kalos');
    case 'week':return t('本周形态','This week’s form');
    case 'ticket':return t('诞生之岛船票','Aurora Ticket');
    case 'forms':return t('四形态登记','All four forms registered');
    case 'genesect':return t('本体副本异色捕获','Shiny Genesect caught in its base dungeon');
    case 'v':return t('地图入口需通关 V','Clear V for the map entry');
  }
}
const windowName=k=>({day:t('仅白天','Day only'),night:t('仅夜间','Night only'),full:t('满月之夜','Full moon at night'),new:t('新月之夜','New moon at night'),
  raid:t('巴黎时间周二，核对当期首领','Tuesdays in Paris · check the featured boss')})[k];
const formName=row=>row.id===forme.value?t('本周','This week'):t('等待轮换','Off rotation');
function prize(s){
  if(s.kind==='item')return t(...names[s.item]);
  if(s.kind==='frame')return t('头像框','Avatar frame');
  if(s.kind==='choice')return (s.type?typeName(s.type):t('自选','Choose a'))+t('传说宝石',' Legendary Gem')+(s.frame?t(' + 头像框',' + frame'):'');
  const [type,level]=s.gem.split(':');
  return typeName(type)+(level==='4'?t('至尊宝石',' Supreme Gem'):t('传说宝石',' Legendary Gem'));
}
const stateName=s=>({claimed:t('已领','Claimed'),pending:t('待选宝石','Pick gem'),unknown:t('未知','Unknown'),unclaimed:t('未领','Unclaimed')})[s];
const entryName=s=>({open:t('当前可挑战','Can challenge now'),later:t('需先过前阶','Earlier clears required'),
  unknown:t('入口待核实','Check access'),blocked:t('暂未开放','Unavailable'),
  replay:t('可复战 · 仅自有队伍，不重复领奖','Replay · owned team only, no repeat reward'),
  cleared:t('已通过','Cleared')})[s];
const checkAccess=row=>row.open===undefined&&!row.gate&&(row.best!==5||row.kind==='boss');
function accessText(row){
  if(row.gate)return gateText(row.gate);
  if(row.open===false)return windowName(row.window);
  if(checkAccess(row))return row.kind==='mega'?windowName('raid'):row.id===386?
    t('核对船票和四形态','Check ticket and forms'):t('请在游戏中核对入口','Check access in game');
}
const percent=s=>s.plan?.unavailable?t('无队','No team'):s.plan?Number((s.plan.selected.wins/s.plan.selected.n*100).toFixed(2))+'%':'—';
const canAdvance=r=>r.advance;
function prizes(row){
  const counts=new Map();
  for(const s of row.ready)counts.set(prize(s),(counts.get(prize(s))??0)+1);
  return [...counts].map(([label,n])=>n===1?label:label+' × '+n).join(' / ');
}
const bottleneck=r=>!!r.next?.plan&&r.open===true;
const tabs=computed(()=>[
  ['all',t('全部','All'),()=>true],['review',t('推进待复核','Check next tier'),bottleneck],
  ['can',t('可推进','Can advance'),canAdvance],['win',t('有达标阶位','Any passing tier'),r=>r.highest>0],
  ['access',t('入口待核实','Check access'),checkAccess],
  ...(known.value?[
    ['ready',t('可争取新奖励','New rewards'),r=>!r.gate&&r.ready.length>0],
    ['pending',t('待选宝石','Pick gems'),r=>r.pending.length>0],
    ['missing',t('尚有未领','Unclaimed'),r=>r.stages.some(s=>s.state==='unclaimed')],
    ['claimed',t('已全部领取','All claimed'),r=>r.stages.every(s=>s.state==='claimed')],
    ['v',t('已过 V','Cleared V'),r=>r.best===5]
  ]:[]),
  ['shiny',t('异色击败率达标','Passing shiny battles'),null,c=>c.stages[0].pass],
  ['unregistered',t('异色未登记','Shiny not registered'),null,c=>!c.registered],
  ['dex',t('异色已登记','Shiny registered'),null,c=>c.registered],
  ['candidate',t('异色可重点核对','Check shiny in game'),null,c=>c.candidate],
  ['gate',t('异色未满足或未开放','Shiny unavailable'),null,c=>c.missing],
  ['project',t('模拟可推至 V','Projected through V'),null,c=>c.reachesV]
]);
const rewardForDrive=row=>reward({id:649},row.drive);
const visible=computed(()=>{
  const term=search.value.trim().toLowerCase();
  const matches=fields=>fields.join(' ').toLowerCase().includes(term);
  const [,,test,check]=tabs.value.find(([key])=>key===filter.value)??[];
  const byForm=['roam','drive'].includes(kind.value);
  return rows.value.flatMap(row=>{
    const keep=selected.value?.row===row.id;
    if(!byForm&&kind.value&&kind.value!==row.kind)return [];
    if(!keep&&test&&!test(row))return [];
    const whole=matches([row.name,row.id,regionName(row.region),...row.stages.map(prize)]);
    const options=row.captures.filter(c=>(!byForm||kind.value===c.kind)&&(!check||check(c))&&
      (whole||matches([c.name,c.id,c.drive?prize(rewardForDrive(c)):''])));
    if(!keep&&!options.length&&(!whole||byForm||check))return [];
    const wanted=keep&&chroma.value?selected.value.id:getId(row.id);
    const encounter=keep&&chroma.value?row.captures.find(c=>c.id===wanted):
      options.find(c=>c.id===wanted)??options[0]??row.captures[0];
    return [{...row,encounter}];
  });
});
const declared=computed(()=>rows.value.flatMap(r=>r.rewards));
const claimed=computed(()=>declared.value.filter(r=>r.state==='claimed').length);
const pending=computed(()=>declared.value.filter(r=>r.state==='pending').length);
const ready=computed(()=>rows.value.reduce((n,r)=>n+(r.gate?0:r.ready.length),0));
const current=computed(()=>selected.value&&visible.value.find(r=>r.id===selected.value.row));
const stage=computed(()=>chroma.value?current.value?.encounter.stages[0]:current.value?.stages[selected.value.tier-1]);
const sim=computed(()=>stage.value?.plan?.selected&&input.value?boxSimulation(stageRequest(input.value,selected.value.id,selected.value.tier,stage.value.plan.quality),stage.value.plan):null);
const fullUrl=computed(()=>{
  const {id,kind}=chroma.value?current.value.encounter:current.value;
  const query=kind==='league'?'mode=league&region='+id:'mode='+(kind==='mega'?'mega-raid':'boss')+'&boss='+(chroma.value?id:getId(id));
  return withBase(localePath('/guide/legendary-challenges'))+'?'+query+'&diff='+(chroma.value?'chroma':stage.value.tier);
});
function open(row,tier){
  const id=tier===0?row.encounter.id:row.id;
  selected.value=selected.value?.id===id&&selected.value.tier===tier?null:{row:row.id,id,tier};
}
function focusLadder(row){
  open(row,row.next?.tier??5);
  nextTick(()=>document.querySelector('.earnings .chosen')?.focus());
}
const taskName=({id,tier})=>tier===0?pokeName(id)+' · '+t('异色捕捉','Shiny capture'):
  label(ladders.find(r=>r.id===id))+' '+roman[tier];
const running=computed(()=>active.value&&(active.value.size===1?taskName(active.value.first):
  t('检测中','Scanning')));
watch([filter,kind,search],()=>{selected.value=null;},{flush:'sync'});
watch(revision,()=>{selected.value=null;filter.value='all';});
</script>

<template>
  <div class="earnings">
    <div v-if="!box" class="empty">
      <img src="../elite-earnings.svg" alt="">
      <strong>{{ t('我的队伍能打到哪一阶？','How far can my teams go?') }}</strong>
      <p>{{ error||t('导入 Box，查看精英五阶奖励、异色捕捉机会和推荐队伍。可单独复核关键一战。','Import My Box to check tier rewards, shiny capture opportunities and teams. Review any battle in more detail.') }}</p>
      <a class="primary" :href="boxUrl">{{ t('导入我的 Box','Import My Box') }} →</a>
    </div>
    <template v-else>
      <section class="overview">
        <div class="line">
          <strong>{{ tf('已导入 {n} 只','{n} Pokémon imported',{n:box.mons.length}) }}</strong>
          <a :href="boxUrl">{{ t('管理 Box','Manage Box') }} →</a>
        </div>
        <BoxBookmarkVersion :box="box" />
        <div v-if="known" class="totals">
          <button @click="filter='can'"><b>{{ count?rows.filter(canAdvance).length:'—' }}<small> / {{ rows.length }}</small></b>{{ t('可推进目标','Can advance') }}</button>
          <button @click="filter='ready'"><b>{{ count?ready:'—' }}</b>{{ t('可争取奖励','New rewards') }}</button>
          <button @click="filter='pending'" :class="{attention:pending}"><b>{{ pending }}</b>{{ t('待选宝石','Gems to pick') }}</button>
          <div><b>{{ claimed }}<small> / {{ total }}</small></b>{{ t('已领奖励','Claimed') }}</div>
          <button @click="filter='dex'"><b>{{ dexCount }}<small> / {{ captures.length }}</small></b>{{ t('异色已登记','Shinies registered') }}</button>
        </div>
        <p v-else class="notice">{{ t('旧 Box 可以测胜率。进度和奖励未知，按从 I 阶开始估算。要同步记录，请更新书签，在游戏里重新导出再导入。','This Box can simulate battles. Clears and rewards are unknown, so projections start at Tier I. Update the bookmark, export from the game and import again to sync records.') }}</p>
        <label v-if="split">{{ t('连接目标地区','Linked region') }}
          <select v-model="region"><option value="" disabled>{{ t('请选择','Choose') }}</option><option v-for="r in regions" :key="r" :value="r">{{ regionName(r) }}</option></select>
        </label>
        <div class="precision" role="group" :aria-label="t('每关复测场数','Trials per stage')">
          <button v-for="q in qualities" :key="q" :data-scan="q" :aria-pressed="quality===q" :disabled="!!active" @click="quality=q">
            {{ qualityName(q) }} <span><b>{{ budgets[q].verify.toLocaleString('en-US') }}</b> {{ t('场','trials') }}</span>
          </button>
        </div>
        <div class="controls">
          <button v-if="active" class="primary" @click="stop()">{{ active.size===1?t('取消计算','Cancel'):t('暂停','Pause') }}</button>
          <button v-else-if="done<size" class="primary" :disabled="!input||loading" @click="run(rows)">{{ loading?t('读取中…','Loading…'):done?t('补测剩余关卡','Scan remaining'):t('检测全部目标','Scan all targets') }}</button>
          <strong v-else>{{ t('已完成','Complete') }}</strong>
          <label>{{ t('达标胜率','Win rate') }}
            <select v-model.number="threshold">
              <option :value="1">{{ t('有过胜场','Any win') }}</option>
              <option v-for="rate in [50,80,90,100]" :key="rate" :value="rate">≥ {{ rate }}%</option>
            </select>
          </label>
          <span class="amount">{{ done }} / {{ size }} {{ t('关','stages') }}</span>
        </div>
        <details class="workers">
          <summary>{{ t('计算线程','Workers') }} · {{ workers==='auto'?t('自动','Auto')+' ('+Math.min(2,maxWorkers)+')':workers }}</summary>
          <label>{{ t('计算线程上限','Worker limit') }}
            <select v-model="workers" :disabled="!!active">
              <option value="auto">{{ t('自动','Auto') }} ({{ Math.min(2,maxWorkers) }})</option>
              <option v-for="n in maxWorkers" :key="n" :value="n">{{ n }}</option>
            </select>
          </label>
          <p>{{ t('多关共用上限，单关也可用多线程。切到后台时保留手选上限，自动档会降速。浏览器仍可能限速。线程数不改变精度。','Stages share the limit. A single battle can use multiple workers. In the background, manual limits stay in effect and Auto slows down. Your browser may still throttle work. Accuracy is unchanged.') }}</p>
        </details>
        <progress :value="done" :max="size" :aria-label="t('检测进度','Progress')" />
        <p v-if="failure" role="alert">{{ taskName(failure) }} · {{ t('计算中断，已保留完成的关卡，请重试。','Stopped. Completed stages are kept. Please retry.') }}</p>
        <p v-if="unavailable" role="alert">{{ t('浏览器无法保存结果，刷新后需重算。','Storage is unavailable. Reloading will lose these results.') }}</p>
        <p v-if="quality==='deep'&&done<size" class="notice">{{ t('深度检测全部目标耗时较长，可先在下方单测一个目标。','A deep scan of all targets takes time. You can scan one target below first.') }}</p>
        <p>{{ t('每关按所选场数复测。已完成同档或更高档的关卡会跳过。','Trials are per stage. Results at this level or higher are reused.') }}</p>
        <p>{{ t('仅统计入口已知且从下一阶连续达标的目标。异色格显示击败率，登记状态来自图鉴。','Advancement requires confirmed access and consecutive passes from your next tier. Shiny tiles show battle win rates and Pokédex status.') }} <button class="text" @click="filter='review'">{{ t('查看推进卡点','Find tiers to review') }} →</button></p>
        <p v-if="shiny.some(r=>r.candidate)"><button class="text" @click="filter='candidate'">{{ t('优先核对异色','Check shiny encounters') }} · {{ shiny.filter(r=>r.candidate).length }} →</button> {{ t('未登记、模拟达标且已过或预计可达 V。卡带另核本体捕获。','Unregistered shinies meeting the target with V cleared or projected. Check base catches for drives.') }}</p>
        <strong v-if="active" role="status">{{ running }} · {{ qualityName(active.quality) }}…</strong>
        <p v-if="active">{{ t('可切换站内页面。刷新会中止计算，已保存的关卡可继续。','You can browse this site. Reloading stops the run, but saved stages can be resumed.') }}</p>
      </section>
      <div class="filters">
        <input v-model="search" type="search" :placeholder="t('搜首领、形态、地区或奖励','Boss, form, region or reward')" :aria-label="t('搜索','Search')">
        <select v-model="kind" :aria-label="t('类别','Category')"><option value="">{{ t('所有类别','All categories') }}</option><option v-for="k in ['boss','roam','mega','drive','league']" :key="k" :value="k">{{ group(k) }}</option></select>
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
          <div class="stage-line" :class="{league:!row.encounter}">
            <button v-for="s in row.stages" :key="s.tier" :data-tier="s.tier" :class="{pass:s.pass,chosen:selected?.id===row.id&&selected.tier===s.tier}"
              :title="entryName(s.entry)+' · '+prize(s)+' · '+stateName(s.state)" :aria-expanded="selected?.id===row.id&&selected.tier===s.tier" @click="open(row,s.tier)">
              <b>{{ roman[s.tier] }}</b><strong>{{ percent(s) }}</strong><small v-if="s.plan">{{ qualityName(s.plan.quality) }}</small><small :class="s.state">{{ stateName(s.state) }}</small>
            </button>
            <button v-if="row.encounter" class="shiny" data-tier="0" :data-form="row.encounter.id"
              :class="{pass:row.encounter.stages[0].pass,chosen:current===row&&chroma}" :aria-expanded="current===row&&chroma"
              :title="row.encounter.name+' · '+t('异色捕捉','Shiny capture')" @click="open(row,0)">
              <b>{{ t('异色捕捉','Shiny') }}{{ row.captures.length>1?' ▾':'' }}</b>
              <strong>{{ percent(row.encounter.stages[0]) }}</strong>
              <small v-if="row.encounter.stages[0].plan">{{ qualityName(row.encounter.stages[0].plan.quality) }}</small>
              <small :class="{claimed:row.encounter.registered}">{{ row.encounter.registered?t('已登记','Registered'):t('未登记','Missing') }}</small>
            </button>
          </div>
          <div class="path">
            <span>{{ row.best===null?t('进度未知','Clears unknown'):row.best?t('已过 ','Cleared ')+roman[row.best]:t('未通关','No clears') }}</span>
            <b v-if="canAdvance(row)" class="reached">{{ t('可到','Reach') }} {{ roman[row.through] }}{{ !row.next||row.next.plan?'':'+' }}</b>
            <b v-else-if="row.highest" class="reached">{{ t('单关达标','Passing tier') }} {{ roman[row.highest] }}</b>
            <b v-else-if="row.done===5">{{ t('本次未达标','Below target') }}</b>
            <button v-if="bottleneck(row)" class="text review" @click="open(row,row.next.tier)">{{ t('复核','Review') }} {{ roman[row.next.tier] }} →</button>
            <button v-if="row.remaining&&!active" class="text" :disabled="!input||loading" @click="run([row])">{{ qualityName(quality) }} · {{ t('测此目标','Scan target') }}</button>
          </div>
        </div>
        <div v-if="accessText(row)||row.pending.length||row.ready.length" class="rewards">
          <span v-if="accessText(row)">{{ accessText(row) }}</span>
          <button v-for="s in row.pending" :key="s.tier" class="text pending" @click="open(row,s.tier)">{{ roman[s.tier] }} · {{ stateName(s.state) }}</button>
          <span v-if="row.ready.length&&!row.gate" class="reached">{{ t('可争取','Available on clear') }} · {{ prizes(row) }}</span>
        </div>
        <div v-if="current===row" class="detail">
          <template v-if="chroma">
            <div class="line"><strong>{{ row.encounter.name }} · {{ t('异色捕捉','Shiny capture') }}</strong><span>{{ row.encounter.registered?t('异色已登记','Shiny registered'):t('异色未登记','Shiny not registered') }} · {{ t('副本捕获未知','Dungeon catch unknown') }}</span></div>
            <div v-if="row.captures.length>1" class="forms" role="group" :aria-label="t('异色形态','Shiny form')">
              <button v-for="c in row.captures" :key="c.id" :data-form-option="c.id" :aria-pressed="row.encounter===c" @click="selected={row:row.id,id:c.id,tier:0}">
                {{ c.name }}<template v-if="c.zone===386"> · {{ formName(c) }}</template> · {{ percent(c.stages[0]) }}
              </button>
            </div>
            <p v-if="row.encounter.reachesV" class="reached">{{ t('战力模拟可推至 V','Projected through V in simulation') }}</p>
            <p>{{ t('胜后结算有效且有空位时投一球，每球捕捉率 1%。副本捕获后关闭。图鉴登记也可能来自其他途径。','A valid win with space gives one throw at 1%. A catch closes the encounter. Other sources can also register a shiny.') }}</p>
            <div class="checks">
              <span v-for="[key,ok] in row.encounter.checks" :key="key" :class="{reached:ok,pending:ok===false}">
                {{ ok?'✓':ok===false?'×':'?' }} {{ rule(row.encounter,key) }}
              </span>
            </div>
            <p v-if="!row.encounter.drive&&row.encounter.best!==5&&row.encounter.kind!=='mega'">{{ t('地图优先显示未过阶位。旧异色击败记录可能保留，需在游戏内核实。','The map offers uncleared tiers first. Check in game for any earlier shiny win that survived a reset.') }}</p>
            <p v-if="row.encounter.drive">{{ tf('先持有盖诺赛克特，用本体 {tier} 阶的{item}解锁该形态普通捕获。异色入口另要求本体副本捕获异色，此形态没有独立 I–V 阶。','Own Genesect and obtain the {item} from its Tier {tier} for the normal capture. The shiny encounter also requires a base-form shiny dungeon catch. Drives have no separate tiers.',{tier:roman[row.encounter.drive],item:prize(rewardForDrive(row.encounter))}) }}</p>
            <p v-if="row.encounter.zone===386">{{ tf('四形态共用 I–V，副本捕获分别记录。本周对手为{foe}，其他形态仅供模拟。','All forms share I–V. Dungeon catches are separate. This week features {foe}. Other forms are previews only.',{foe:pokeName(forme)}) }}</p>
            <p v-if="row.encounter.window">{{ windowName(row.encounter.window) }} · {{ row.encounter.open===false?t('当前不在时段内','Outside this window'):row.encounter.open?t('当前时段符合','Within this window'):t('核对当期轮换','Confirm rotation') }}</p>
            <p>{{ t('✓ 满足　× 未满足　? 待核实。请在游戏中核对地区开放、当期首领和副本捕获记录。','✓ Met　× Unmet　? Unknown. Check region access, the featured boss and dungeon catches in game.') }}</p>
            <button class="text" @click="focusLadder(row)">{{ row.encounter.drive?t('查看盖诺赛克特阶位','Check Genesect tiers'):t('查看前置阶位','Check prerequisite tiers') }} →</button>
          </template>
          <template v-else>
            <div class="line"><strong>{{ roman[stage.tier] }} · {{ prize(stage) }}</strong><b :class="stage.state">{{ stateName(stage.state) }}</b></div>
            <p :data-entry="stage.entry">{{ entryName(stage.entry) }}</p>
            <p v-if="stage.state==='pending'">{{ t('已通过这一阶，请在游戏的联盟奖励中选择宝石。','Already cleared. Pick your gem in the League rewards screen in game.') }}</p>
            <p v-if="stage.tier<=row.best&&stage.state==='unknown'">{{ t('已通关，缺少领取记录。','Cleared, but the reward record is missing.') }}</p>
            <p v-if="stage.state==='claimed'&&stage.tier>row.best">{{ t('这一阶有历史领奖记录，本轮进度尚未到达。','The reward is recorded from a previous run. This tier has not been reached in the current run.') }}</p>
            <p v-if="stage.pass&&stage.tier>row.through">{{ t('本阶单独达标，需先通过前面的阶位。','This tier passes in isolation. Clear the earlier tiers first.') }}</p>
          </template>
          <div class="review-bar">
            <strong>{{ t('单关复测场数','Trials for this battle') }}</strong>
            <button v-for="(q,i) in qualities" :key="q" :data-quality="q" :class="{used:stage.plan?.quality===q}"
              :disabled="!input||loading||!!active||i<=qualities.indexOf(stage.plan?.quality)" @click="recheck(selected.id,stage.tier,q)">
              {{ qualityName(q) }} <span>{{ budgets[q].verify.toLocaleString('en-US') }}</span>
            </button>
            <button v-if="active?.size===1&&active.first.id===selected.id&&active.first.tier===stage.tier" class="text" @click="stop()">{{ qualityName(active.quality) }}… {{ t('取消','Cancel') }}</button>
          </div>
          <p v-if="stage.plan?.selected" class="outcome">{{ qualityName(stage.plan.quality) }} · {{ stage.plan.selected.wins }} / {{ stage.plan.selected.n }} {{ t('胜','wins') }} · {{ stage.pass?t('达标','Meets target'):t('本次未达标','Below target in this sample') }}</p>
          <p v-if="chroma&&stage.plan?.selected" class="chance">{{ tf('按本次击败率 × 单球捕捉率估算，每次挑战捕获率 {chance}%。假设每胜都能投球，耗时不含轮换等待。','Estimated catch chance per battle {chance}% (sample win rate × catch rate per throw, assuming a throw after every win). Times exclude rotation waits.',{chance:Number((stage.plan.selected.catchChance*100).toFixed(4))}) }}</p>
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
.totals {display:grid;grid-template-columns:repeat(5,1fr);margin:18px 0;gap:8px}
.totals>* {text-align:left;color:var(--sub);font-size:13px;line-height:1.3}
.totals b {display:block;font-size:23px;color:var(--vp-c-text-1);font-variant-numeric:tabular-nums;margin-bottom:3px}
.totals small {font-size:13px;color:var(--sub);font-weight:500}
.totals button:hover b,.text,.reached,.claimed {color:var(--tone);font-weight:650}
.workers {margin-top:10px;font-size:13px;color:var(--sub)}
.workers summary {cursor:pointer;width:fit-content;font-weight:600}
.workers label {display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px}
.precision,.review-bar {display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px;margin:14px 0 10px}
.precision {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:4px;background:var(--vp-c-bg-soft);border-radius:11px}
.precision button,.review-bar button {border-radius:8px;line-height:1.35;padding:9px 10px;border:1px solid transparent}
.precision button[aria-pressed=true],.review-bar .used:disabled {background:var(--vp-c-bg);border-color:var(--tone);color:var(--tone);font-weight:700;opacity:1}
.review-bar button {background:var(--vp-c-bg-soft);font-variant-numeric:tabular-nums}
.review-bar button:enabled:hover,.precision button:enabled:hover {color:var(--tone)}
.review-bar strong {margin-right:4px}
.review-bar span {font-variant-numeric:tabular-nums}
.earnings .outcome {font-weight:650;margin-bottom:12px;color:var(--vp-c-text-1)}
.forms {display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.forms button {background:var(--vp-c-bg-soft);font-size:13px;border:1px solid transparent;border-radius:8px;padding:6px 10px}
.forms button[aria-pressed=true] {border-color:var(--tone);background:var(--mint);color:var(--tone)}
.checks {display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;font-size:13px}
.checks span {background:var(--vp-c-bg-soft);padding:3px 8px;border-radius:6px}
.earnings [role=status] {display:block;margin-top:8px;color:var(--tone)}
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
.summary {display:grid;grid-template-columns:minmax(135px,.85fr) minmax(358px,2.4fr) minmax(110px,.55fr);gap:10px;align-items:center}
.identity {display:flex;align-items:center;gap:6px;min-width:0}
.identity img {width:48px;height:48px;object-fit:contain;image-rendering:pixelated;flex-shrink:0}
.identity small {color:var(--sub);display:block;font-size:11px}
.stage-line {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}
.stage-line.league {grid-template-columns:repeat(5,minmax(0,1fr))}
.stage-line .shiny b {color:var(--tone);font-weight:750}
.stage-line .shiny:not(.pass) {background:color-mix(in srgb,var(--tone) 5%,var(--vp-c-bg));border-color:color-mix(in srgb,var(--tone) 22%,var(--vp-c-bg))}
.stage-line button {display:grid;align-content:space-between;gap:2px;justify-items:center;line-height:1.25;background:var(--vp-c-bg-soft);border-radius:9px;padding:6px 1px;color:var(--sub);border:1px solid transparent}
.stage-line b {font-size:11px}
.stage-line strong {color:var(--vp-c-text-1);font-size:14px;font-variant-numeric:tabular-nums}
.stage-line .pass {background:var(--mint)}
.pass strong {color:var(--tone)}
.stage-line small {font-size:10px}
.stage-line button:is(.chosen,:hover) {border-color:var(--tone)}
.path {display:flex;align-items:flex-end;flex-direction:column;text-align:right;font-size:13px}
.path button {text-align:right}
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
  .totals button:last-child {grid-column:1/-1;display:flex;align-items:baseline;gap:6px}
  .filters {gap:6px;display:grid;grid-template-columns:1fr 1fr}
  .filters input {grid-column:1/-1}
  .controls {gap:8px;justify-content:space-between}
  .controls .amount {margin:0}
  .stage-line:not(.league) {grid-template-columns:repeat(3,minmax(0,1fr))}
  .stage-line button {padding-block:5px}
  .stage-line small.unclaimed {letter-spacing:-.25px}
  .stage-line strong {font-size:12px}
  .precision {gap:3px}
  .precision button {padding:8px 1px;font-size:12px}
  .precision button span {display:block}
  .precision button b {font-size:14px}
  .review-bar {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));font-size:12px}
  .review-bar strong,.review-bar .text {grid-column:1/-1}
  .review-bar button {padding:6px 1px;align-self:stretch}
  .review-bar button span {display:block}
  .path {max-width:102px}
  .detail {padding-inline:0}
}
@media(max-width:350px){
  .stage-line {gap:2px}
  .stage-line button {padding-inline:0}
}
</style>
