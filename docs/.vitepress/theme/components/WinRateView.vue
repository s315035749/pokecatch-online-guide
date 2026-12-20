<script setup>
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { floorDates, towerFloor } from '../utils/winFloors.mjs';
import targets from '../../data/win-targets.json';
import reference from '../../data/win-reference.json';
import index from '../../data/pokemon-index.json';
import { useLocale, isMegaPokemon } from '../utils/i18n';
import PokedexSprite from './PokedexSprite.vue';

import { available, challengeStage, challengeRosters, climbing, defaultMember, modeLimit, sameBuild, tastePenalty, validMember } from '../utils/winModes.mjs';
const { t, pokeName, regionName, typeName, isEn } = useLocale();
const groups = computed(()=>[
  [t('首领挑战','Bosses'),[['elite',t('精英挑战','Elite Challenge')],['mega',t('超级团体战捕捉','Mega capture')],['chapterRaid',t('章节超级团体战','Chapter Mega')]]],
  [t('冒险与连战','Adventure'),[['gym',t('主线单战','Story boss')],['chapter',t('主线全章','Full chapter')],['league',t('精英联盟','Elite League')],['tower',t('对战塔','Battle Tower')],['candy',t('糖果工厂','Candy Factory')],['underground',t('地下通道','Underground')]]],
  [t('活动与自选','Special'),[['bloc',t('宝可方块首领','Pokéblock boss')],['worldboss',t('世界首领护盾','World shield')],['worldCatch',t('世界首领捕捉','World capture')],['raid',t('每日异色团体战','Shiny raid')],['duel',t('自定义对战','Custom battle')]]]
]);
const mode=ref('elite'),target=ref(150),stage=ref(0),tier=ref(0),night=ref(false),region=ref(''),filter=ref('');
const runs=ref(100),seed=ref(2026),query=ref(''),fromFloor=ref(1),toFloor=ref(5),targetStep=ref(3),flavor=ref('atk'),boost=ref(1),targetDmg=ref(20000),shinyFoe=ref(false);
const member=defaultMember,all=Object.values(index),team=ref([248,94,212,47,442,130].map(id=>member(id)));
const enemies=ref([member(150)]),enemyQuery=ref('');
const modeName=computed(()=>groups.value.flatMap(g=>g[1]).find(x=>x[0]===mode.value)[1]);
const isFloor=computed(()=>climbing.includes(mode.value));
const dates=ref({tower:'',candy:''}),masterBall=ref(false),firstClear=ref(false);
const date=computed({
  get:()=>dates.value[mode.value],
  set:value=>{dates.value[mode.value]=value;}
});
onMounted(()=>{ dates.value=floorDates(new Date()); });
const dated=computed(()=>mode.value==='tower'||mode.value==='candy');
const timed=computed(()=>mode.value==='bloc'||mode.value==='worldboss');
const startTypes=computed(()=>mode.value==='tower'&&date.value&&Number.isInteger(fromFloor.value)&&fromFloor.value>0
  ? towerFloor(fromFloor.value,date.value).theme.map(k=>typeName(k)).join(' / ') : '');
