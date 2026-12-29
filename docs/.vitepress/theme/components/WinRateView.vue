<script setup>
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import { computed, nextTick, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import {withBase} from 'vitepress';
import {useBox} from '../utils/useBox';
import {towerRoster,towerOrder} from '../utils/winStats.mjs';
import { floorDates, floorLimit, towerFloor } from '../utils/winFloors.mjs';
import { useDomainI18n } from '../utils/domainI18n';
import { caveNames as caves } from '../utils/undergroundThemes.mjs';
import targets from '../../data/win-targets.json';
import reference from '../../data/win-reference.json';
import meta from '../../data/meta.json';
import index from '../../data/pokemon-index.json';
import { useLocale, isMegaPokemon } from '../utils/i18n';
import PokedexSprite from './PokedexSprite.vue';
import SimSearch from './SimSearch.vue';
import SimArena from './SimArena.vue';
import SimModes,{choices as modeChoices} from './SimModes.vue';
import BoxMoveSettings from './BoxMoveSettings.vue';
import SimMoves from './SimMoves.vue';
import {isGenesectDrive} from '../utils/challengeForms.mjs';
import {receiveTeam,guideSettings} from '../utils/teamSimulation.mjs';
import {chooseTaste,tasteSelection,singleLevels,splitLevels,overTasteCap,
  displayedBoost,tastePercent,tasteDecrease,tasteText,tasteParts} from '../utils/tasteOptions.mjs';
import {receiveWorldTeam} from '../utils/worldBossTransfer.mjs';
import {effectiveSwitch,partyIssue} from '../utils/boxTeam/party.mjs';
import BlocReport from './BlocReport.vue';
import EliteBattleReport,{battleRate} from './EliteBattleReport.vue';
import RouteReport from './RouteReport.vue';
import ClimbReport from './ClimbReport.vue';

import {canBeShiny} from '../utils/specialForms.mjs';
import { available, battleEnvironment, battlePlan, challengeStage, challengeRosters, climbing, defaultMember, modeLimit, sameBuild, validMember } from '../utils/winModes.mjs';
const { t, pokeName, regionName, typeName, isEn, localePath } = useLocale();
const { trUgTheme } = useDomainI18n();
const chooserOpen=ref(false),selected=ref(0),report=ref(null);
const mode=ref('elite'),target=ref(150),stage=ref(0),tier=ref(0),night=ref(false),region=ref(''),filter=ref('');
const incoming=shallowRef(null),receiveError=ref('');
const guided=computed(()=>incoming.value?.screen===mode.value);
const switchSetting=ref(true);
const sourceResult=shallowRef(null),loadingOriginal=ref(false);
let originalKey;
const runs=ref(100),seed=ref(2026),query=ref(''),flavor=ref('atk'),boost=ref(1),targetDmg=ref(20000),shinyFoe=ref(false);
const member=defaultMember,team=ref([248,94,212,47,442,130].map(id=>member(id)));
const enemies=ref([member(150)]),enemyQuery=ref('');
const modeName=computed(()=>{const [,zh,en]=modeChoices.find(([k])=>k===mode.value);return t(zh,en);});
const isFloor=computed(()=>climbing.includes(mode.value));
const climbs=ref(Object.fromEntries(climbing.map(key=>[key,{forecast:true,start:1,end:5}])));
const climb=computed(()=>climbs.value[mode.value]);
const forecast=computed(()=>isFloor.value&&climb.value.forecast);
const caveStart=ref(1);
const fromFloor=computed(()=>forecast.value?(mode.value==='underground'?caveStart.value:1):climb.value.start);
const floorLabel=computed(()=>forecast.value
  ?t('从第 '+fromFloor.value+' 层出发','Start at floor '+fromFloor.value)
  :t('第 '+fromFloor.value+'–'+climb.value.end+' 层','Floors '+fromFloor.value+'–'+climb.value.end));
const dates=ref({tower:'',candy:''}),masterBall=ref(false);
const date=computed({
  get:()=>dates.value[mode.value],
  set:value=>{dates.value[mode.value]=value;}
});
const {box,members:collection,error:boxError}=useBox();
const boxMode=ref(true);
const useCollection=computed(()=>mode.value==='tower'&&boxMode.value);
const needsBox=computed(()=>useCollection.value&&!box.value);
const boxPath=computed(()=>withBase(localePath('/tools/box')));
onMounted(()=>{
  dates.value=floorDates(new Date());
  if(new URLSearchParams(location.search).get('mode')==='tower')return changeMode('tower');
  let source;
  try{
    const store=()=>window.sessionStorage;
    source=receiveWorldTeam(location.search,store)??receiveTeam(location.search,store);
  }catch(error){
    if(!(error instanceof DOMException))throw error;
    receiveError.value=t('无法读取本标签页的队伍，请允许站点存储后从配队页重新打开。','Cannot access the team in this tab. Allow site storage and reopen from the guide.');
    return;
  }
  if(!source)return;
  if(source.error){
    receiveError.value=source.error==='expired'
      ?t('队伍已读取或已失效，请从配队页重新打开。下方为独立模拟。','This team was already opened or has expired. Reopen it from the guide. The standalone simulator is shown below.')
      :t('队伍或对战条件无效，请返回配队页重新生成。下方为独立模拟。','Invalid team or battle settings. Generate a new plan in the guide. The standalone simulator is shown below.');
    return;
  }
  incoming.value=source;
  resetTeam();
});
function resetTeam(){
  stop();
  const {screen,request:q}=incoming.value;
  mode.value=screen;
  stage.value=q.encounter==='chroma'?6:inChallenge.value?q.tier:0;
  tier.value=q.tier??0;
  target.value=q.target;
  night.value=q.night;
  switchSetting.value=q.autoSwitch;
  runs.value=q.runs;
  seed.value=q.seed;
  shinyFoe.value=!!q.shinyFoe;
  masterBall.value=!!q.masterBall;
  if(screen==='candy')date.value=q.date;
  if(screen==='underground')caveStart.value=q.fromFloor;
  if(screen==='bloc')flavor.value=q.flavor;
  if(screen==='worldboss'){targetDmg.value=q.targetDmg;boost.value=q.boost;}
  if(isFloor.value)climb.value.forecast=true;
  team.value=structuredClone(q.team);
  selected.value=0;chooseSlot(-1);
  chooserOpen.value=false;filter.value='';region.value='';
  originalKey=situation.value;
  if(sourceResult.value){
    result.value=sourceResult.value;
    originalResult.value=true;
    remember();
  }else start(true);
}
const dated=computed(()=>mode.value==='tower'||mode.value==='candy');
const timed=computed(()=>mode.value==='bloc'||mode.value==='worldboss');
const startTypes=computed(()=>mode.value==='tower'&&date.value&&Number.isInteger(fromFloor.value)&&fromFloor.value>0
  ? towerFloor(fromFloor.value,date.value).theme.map(k=>typeName(k)).join(' / ') : '');
const isRoster=computed(()=>['elite','mega','chapterRaid','bloc'].includes(mode.value));
const inChallenge=computed(()=>Object.hasOwn(challengeRosters,mode.value));
const sharedBattle=computed(()=>inChallenge.value||['chapterRaid','league','worldCatch'].includes(mode.value));
// Other reports keep their own summary and cards around the same setup controls.
const SetupOnly=(_, {slots})=>slots.setup();
const stageLabels=computed(()=>[
  match.value?.roam?t('游走捕捉','Roaming capture'):t('普通捕捉','Normal capture'),
  ...['I','II','III','IV','V'].map(n=>t('精英 ','Elite ')+n),
  t('异色捕捉','Shiny capture')
]);
const maxTeam=computed(()=>modeLimit(mode.value));
const choices=computed(()=>challengeRosters[mode.value] ?? available[mode.value]);
const match=computed(()=>choices.value.find(x=>x.id===target.value)||choices.value[0]);
function stageFor(row,n){
  if(n===6&&guided.value&&incoming.value.request.encounter==='chroma'&&
    row.id===incoming.value.request.target&&isGenesectDrive(row.id))return {mode:'chroma',tier:0};
  return challengeStage(row,n);
}
const battle=computed(()=>inChallenge.value?stageFor(match.value,stage.value):{mode:mode.value,tier:tier.value});
const battleMode=computed(()=>battle.value?.mode);
const regionFor=b=>b.region || targets.regions.find(r=>index[b.id]?.num<=r.dex[1])?.key || 'other';
const filtered=computed(()=>{
  const q=filter.value.trim().toLowerCase().replace(/^#/,'');
  return choices.value.filter(b=>(!region.value||regionFor(b)===region.value) && (!q||String(b.id)===q||String(index[b.id].num)===q||index[b.id].nameZh.includes(q)||index[b.id].nameEn?.toLowerCase().includes(q)));
});
const regions=computed(()=>targets.regions.filter(r=>choices.value.some(x=>regionFor(x)===r.key)));
const grouped=computed(()=>regions.value.map(r=>({key:r.key,items:filtered.value.filter(b=>regionFor(b)===r.key)})).filter(g=>g.items.length));
const stats=computed(()=>[['atk',t('物攻','Atk')],['spa',t('特攻','SpA')],['def',t('物防','Def')],['spd',t('特防','SpD')],['spe',t('速度','Spe')]]);
const tint=id=>({'--element':meta.types[index[id].types[0]].color});
const statName=k=>stats.value.find(x=>x[0]===k)?.[1];
const flavors=computed(()=>({atk:t('辣','Spicy'),spa:t('涩','Dry'),def:t('酸','Sour'),spd:t('苦','Bitter'),spe:t('甜','Sweet')}));
const tastes=computed(()=>team.value.map(tasteSelection));
function changeTaste(i,field,value){
  team.value[i]=chooseTaste(team.value[i],field,value);
}
const blockCount=n=>t(n+' 颗',n===1?'1 block':n+' blocks');
const loanLabel=m=>m.eliteGuest||m.source==='loan'?t('借入','Loan'):'';
const bonusLabel=m=>{
  if(!m.shiny)return '';
  if(mode.value==='worldboss')return t('固定 +10%','Fixed +10%');
  return m.shinyBonus===''?'':t('图鉴 +','Dex +')+(m.shinyBonus??0)+'%';
};
const reserveLabel=m=>[pokeName(m.id),bonusLabel(m),tasteText(m,statName)].filter(Boolean).join(' ');
const statLabel=m=>{
  const taste=mode.value==='worldboss'?'':tasteText(m,statName);
  return [loanLabel(m),pokeName(m.id),'Lv.'+m.level,'R'+m.rank,m.shiny&&'★ '+bonusLabel(m),
    taste&&t('口味 ','Taste ')+taste].filter(Boolean).join(' ');
};
const bossName=b=>{
  if(guided.value&&b.id===incoming.value.request.target&&incoming.value.request.forme)return pokeName(incoming.value.request.forme);
  if(mode.value==='tower')return startTypes.value||t('本周主题','Weekly theme');
  if(mode.value==='underground')return trUgTheme(caves[b.id])+' · '+b.types.map(k=>typeName(k)).join(' / ');
  if(mode.value==='candy')return typeName(b.id);
  if(mode.value==='league')return regionName(b.region);
  if(mode.value==='chapter')return t('第','Ch. ')+b.id+t('章 · ',' · ')+(isEn.value?b.english:b.name);
  if(mode.value==='duel')return enemies.value.length===1?pokeName(enemies.value[0].id):t(enemies.value.length+' 只对手',enemies.value.length+' opponents');
  return pokeName(b.id);
};
const label=computed(()=>modeName.value+' · '+bossName(match.value)
  +(inChallenge.value?' · '+stageLabels.value[stage.value]:'')
  +(mode.value==='league'?' · '+t('精英 ','Tier ')+battle.value.tier:'')
  +(isFloor.value?' · '+floorLabel.value:''));
const opponents=computed(()=>{
  const row=match.value;
  if(guided.value&&mode.value==='league')return battlePlan(request.value).groups.map(g=>{
    const m=g.team.at(-1);
    return [m.id,m.level];
  });
  if(request.value.forme)return [[request.value.forme,row.level||100]];
  if(mode.value==='chapter')return row.team;
  if(mode.value==='league')return row.chapters.map(ch=>[targets.gyms.find(g=>g.id===ch).team.at(-1)[0],100]);
  if(mode.value==='duel')return enemies.value.map(m=>[m.id,m.level]);
  if(isFloor.value)return [];
  if(mode.value==='bloc')return [[row.id,targets.bloc.steps[0].lv]];
  return [[['elite','chroma','mega'].includes(battleMode.value)?row.eliteId:row.id,row.level||100]];
});
const arenaTitle=computed(()=>isFloor.value?modeName.value:bossName(match.value));
const arenaSubtitle=computed(()=>isFloor.value?bossName(match.value)+' · '+floorLabel.value:modeName.value+(inChallenge.value?' · '+stageLabels.value[stage.value]:mode.value==='league'?' · '+t('精英 ','Tier ')+battle.value.tier:mode.value==='bloc'?' · 150 s':''));
const environment=computed(()=>battleEnvironment(battleMode.value,match.value,night.value));
const weather=computed(()=>({psyche:t('精神场地','Psychic Terrain'),blizzard:t('暴风雪','Blizzard'),storm:t('雷暴','Storm'),snow:t('下雪','Snow'),sun:t('晴天','Sun'),ash:t('火山灰','Ash'),rain:t('下雨','Rain'),gale:t('强风','Gale'),breeze:t('微风','Breeze'),fog:t('雾','Fog'),sand:t('沙暴','Sand')})[environment.value.weather]||t('无天气加成','Clear'));
const hint=computed(()=>({
  zone:t('无捕捉增益时，胜后捕捉率为 3/255（约 1.18%）。僵局按双方全队剩余 HP 比例判定，倒下的成员仍计入总 HP 上限。','Base catch chance on a win is 3/255 (about 1.18%). Stalemates compare remaining HP as a share of team maximum HP, including fainted members.'),
  roam:t('胜后默认有 4% 的捕捉机会。持有大师球时会消耗一颗并捕获。','Catch chance on a win is 4%. An available Master Ball is consumed for a guaranteed catch.'),
  chroma:t('从首次胜利起，每次击败投 1 球，捕获率 1%。','Every win, including the first, gives one throw at a 1% catch chance.'),
  elite:t('选择首领和阶数。超过对手阶数的部分按 10% 计入。','Choose a boss and tier. Excess ranks count at 10%.'),
  mega:t('普通捕捉按精英 1 阶估算，击败后捕捉率 1%。','Normal capture uses Elite I. Catch chance on a win: 1%.'),
  chapterRaid:t('只计算单次遭遇的击败率，未计入出现率和进化石掉落。','Single encounter only. Spawn and drop rates are excluded.'),
  league:t('每战前回复全队，连续赢下所有场次才算通关。','Your team heals before each battle. Win all battles to clear.'),
  chapter:t('按原版引擎生成的 12 条路线抽样，保留训练家队伍和回复点。全程固定等级，不捕捉入队。','Samples 12 engine-generated routes with trainer parties and healing stops. No leveling or recruiting.'),
  bloc:t('连战至全员倒下或 150 秒结束。原版同日同队的结果固定，这里用不同种子估计波动。','Runs end at a team knockout or 150 seconds. The game fixes the result for a given day and team. Here each trial uses a different seed.'),
  worldboss:t('按队伍攻击力计算 20–80 秒的个人输出。护盾战中异色固定加成 10%，不受图鉴、口味影响。','Personal damage over 20–80 seconds based on party power. The shield uses a fixed 10% shiny bonus and ignores dex and taste.'),
  worldCatch:t('按起始之间的阿尔宙斯计算光环和反击，胜后捕捉率 1%。','Uses the Hall of Origin encounter, including aura and counters. Catch chance on a win is 1%.'),
  tower:t('按 UTC 周固定对手。从满血开始，体力跨层保留。','Opponents follow the UTC week. Start at full HP and carry damage between floors.'),
  candy:t('工厂从第 1 层开局。按巴黎日期和属性生成对手，每逢 5 的倍数层只领奖并回复全队。','Factory runs start at floor 1. Foes depend on the Paris date and type. Every fifth floor gives a reward and heals your party without a fight.'),
  underground:t('按六个地区均已通关估算，每场单独抽取对手和营地，守卫战前全队回复。','Each trial draws opponents and camps with all six regions cleared. The party heals before guards.'),
  duel:t('按单打训练赛计算，自动选择出战队员。传说对手可正常击败。','Single battle with automatic team selection. Legendary opponents can be knocked out.'),
})[battleMode.value] || '');
const climbHint=computed(()=>forecast.value
  ?mode.value==='underground'
    ?t('从已解锁的起始层连续挑战，直到战败或通过第 1,000 层。','Choose an unlocked start and continue until defeat or floor 1,000 is cleared.')
    :t('连续挑战到战败，模拟最多计算到第 1,000 层。','Run until defeat. The simulator stops at floor 1,000.')
  :t('区间试算假设从起始层满血出战，包含首尾两层，不计此前战斗的消耗。','Range tests include both endpoints and assume full HP at the start, ignoring damage from earlier floors.'));
const validRef=computed(()=>sameBuild&&battleMode.value==='zone');
const fields=computed(()=>({...battle.value,target:target.value,night:environment.value.night,runs:runs.value,seed:seed.value,
  ...(isFloor.value?{fromFloor:fromFloor.value,...(forecast.value?{}:{toFloor:climb.value.end})}:{}),
  ...(dated.value?{date:date.value}:{}),
  ...(battleMode.value==='roam'?{masterBall:masterBall.value}:{}),
  ...(mode.value==='bloc'?{flavor:flavor.value}:{}),
  ...(mode.value==='worldboss'?{targetDmg:targetDmg.value,boost:boost.value}:{}),
  ...(mode.value==='chapterRaid'?{shinyFoe:shinyFoe.value}:{}),
  ...(mode.value==='duel'?{enemies:enemies.value}:{})}));
const setting=computed(()=>guided.value?guideSettings(incoming.value.request,fields.value,switchSetting.value):fields.value);
const request=computed(()=>{
  if(useCollection.value)return {...setting.value,team:collection.value,autoSwitch:box.value?.autoSwitch??true};
  const members=team.value.slice(0,maxTeam.value);
  const party=mode.value==='worldboss'
    ?members.map(({id,level,rank,shiny})=>({...defaultMember(id,level),rank,shiny,shinyBonus:10}))
    :members;
  return {...setting.value,team:party};
});
const autoSwitch=computed(()=>effectiveSwitch(mode.value,request.value.autoSwitch));
const situation=computed(()=>JSON.stringify({...setting.value,night:!timed.value&&environment.value.night,autoSwitch:autoSwitch.value}));
const unovaNight=computed(()=>!guided.value&&mode.value==='league'&&target.value==='unova'&&night.value);
const battleSettings=computed(()=>[
  request.value.date&&request.value.date+' '+(mode.value==='tower'?'UTC':t('巴黎','Paris')),
  !timed.value&&(request.value.night?t('夜晚','Night'):t('白天','Day')),
  !timed.value&&weather.value,
  unovaNight.value&&t('N 使用白天阵容','Daytime roster for N'),
  battleMode.value==='roam'&&(request.value.masterBall?t('有大师球','Master Ball'):t('无大师球','No Master Ball')),
  mode.value==='chapterRaid'&&(request.value.shinyFoe?t('异色对手','Shiny foe'):t('普通色对手','Regular foe')),
  inChallenge.value&&!request.value.forme&&opponents.value[0][0]!==target.value&&pokeName(opponents.value[0][0]),
  mode.value==='bloc'&&(request.value.flavor==='all'?t('全口味','All tastes'):t('口味 ','Taste ')+statName(request.value.flavor)),
  mode.value==='worldboss'&&t('目标伤害 ','Damage goal ')+count(targetDmg.value)+' · ×'+boost.value,
  mode.value==='duel'&&enemies.value.length>1&&enemies.value.map(m=>pokeName(m.id)).join(' / '),
  mode.value==='tower'&&(useCollection.value?t('我的 Box','My Box'):t('手动试队','Manual team')),
  t('种子 ','Seed ')+request.value.seed
].filter(Boolean));
const settings=computed(()=>timed.value?battleSettings.value:
  [...battleSettings.value,autoSwitch.value?t('自动换人开','Auto-switch on'):t('自动换人关','Auto-switch off')]);
const roster=computed(()=>mode.value==='tower'?towerRoster(request.value.team,fromFloor.value):null);
const opening=computed(()=>roster.value?[...towerOrder(roster.value,fromFloor.value)]:null);
const ready=computed(()=>opening.value?.slice(0,maxTeam.value).map(({index})=>request.value.team[index])??request.value.team);
const performanceRows=computed(()=>{
  const indices=roster.value?roster.value.eligible.map(r=>r.index).filter(i=>result.value.ready[i])
    .sort((a,b)=>result.value.damage[b]-result.value.damage[a]).slice(0,12):request.value.team.map((_,i)=>i);
  return indices.map(i=>({i,m:request.value.team[i]}));
});
const referenceMatch=computed(()=>validRef.value && reference.samples.find(s=>s.mode===battleMode.value && s.target===target.value && s.tier===battle.value.tier && s.night===environment.value.night && s.seed===seed.value && s.runs===runs.value && s.team.length===team.value.length && s.team.every((m,i)=>{
  const x=team.value[i];return x.id===m.id && x.level===m.level && x.rank===m.rank && x.shiny===m.shiny && !x.taste && !x.up && !x.ban?.length && (!x.shiny || x.shinyBonus===(m.shinyBonus??0));
})));
const editing=ref(-1), findMember=ref(null);
function chooseSlot(i) {
  editing.value=i; query.value='';
  if (i>=0) nextTick(()=>findMember.value?.focus());
}
function clearTeam() { selected.value=0;team.value=[]; chooseSlot(-1); }
function remove(i) { team.value.splice(i,1);selected.value=Math.max(0,Math.min(i,team.value.length-1)); chooseSlot(-1); }
const result = ref(null), baseline = ref(null), progress = ref(null), message = ref('');
const originalResult=ref(false);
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
  if(needsBox.value)return boxError.value||t('请先导入我的 Box，或切换到手动试队。','Import My Box or switch to a manual team.');
  if(!party.length)return t('请先添加至少 1 只宝可梦。','Add at least one Pokémon.');
  if(mode.value==='underground'&&party.length<maxTeam.value&&party.some(m=>m.source==='loan'))
    return t('有借入成员时，请先补齐 3 只宝可梦。','With a loan, fill all 3 Pokémon slots before simulating.');
  if(!party.every(validMember))return t('等级须为 1 至 100，异色加成为 0% 至 20% 的偶数，口味加减属性不能相同。','Use levels 1–100, a shiny bonus of 0–20% in 2% steps, and distinct taste stats.');
  if(!Number.isInteger(seed.value)||seed.value<0||seed.value>2147483647)return t('种子须为 0 至 2147483647 的整数。','Enter a whole seed from 0 to 2147483647.');
  if(['elite','league','chroma','mega'].includes(battleMode.value) && party.filter(m=>index[m.id].legendary||index[m.id].mythical).length>1)return t('精英战最多上场 1 只传说或幻之宝可梦。','Choose at most one Legendary or Mythical.');
  if(!roster.value&&party.filter(m=>isMegaPokemon(m.id)).length>1)return t('最多上场 1 只超级进化宝可梦。','Choose at most one Mega Evolution.');
  if(party.some(overTasteCap))
    return t('带入口味的两项加成合计超过 '+targets.tasteCap+'%，请核对原值。','Imported taste bonuses exceed the combined '+targets.tasteCap+'% cap. Check the original values.');
  if(guided.value&&partyIssue(request.value.mode,party,request.value.encounter))
    return t('当前队伍有重复成员或不能同时出战的形态。','Check for duplicate members or incompatible forms.');
  if(mode.value==='duel' && (!enemies.value.length||!enemies.value.every(validMember)))return t('请添加对手并检查等级和异色加成。','Add an opponent and check levels and shiny bonuses.');
  if(dated.value&&!date.value)return t('请选择日期。','Choose a date.');
  if(isFloor.value&&!forecast.value){
    const {start,end}=climb.value;
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end>floorLimit(mode.value)||start>end)
      return t('请输入 1 到 1,000 之间的整数，结束层不能低于起始层。','Use whole floors from 1 to 1,000. End must be at least Start.');
    if(mode.value==='candy'&&start===end&&start%targets.candy.reward===0)
      return t('该层只领奖，没有战斗。请在区间内包含至少一个战斗层。','This is a reward floor. Include at least one battle floor.');
  }
  if(roster.value&&!roster.value.eligible.length)return roster.value.uniqueExcluded===party.length
    ?t('这些特殊个体都不能参加对战塔。请换用其他宝可梦。','None of these special Pokémon can enter the Tower. Choose other Pokémon.')
    :t(`没有可上阵的成员。请检查地区、特殊个体和起始等级要求（Lv.${roster.value.min}）。`,`No eligible members. Check region, special forms and the starting level requirement (Lv.${roster.value.min}).`);
  if(mode.value==='worldboss' && (!Number.isInteger(targetDmg.value)||targetDmg.value<1||targetDmg.value>1e9))return t('请输入 1 到 10 亿之间的整数伤害。','Enter a damage target between 1 and 1 billion.');
  return '';
});
function selectTarget(id){
  const next=choices.value.find(x=>x.id===id);
  if(inChallenge.value && !stageFor(next,stage.value))stage.value=0;
  target.value=id;chooserOpen.value=false;filter.value='';
  shinyFoe.value=!!next?.shinyOnly;
}
function changeMode(next){
  if(next===mode.value)return;
  // A loan belongs to the imported mode. Restore uses the untouched incoming team.
  for(const m of team.value)if(m.source==='loan'){
    delete m.source;
    delete m.eliteGuest;
  }
  selected.value=0;
  const prev=target.value;mode.value=next;filter.value='';region.value='';chooserOpen.value=false;chooseSlot(-1);
  tier.value=next==='league'?1:0;
  selectTarget(choices.value.some(x=>x.id===prev)&&isRoster.value?prev:choices.value[0].id);
}
function loadExample(){
  const example=reference.samples.find(s=>s.mode===battleMode.value && s.team.length===6);
  if(!example)return;
  filter.value='';region.value='';target.value=example.target;tier.value=example.tier;night.value=example.night;seed.value=example.seed;runs.value=example.runs;
  selected.value=0;chooseSlot(-1);team.value=example.team.map(m=>({...member(m.id),...m}));
}
function add(id) {
  if (team.value.some(m=>m.id===id)) return;
  if (editing.value>=0) {
    const next={...team.value[editing.value],id,ban:[]};
    if(mode.value==='underground'&&next.source==='loan')delete next.source;
    if(!canBeShiny(id)){next.shiny=false;next.shinyBonus=0;}
    team.value[editing.value]=next;
    chooseSlot(-1); return;
  }
  if (team.value.length>=maxTeam.value) return;
  team.value.push(member(id));selected.value=team.value.length-1;
  query.value='';
}
function move(i,by) { chooseSlot(-1);selected.value=i+by; team.value.splice(i+by,0,...team.value.splice(i,1)); }
const depthMetric=computed(()=>forecast.value||mode.value==='bloc');
const achieved=computed(()=>mode.value==='bloc'?result.value.avgStage:result.value?.depth?.mean);
const resultScore=computed(()=>depthMetric.value?floorText(achieved.value):
  sharedBattle.value?battleRate(result.value):pct(result.value.rate));
function remember(party=ready.value) {
  baseline.value={key:situation.value,label:label.value,settings:settings.value,n:result.value.n,
    score:resultScore.value,
    rate:result.value.rate,depth:achieved.value,damage:result.value.avgDamage,
    team:party.map(statLabel),pool:roster.value?.eligible.length};
}
const delta=computed(()=>{
  if(!result.value?.n||baseline.value?.key!==situation.value)return null;
  return depthMetric.value?achieved.value-baseline.value.depth:(result.value.rate-baseline.value.rate)*100;
});
const floorText=n=>mode.value==='bloc'?t(Number(n.toFixed(2))+' 次',Number(n.toFixed(2))+' advances'):t(Number(n.toFixed(2))+' 层','Floor '+Number(n.toFixed(2)));
const changeText=computed(()=>{
  const unit=mode.value==='bloc'?t('次','advances'):forecast.value?t('层','floors'):t('个百分点','pp');
  const change=Number(delta.value.toFixed(2));
  return (change>0?'+':'')+change+' '+unit;
});
const damageChange=computed(()=>t('场均伤害变化','Avg. damage change')+' '+
  (result.value.avgDamage>=baseline.value.damage?'+':'')+count(result.value.avgDamage-baseline.value.damage));
let worker;
function stop() {
  worker?.terminate(); worker=undefined; progress.value=null;loadingOriginal.value=false;
}
onBeforeUnmount(stop);
watch(request,()=>{
  if(!loadingOriginal.value||situation.value!==originalKey)stop();
  result.value=null;message.value='';
},{deep:true,flush:'sync'});
function start(original=false) {
  if (busy.value || configError.value) return;
  const input=JSON.parse(JSON.stringify(request.value));
  loadingOriginal.value=original;
  message.value=''; result.value=null; progress.value={done:0,wins:0,timeouts:0};
  function failure() {
    stop(); message.value=t('模拟未完成，请检查队伍后重试。','Simulation failed. Check the party and try again.');
  }
  try {
    const current = new Worker(new URL('../utils/winRate.worker.mjs',import.meta.url),{type:'module'});
    worker=current;
    current.onerror=()=>{ if(worker===current) failure(); };
    current.onmessage=({data})=>{
      if (worker!==current) return;
      if (data.progress) progress.value=data.progress;
      else if (data.result) {
        result.value=data.result;stop();
        originalResult.value=original;
        if(original){
          sourceResult.value=data.result;
          remember(input.team);
          if(JSON.stringify(request.value.team)!==JSON.stringify(input.team))result.value=null;
          return;
        }
        nextTick(()=>{
          report.value?.focus({preventScroll:true});
          report.value?.scrollIntoView({block:'start'});
        });
      }
      else failure();
    };
    current.postMessage(input);
  } catch { failure(); }
}
const rateTitle=computed(()=>mode.value==='worldboss'?t('达标率','Goal rate'):isFloor.value||['league','chapter'].includes(mode.value)?t('通关率','Clear rate'):t('击败率','Win rate'));
const scoreTitle=computed(()=>mode.value==='bloc'?t('平均突破','Mean advances'):forecast.value?t('平均通过至','Average clear'):rateTitle.value);
const failures=computed(()=>Object.entries(result.value?.failures||{}).sort((a,b)=>b[1]-a[1]).slice(0,5));
const count=n=>Math.round(n).toLocaleString('en-US');
</script>