const isRoster=computed(()=>['elite','mega','chapterRaid','bloc','raid'].includes(mode.value));
const inChallenge=computed(()=>Object.hasOwn(challengeRosters,mode.value));
const stageLabels=computed(()=>[
  t('普通捕捉','Normal capture'),
  ...['I','II','III','IV','V'].map(n=>t('精英 ','Elite ')+n),
  t('异色捕捉','Shiny capture')
]);
const maxTeam=computed(()=>modeLimit(mode.value));
const choices=computed(()=>challengeRosters[mode.value] ?? available[mode.value]);
const match=computed(()=>choices.value.find(x=>x.id===target.value) || choices.value[0]);
const battle=computed(()=>inChallenge.value ? challengeStage(match.value,stage.value) : {mode:mode.value,tier:tier.value});
const battleMode=computed(()=>battle.value.mode);
const regionFor=b=>b.region || targets.regions.find(r=>index[b.id]?.num<=r.dex[1])?.key || 'other';
const filtered=computed(()=>{
  const q=filter.value.trim().toLowerCase().replace(/^#/,'');
  return choices.value.filter(b=>(!region.value||regionFor(b)===region.value) && (!q||String(b.id)===q||String(index[b.id].num)===q||index[b.id].nameZh.includes(q)||index[b.id].nameEn?.toLowerCase().includes(q)));
});
const regions=computed(()=>targets.regions.filter(r=>choices.value.some(x=>regionFor(x)===r.key)));
const grouped=computed(()=>regions.value.map(r=>({key:r.key,items:filtered.value.filter(b=>regionFor(b)===r.key)})).filter(g=>g.items.length));
const stats=computed(()=>[['atk',t('物攻','Atk')],['spa',t('特攻','SpA')],['def',t('物防','Def')],['spd',t('特防','SpD')],['spe',t('速度','Spe')]]);
const statName=k=>stats.value.find(x=>x[0]===k)?.[1];
const statLabel=m=>[pokeName(m.id),'Lv.'+m.level,'R'+m.rank,m.shiny?'★ +'+m.shinyBonus+'%':'',m.taste?statName(m.taste)+' +'+m.tastePct+'% / '+statName(m.penalty)+' −'+m.penaltyPct+'%':''].filter(Boolean).join(' ');
const bossName=b=>{
  if(mode.value==='tower')return startTypes.value||t('本周主题','Weekly theme');
  if(isFloor.value)return (b.types||[b.id]).map(k=>typeName(k)).join(' / ');
  if(mode.value==='league')return regionName(b.region);
  if(['gym','chapter'].includes(mode.value))return t('第','Ch. ')+b.id+t('章 · ',' · ')+(isEn.value?b.english:b.name);
  if(mode.value==='duel')return enemies.value.map(m=>pokeName(m.id)).join(' / ');
  return pokeName(b.id);
};
const label=computed(()=>modeName.value+' · '+bossName(match.value)
  +(inChallenge.value?' · '+stageLabels.value[stage.value]:'')
  +(mode.value==='league'?' · '+t('精英 ','Tier ')+tier.value:'')
  +(isFloor.value?' · '+fromFloor.value+'–'+toFloor.value+t(' 层',' F'):''));
const opponents=computed(()=>{
  const row=match.value;
  if(mode.value==='gym'||mode.value==='chapter')return row.team;
  if(mode.value==='league')return row.chapters.map(ch=>[targets.gyms.find(g=>g.id===ch).team.at(-1)[0],100]);
  if(mode.value==='duel'||isFloor.value)return [];
  if(mode.value==='bloc')return [[row.id,targets.bloc.steps[targetStep.value][0]]];
  return [[['elite','chroma','mega'].includes(battleMode.value)?row.eliteId:row.id,row.level||100]];
});
const weather=computed(()=>({blizzard:t('暴风雪','Blizzard'),storm:t('雷暴','Storm'),snow:t('下雪','Snow'),sun:t('晴天','Sun'),ash:t('火山灰','Ash'),rain:t('下雨','Rain'),gale:t('强风','Gale'),breeze:t('微风','Breeze'),fog:t('雾','Fog'),sand:t('沙暴','Sand')})[match.value.weather]||t('无天气加成','Clear'));
const hint=computed(()=>({
  zone:challengeStage(match.value,1) ? t('无捕捉增益时，胜后捕捉率为 3/255（约 1.18%）。','Base catch chance on a win is 3/255 (about 1.18%).') : t('卡带形态仅支持普通捕捉。请选择盖诺赛克特本体挑战精英或捕捉异色。','Drive forms only support normal capture. Select base Genesect for Elite or shiny battles.'),
  roam:t('胜后默认有 4% 的捕捉机会。持有大师球时会消耗一颗并捕获。','Catch chance on a win is 4%. An available Master Ball is consumed for a guaranteed catch.'),
  chroma:t('首次击败解锁投球，之后每次击败有 1% 的捕捉机会。','The first win unlocks capture. Subsequent wins give a 1% catch chance.'),
  elite:t('选择头像和阶数。超过对手阶数的部分按 10% 计入。','Choose a boss and tier. Excess ranks count at 10%.'),
  mega:t('普通捕捉按精英 1 阶估算，击败后捕捉率 1%。','Normal capture uses Elite I. Catch chance on a win: 1%.'),
  chapterRaid:t('只计算单次遭遇的击败率，未计入出现率和进化石掉落。','Single encounter only. Spawn and drop rates are excluded.'),
  league:t('下方显示各战的末位队员。每战前回复全队，连续赢下所有场次才算通关。','The final opponent of each battle is shown. Your team heals before each battle. Win all battles to clear.'),
  chapter:t('按原版引擎生成的 12 条路线抽样，保留训练家队伍和回复点。全程固定等级，不捕捉入队。','Samples 12 engine-generated routes with trainer parties and healing stops. No leveling or recruiting.'),
  raid:t('模拟你派出的两只宝可梦单独挑战首领，不计外援、保底与当日轮换。','Simulates your two party members alone. No allied squads, pity bonus or daily rotation.'),
  bloc:t('模拟工作日口味的完整战斗，最多 150 秒。选择阶段只改变达标条件。','Simulates the full weekday battle for up to 150 seconds. The chosen stage only sets your goal.'),
  worldboss:t('按队伍攻击力计算 20–80 秒的个人输出。护盾战中异色固定加成 10%，不受图鉴、口味影响。','Personal damage over 20–80 seconds based on party power. The shield uses a fixed 10% shiny bonus and ignores dex and taste.'),
  worldCatch:t('按起始之间的阿尔宙斯计算光环和反击，胜后捕捉率 1%。','Uses the Hall of Origin encounter, including aura and counters. Catch chance on a win is 1%.'),
  tower:t('按所选日期所在的 UTC 周生成每层对手。标题显示起始层的双属性主题。','Opponents follow the selected UTC week. The title shows both types for your starting floor.'),
  candy:t('按巴黎日期和所选属性生成对手。每五层领取奖励并回复全队。','Foes follow the Paris date and selected type. Every fifth floor gives rewards and heals the party.'),
  underground:t('按六个地区均已通关估算，每场单独抽取对手和营地，守卫战前全队回复。','Each trial draws opponents and camps with all six regions cleared. The party heals before guards.'),
  duel:t('按单打训练赛计算，自动选择出战队员。传说对手可正常击败。','Single battle with automatic team selection. Legendary opponents can be knocked out.'),
})[battleMode.value] || (isFloor.value?t('按主题抽取对手，逐层保留血量。一次最多模拟连续 50 层。','Sample enemies by theme. HP carries over for up to 50 floors.'):''));
const validRef=computed(()=>sameBuild && ['zone','gym'].includes(battleMode.value));
const setting=computed(()=>({...battle.value,target:target.value,night:night.value,runs:runs.value,seed:seed.value,
  ...(isFloor.value?{fromFloor:fromFloor.value,toFloor:toFloor.value}:{}),
  ...(dated.value?{date:date.value}:{}),
  ...(battleMode.value==='roam'?{masterBall:masterBall.value}:{}),
  ...(battleMode.value==='chroma'?{firstClear:firstClear.value}:{}),
  ...(mode.value==='bloc'?{targetStep:targetStep.value,flavor:flavor.value}:{}),
  ...(mode.value==='worldboss'?{targetDmg:targetDmg.value,boost:boost.value}:{}),
  ...(mode.value==='chapterRaid'?{shinyFoe:shinyFoe.value}:{}),
  ...(mode.value==='duel'?{enemies:enemies.value}:{})}));
const situation=computed(()=>JSON.stringify(setting.value));
const request=computed(()=>{
  const members=team.value.slice(0,maxTeam.value);
  const party=mode.value==='worldboss'
    ?members.map(({id,level,rank,shiny})=>({...defaultMember(id,level),rank,shiny,shinyBonus:10}))
    :members;
  return {...setting.value,team:party};
});
const referenceMatch=computed(()=>validRef.value && reference.samples.find(s=>s.mode===battleMode.value && s.target===target.value && s.tier===battle.value.tier && s.night===night.value && s.seed===seed.value && s.runs===runs.value && s.team.length===team.value.length && s.team.every((m,i)=>{
  const x=team.value[i];return x.id===m.id && x.level===m.level && x.rank===m.rank && x.shiny===m.shiny && !x.taste && (!x.shiny || x.shinyBonus===(m.shinyBonus??0));
})));
const enemyMatches=computed(()=>{const q=enemyQuery.value.trim().toLowerCase();return q?all.filter(p=>p.nameZh.includes(q)||p.nameEn?.toLowerCase().includes(q)||p.id===Number(q)).slice(0,12):[];});
const editing=ref(-1), findMember=ref(null);
function chooseSlot(i) {
  editing.value=i; query.value='';
  if (i>=0) nextTick(()=>findMember.value?.focus());
}
function clearTeam() { team.value=[]; chooseSlot(-1); }
function remove(i) { team.value.splice(i,1); chooseSlot(-1); }
const search = computed(() => {
  const q = query.value.trim().toLowerCase().replace(/^#/,'');
  if (!q) return [];
  return all.filter(p => p.id===Number(q) || p.num===Number(q) || p.nameZh.includes(q) || p.nameEn?.toLowerCase().includes(q))
    .sort((a,b)=>Number(b.id===Number(q))-Number(a.id===Number(q))).slice(0,18);
});
const result = ref(null), baseline = ref(null), progress = ref(null), message = ref('');
const busy = computed(() => !!progress.value);
const pct = v => {
  if (v>0 && v<0.0005) return '<0.1%';
  if (v<1 && v>=0.9995) return '>99.9%';
  return (v*100).toFixed(1)+'%';
};
const width = v => (v*100)+'%';
const share = computed(() => result.value?.damage.reduce((a,b)=>a+b,0) || 1);
const configError=computed(()=>{
  const party=request.value.team;
  if(!party.length)return t('请先添加至少 1 只宝可梦。','Add at least one Pokémon.');
  if(!party.every(validMember))return t('等级须为 1 至 100，异色加成为 0% 至 20% 的偶数，口味加减属性不能相同。','Use levels 1–100, a shiny bonus of 0–20% in 2% steps, and distinct taste stats.');
  if(!Number.isInteger(seed.value)||seed.value<0||seed.value>2147483647)return t('种子须为 0 至 2147483647 的整数。','Enter a whole seed from 0 to 2147483647.');
  if(['elite','league','chroma','mega'].includes(battleMode.value) && party.filter(m=>index[m.id].legendary||index[m.id].mythical).length>1)return t('精英战最多上场 1 只传说或幻之宝可梦。','Choose at most one Legendary or Mythical.');
  if(party.filter(m=>isMegaPokemon(m.id)).length>1)return t('最多上场 1 只超级进化宝可梦。','Choose at most one Mega Evolution.');
  if(mode.value==='duel' && (!enemies.value.length||!enemies.value.every(validMember)))return t('请添加对手并检查等级和异色加成。','Add an opponent and check levels and shiny bonuses.');
  if(dated.value&&!date.value)return t('请选择日期。','Choose a date.');
  if(isFloor.value && (![fromFloor.value,toFloor.value].every(Number.isInteger)||fromFloor.value<1||toFloor.value>1000||toFloor.value<fromFloor.value||toFloor.value-fromFloor.value>=50))return t('楼层范围为 1 至 1000，结束层不能低于起始层，最多连续 50 层。','Choose up to 50 consecutive floors between 1 and 1000.');
  if(mode.value==='worldboss' && (!Number.isInteger(targetDmg.value)||targetDmg.value<1||targetDmg.value>1e9))return t('请输入 1 到 10 亿之间的整数伤害。','Enter a damage target between 1 and 1 billion.');
  return '';
});
function selectTarget(id){
  const next=choices.value.find(x=>x.id===id);
  if(inChallenge.value && !challengeStage(next,stage.value))stage.value=0;
  target.value=id;
  shinyFoe.value=!!next?.shinyOnly;
}
function changeMode(next){
  if(next===mode.value)return;
  const prev=target.value;mode.value=next;filter.value='';region.value='';chooseSlot(-1);
  tier.value=next==='league'?1:0;
  selectTarget(choices.value.some(x=>x.id===prev)&&isRoster.value?prev:choices.value[0].id);
}
function changeTaste(m){if(m.taste && m.taste===m.penalty)m.penalty=tastePenalty[m.taste];}
function loadExample(){
  const example=reference.samples.find(s=>s.mode===battleMode.value && (mode.value==='gym'?s.team.length===3:s.team.length===6));
  if(!example)return;
  filter.value='';region.value='';target.value=example.target;tier.value=example.tier;night.value=example.night;seed.value=example.seed;runs.value=example.runs;
  chooseSlot(-1);team.value=example.team.map(m=>({...member(m.id),...m}));
}
function add(id) {
  if (team.value.some(m=>m.id===id)) return;
  if (editing.value>=0) {
    team.value[editing.value]={...team.value[editing.value],id};
    chooseSlot(-1); return;
  }
  if (team.value.length>=maxTeam.value) return;
  team.value.push(member(id,mode.value==='gym' ? Math.max(...opponents.value.map(p=>p[1])) : 100));
  query.value='';
}
function move(i,by) { chooseSlot(-1); team.value.splice(i+by,0,...team.value.splice(i,1)); }
function remember() {
  baseline.value={key:situation.value,rate:result.value.rate,damage:result.value.avgDamage,team:request.value.team.map(m=>({...m}))};
}
const delta = computed(() => result.value?.n && baseline.value?.key===situation.value ? (result.value.rate-baseline.value.rate)*100 : null);
let worker;
function stop() {
  worker?.terminate(); worker=undefined; progress.value=null;
}
onBeforeUnmount(stop);
watch(request,()=>{ stop(); result.value=null; message.value=''; },{deep:true,flush:'sync'});
function start() {
  if (busy.value || configError.value) return;
  message.value=''; result.value=null; progress.value={done:0,wins:0,timeouts:0};
  function failure() {
    stop(); message.value=t('模拟未完成，请刷新页面后重试。','Simulation failed. Reload and try again.');
  }
  try {
    const current = new Worker(new URL('../utils/winRate.worker.mjs',import.meta.url),{type:'module'});
    worker=current;
    current.onerror=()=>{ if(worker===current) failure(); };
    current.onmessage=({data})=>{
      if (worker!==current) return;
      if (data.progress) progress.value=data.progress;
      else if (data.result) { result.value=data.result; stop(); }
      else failure();
    };
    current.postMessage(JSON.parse(JSON.stringify(request.value)));
  } catch { failure(); }
}
const rateTitle=computed(()=>mode.value==='worldboss'||mode.value==='bloc'?t('达标率','Goal rate'):isFloor.value||['league','chapter'].includes(mode.value)?t('通关率','Clear rate'):t('击败率','Win rate'));
const failures=computed(()=>Object.entries(result.value?.failures||{}).sort((a,b)=>b[1]-a[1]).slice(0,5));
const count=n=>Math.round(n).toLocaleString('en-US');
const capturePercent=v=>v===0?'0%':v<0.000001?'<0.0001%':Number((v*100).toFixed(4))+'%';
</script>

<template>
  <div class="sim">
    <div class="intro">{{ t('选择玩法和对手，再配置队伍。胜率按游戏 v'+targets.version+' 的战斗规则估算，适合比较阵容。','Choose a mode, opponent and party. Estimates use game v'+targets.version+' battle rules for team comparisons.') }}</div>
    <fieldset :disabled="busy">
      <div class="modes">
        <div v-for="[title,items] in groups" :key="title" class="mode-row">
          <strong>{{ title }}</strong><div><button v-for="[k,v] in items" :key="k" :disabled="!available[k].length" :aria-pressed="mode===k" @click="changeMode(k)">{{ v }}</button></div>
        </div>
      </div>
      <div class="workspace" :class="{rail:isRoster}">
        <aside v-if="isRoster" class="chooser" :aria-label="t('选择对手','Choose opponent')">
          <div class="rail-filter"><select v-model="region" :aria-label="t('地区','Region')"><option value="">{{ t('全部地区','All regions') }}</option><option v-for="r in regions" :value="r.key" :key="r.key">{{ regionName(r.key) }}</option></select>
          <input type="search" v-model="filter" :placeholder="t('名称或编号','Name or number')" :aria-label="t('搜索对手','Find opponent')" /></div>
          <div class="rail-scroll" :key="mode+region+filter">
            <div v-for="g in grouped" :key="g.key" class="boss-group" role="group" :aria-label="regionName(g.key)">
              <b>{{ regionName(g.key) }}</b><div class="tiles">
                <button v-for="b in g.items" :key="b.id" :title="pokeName(b.id)" :aria-pressed="b.id===target" @click="selectTarget(b.id)">
                  <PokedexSprite :mon-id="b.id" loading="lazy" alt=""/><span>{{ pokeName(b.id) }}</span>
                </button>
              </div>
            </div>
            <small v-if="!grouped.length">{{ t('没有匹配的对手，请更换地区或搜索词。','Try another region or name.') }}</small>
          </div>
        </aside>
        <div class="editor">
          <div class="battle">
            <div class="encounter-title"><strong>{{ label }}</strong><span v-if="battleMode==='chroma'">★ {{ t('异色','Shiny') }}</span></div>
            <div v-if="inChallenge" class="stages" role="group" :aria-label="t('挑战阶段','Challenge stage')">
              <button v-for="(name,n) in stageLabels" :key="n" type="button" :aria-pressed="stage===n"
                :disabled="!challengeStage(match,n)" @click="stage=n">{{ name }}</button>
            </div>
            <div class="controls">
              <select v-if="!isRoster && choices.length>1 && mode!=='duel'" v-model="target" :aria-label="t('选择对手或主题','Opponent or theme')"><option v-for="b in choices" :key="b.id" :value="b.id">{{ bossName(b) }}</option></select>
              <label v-if="mode==='league'">{{ t('难度','Tier') }}<select v-model="tier"><option v-for="n in 5" :key="n" :value="n">{{ t('精英 '+n+' 阶','Elite '+n) }}</option></select></label>
              <label v-if="mode==='chapterRaid'"><input type="checkbox" v-model="shinyFoe" :disabled="match.shinyOnly"/>{{ t('异色对手','Shiny opponent') }}</label>
              <label v-if="dated">{{ t('游戏日期','Game date') }}<input type="date" v-model="date"/></label>
              <label v-if="battleMode==='roam'"><input type="checkbox" v-model="masterBall"/>{{ t('持有大师球','Master Ball available') }}</label>
              <label v-if="battleMode==='chroma'"><input type="checkbox" v-model="firstClear"/>{{ t('首次挑战，尚未解锁投球','First clear, capture locked') }}</label>
              <template v-if="isFloor"><label>{{ t('起始层','Start') }}<input type="number" min="1" max="1000" v-model.number="fromFloor"/></label><label>{{ t('结束层','End') }}<input type="number" min="1" max="1000" v-model.number="toFloor"/></label></template>
              <template v-if="mode==='bloc'"><label>{{ t('目标阶段','Stage') }}<select v-model="targetStep"><option v-for="n in (targets.bloc.steps.length-1)" :key="n" :value="n">{{ n }}</option></select></label><label>{{ t('当日口味','Taste') }}<select v-model="flavor"><option v-for="[k,v] in stats" :value="k" :key="k">{{ v }}</option></select></label></template>
              <template v-if="mode==='worldboss'"><label>{{ t('目标伤害','Damage goal') }}<input type="number" min="1" max="1000000000" class="seed" v-model.number="targetDmg"/></label><label>{{ t('倍率','Boost') }}<select v-model="boost"><option v-for="n in [1,1.5,2]" :value="n" :key="n">×{{ n }}</option></select></label></template>
              <select v-if="!timed" v-model="night" :aria-label="t('时段','Time')"><option :value="false">{{ t('白天','Day') }}</option><option :value="true">{{ t('夜晚','Night') }}</option></select><span v-if="!timed">{{ weather }}</span>
            </div>
            <div v-if="opponents.length" class="opponents"><div v-for="([id,lv],i) in opponents" :key="i" class="foe"><PokedexSprite :mon-id="id" alt=""/><div><b>{{ pokeName(id) }}</b><small>Lv.{{ lv }} · {{ (isEn ? index[id].types : index[id].typesZh).join(' / ') }}</small></div></div></div>
            <div v-if="mode==='duel'">
              <div class="enemy-row" v-for="(m,i) in enemies" :key="i"><PokedexSprite :mon-id="m.id" alt=""/><b>{{ pokeName(m.id) }}</b><label>Lv.<input v-model.number="m.level" type="number" min="1" max="100"/></label><select v-model="m.rank" :aria-label="t('对手进阶','Enemy rank')"><option v-for="r in 6" :key="r" :value="r-1">R{{ r-1 }}</option></select><label><input type="checkbox" v-model="m.shiny"/>{{ t('异色','Shiny') }}</label><label v-if="m.shiny">{{ t('异色加成','Shiny bonus') }} +<input type="number" min="0" :max="targets.dexMax" :step="targets.dexMax/targets.dexSteps" v-model.number="m.shinyBonus" :aria-label="pokeName(m.id)+t('对手异色加成',' opponent shiny bonus')"/>%</label><button @click="enemies.splice(i,1)">{{ t('移除','Remove') }}</button></div>
              <div v-if="enemies.length<6" class="search"><input type="search" v-model="enemyQuery" :placeholder="t('输入对手名称或编号','Enter opponent name or ID')"/><div class="matches"><button v-for="p in enemyMatches" :key="p.id" @click="enemies.push(member(p.id));enemyQuery=''">{{ pokeName(p.id) }}</button></div></div>
            </div>
            <small v-if="hint" class="hint">{{ hint }}</small>
          </div>
          <div class="topline"><strong>{{ t('出战队伍','Party') }} <span>{{ request.team.length }} / {{ maxTeam }}</span></strong>
            <div class="actions"><button v-if="validRef" @click="loadExample">{{ t('载入示例','Load example') }}</button><button :disabled="!team.length" @click="clearTeam">{{ t('清空队伍','Clear party') }}</button></div>
          </div>
          <small v-if="team.length>maxTeam" class="reserve">{{ t('此玩法只计算前 '+maxTeam+' 只。其余队员保留在下方，可用上移按钮换入。','Only the first '+maxTeam+' fight. Move a reserve up to include it.') }}</small>
          <div v-for="(m,i) in team" :key="m.id" class="member" :class="{reserveRow:i>=maxTeam}">
            <div class="slot">
        <button class="identity" :aria-label="t('替换','Replace ')+pokeName(m.id)" :aria-pressed="editing===i" @click="chooseSlot(editing===i ? -1 : i)"><span>{{ i+1 }}</span><PokedexSprite :mon-id="m.id" alt="" /><b>{{ pokeName(m.id) }}</b><span aria-hidden="true">⇄</span></button>
        <label>Lv.<input v-model.number="m.level" type="number" min="1" max="100" inputmode="numeric" :aria-label="pokeName(m.id)+t('等级',' level')" /></label>
        <select v-model="m.rank" :aria-label="pokeName(m.id)+t('进阶',' rank')"><option v-for="r in 6" :key="r" :value="r-1">R{{ r-1 }}</option></select>
        <label><input v-model="m.shiny" type="checkbox" />{{ t('异色','Shiny') }}</label>
              <select v-if="mode!=='worldboss'" v-model="m.taste" :aria-label="pokeName(m.id)+t('口味',' taste')" @change="changeTaste(m)"><option value="">{{ t('无口味','No taste') }}</option><option v-for="[k,v] in stats" :key="k" :value="k">{{ v }} ↑</option></select>
        <div class="actions"><button :disabled="i===0" :aria-label="t('上移','Move up ')+pokeName(m.id)" @click="move(i,-1)">↑</button><button :disabled="i===team.length-1" :aria-label="t('下移','Move down ')+pokeName(m.id)" @click="move(i,1)">↓</button><button :aria-label="t('移除','Remove ')+pokeName(m.id)" @click="remove(i)">×</button></div>
      </div>
            <div v-if="mode!=='worldboss' && (m.shiny || m.taste)" class="bonuses">
              <label v-if="m.shiny">{{ t('异色加成','Shiny bonus') }} +<input type="number" min="0" :max="targets.dexMax" :step="targets.dexMax/targets.dexSteps" v-model.number="m.shinyBonus" :aria-label="pokeName(m.id)+t('异色加成',' shiny bonus')"/>%</label>
              <template v-if="m.taste">
                <label>{{ statName(m.taste) }} +<input type="number" min="0" max="20" step="0.1" v-model.number="m.tastePct" :aria-label="pokeName(m.id)+t('口味加成',' taste boost')"/>%</label>
                <label><select v-model="m.penalty" :aria-label="pokeName(m.id)+t('降低属性',' reduced stat')"><option v-for="[k,v] in stats.filter(x=>x[0]!==m.taste)" :key="k" :value="k">{{ v }} ↓</option></select> −<input type="number" min="0" max="20" step="0.1" v-model.number="m.penaltyPct" :aria-label="pokeName(m.id)+t('口味减成',' taste penalty')"/>%</label>
              </template>
            </div>
          </div>
      <div v-if="team.length<maxTeam || editing>=0" class="search">
        <div v-if="editing>=0" class="topline"><b>{{ t('替换','Replace ') }}{{ pokeName(team[editing].id) }}</b><button @click="chooseSlot(-1)">{{ t('取消替换','Cancel') }}</button></div>
        <input ref="findMember" v-model="query" type="search" :aria-label="t('搜索宝可梦','Find Pokémon')" :placeholder="t('搜索中文名、英文名或图鉴编号','Search by name or Pokédex number')" @keydown.enter.prevent="search.length===1 && add(search[0].id)" />
        <div v-if="query.trim()" class="matches">
          <button v-for="p in search" :key="p.id" :disabled="team.some(m=>m.id===p.id)" @click="add(p.id)"><PokedexSprite :mon-id="p.id" alt="" />{{ pokeName(p.id) }} <small>#{{ p.num }}</small></button>
          <span v-if="!search.length">{{ t('未找到宝可梦，请换个名称或编号。','No matches. Try another name or number.') }}</span>
        </div>
      </div>
      <details>
        <summary>{{ t('模拟条件与计算范围','Settings and assumptions') }} · v{{ targets.version }}</summary>
        <div class="controls">
          <label>{{ t('随机种子','Random seed') }}<input v-model.number="seed" class="seed" type="number" min="0" max="2147483647" /></label>
        </div>
        <p v-if="mode!=='worldboss'">{{ t('每只异色宝可梦单独填写游戏显示的加成，范围 0% 至 20%，每档 2%。取消勾选后不计加成。','Enter each shiny Pokémon’s displayed bonus, from 0% to 20% in 2% steps. Unchecking Shiny disables it.') }}</p>
        <p>{{ t('固定队伍、日期与种子可重现同一批结果。95% 置信区间只反映抽样波动。模拟使用自动换人，不含树果增益。抽样路线、特殊形态和异常状态仍可能与实际战斗有差异。','Reuse the team, date and seed to repeat a batch. The 95% interval only reflects sampling variation. Auto-switching is enabled, with no berry buffs. Sampled routes, special forms and status effects may differ in game.') }}</p>
      </details>
      <div class="launch">
        <label>{{ t('模拟场次','Trials') }}<select v-model="runs"><option v-for="n in [100,1000,10000]" :key="n" :value="n">{{ n.toLocaleString('en-US') }}</option></select></label>
        <button v-if="!busy" class="primary" :disabled="!!configError" @click="start">{{ t('开始模拟','Simulate') }}</button>
      </div>
        </div>
      </div>
    </fieldset>
    <div v-if="busy" class="launch"><progress :value="progress.done" :max="runs" />{{ progress.done }} / {{ runs }} · {{ progress.wins }} {{ t('胜','wins') }}<button @click="stop(); message=t('模拟已停止。','Simulation stopped.')">{{ t('停止模拟','Stop') }}</button></div>
    <div role="status" class="notice">{{ configError || message }}</div>
    <section v-if="result" aria-live="polite" class="report" :class="{shield:mode==='worldboss'}">
      <div class="topline"><strong>{{ t('模拟结果','Results') }} · {{ label }}</strong><button v-if="result.n" @click="remember">{{ t('设为对照','Set baseline') }}</button></div>
      <p v-if="battleMode==='chroma' && firstClear">{{ t('首次胜利只解锁投球，本次不会捕获。','A first win only unlocks capture. No catch is rolled.') }}</p>
      <template v-if="result.n">
        <div class="numbers">
          <div><small>{{ rateTitle }}</small><strong>{{ pct(result.rate) }}</strong></div>
          <div><small>{{ mode==='worldboss'||mode==='bloc' ? t('达标 / 未达标','Met / missed') : t('胜 / 负','Wins / losses') }}</small><b>{{ result.wins }} / {{ result.n-result.wins }}</b></div>
          <div><small>{{ timed?t('平均用时（秒）','Avg. seconds'):t('平均回合','Avg. rounds') }}</small><b>{{ result.avgTurns.toFixed(1) }}</b></div>
          <div><small>{{ t('95% 置信区间','95% confidence interval') }}</small><b>{{ result.interval.map(pct).join(' – ') }}</b></div>
        </div>
        <div class="metrics"><b>{{ t('场均伤害','Avg. damage') }} {{ count(result.avgDamage) }}</b><span>{{ t('伤害范围','Range') }} {{ count(result.min) }}–{{ count(result.max) }}</span>
          <span v-if="isFloor||mode==='bloc'">{{ mode==='bloc'?t('平均完成阶段','Avg. stages'):t('平均通过层数','Avg. floors cleared') }} {{ result.avgStage.toFixed(2) }}</span>
          <span v-if="['chapter','league'].includes(mode)">{{ t('场均击败数','Avg. knockouts') }} {{ result.avgCleared.toFixed(1) }}</span>
        </div>
        <div v-if="result.catchRate" class="capture">
          <div><small>{{ t('胜后捕捉率','Catch on win') }}</small><b>{{ capturePercent(result.catchRate) }}</b></div>
          <div><small>{{ t('单次挑战捕捉率','Catch per attempt') }}</small><strong>{{ capturePercent(result.catchChance) }}</strong></div>
          <div><small>{{ t('100 次至少捕捉 1 次','At least one in 100') }}</small><b>{{ capturePercent(result.catchIn100) }}</b></div>
          <div><small>{{ t('平均所需挑战次数','Expected attempts') }}</small><b>{{ result.attempts ? result.attempts.toFixed(1) : t('样本无胜场','No wins') }}</b></div>
          <small>{{ t('单次捕捉率 = 击败率 × 胜后捕捉率。按每次挑战独立、无保底计算。','Catch per attempt = win rate × catch on win. Independent attempts, no pity guarantee.') }}</small>
        </div>
        <small>{{ t('区间只反映模拟抽样误差，不包含规则简化造成的偏差。','The interval reflects sampling uncertainty only, not model error.') }}</small>
        <p v-if="referenceMatch" class="comparison">{{ t(`同配置的本地引擎对照：${referenceMatch.runs} 场 ${referenceMatch.wins} 胜，平均 ${referenceMatch.turns} 回合。`,`Local engine reference: ${referenceMatch.wins} wins in ${referenceMatch.runs} battles, ${referenceMatch.turns} rounds on average.`) }}</p>
        <div v-if="baseline" class="comparison">
          <b v-if="delta!==null">{{ t('相对对照队伍','Compared with baseline') }} {{ delta>0 ? '+' : '' }}{{ Number(delta.toFixed(2)) }} {{ t('个百分点','pp') }}</b>
          <span v-else>{{ t('对战条件或场次不同，暂不比较。','Settings differ. Restore the same conditions to compare.') }}</span>
          <small>{{ pct(baseline.rate) }} · {{ baseline.team.map(statLabel).join(' / ') }}</small>
          <b v-if="delta!==null">{{ t('场均伤害变化','Avg. damage change') }} {{ result.avgDamage>=baseline.damage ? '+' : '' }}{{ count(result.avgDamage-baseline.damage) }}</b>
          <button @click="baseline=null">{{ t('清除对照','Clear baseline') }}</button>
        </div>
        <div class="breakdown header"><b>{{ t('队员','Member') }}</b><b>{{ t('场均伤害','Avg. damage') }}</b><b>{{ t('伤害占比','Share') }}</b><b v-if="mode!=='worldboss'">{{ t('存活率','Survival') }}</b></div>
        <div v-for="(m,i) in request.team" :key="m.id" class="breakdown">
          <span>{{ pokeName(m.id) }}</span><b>{{ count(result.damage[i]/result.n) }}</b><div class="bar"><i :style="{width:width(result.damage[i]/share)}"/><span>{{ pct(result.damage[i]/share) }}</span></div><b v-if="mode!=='worldboss'">{{ pct(result.alive[i]/result.n) }}</b>
        </div>
        <div v-if="failures.length && mode!=='worldboss'" class="stops"><b>{{ isFloor?t('未通过的楼层','Failed floors'):mode==='bloc'?t('未通过的阶段','Missed stages'):t('战败时的对手','Losses by opponent') }}</b><span v-for="[key,n] in failures" :key="key">{{ key.startsWith('#') ? key : pokeName(Number(key)) }} · {{ n }} {{ t('场','losses') }}</span></div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.sim {
  --line:var(--pc-border-strong); --quiet:var(--vp-c-text-2);
  font-size:14px; line-height:1.55; font-variant-numeric:tabular-nums;
  container-type:inline-size; color:var(--vp-c-text-1); margin-top:18px;
}
.sim fieldset { border:0; margin:0; padding:0; min-inline-size:0 }
.sim .intro,.sim small,.controls>span,.identity>span,.topline strong span {color:var(--quiet)}
.sim small {display:block;font-size:13px;line-height:1.5}
.sim :is(button,input:not([type=checkbox]),select) {
  color:inherit;font:inherit;line-height:1.3;min-height:36px;min-width:0;max-width:100%;
  border:1px solid var(--line);border-radius:6px;background-color:var(--pc-surface);padding:7px 10px;
}
.sim select {appearance:auto;padding-right:5px;cursor:pointer}
.sim input[type=number] {width:62px;padding:6px 4px 6px 7px}
.sim input.seed {width:130px}
.sim input[type=checkbox] {appearance:auto;accent-color:var(--ink);width:17px;height:17px}
.sim button {font-weight:650;cursor:pointer;transition:background-color .15s,border-color .15s}
.sim button:not(:disabled):hover,.sim button.identity[aria-pressed=true] {background-color:var(--tint);border-color:var(--accent)}
.sim :is(button,input,select):disabled {opacity:.5;cursor:default}
.sim :is(button,input,select,summary):focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.sim label,.actions,.topline,.tabs,.controls,.opponents,.foe,.identity,.launch,.stops,.matches,.matches button {display:flex;align-items:center;gap:8px}
.sim label {gap:5px;white-space:nowrap}
.sim .topline,.sim .launch {justify-content:space-between;margin:22px 0 10px;flex-wrap:wrap}
.sim strong {font-size:17px;font-weight:800}
.topline strong span {margin-left:6px;font-size:13px;font-weight:600}
.sim .tabs {gap:0}
.sim .tabs button:first-child {border-radius:6px 0 0 6px}
.sim .tabs button:last-child {border-radius:0 6px 6px 0}
.sim .tabs button[aria-pressed=true],.sim button.primary {color:white;border-color:var(--ink);background:var(--ink)}
.sim .tabs button[aria-pressed=true]:hover,.sim button.primary:not(:disabled):hover {color:white;background:var(--stamp)}
.sim .battle {border:1px solid var(--keyline);border-left:4px solid var(--ink);background:var(--tint);border-radius:7px;padding:12px 16px}
.controls,.opponents,.matches,.stops {flex-wrap:wrap;gap:10px 14px}
.sim .controls>select:first-child {min-width:min(210px,100%);font-weight:700}
.sim .opponents {margin-top:8px;gap:6px 18px}
.foe {gap:5px;max-width:100%}
.foe b {font-size:15px}
.sim img {width:46px;height:46px;object-fit:contain;flex:none;image-rendering:pixelated;margin:0}
.sim .foe:only-child img {width:68px;height:68px}
.sim .slot {display:grid;grid-template-columns:minmax(145px,1fr) auto 66px auto minmax(115px,145px) auto;gap:10px;align-items:center;border-top:1px solid var(--pc-border);padding:6px 0}
.sim button.identity {text-align:left;border-color:transparent;background:transparent;padding:1px 4px;gap:6px;min-width:0;overflow-wrap:anywhere}
.sim .identity span:last-child {color:var(--accent);margin-left:auto}
.sim .actions {gap:5px}
.sim .slot .actions button {padding:4px;width:33px;font-size:17px}
.search {margin-top:10px}
.search input {width:100%}
.sim .matches {max-height:220px;overflow:auto;padding:6px 2px;gap:5px}
.sim .matches button {padding:1px 8px 1px 2px;gap:5px}
.matches img {width:36px;height:36px}
.sim details {margin:14px 0 0;border-block:1px solid var(--pc-border);padding:10px 0}
.sim summary {cursor:pointer;color:var(--accent);font-weight:700}
.sim details .controls {margin:12px 0}
.sim p {font-size:14px;line-height:1.6;margin:8px 0}
.sim .launch {margin:14px 0}
.sim button.primary {min-width:140px;min-height:42px;box-shadow:inset 0 -3px var(--stamp)}
.sim progress {flex:1 1 120px;accent-color:var(--accent);max-width:100%}
.sim .notice:not(:empty) {margin:8px 0;color:var(--pc-warn);font-weight:650}
.sim .report {border-top:3px solid var(--accent);margin-top:16px;padding-bottom:12px}
.sim .report .topline {
  position:sticky;top:var(--vp-nav-height,64px);z-index:2;
  margin:0 0 10px;padding:10px 0;background:var(--vp-c-bg);
  box-shadow:0 1px var(--pc-border);
}
.sim .report .topline strong {min-width:0;flex:1 1 150px;overflow-wrap:anywhere}
.sim .report .topline button {flex:none}
@media (max-width:959px) {
  .sim .report .topline {top:calc(var(--vp-nav-height,64px) + var(--vp-local-nav-height,48px))}
}
.sim .numbers {display:grid;grid-template-columns:1fr 1fr 1fr 1.4fr;align-items:center;gap:12px;background:var(--tint);border-radius:6px;padding:14px 16px;margin-bottom:8px}
.sim .numbers strong {display:block;color:var(--accent);font-size:30px;line-height:1.3}
.numbers b {display:block;font-size:17px;margin-top:3px}
.sim .comparison {margin:12px 0;padding:9px 13px;border-left:3px solid var(--accent);background:var(--vp-c-bg-soft)}
.comparison small {margin:5px 0}
.sim .breakdown {display:grid;grid-template-columns:1.2fr 2fr .7fr;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--pc-border)}
.sim .breakdown>:last-child {text-align:right}
.sim .header {margin-top:12px;color:var(--quiet)}
.sim .bar {position:relative;background:var(--vp-c-bg-soft);padding:2px 8px;overflow:hidden;border-radius:3px;text-align:right}
.sim .bar i {position:absolute;inset:0 auto 0 0;background:color-mix(in srgb,var(--accent) 24%,transparent);border-right:2px solid var(--accent)}
.sim .bar span {position:relative;font-weight:700}
.stops {margin-top:14px}
@container (max-width:740px) {
  .sim .slot {grid-template-columns:auto 1fr auto 1fr;gap:6px;padding:8px 0}
  .sim .identity {grid-column:1/4;grid-row:1}
  .sim .slot .actions {grid-column:4;grid-row:1;justify-content:flex-end}
  .sim .slot .actions button {width:37px}
  .sim .slot label {font-size:13px}
  .sim .slot select {width:100%;padding-inline:3px;font-size:13px}
  .sim .numbers {grid-template-columns:1fr 1.4fr}
}
@container (max-width:425px) {
  .sim .slot {grid-template-columns:1fr 1fr auto}
  .sim button.identity {grid-column:1/3;gap:3px}
  .sim .slot .actions {grid-column:3}
  .sim .slot select:last-of-type {grid-column:1/4}
  .sim .slot img {height:38px;width:38px}
  .sim .controls>select:first-child {width:100%}
  .sim .launch .primary {width:100%}
  .sim .battle,.sim .numbers {padding:10px}
  .sim .breakdown {grid-template-columns:1fr 1fr 65px;gap:6px;font-size:13px;overflow-wrap:anywhere}
  .sim .topline {margin-top:16px}
  .sim .numbers b {font-size:14px}
}

.sim .modes {margin:14px 0 18px;border-block:1px solid var(--line)}
.sim .mode-row {display:grid;grid-template-columns:108px 1fr;align-items:center;padding:7px 0;gap:8px}
.mode-row + .mode-row {border-top:1px solid var(--pc-border)}
.sim .mode-row strong {font-size:14px;color:var(--quiet)}
.mode-row>div,.encounter-title,.bonuses,.metrics,.enemy-row {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.sim .mode-row button {border-color:transparent;background:transparent;min-height:34px;padding:5px 9px}
.sim .modes button[aria-pressed=true] {color:white;background:var(--ink);border-color:var(--ink)}
.workspace {min-width:0;align-items:start;display:grid;grid-template-columns:minmax(0,1fr)}
.workspace.rail {grid-template-columns:218px minmax(0,1fr);gap:18px}
.chooser {min-width:0;position:sticky;top:80px;border-right:1px solid var(--pc-border);padding-right:12px}
.rail-filter {display:grid;gap:6px;margin-bottom:8px}
.rail-scroll {overflow:auto;max-height:min(660px,calc(100dvh - 205px));scrollbar-width:thin;padding-right:4px;overscroll-behavior:contain}
.boss-group>b {display:block;color:var(--accent);background:var(--tint);padding:4px 8px;margin-bottom:4px;border-radius:4px}
.tiles {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin-bottom:8px}
.sim .tiles button {display:flex;align-items:center;flex-direction:column;justify-content:flex-start;gap:3px;border:1px solid transparent;font-size:13px;line-height:1.32;background:transparent;padding:4px 2px;overflow-wrap:anywhere}
.sim .tiles button[aria-pressed=true] {background:var(--tint);border-color:var(--accent);color:var(--accent);box-shadow:inset 0 -2px var(--accent)}
.sim .tiles img {height:40px;width:40px}
.editor {min-width:0;container-type:inline-size}
.encounter-title {justify-content:space-between;margin-bottom:10px;color:var(--accent)}
.sim .hint {margin:7px 0 0}
.sim .reserve {margin:6px 0 10px}
.sim .reserveRow {background:var(--vp-c-bg-soft);border-left:3px solid var(--line)}
.sim .bonuses {gap:8px 15px;background:var(--tint);padding:7px 9px;margin-bottom:8px;border-radius:5px;font-size:13px}
.sim .bonuses input[type=number] {width:73px}
.sim .bonuses label {gap:4px}
.sim .metrics {margin:10px 0;gap:6px 18px}
.sim .capture {display:grid;grid-template-columns:repeat(auto-fit,minmax(142px,1fr));gap:10px;padding:12px;background:var(--tint);margin:12px 0;border-left:3px solid var(--accent)}
.sim .capture>small {grid-column:1/-1}
.sim .capture strong {color:var(--accent)}
.sim .breakdown {grid-template-columns:1.2fr .9fr 2fr .7fr}
.sim .shield .breakdown {grid-template-columns:1.2fr .9fr 2fr}
@container (max-width:910px) {
  .workspace.rail {grid-template-columns:minmax(0,1fr);gap:12px}
  .sim .chooser {position:static;padding:0;border:0}
  .rail-filter {grid-template-columns:minmax(100px,1fr) minmax(0,2fr)}
  .rail-scroll {display:flex;overflow:auto;gap:6px;max-height:none;overscroll-behavior-x:contain;overscroll-behavior-y:auto}
  .boss-group {flex:none}
  .tiles {grid-auto-flow:column;grid-auto-columns:86px;grid-template-columns:none;margin:0}
}
@container (max-width:590px) {
  .sim .mode-row {grid-template-columns:1fr;gap:4px}
  .sim .mode-row>div {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}
  .sim .mode-row button {font-size:13px;padding:4px;min-height:40px;background:var(--vp-c-bg-soft);overflow-wrap:anywhere}
  .sim .mode-row button[aria-pressed=true] {background:var(--ink)}
  .sim .breakdown {grid-template-columns:1fr .8fr 1fr .75fr;gap:5px;font-size:13px;overflow-wrap:anywhere}
  .sim .bar {padding-inline:3px}
  .sim .bonuses {gap:8px}
  .sim .bonuses label {white-space:normal}
}
.sim .stages {display:flex;gap:5px;flex-wrap:wrap;margin:10px 0 13px}
.sim .stages button {flex:1 0 auto;min-height:38px;padding:7px 9px;white-space:nowrap}
.sim .stages button[aria-pressed=true] {background:var(--ink);border-color:var(--ink);color:white;box-shadow:inset 0 -3px var(--stamp)}
@container (max-width:640px) {
  .sim .stages {display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}
  .sim .stages button {white-space:normal;padding:6px 2px;font-size:13px;line-height:1.3}
  .sim .stages button:first-child,.sim .stages button:last-child {grid-column:1/-1}
}
@container (max-width:590px) {
}
</style>