<template>
  <div class="sim">
    <div v-if="receiveError" role="alert" class="notice">{{ receiveError }}</div>
    <fieldset :disabled="busy&&!loadingOriginal">
      <SimModes :mode="mode" @choose="changeMode"/>
      <div class="workspace">
        <div class="editor">
          <SimArena :mode="mode" :mode-label="modeName" :night="!timed&&environment.night" :title="arenaTitle" :subtitle="arenaSubtitle"
            :party="ready" :foes="opponents" :can-choose="isRoster" :open="chooserOpen" @toggle="chooserOpen=!chooserOpen"/>
          <aside v-if="isRoster&&chooserOpen" class="chooser" :aria-label="t('选择对手','Choose opponent')">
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
          <div class="battle">
            <div v-if="inChallenge" class="stages" role="group" :aria-label="t('挑战阶段','Challenge stage')">
              <button v-for="(name,n) in stageLabels" :key="n" type="button" :aria-pressed="stage===n"
                :disabled="!stageFor(match,n)" @click="stage=n">{{ name }}</button>
            </div>
            <div class="controls">
              <div v-if="isFloor" class="tabs" role="group" :aria-label="t('模拟目标','Simulation goal')">
                <button :aria-pressed="climb.forecast" @click="climb.forecast=true">{{ t('预计层数','Floor estimate') }}</button>
                <button :aria-pressed="!climb.forecast" @click="climb.forecast=false">{{ t('区间通关率','Range clear rate') }}</button>
              </div>
              <label v-if="mode==='chapter'">{{ t('选择章节','Chapter') }}
                <select v-model="target">
                  <optgroup v-for="reg in targets.regions" :key="reg.key" :label="regionName(reg.key)">
                    <option v-for="ch in choices.filter(x=>x.region===reg.key)" :key="ch.id" :value="ch.id">{{ bossName(ch) }}</option>
                  </optgroup>
                </select>
              </label>
              <select v-else-if="!isRoster && choices.length>1 && mode!=='duel'" v-model="target" :aria-label="mode==='underground'?t('选择洞窟','Cavern'):t('选择对手或主题','Opponent or theme')"><option v-for="b in choices" :key="b.id" :value="b.id">{{ bossName(b) }}</option></select>
              <label v-if="mode==='league'">{{ t('难度','Tier') }}<select v-model="tier"><option v-for="n in 5" :key="n" :value="n">{{ t('精英 '+n+' 阶','Elite '+n) }}</option></select></label>
              <label v-if="mode==='chapterRaid'"><input type="checkbox" v-model="shinyFoe" :disabled="match.shinyOnly"/>{{ t('异色对手','Shiny opponent') }}</label>
              <label v-if="dated">{{ mode==='tower'?t('日期 (UTC)','Date (UTC)'):t('日期 (巴黎)','Date (Paris)') }}<input type="date" v-model="date"/></label>
              <label v-if="battleMode==='roam'"><input type="checkbox" v-model="masterBall"/>{{ t('持有大师球','Master Ball available') }}</label>
              <label v-if="forecast && mode==='underground'">{{ t('起始层','Start') }}
                <select v-model="caveStart"><option v-for="n in targets.underground.starts" :key="n" :value="n">{{ n }}</option></select>
              </label>
              <template v-if="isFloor&&!forecast">
                <label>{{ t('起始层','Start') }}<input type="number" min="1" :max="floorLimit(mode)" v-model.number="climb.start"/></label>
                <label>{{ t('结束层','End') }}<input type="number" min="1" :max="floorLimit(mode)" v-model.number="climb.end"/></label>
              </template>
              <label v-if="mode==='bloc'">{{ t('当日口味','Taste') }}
                <select v-model="flavor"><option v-for="[k,v] in stats" :value="k" :key="k">{{ v }}</option><option value="all">{{ t('周末 · 全口味','Weekend · All') }}</option></select>
              </label>
              <span v-if="mode==='bloc'">{{ t('从 Lv.50 连续挑战至 R10','Start at Lv.50 and advance to R10') }}</span>
              <template v-if="mode==='worldboss'"><label>{{ t('目标伤害','Damage goal') }}<input type="number" min="1" max="1000000000" class="seed" v-model.number="targetDmg"/></label><label>{{ t('倍率','Boost') }}<select v-model="boost"><option v-for="n in [1,1.5,2]" :value="n" :key="n">×{{ n }}</option></select></label></template>
              <label v-if="guided&&['elite','candy','worldCatch'].includes(incoming.request.mode)"><input type="checkbox" v-model="switchSetting"/>{{ t('自动替换','Auto-switch') }}</label>
              <span v-if="!timed&&environment.fixed">{{ environment.night?t('固定夜晚','Fixed night'):t('固定白天','Fixed day') }}</span>
              <select v-else-if="!timed" v-model="night" :aria-label="t('时段','Time')"><option :value="false">{{ t('白天','Day') }}</option><option :value="true">{{ t('夜晚','Night') }}</option></select><span v-if="!timed">{{ weather }}</span>
            </div>
            <small v-if="mode==='league'" class="hint">{{ t('各战末位对手','Last opponent in each battle') }}</small>
            <div v-if="opponents.length && !isRoster && !timed && mode!=='worldCatch' && mode!=='duel'" class="opponents"><div v-for="([id,lv],i) in opponents" :key="i" class="foe"><PokedexSprite :mon-id="id" alt=""/><div><b>{{ pokeName(id) }}</b><small>Lv.{{ lv }} · {{ (isEn ? index[id].types : index[id].typesZh).join(' / ') }}</small></div></div></div>
            <div v-if="mode==='duel'">
              <div class="enemy-row" v-for="(m,i) in enemies" :key="i"><PokedexSprite :mon-id="m.id" alt=""/><b>{{ pokeName(m.id) }}</b><label>Lv.<input v-model.number="m.level" type="number" min="1" max="100"/></label><select v-model="m.rank" :aria-label="t('对手进阶','Enemy rank')"><option v-for="r in 6" :key="r" :value="r-1">R{{ r-1 }}</option></select><label v-if="canBeShiny(m.id)"><input type="checkbox" v-model="m.shiny"/>{{ t('异色','Shiny') }}</label><label v-if="m.shiny">{{ t('异色加成','Shiny bonus') }} +<input type="number" min="0" :max="targets.dexMax" :step="targets.dexMax/targets.dexSteps" v-model.number="m.shinyBonus" :aria-label="pokeName(m.id)+t('对手异色加成',' opponent shiny bonus')"/>%</label><button @click="enemies.splice(i,1)">{{ t('移除','Remove') }}</button></div>
              <SimSearch v-if="enemies.length<6" v-model="enemyQuery" opponent @choose="id=>{enemies.push(member(id));enemyQuery=''}"/>
            </div>
            <small v-if="isFloor" class="hint">{{ climbHint }}</small>
            <small v-else-if="battleMode==='zone'&&!stageFor(match,1)&&!stageFor(match,6)" class="hint">{{ t('本模拟器的卡带形态只开放普通捕捉。','This simulator offers normal capture only for drive forms.') }}</small>
            <small v-else-if="mode==='worldboss'" class="hint">{{ t('异色加成固定为 10%，不计口味。','Shiny bonus fixed at 10%. Tastes are ignored.') }}</small>
            <small v-else-if="unovaNight" class="hint">{{ t('本页夜战仍按白天阵容计算，N 的末位对手为莱希拉姆。','This simulator uses the daytime roster at night. N ends with Reshiram.') }}</small>
          </div>
          <section v-if="roster" class="tower-source">
            <div class="bar">
              <div role="group" :aria-label="t('对战塔队伍来源','Tower team source')">
                <button :aria-pressed="boxMode" @click="boxMode=true">{{ t('我的 Box','My Box') }}</button>
                <button :aria-pressed="!boxMode" @click="boxMode=false">{{ t('手动试队','Manual team') }}</button>
              </div>
              <a v-if="box||!boxMode" :href="boxPath">{{ box?t('管理 Box','Manage Box'):t('导入 Box','Import Box') }} →</a>
            </div>
            <div v-if="needsBox" class="empty-box" :role="boxError?'alert':'status'">
              <p>{{ configError }}</p>
              <a :href="boxPath">{{ boxError?t('重新导入 Box','Reimport Box'):t('导入 Box','Import Box') }} →</a>
            </div>
            <template v-else>
              <div class="topline party-title"><strong>{{ t('开局备战','Opening lineup') }} · {{ ready.length }} / {{ maxTeam }}</strong>
                <b>{{ t('后备','Reserves') }} {{ count(roster.eligible.length-ready.length) }}</b>
              </div>
              <BoxBookmarkVersion v-if="boxMode && box" :box="box" />
              <div class="roster-note">
                <b v-if="boxMode">{{ t('已导入 '+count(request.team.length)+' 只',count(request.team.length)+' imported') }}</b>
                <span>{{ t('可上阵 '+count(roster.eligible.length)+' 只',count(roster.eligible.length)+' eligible') }}</span>
                <span>{{ autoSwitch?t('自动换人开','Auto-switch on'):t('自动换人关','Auto-switch off') }}</span>
              </div>
              <small class="hint">{{ t(`开局优先 Lv.${roster.min}–${roster.max}，更高等级仅补空位。每层重新选队。`,`Opening priority · Lv.${roster.min}–${roster.max}. Higher levels fill gaps. The lineup is refreshed each floor.`) }}</small>
              <div v-if="boxMode" class="party-deck">
                <div v-for="(m,i) in ready" :key="m.id" class="unit" :style="tint(m.id)" :class="{shiny:m.shiny}">
                  <span class="position">{{ i+1 }}</span><span class="rank">{{ m.shiny?'★ ':'' }}R{{ m.rank }}</span>
                  <PokedexSprite :mon-id="m.id" alt=""/><b>{{ pokeName(m.id) }}</b>
                  <small class="unit-stats"><span>Lv.{{ m.level }}</span><span v-if="m.shiny">{{ bonusLabel(m) }}</span>
                    <span v-for="part in tasteParts(m,statName)" :key="part" class="unit-taste">{{ part }}</span>
                  </small>
                </div>
              </div>
              <small v-if="roster.duplicates||roster.low||roster.excluded||roster.uniqueExcluded" class="hint">
                {{ [roster.uniqueExcluded&&t(count(roster.uniqueExcluded)+' 只特殊个体不能参加对战塔',count(roster.uniqueExcluded)+' special Pokémon cannot enter the Tower'),
                  roster.duplicates&&t('同组只保留最强，合并 '+count(roster.duplicates)+' 只',count(roster.duplicates)+' duplicates removed, strongest kept'),
                  roster.low&&t('低于 Lv.'+roster.min+' 的有 '+count(roster.low)+' 只',count(roster.low)+' below Lv.'+roster.min),
                  roster.excluded&&t('未合流地区 '+count(roster.excluded)+' 只',count(roster.excluded)+' in an unmerged region')].filter(Boolean).join(' · ') }}
              </small>
              <details v-if="roster.eligible.length>maxTeam"><summary>{{ t('查看开局后备顺序','Opening reserves') }}</summary>
                <small>{{ opening.slice(maxTeam).map(row=>reserveLabel(request.team[row.index])).join(' › ') }}</small>
              </details>
            </template>
          </section>
          <div v-if="!useCollection||incoming" class="topline party-title">
            <strong v-if="!useCollection">{{ t('出战队伍','Party') }} <span>{{ request.team.length }} / {{ maxTeam }}</span></strong>
            <div v-if="incoming" class="guide-baseline">
              <b v-if="baseline?.key===situation" class="original">{{ t('原方案','Original') }} · {{ scoreTitle }} {{ baseline.score }}</b>
              <span v-else-if="loadingOriginal">{{ t('正在计算原方案…','Simulating the original team…') }}</span>
              <span v-else-if="originalKey!==situation">{{ t('挑战条件已更改，暂不对照。','Settings changed. Comparison paused.') }}</span>
              <span v-else>{{ t('已载入推荐队伍','Guide team loaded') }}</span>
            </div>
            <div class="actions">
              <button v-if="incoming" type="button" class="restore" :disabled="loadingOriginal" @click="resetTeam">{{ t('恢复原方案','Restore original') }}</button>
              <button v-else-if="validRef" @click="loadExample">{{ t('载入示例','Load example') }}</button>
              <button v-if="!useCollection" :disabled="!team.length" @click="clearTeam">{{ t('清空队伍','Clear party') }}</button>
            </div>
          </div>
          <template v-if="!useCollection">
          <small v-if="team.length>maxTeam" class="reserve">{{ t('此玩法只计算前 '+maxTeam+' 只。其余队员保留在下方，可用上移按钮换入。','Only the first '+maxTeam+' fight. Move a reserve up to include it.') }}</small>
          <div class="party-deck" :class="{compact:maxTeam===3}">
            <button v-for="(m,i) in team" :key="i" type="button" class="unit" :style="tint(m.id)" :class="{reserveRow:i>=maxTeam,shiny:m.shiny}"
              :aria-pressed="selected===i" :aria-label="statLabel(request.team[i]??m)" @click="selected=i;chooseSlot(-1)">
              <span class="position">{{ i>=maxTeam?t('候补','Sub'):i+1 }}</span><span class="rank">{{ m.shiny?'★ ':'' }}R{{ m.rank }}</span>
              <PokedexSprite :mon-id="m.id" alt=""/>
              <b><span v-if="loanLabel(m)" class="loan-mark">{{ loanLabel(m) }}</span>{{ pokeName(m.id) }}</b>
              <small class="unit-stats">
                <span>Lv.{{ m.level }}</span><span v-if="m.shiny">{{ bonusLabel(m) }}</span>
                <template v-if="mode!=='worldboss'"><span v-for="part in tasteParts(m,statName)" :key="part" class="unit-taste">{{ part }}</span></template>
              </small>
              <BoxMoveSettings v-if="mode!=='worldboss'&&m.ban?.length" :ban="m.ban"/>
            </button>
            <button v-for="slot in Math.max(0,maxTeam-team.length)" :key="'slot'+slot" type="button" class="unit empty"
              @click="chooseSlot(-1);findMember?.focus()"><b>＋</b>{{ t('添加队员','Add member') }}</button>
          </div>
          <div v-for="(m,i) in team" v-show="selected===i" :key="i" class="member" :class="{reserveRow:i>=maxTeam}">
            <div class="slot">
              <button class="identity" :aria-label="t('替换','Replace ')+pokeName(m.id)" :aria-pressed="editing===i" @click="chooseSlot(editing===i ? -1 : i)"><b>{{ pokeName(m.id) }}</b><span>{{ t('替换','Swap') }} ⇄</span></button>
              <label>Lv.<input v-model.number="m.level" type="number" min="1" max="100" inputmode="numeric" :aria-label="pokeName(m.id)+t('等级',' level')" /></label>
              <select v-model="m.rank" :aria-label="pokeName(m.id)+t('进阶',' rank')"><option v-for="r in 6" :key="r" :value="r-1">R{{ r-1 }}</option></select>
              <label v-if="canBeShiny(m.id)"><input v-model="m.shiny" type="checkbox" />{{ t('异色','Shiny') }}</label>
              <span v-else>{{ t('仅普通色','Regular color only') }}</span>
              <select v-if="mode!=='worldboss'" class="taste-first" :value="tastes[i].first" :aria-label="pokeName(m.id)+t('喜欢的口味',' favorite flavor')" @change="changeTaste(i,'first',$event.target.value)">
                <option value="">{{ t('无口味','No taste') }}</option>
                <option v-for="[k,v] in stats" :key="k" :value="k" :disabled="k===tastes[i].second||k===tastes[i].hate">{{ flavors[k] }} · {{ v }} ↑</option>
              </select>
              <div class="actions"><button :disabled="i===0" :aria-label="t('上移','Move up ')+pokeName(m.id)" @click="move(i,-1)">↑</button><button :disabled="i===team.length-1" :aria-label="t('下移','Move down ')+pokeName(m.id)" @click="move(i,1)">↓</button><button :aria-label="t('移除','Remove ')+pokeName(m.id)" @click="remove(i)">×</button></div>
            </div>
            <div v-if="mode!=='worldboss' && (m.shiny || tastes[i].first || tastes[i].hate)" class="bonuses">
              <label v-if="m.shiny" class="dex-bonus">{{ t('异色图鉴加成','Shiny Dex bonus') }} +<input type="number" min="0" :max="targets.dexMax" :step="targets.dexMax/targets.dexSteps" v-model.number="m.shinyBonus" :aria-label="pokeName(m.id)+t('异色图鉴加成',' shiny Dex bonus')"/>%</label>
              <label v-if="tastes[i].first || tastes[i].hate">{{ t('忌口','Dislike') }}
                <select class="taste-hate" :value="tastes[i].hate" @change="changeTaste(i,'hate',$event.target.value)">
                  <option v-if="!tastes[i].hate" value="">{{ t('无','None') }}</option>
                  <option v-for="[k,v] in stats" :key="k" :value="k" :disabled="k===tastes[i].first||k===tastes[i].second">{{ flavors[k] }} · {{ v }} −{{ tasteDecrease(m) }}%</option>
                </select>
              </label>
              <template v-if="tastes[i].first">
                <label>{{ tastes[i].second?t('转喂前','Before switch'):t('同味','Favorite') }}
                  <select class="taste-level" :value="tastes[i].level" @change="changeTaste(i,'level',Number($event.target.value))">
                    <option v-if="tastes[i].level===-1" value="-1" disabled>{{ t('带入原值','Imported') }}{{ tastes[i].second?'':' · +'+tastePercent(m,tastes[i].first)+'%' }}</option>
                    <option v-for="(points,n) in singleLevels" :key="n" :value="n">{{ blockCount(n) }} · +{{ displayedBoost(points) }}%</option>
                  </select>
                </label>
                <label>{{ t('转喂','Switch to') }}<select class="taste-second" :value="tastes[i].second" :disabled="tastes[i].level===-1&&!tastes[i].second" @change="changeTaste(i,'second',$event.target.value)">
                  <option value="">{{ t('不转喂','None') }}</option>
                  <option v-for="[k,v] in stats" :key="k" :value="k" :disabled="k===tastes[i].first||k===tastes[i].hate">{{ flavors[k] }} · {{ v }} ↑</option>
                </select></label>
                <label v-if="tastes[i].second" class="split-taste">{{ t('转喂后','After switch') }}
                  <select class="taste-pair" :value="tastes[i].step" :disabled="tastes[i].level===-1" @change="changeTaste(i,'step',Number($event.target.value))">
                    <option v-if="tastes[i].step===-1" value="-1">{{ statName(tastes[i].first) }} +{{ tastePercent(m,tastes[i].first) }}% / {{ statName(tastes[i].second) }} +{{ tastePercent(m,tastes[i].second) }}%</option>
                    <option v-for="([x,y],n) in splitLevels[tastes[i].level]" :key="n" :value="n">{{ blockCount(n+1) }} · {{ statName(tastes[i].first) }} +{{ displayedBoost(x) }}% / {{ statName(tastes[i].second) }} +{{ displayedBoost(y) }}%</option>
                  </select>
                </label>
                <small v-if="tastes[i].level===-1" class="taste-help">{{ t('保留带入原值。先选择同味方块数量，再调整转喂颗数。','Imported values are preserved. Choose a starting block count to edit the switch count.') }}</small>
                <small v-else class="taste-help">{{ t('转喂时避开忌口。两项加成合计最多 +20%。','Avoid the disliked flavor when switching. Both boosts share a +20% cap.') }}</small>
              </template>
            </div>
            <p v-if="m.eliteGuest" class="hint">{{ t('借员使用全部可用招式，不能单独禁招。','Loaned Pokémon use all available moves. Their moves cannot be disabled.') }}</p>
            <SimMoves v-else-if="selected===i&&mode!=='worldboss'" :key="m.id" :member="m" @change="m.ban=$event"/>
          </div>
          <SimSearch v-if="team.length<maxTeam || editing>=0" v-model="query" ref="findMember" :team="team" @choose="add">
            <div v-if="editing>=0" class="topline"><b>{{ t('替换','Replace ') }}{{ pokeName(team[editing].id) }}</b><button @click="chooseSlot(-1)">{{ t('取消替换','Cancel') }}</button></div>
          </SimSearch>
          </template>
          <div class="launch">
            <label>{{ t('模拟场次','Trials') }}<select v-model="runs"><option v-for="n in (guided && incoming.request.mode==='elite' && incoming.request.runs===200 ? [100,200,1000,10000] : [100,1000,10000])" :key="n" :value="n">{{ n.toLocaleString('en-US') }}</option></select></label>
            <label>{{ t('随机种子','Random seed') }}<input v-model.number="seed" class="seed" type="number" min="0" max="2147483647" inputmode="numeric" /></label>
            <button v-if="!busy" class="primary" :disabled="!!configError" @click="start()">{{ incoming&&baseline?.key===situation?t('模拟并对照','Simulate and compare'):t('开始模拟','Simulate') }}</button>
          </div>
          <details class="rules">
            <summary>{{ t('模拟规则与限制','Rules and limitations') }} · v{{ targets.version }}</summary>
            <p>{{ hint }}</p>
            <p v-if="mode!=='worldboss'">{{ t('口味按游戏显示，计算保留原始精度。转喂列表按连续换喂一种口味计算。','Taste bonuses match the game display and keep full precision for calculations. Switch options use one continuous change of flavor.') }}</p>
            <p v-if="roster">{{ t('同组保留六项能力总和最高的个体。每层和倒下后重选 6 只，优先按能力从高到低选取基准等级上下 10 级以内的成员。人数不足时，超过上限的成员按等级从低到高补位，同级先选能力总和较低的。','Keep the strongest member of each group by total stats. Each floor and after a knockout, pick up to six within 10 levels of the base level, strongest first. Fill empty slots with higher-level reserves, lowest level first, then lower total stats first.') }}</p>
            <p v-if="!useCollection&&mode!=='worldboss'">{{ t('每只异色宝可梦单独填写游戏显示的图鉴加成，范围 0% 至 20%，每档 2%。取消勾选后不计加成。','Enter each shiny Pokémon’s Dex bonus, from 0% to 20% in 2% steps. Unchecking Shiny disables it.') }}</p>
            <p v-if="useCollection">{{ t('按新一轮爬塔计算，自动换人设置、异色图鉴加成、口味和禁用招式来自本机 Box。特殊形态与异常状态可能有偏差。','A new climb uses the switch setting, shiny Dex bonuses, tastes and disabled moves from My Box. Special forms and status effects may differ in game.') }}</p>
            <p v-else>{{ t('使用相同的队伍、设置和种子可复现结果。不计树果增益。路线、特殊形态和异常状态可能与实际战斗有差异。','Use the same team, settings and seed to repeat a run. Berry buffs are excluded. Routes, special forms and status effects may differ in game.') }}</p>
          </details>
        </div>
      </div>
    </fieldset>
    <div v-if="busy" class="launch">
      <progress :value="progress.done" :max="request.runs" />{{ progress.done }} / {{ request.runs }}
      <span v-if="depthMetric && progress.done">{{ mode==='bloc'?t('平均突破','Avg. advances'):t('平均通过至','Avg. cleared') }} {{ floorText(progress.mean) }}</span>
      <span v-if="!depthMetric">{{ progress.wins }} {{ roster?t('次通关','clears'):t('胜','wins') }}</span>
      <button @click="stop(); message=t('模拟已停止。','Simulation stopped.')">{{ t('停止模拟','Stop') }}</button>
    </div>
    <div v-if="!needsBox" role="status" class="notice">{{ configError || message }}</div>
    <section v-if="result" ref="report" tabindex="-1" aria-live="polite" :aria-label="t('模拟结果','Results')" class="report">
      <div class="topline">
        <strong>{{ label }}</strong>
        <b class="samples">{{ t(count(result.n)+' 场',count(result.n)+' trials') }}</b>
        <b v-if="incoming&&baseline?.key===situation">{{ originalResult?t('原方案','Original'):t('调整后','Edited') }}</b>
        <button v-else-if="result.n&&!incoming" @click="remember()">{{ t('设为对照','Set baseline') }}</button>
      </div>
      <p v-if="result.beforeBoss!==undefined" class="hint">
        {{ t('先模拟四场野战，保留剩余 HP 和异常状态。统计仅含首领战。','Four wild battles run first. Remaining HP and status carry over. Stats cover boss battles only.') }}
        <span v-if="result.beforeBoss">{{ t('未到达首领','Did not reach the boss') }} · {{ count(result.beforeBoss) }}</span>
      </p>
      <template v-if="result.n">
        <div class="settings">
          <span v-for="item in settings" :key="item">{{ item }}</span>
        </div>
        <div v-if="!sharedBattle&&!result.depth&&!result.route&&!result.bloc" class="numbers">
          <div class="dial" :style="{'--value':width(result.rate)}"><small>{{ rateTitle }}</small><strong>{{ pct(result.rate) }}</strong></div>
          <div>
            <small>{{ isFloor?t('通关 / 战败','Clears / losses'):mode==='worldboss'?t('达标 / 未达标','Met / missed'):t('胜 / 负','Wins / losses') }}</small>
            <b>{{ count(result.wins) }} / {{ count(result.n-result.wins-result.levelStops) }}</b>
            <small v-if="result.levelStops">{{ t('等级不足未开战','Stopped by level requirement') }} {{ count(result.levelStops) }}</small>
          </div>
          <div><small>{{ t('场均伤害','Avg. damage') }}</small><b>{{ count(result.avgDamage) }}</b></div>
          <div><small>{{ timed?t('平均用时','Avg. time'):t('平均回合','Avg. rounds') }}</small><b>{{ result.avgTurns.toFixed(1) }}{{ timed?t(' 秒',' s'):'' }}</b></div>
        </div>
        <BlocReport v-if="result.bloc" :result="result" :pct="pct"/>
        <RouteReport v-if="result.route&&!sharedBattle" :mode="mode" :result="result" :pct="pct"/>
        <ClimbReport v-if="result.depth" :mode="mode" :result="result" :from-floor="fromFloor" :pct="pct"/>
        <component :is="sharedBattle?EliteBattleReport:SetupOnly" :condition="request" :stats="result" :team="ready">
          <template #member="{i}">
            <small v-if="ready[i].shiny||loanLabel(ready[i])">
              <span v-if="loanLabel(ready[i])" class="loan-mark">{{ loanLabel(ready[i]) }}</span>{{ bonusLabel(ready[i]) }}
            </small>
            <small v-if="tasteText(ready[i],statName)" class="report-taste">{{ tasteText(ready[i],statName) }}</small>
          </template>
          <template #setup>
            <div v-if="incoming&&!originalResult&&delta!==null" class="comparison">
              <span>{{ t('原方案 → 调整后','Original → Edited') }} · {{ scoreTitle }}</span>
              <b>{{ baseline.score }} → {{ resultScore }} ({{ changeText }})</b>
              <span>{{ damageChange }}</span>
            </div>
            <div v-if="baseline&&!incoming" class="comparison">
              <b v-if="delta!==null">{{ result.bloc?t('平均突破阶段变化','Change in average advances'):forecast?t('平均通过楼层变化','Change in avg. floor cleared'):t('相对对照队伍','Compared with baseline') }} {{ changeText }}</b>
              <span v-else>{{ t('设置不同，恢复以下条件后再比较。','Restore these settings to compare teams.') }}</span>
              <small v-if="delta===null">{{ baseline.label }} · {{ count(baseline.n) }} {{ t('场','trials') }} · {{ baseline.settings.join(' · ') }}</small>
              <small>{{ baseline.score }} · {{ baseline.pool?t('可上阵 '+baseline.pool+' 只 · ',baseline.pool+' eligible · '):'' }}{{ baseline.team.join(' / ') }}</small>
              <b v-if="delta!==null">{{ damageChange }}</b>
              <button @click="baseline=null">{{ t('清除对照','Clear baseline') }}</button>
            </div>
            <details class="used">
              <summary>{{ roster?t('核对开局队伍与后备','Check lineup and reserves'):t('核对出战配置','Check battle setup') }}</summary>
              <div class="lineup">
                <div v-for="(m,i) in ready" :key="i">
                  {{ statLabel(m) }}
                  <BoxMoveSettings v-if="m.ban?.length" :ban="m.ban"/>
                </div>
              </div>
              <p v-if="roster&&roster.eligible.length>maxTeam">{{ t('开局后备顺序','Opening reserves') }} · {{ opening.slice(maxTeam).map(row=>statLabel(request.team[row.index])).join(' › ') }}</p>
              <p v-if="mode==='duel'">{{ t('对手','Opponents') }} · {{ enemies.map(statLabel).join(' / ') }}</p>
              <p v-if="result.catchRate">{{ request.masterBall
                ? t('基础捕捉率不含大师球。期望次数和时间按每次获胜后使用大师球计算。','The base rate excludes Master Balls. Attempts and time assume a Master Ball on a win.')
                : t('基础捕捉率为无加成时胜后投球的成功率。期望次数按每次挑战独立、无保底估算。','The base rate is the chance of catching after a win without bonuses. Attempts assume independent runs with no pity guarantee.') }}</p>
              <p v-if="referenceMatch">{{ t(`同配置的本地引擎对照共 ${referenceMatch.runs} 场，${referenceMatch.wins} 胜，平均 ${referenceMatch.turns} 回合。`,`Local engine reference with the same setup won ${referenceMatch.wins} of ${referenceMatch.runs} battles in ${referenceMatch.turns} rounds on average.`) }}</p>
            </details>
          </template>
        </component>
        <RouteReport v-if="result.route&&sharedBattle" class="league-route" :mode="mode" :result="result" :pct="pct"/>
        <component v-if="!sharedBattle" :is="result.depth||result.route||result.bloc?'details':'div'">
          <summary v-if="result.depth||result.route||result.bloc">{{ t('队员表现与伤害统计','Party performance and damage') }}</summary>
          <div class="metrics">
            <b v-if="result.depth||result.route">{{ t('场均伤害','Avg. damage') }} {{ count(result.avgDamage) }}</b>
            <span>{{ t('伤害范围','Damage range') }} {{ count(result.min) }}–{{ count(result.max) }}</span>
            <span v-if="result.depth||result.route">{{ t('平均回合','Avg. rounds') }} {{ result.avgTurns.toFixed(1) }}</span>
            <span v-if="isFloor && (!forecast || fromFloor>1)">{{ t('平均通过层数','Avg. floors cleared per run') }} {{ result.avgStage.toFixed(2) }}</span>
            <span v-if="result.route">{{ t('场均击败数','Avg. knockouts') }} {{ result.avgCleared.toFixed(1) }}</span>
          </div>
          <small v-if="roster">{{ t('显示进入过备战队列、累计伤害最高的前 12 只。入队率按全部挑战计算。','Top 12 by total damage among members that joined the six. Entry rate uses all runs.') }}</small>
          <div class="performance">
            <article v-for="{m,i} in performanceRows" :key="i" :style="tint(m.id)">
              <PokedexSprite :mon-id="m.id" alt=""/>
              <div>
                <b><span v-if="loanLabel(m)" class="loan-mark">{{ loanLabel(m) }}</span>{{ pokeName(m.id) }}{{ m.shiny?' ★':'' }}</b>
                <small v-if="m.shiny">{{ bonusLabel(m) }}</small>
                <small v-if="tasteText(m,statName)" class="report-taste">{{ tasteText(m,statName) }}</small>
                <small>{{ t('场均伤害','Avg. damage') }} {{ count(result.damage[i]/result.n) }}</small>
              </div>
              <div class="damage-meter"><i :style="{width:width(result.damage[i]/share)}"></i></div>
              <small>{{ t('伤害占比','Share') }} <b>{{ pct(result.damage[i]/share) }}</b></small>
              <small v-if="roster">{{ t('入队率','Entry rate') }} <b>{{ pct(result.ready[i]/result.n) }}</b></small>
              <small v-else-if="mode!=='worldboss'">{{ t('存活率','Survival') }} <b>{{ pct(result.alive[i]/result.n) }}</b></small>
            </article>
          </div>
          <div v-if="isFloor&&failures.length" class="stops"><b>{{ t('未通过的楼层','Failed floors') }}</b><span v-for="[key,n] in failures" :key="key">{{ key }} · {{ n }} {{ t('场','losses') }}</span></div>
        </component>
      </template>
    </section>
  </div>
</template>

<style scoped>
.sim {
  --line:var(--pc-border-strong); --quiet:var(--vp-c-text-2);
  font-size:14px; line-height:1.55; font-variant-numeric:tabular-nums;
  container-type:inline-size; color:var(--vp-c-text-1);
}
.sim fieldset { border:0; margin:0; padding:0; min-inline-size:0 }
.sim small,.controls>span,.identity>span,.topline strong span {color:var(--quiet)}
.sim small {display:block;font-size:13px;line-height:1.5}
.sim button,.sim input:not([type=checkbox]),.sim select {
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
.sim label,.actions,.topline,.tabs,.controls,.opponents,.foe,.identity,.launch,.stops {display:flex;align-items:center;gap:8px}
.sim label {gap:5px;white-space:nowrap}
.sim .topline,.sim .launch {justify-content:space-between;margin:22px 0 10px;flex-wrap:wrap}
.sim strong {font-size:17px;font-weight:800}
.topline strong span {margin-left:6px;font-size:13px;font-weight:600}
.sim .settings,.sim .roster-note {display:flex;flex-wrap:wrap;gap:5px 16px;align-items:center;font-size:13px;color:var(--quiet);margin:0 0 10px}
.sim .roster-note b {color:var(--accent);font-size:15px}
.sim .settings span {display:flex;align-items:center;gap:6px;overflow-wrap:anywhere}
.sim .settings span::before {content:"";height:5px;width:5px;flex:none;background:var(--accent);border-radius:1px}
.sim .samples {color:var(--accent);font-size:14px;white-space:nowrap;background:var(--tint);padding:4px 10px;border-radius:6px}
.sim .lineup {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(270px,100%),1fr));gap:6px 15px;margin-top:10px}
.sim .lineup div {border-left:3px solid var(--pc-border-strong);padding-left:9px;overflow-wrap:anywhere}
.sim .used p {color:var(--quiet)}
.sim .report details+details {border-top:none;margin-top:0}
.sim details summary {margin:0;line-height:1.6}
.sim .report:focus {outline:none}
.sim .tabs {gap:0}
.sim .tabs button:first-child {border-radius:6px 0 0 6px}
.sim .tabs button:last-child {border-radius:0 6px 6px 0}
.sim .tabs button[aria-pressed=true],.sim button.primary {color:white;border-color:var(--ink);background:var(--ink)}
.sim .tabs button[aria-pressed=true]:hover,.sim button.primary:not(:disabled):hover {color:white;background:var(--stamp)}
.sim .battle {border:1px solid var(--pc-border);background:var(--pc-surface);border-radius:0 0 12px 12px;margin:0 5px;padding:13px 14px 10px}
.controls,.opponents,.stops {flex-wrap:wrap;gap:10px 14px}
.sim .controls>select:first-child {min-width:min(210px,100%);font-weight:700}
.sim .opponents {margin-top:8px;gap:6px 18px}
.foe {gap:5px;max-width:100%}
.foe b {font-size:15px}
.sim img {width:46px;height:46px;object-fit:contain;flex:none;image-rendering:pixelated;margin:0}
.sim .foe:only-child img {width:68px;height:68px}
.sim .slot {display:grid;grid-template-columns:minmax(145px,1fr) auto 66px auto minmax(115px,145px) auto;gap:10px;align-items:center;border-top:1px solid var(--pc-border);padding:6px 0}
.sim button.identity {text-align:left;border-color:transparent;background:transparent;padding:1px 4px;gap:6px;min-width:0;overflow-wrap:anywhere}
.sim .identity span:last-child {color:var(--accent);margin-left:8px}
.sim .actions {gap:5px}
.sim .slot .actions button {padding:4px;width:33px;font-size:17px}
.sim details {margin:14px 0 0;border-block:1px solid var(--pc-border);padding:10px 0}
.sim summary {cursor:pointer;color:var(--accent);font-weight:700}
.sim details .controls {margin:12px 0}
.sim p {font-size:14px;line-height:1.6;margin:8px 0}
.sim .launch {margin:12px 0 0}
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
.sim .numbers {display:grid;grid-template-columns:repeat(4,1fr);align-items:center;gap:12px;background:var(--tint);border-radius:12px;padding:14px 16px;margin-bottom:8px}
.sim .numbers strong {display:block;color:var(--accent);font-size:30px;line-height:1.3}
.numbers b {display:block;font-size:17px;margin-top:3px}
.sim .comparison {display:flex;align-items:center;flex-wrap:wrap;gap:5px 15px;margin:12px 0;padding:9px 13px;border-left:3px solid var(--accent);background:var(--vp-c-bg-soft)}
.comparison small {flex-basis:100%;overflow-wrap:anywhere}
.comparison button {margin-left:auto}
.stops {margin-top:14px}
@container (max-width:740px) {
  .sim .slot {grid-template-columns:auto 1fr auto 1fr;gap:6px;padding:8px 0}
  .sim .identity {grid-column:1/4;grid-row:1}
  .sim .slot .actions {grid-column:4;grid-row:1;justify-content:flex-end}
  .sim .slot .actions button {width:37px}
  .sim .slot label {font-size:13px}
  .sim .slot select {width:100%;padding-inline:3px;font-size:13px}
  .sim .numbers {grid-template-columns:auto 1fr 1fr}
  .sim .numbers .dial {grid-row:1/3}
  .sim .numbers>div:nth-child(2) {grid-column:2/-1}
  .sim .report .topline {position:static}
}
@container (max-width:425px) {
  .sim .slot {grid-template-columns:1fr 1fr auto}
  .sim button.identity {grid-column:1/3;gap:3px}
  .sim .slot .actions {grid-column:3}
  .sim .slot select:last-of-type {grid-column:1/4}
  .sim .controls>select:first-child {width:100%}
  .sim .launch .primary {width:100%}
  .sim .battle,.sim .numbers {padding:10px}
  .sim .topline {margin-top:16px}
  .sim .numbers b {font-size:14px}
  .sim .report .topline strong {flex-basis:100%;font-size:15px}
  .sim .numbers {grid-template-columns:auto 1fr}
  .sim .numbers .dial {grid-row:1/4}
  .sim .numbers>div:not(.dial) {display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0 5px}
  .sim .numbers small {font-size:12px}
  .sim .numbers {gap:5px 12px}
}

.bonuses,.metrics,.enemy-row {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.sim .reserve {margin:6px 0 10px}
.sim .reserveRow {background:var(--vp-c-bg-soft);border-left:3px solid var(--line)}
.sim .bonuses {gap:8px 15px;background:var(--tint);padding:7px 9px;margin-bottom:8px;border-radius:5px;font-size:13px}
.sim .bonuses input[type=number] {width:73px}
.sim .bonuses label {gap:4px;min-width:0;max-width:100%}
.sim .bonuses select {padding-inline:6px;max-width:100%;font-variant-numeric:tabular-nums}
.sim .bonuses .split-taste {font-weight:600;color:var(--accent)}
.sim .bonuses .taste-help {flex-basis:100%;grid-column:1/-1;color:var(--quiet);font-size:12px;line-height:1.5}
@container (max-width:590px) {
  .sim .bonuses {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .sim .bonuses label {white-space:normal}
  .sim .bonuses label:not(.dex-bonus) {flex-direction:column;align-items:stretch}
  .sim .bonuses :is(.dex-bonus,.split-taste) {grid-column:1/-1}
  .sim .bonuses select {width:100%;font-size:13px}
}
@container (max-width:360px) {
  .sim .bonuses {grid-template-columns:minmax(0,1fr);padding-inline:3px}
  .sim .bonuses select {font-size:12px;padding-inline:3px}
}
.sim .metrics {margin:10px 0;gap:6px 18px}
.sim .league-route {margin-top:16px}
/* The shared dial already shows the League clear rate and counts. */
.sim .league-route :deep(.overview>div:first-child) {display:none}
.sim .league-route :deep(.overview) {grid-template-columns:repeat(2,minmax(0,1fr))}
.sim .stages {display:flex;gap:5px;flex-wrap:wrap;margin:0 0 10px}
.sim .stages button {flex:1 0 auto;min-height:38px;padding:7px 9px;white-space:nowrap}
.sim .stages button[aria-pressed=true] {background:var(--ink);border-color:var(--ink);color:white;box-shadow:inset 0 -3px var(--stamp)}
@container (max-width:640px) {
  .sim .stages {display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}
  .sim .stages button {white-space:normal;padding:6px 2px;font-size:13px;line-height:1.3}
  .sim .stages button:first-child,.sim .stages button:last-child {grid-column:1/-1}
}
.sim .performance {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(265px,100%),1fr));gap:10px;margin-top:15px}
.performance article {border:1px solid var(--pc-border);border-radius:10px;background:var(--pc-surface);padding:10px 14px;display:grid;grid-template-columns:1fr auto;align-items:center;gap:5px 8px}
.performance article>div:first-of-type {grid-column:1/-1;grid-row:1;padding-left:58px;overflow-wrap:anywhere}
.sim .performance img {grid-column:1;grid-row:1;width:50px;height:50px;border-radius:50%;background:color-mix(in srgb,var(--element) 18%,transparent)}
.damage-meter {grid-column:1/-1;background:var(--tint);border-radius:6px;height:8px;overflow:hidden}
.damage-meter i {display:block;height:100%;background:linear-gradient(90deg,var(--element),color-mix(in srgb,var(--element) 55%,var(--accent)))}
.performance small b {color:var(--vp-c-text-1)}
.sim .editor {min-width:0}
.sim .original {color:var(--accent)}
.sim .guide-baseline {font-size:14px;margin-right:auto}
.sim .party-title {gap:8px 16px}
.sim .member :deep(details.moves) {border:0;margin:0;padding:3px 0 5px}
.sim .member :deep(details.moves summary) {padding:0;font-size:13px}
.sim .unit :deep(.box-move-setting) {max-width:100%;font-size:12px;overflow-wrap:anywhere;white-space:normal}
.sim .workspace {min-width:0}
.sim .chooser {margin-top:12px;border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--pc-surface)}
.rail-filter {display:grid;gap:8px;grid-template-columns:minmax(100px,1fr) minmax(0,3fr);margin-bottom:8px}
.rail-scroll {display:grid;overflow:auto;gap:12px;max-height:min(340px,50dvh);overscroll-behavior:contain;scrollbar-width:thin;padding:3px 5px 5px}
.boss-group {min-width:0}
.boss-group>b {display:block;color:var(--accent);margin:0 0 4px 5px}
.tiles {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(88px,100%),1fr));gap:5px}
.sim .tiles button {display:flex;align-items:center;flex-direction:column;gap:2px;line-height:1.25;font-size:12px;padding:4px;overflow-wrap:anywhere}
.sim .tiles button[aria-pressed=true] {background:var(--tint);border-color:var(--accent);color:var(--accent);box-shadow:inset 0 -2px var(--accent)}
.sim .hint {margin-top:7px}
.sim .party-title {margin:15px 0 10px}
.sim .party-title strong::before {content:"";display:inline-block;width:10px;height:16px;background:var(--accent);border-radius:2px;margin-right:8px;vertical-align:-2px;transform:skew(-13deg)}
.party-deck {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px}
.party-deck:has(>:nth-child(7)) {grid-template-columns:repeat(5,minmax(0,1fr))}
.party-deck.compact:not(:has(>:nth-child(4))) {grid-template-columns:repeat(3,minmax(0,1fr))}
.tower-source {margin:14px 0}
.tower-source .bar,.tower-source [role=group] {display:flex;flex-wrap:wrap;align-items:center;gap:7px}
.tower-source a {margin-left:auto;color:var(--accent);font-weight:650}
.tower-source .bar button[aria-pressed=true] {background:var(--ink);color:#fff}
.tower-source p {font-size:14px;line-height:1.6;margin:10px 0 4px}
.empty-box {background:var(--tint);border:1px dashed var(--line);border-radius:10px;text-align:center;padding:22px;margin:12px 0}
.empty-box p {margin:4px auto 10px}
.sim :is(button,div).unit {display:flex;flex-direction:column;position:relative;justify-content:center;align-items:center;padding:8px 4px;border-radius:12px;background:linear-gradient(155deg,var(--pc-surface),var(--tint));border-color:var(--pc-border);box-shadow:0 2px var(--pc-border);min-height:110px;gap:2px}
.sim button.unit[aria-pressed=true] {border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent),0 2px var(--accent);background:var(--tint)}
.sim .unit[style] {background:radial-gradient(ellipse at 50% 32%,color-mix(in srgb,var(--element) 26%,transparent),transparent 67%),var(--pc-surface)}
.sim .unit[style]::after {content:"";position:absolute;bottom:0;width:32%;height:3px;border-radius:3px;background:var(--element)}
.sim .unit img {height:65px;width:76px;margin:0;filter:drop-shadow(0 3px 0 #17385520)}
.sim .unit b {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sim .unit b:has(.loan-mark) {white-space:normal;overflow-wrap:anywhere;line-height:1.25}
.sim .report-taste {font-variant-numeric:tabular-nums;line-height:1.45}
.sim .unit small {font-size:12px;color:var(--quiet)}
.sim .unit .unit-stats {display:flex;justify-content:center;flex-wrap:wrap;gap:0 5px;max-width:100%;line-height:1.35}
.unit-stats span {white-space:nowrap}
.unit-stats .unit-taste {flex:1 0 100%;font-size:11px}
.sim .unit .rank,.position {position:absolute;top:6px;right:7px;font-size:11px;font-weight:750;color:var(--quiet)}
.sim .shiny .rank {color:var(--pc-warn)}
.sim .loan-mark {font-size:11px;color:var(--accent);margin-right:4px}
.sim .position {right:auto;left:7px;border-radius:5px;padding:2px 5px;color:var(--accent);background:var(--tint)}
.sim .unit[aria-pressed=true] .position {background:var(--ink);color:white}
.sim .unit.empty {border:1px dashed var(--line);background:transparent;color:var(--quiet);box-shadow:none;font-size:13px}
.sim .unit.empty b {font-size:25px;line-height:1}
.sim .member {margin:11px 0;padding:5px 10px;background:var(--tint);border-radius:10px}
.sim .member .slot {border-top:0}
.sim .unit.reserveRow {background:var(--vp-c-bg-soft);border-style:dashed}
.sim .reserveRow img {opacity:.55}
.sim .member .identity span:last-child {font-size:13px;white-space:nowrap}
.sim .launch {border-radius:12px;padding:12px 16px;background:#102846;color:#fff;gap:10px}
.sim .launch select,.sim .launch input.seed {background:#f9fbff;color:#153656;border-color:transparent}
.sim .launch :is(button,input,select):focus-visible {outline-color:#ffda79}
.sim .launch button.primary {background:#ffda79;color:#102846;box-shadow:inset 0 -3px #dc9441;font-size:16px;min-width:180px;border:0;border-radius:9px}
.sim .launch button.primary::before {content:"▶";margin-right:9px;font-size:13px}
.sim .launch button.primary:not(:disabled):hover {background:#ffe6a6;color:#102846}
.sim .launch button:not(.primary) {color:var(--vp-c-text-1)}
.sim .report {scroll-margin-top:80px;border-top:0}
.sim .report .topline {border-bottom:3px solid var(--accent)}
.sim .numbers .dial {position:relative;display:grid;place-content:center;aspect-ratio:1;width:105px;background:conic-gradient(var(--accent) var(--value),var(--pc-border) 0);border-radius:50%;text-align:center}
.dial::before {content:"";position:absolute;inset:8px;background:var(--pc-surface);border-radius:50%}
.sim .dial :is(small,strong) {position:relative;font-size:13px}
.sim .dial strong {font-size:21px}
@container(max-width:760px){
  .party-deck,.party-deck:has(>:nth-child(7)) {grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
  .sim .unit img {width:58px;height:58px}
  .sim .unit .loan-mark {display:block;margin-right:0}
  .sim button.unit {min-height:98px;font-size:13px}
  .sim .party-title strong {font-size:15px}
  .sim .guide-baseline {font-size:13px}
  .sim .party-title {gap:6px 10px}
  .sim .party-title .actions button {padding:5px 7px;font-size:13px}
  .sim .controls label {max-width:100%}
  .sim .slot .actions {gap:3px}
  .sim .launch .primary {flex:auto}
}
@container(max-width:430px){
  .sim .report {scroll-margin-top:119px}
  .sim .launch {justify-content:center}
  .sim .launch .primary {width:100%}
  .sim .unit img {margin-top:7px}
  .sim .member {padding:2px 5px}
  .sim .member .slot .actions button {width:31px}
  .sim .launch label {justify-content:space-between;width:100%}
  .sim .launch select {width:130px}
}
</style>
