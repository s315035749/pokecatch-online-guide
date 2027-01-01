<script setup>
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import { computed, nextTick, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import {withBase} from 'vitepress';
import {boxMessage,matchesKana} from '../utils/ja-sim.mjs';
import {useBox} from '../utils/useBox';
import {towerRoster,towerOrder} from '../utils/winStats.mjs';
import { floorDates, floorLimit, towerFloor } from '../utils/winFloors.mjs';
import { useDomainI18n } from '../utils/domainI18n';
import { caveNames as caves } from '../utils/undergroundThemes.mjs';
import targets from '../../data/win-targets.json';
import rules from '../../data/win-rules.json';
import reference from '../../data/win-reference.json';
import meta from '../../data/meta.json';
import index from '../../data/pokemon-index.json';
import { useLocale, isMegaPokemon } from '../utils/i18n';
import PokedexSprite from './PokedexSprite.vue';
import TrainingUnit from './TrainingUnit.vue';
import TrainingRow from './TrainingRow.vue';
import SimSearch from './SimSearch.vue';
import SimArena from './SimArena.vue';
import SimModes,{choices as modeChoices} from './SimModes.vue';
import BoxMoveSettings, { moveName } from './BoxMoveSettings.vue';
import SimMoves from './SimMoves.vue';
import {isGenesectDrive} from '../utils/challengeForms.mjs';
import {receiveTeam,guideSettings} from '../utils/teamSimulation.mjs';
import {chooseTaste,tasteSelection,singleLevels,splitLevels,overTasteCap,
  displayedBoost,tastePercent,tasteDecrease,tasteText} from '../utils/tasteOptions.mjs';
import {receiveWorldTeam} from '../utils/worldBossTransfer.mjs';
import {effectiveSwitch,partyIssue} from '../utils/boxTeam/party.mjs';
import BlocReport from './BlocReport.vue';
import EliteBattleReport,{battleRate} from './EliteBattleReport.vue';
import RouteReport from './RouteReport.vue';
import ClimbReport from './ClimbReport.vue';

import {canBeShiny} from '../utils/specialForms.mjs';
import { available, battleEnvironment, battlePlan, bossOnly, challengeStage, challengeRosters, climbing, defaultMember, modeLimit, sameBuild, validMember, winModel } from '../utils/winModes.mjs';
const { t, pokeName, regionName, typeName, isEn, isJa, localePath } = useLocale();
const { trUgTheme, trTerm } = useDomainI18n();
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
const modeName=computed(()=>{const [,zh,en,,ja]=modeChoices.find(([k])=>k===mode.value);return t(zh,en,ja);});
const isFloor=computed(()=>climbing.includes(mode.value));
const climbs=ref(Object.fromEntries(climbing.map(key=>[key,{forecast:true,start:1,end:5}])));
const climb=computed(()=>climbs.value[mode.value]);
const forecast=computed(()=>isFloor.value&&climb.value.forecast);
const caveStart=ref(1);
const fromFloor=computed(()=>forecast.value?(mode.value==='underground'?caveStart.value:1):climb.value.start);
const floorLabel=computed(()=>forecast.value
  ?t('从第 '+fromFloor.value+' 层出发','Start at floor '+fromFloor.value,fromFloor.value+'階から出発')
  :t('第 '+fromFloor.value+'–'+climb.value.end+' 层','Floors '+fromFloor.value+'–'+climb.value.end,fromFloor.value+'～'+climb.value.end+'階'));
const dates=ref({tower:'',candy:''}),masterBall=ref(false);
const date=computed({
  get:()=>dates.value[mode.value],
  set:value=>{dates.value[mode.value]=value;}
});
const {box,members:collection,error:storageError}=useBox();
const boxError=computed(()=>boxMessage(storageError.value,isJa?.value));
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
    receiveError.value=t('无法读取本标签页的队伍，请允许站点存储后从配队页重新打开。','Cannot access the team in this tab. Allow site storage and reopen from the guide.','このタブのチームを読み込めません。サイトのデータ保存を許可し、編成ページから開き直してください。');
    return;
  }
  if(!source)return;
  if(source.error){
    receiveError.value=source.error==='expired'
      ?t('队伍已读取或已失效，请从配队页重新打开。下方为独立模拟。','This team was already opened or has expired. Reopen it from the guide. The standalone simulator is shown below.','このチームは読み込み済みか、有効期限が切れています。編成ページから開き直してください。下には通常のシミュレーターを表示しています。')
      :t('队伍或对战条件无效，请返回配队页重新生成。下方为独立模拟。','Invalid team or battle settings. Generate a new plan in the guide. The standalone simulator is shown below.','チームまたは対戦条件が無効です。編成ページで作り直してください。下には通常のシミュレーターを表示しています。');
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
  // Keep the team editable, but never silently run a shortened guide replay.
  if(bossOnly&&q.zoneApproach){result.value=null;return;}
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
  match.value?.roam?t('游走捕捉','Roaming capture','徘徊ポケモンの捕獲'):t('普通捕捉','Normal capture','通常捕獲'),
  ...['I','II','III','IV','V'].map(n=>t('精英 ','Elite ','エリート ')+n),
  t('异色捕捉','Shiny capture','色違い捕獲')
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
  const text=isJa?.value?filter.value.normalize('NFKC'):filter.value;
  const q=text.trim().toLowerCase().replace(/^#/,'');
  return choices.value.filter(b=>(!region.value||regionFor(b)===region.value) && (!q||String(b.id)===q||String(index[b.id].num)===q||index[b.id].nameZh.includes(q)||index[b.id].nameEn?.toLowerCase().includes(q)||(isJa?.value&&matchesKana(pokeName(b.id),q))));
});
const regions=computed(()=>targets.regions.filter(r=>choices.value.some(x=>regionFor(x)===r.key)));
const grouped=computed(()=>regions.value.map(r=>({key:r.key,items:filtered.value.filter(b=>regionFor(b)===r.key)})).filter(g=>g.items.length));
const stats=computed(()=>[['atk',t('物攻','Atk','こうげき')],['spa',t('特攻','SpA','とくこう')],['def',t('物防','Def','ぼうぎょ')],['spd',t('特防','SpD','とくぼう')],['spe',t('速度','Spe','すばやさ')]]);
const tint=id=>({'--element':meta.types[index[id].types[0]].color});
const statName=k=>stats.value.find(x=>x[0]===k)?.[1];
const flavors=computed(()=>({atk:t('辣','Spicy','からい'),spa:t('涩','Dry','しぶい'),def:t('酸','Sour','すっぱい'),spd:t('苦','Bitter','にがい'),spe:t('甜','Sweet','あまい')}));
const tastes=computed(()=>team.value.map(tasteSelection));
function changeTaste(i,field,value){
  team.value[i]=chooseTaste(team.value[i],field,value);
}
const blockCount=n=>t(n+' 颗',n===1?'1 block':n+' blocks',n+'個');
const loanLabel=m=>m.eliteGuest||m.source==='loan'?t('借入','Loan','レンタル'):'';
const fixedBonus=computed(()=>mode.value==='worldboss'?rules.shinyFoe*100:undefined);
const bonusLabel=m=>{
  if(!m.shiny)return '';
  if(fixedBonus.value!=null)return '(+'+fixedBonus.value+'%)';
  return t('图鉴 ','Dex ','図鑑 ')+(Number.isFinite(m.shinyBonus)?'+'+m.shinyBonus+'%':'—');
};
const reserveLabel=m=>[pokeName(m.id),bonusLabel(m),tasteText(m,statName)].filter(Boolean).join(' ');
const statLabel=m=>{
  const taste=mode.value==='worldboss'?'':tasteText(m,statName);
  return [loanLabel(m),pokeName(m.id),'Lv.'+m.level,'R'+m.rank,m.shiny&&'★ '+bonusLabel(m),
    taste&&t('口味 ','Taste ','味 ')+taste].filter(Boolean).join(' ');
};
const unitLabel=m=>[statLabel(m), ...(!m.eliteGuest && fixedBonus.value==null
  ? (m.ban??[]).map(k=>(m.source==='loan'?t('已禁用 ','Disabled ','無効中 '):t('禁用 ','Disable ','無効にする '))+moveName(k,t,typeName)) : [])].join(' · ');
const bossName=b=>{
  if(guided.value&&b.id===incoming.value.request.target&&incoming.value.request.forme)return pokeName(incoming.value.request.forme);
  if(mode.value==='tower')return startTypes.value||t('本周主题','Weekly theme','今週のテーマ');
  if(mode.value==='underground')return trUgTheme(caves[b.id])+' · '+b.types.map(k=>typeName(k)).join(' / ');
  if(mode.value==='candy')return typeName(b.id);
  if(mode.value==='league')return regionName(b.region);
  if(mode.value==='chapter')return t('第','Ch. ','第')+b.id+t('章 · ',' · ','章 · ')+(isJa?.value?trTerm(b.name):isEn.value?b.english:b.name);
  if(mode.value==='duel')return enemies.value.length===1?pokeName(enemies.value[0].id):t(enemies.value.length+' 只对手',enemies.value.length+' opponents','相手'+enemies.value.length+'匹');
  return pokeName(b.id);
};
const label=computed(()=>modeName.value+' · '+bossName(match.value)
  +(inChallenge.value?' · '+stageLabels.value[stage.value]:'')
  +(mode.value==='league'?' · '+t('精英 ','Tier ','エリート ')+battle.value.tier:'')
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
const arenaSubtitle=computed(()=>isFloor.value?bossName(match.value)+' · '+floorLabel.value:modeName.value+(inChallenge.value?' · '+stageLabels.value[stage.value]:mode.value==='league'?' · '+t('精英 ','Tier ','エリート ')+battle.value.tier:mode.value==='bloc'?t(' · 150 s',' · 150 s',' · 150秒'):''));
const environment=computed(()=>battleEnvironment(battleMode.value,match.value,night.value));
const weather=computed(()=>({psyche:t('精神场地','Psychic Terrain','サイコフィールド'),blizzard:t('暴风雪','Blizzard','ふぶき'),storm:t('雷暴','Storm','雷雨'),snow:t('下雪','Snow','ゆき'),sun:t('晴天','Sun','にほんばれ'),ash:t('火山灰','Ash','火山灰'),rain:t('下雨','Rain','あめ'),gale:t('强风','Gale','強風'),breeze:t('微风','Breeze','そよ風'),fog:t('雾','Fog','霧'),sand:t('沙暴','Sand','すなあらし')})[environment.value.weather]||t('无天气加成','Clear','天候補正なし'));
const hint=computed(()=>({
  zone:t('无捕捉增益时，胜后捕捉率为 3/255（约 1.18%）。僵局按双方全队剩余 HP 比例判定，倒下的成员仍计入总 HP 上限。','Base catch chance on a win is 3/255 (about 1.18%). Stalemates compare remaining HP as a share of team maximum HP, including fainted members.','捕獲ボーナスがない場合、勝利後の捕獲率は3/255（約1.18%）です。決着がつかない場合は、両チームの残りHPの割合で判定します。ひんしのポケモンも最大HPの合計に含めます。'),
  roam:t('胜后默认有 4% 的捕捉机会。持有大师球时会消耗一颗并捕获。','Catch chance on a win is 4%. An available Master Ball is consumed for a guaranteed catch.','通常、勝利後の捕獲率は4%です。マスターボールがあれば1個消費して必ず捕まえます。'),
  chroma:t('从首次胜利起，每次击败投 1 球，捕获率 1%。','Every win, including the first, gives one throw at a 1% catch chance.','初勝利を含め、勝つたびにボールを1個投げます。捕獲率は1%です。'),
  elite:t('选择首领和阶数。超过对手阶数的部分按 10% 计入。','Choose a boss and tier. Excess ranks count at 10%.','ボスと難度を選びます。相手のランクを超えた分は10%だけ反映されます。'),
  mega:t('普通捕捉按精英 1 阶估算，击败后捕捉率 1%。','Normal capture uses Elite I. Catch chance on a win: 1%.','通常捕獲はエリートⅠ相当で計算します。勝利後の捕獲率は1%です。'),
  chapterRaid:t('只计算单次遭遇的击败率，未计入出现率和进化石掉落。','Single encounter only. Spawn and drop rates are excluded.','1回の遭遇で倒せる確率を計算します。出現率と進化の石のドロップ率は含みません。'),
  league:t('每战前回复全队，连续赢下所有场次才算通关。','Your team heals before each battle. Win all battles to clear.','毎戦前に全員が回復します。全試合に連勝するとクリアです。'),
  chapter:rules.chapterArchive
    ?t('每章抽取 12 条路线之一，1 条来自 0.6.41，11 条沿用 0.6.401。按 0.6.41 规则战斗，不升级、不收编。','Each chapter draws from one 0.6.41 route and 11 archived 0.6.401 routes. Battles use 0.6.41 rules, with no leveling or recruiting.','各章で0.6.41の1ルートと0.6.401の11ルートから抽選します。戦闘は0.6.41の仕様で、レベルアップや仲間の追加はありません。')
    :t('按原版引擎生成的 12 条路线抽样，保留训练家队伍和回复点。全程固定等级，不捕捉入队。','Samples 12 engine-generated routes with trainer parties and healing stops. No leveling or recruiting.','ゲームのエンジンで生成した12ルートから抽選し、トレーナーの手持ちと回復地点を再現します。レベルは固定で、捕獲による加入はありません。'),
  bloc:t('连战至全员倒下或 150 秒结束。原版同日同队的结果固定，这里用不同种子估计波动。','Runs end at a team knockout or 150 seconds. The game fixes the result for a given day and team. Here each trial uses a different seed.','全滅するか150秒経過するまで連戦します。ゲームでは同じ日・同じチームなら結果は固定ですが、ここではシードを変えてばらつきを推定します。'),
  worldboss:t('按队伍攻击力计算 20–80 秒的个人输出。护盾战中异色固定加成 10%，不受图鉴、口味影响。','Personal damage over 20–80 seconds based on party power. The shield uses a fixed 10% shiny bonus and ignores dex and taste.','チームの攻撃力から20～80秒間の個人ダメージを計算します。シールド戦の色違いボーナスは10%固定で、図鑑と味は影響しません。'),
  worldCatch:t('按起始之间的阿尔宙斯计算光环和反击，胜后捕捉率 1%。','Uses the Hall of Origin encounter, including aura and counters. Catch chance on a win is 1%.','はじまりのまのアルセウスのオーラと反撃を反映します。勝利後の捕獲率は1%です。'),
  tower:t('按 UTC 周固定对手。从满血开始，体力跨层保留。','Opponents follow the UTC week. Start at full HP and carry damage between floors.','相手はUTCの週ごとに固定です。HP満タンで開始し、残りHPを次の階に引き継ぎます。'),
  candy:t('工厂从第 1 层开局。按巴黎日期和属性生成对手，每逢 5 的倍数层只领奖并回复全队。','Factory runs start at floor 1. Foes depend on the Paris date and type. Every fifth floor gives a reward and heals your party without a fight.','工場は1階から始まり、パリの日付とタイプで相手が決まります。5の倍数の階は戦闘がなく、報酬を受け取って全員が回復します。'),
  underground:t('按六个地区均已通关估算，每场单独抽取对手和营地，守卫战前全队回复。','Each trial draws opponents and camps with all six regions cleared. The party heals before guards.','6地方すべてクリア済みとして、試行ごとに相手とキャンプを抽選します。ガード戦の前に全員が回復します。'),
  duel:t('按单打训练赛计算，自动选择出战队员。传说对手可正常击败。','Single battle with automatic team selection. Legendary opponents can be knocked out.','シングルの練習試合として出場メンバーを自動で選びます。伝説のポケモンも倒せます。'),
})[battleMode.value] || '');
const climbHint=computed(()=>forecast.value
  ?mode.value==='underground'
    ?t('从已解锁的起始层连续挑战，直到战败或通过第 1,000 层。','Choose an unlocked start and continue until defeat or floor 1,000 is cleared.','解放済みの開始階から、敗北するか1,000階をクリアするまで連戦します。')
    :t('连续挑战到战败，模拟最多计算到第 1,000 层。','Run until defeat. The simulator stops at floor 1,000.','敗北するまで連戦します。計算は最大1,000階までです。')
  :t('区间试算假设从起始层满血出战，包含首尾两层，不计此前战斗的消耗。','Range tests include both endpoints and assume full HP at the start, ignoring damage from earlier floors.','区間指定では開始階でHP満タンとし、開始階と終了階の両方を含めます。それ以前の消耗は考慮しません。'));
const compatible=sameBuild&&(!(bossOnly||['0.6.401','0.6.41'].includes(meta.gameVersion))||
  (meta.gameVersion===targets.version&&meta.build===targets.build));
const mismatch=t('模拟数据版本不一致，请刷新页面。','Simulation data versions differ. Reload the page.','シミュレーションデータのバージョンが一致しません。ページを再読み込みしてください。');
const directZone=computed(()=>bossOnly&&battleMode.value==='zone');
const validRef=computed(()=>compatible&&battleMode.value==='zone');
const fields=computed(()=>({...battle.value,target:target.value,night:environment.value.night,runs:runs.value,seed:seed.value,
  ...(isFloor.value?{fromFloor:fromFloor.value,...(forecast.value?{}:{toFloor:climb.value.end})}:{}),
  ...(dated.value?{date:date.value}:{}),
  ...(battleMode.value==='roam'?{masterBall:masterBall.value}:{}),
  ...(mode.value==='bloc'?{flavor:flavor.value}:{}),
  ...(mode.value==='worldboss'?{targetDmg:targetDmg.value,boost:boost.value}:{}),
  ...(mode.value==='chapterRaid'?{shinyFoe:shinyFoe.value}:{}),
  ...(mode.value==='duel'?{enemies:enemies.value}:{})}));
const setting=computed(()=>{
  if(!guided.value)return fields.value;
  const q=guideSettings(incoming.value.request,fields.value,switchSetting.value);
  if(directZone.value)delete q.zoneApproach;
  return q;
});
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
  'v'+targets.version,
  directZone.value&&t('仅估算首领战','Boss only · estimate','ボス戦のみの推定'),
  request.value.date&&request.value.date+' '+(mode.value==='tower'?'UTC':t('巴黎','Paris','パリ')),
  !timed.value&&(request.value.night?t('夜晚','Night','夜'):t('白天','Day','昼')),
  !timed.value&&weather.value,
  unovaNight.value&&t('N 使用白天阵容','Daytime roster for N','Nは昼の編成'),
  battleMode.value==='roam'&&(request.value.masterBall?t('有大师球','Master Ball','マスターボールあり'):t('无大师球','No Master Ball','マスターボールなし')),
  mode.value==='chapterRaid'&&(request.value.shinyFoe?t('异色对手','Shiny foe','色違いの相手'):t('普通色对手','Regular foe','通常色の相手')),
  inChallenge.value&&!request.value.forme&&opponents.value[0][0]!==target.value&&pokeName(opponents.value[0][0]),
  mode.value==='bloc'&&(request.value.flavor==='all'?t('全口味','All tastes','すべての味'):t('口味 ','Taste ','味 ')+statName(request.value.flavor)),
  mode.value==='worldboss'&&t('目标伤害 ','Damage goal ','目標ダメージ ')+count(targetDmg.value)+' · ×'+boost.value,
  mode.value==='duel'&&enemies.value.length>1&&enemies.value.map(m=>pokeName(m.id)).join(' / '),
  mode.value==='tower'&&(useCollection.value?t('我的 Box','My Box','マイボックス'):t('手动试队','Manual team','手動編成')),
  t('种子 ','Seed ','シード ')+request.value.seed
].filter(Boolean));
const settings=computed(()=>timed.value?battleSettings.value:
  [...battleSettings.value,autoSwitch.value?t('自动换人开','Auto-switch on','自動交代オン'):t('自动换人关','Auto-switch off','自動交代オフ')]);
const roster=computed(()=>mode.value==='tower'?towerRoster(request.value.team,fromFloor.value):null);
const opening=computed(()=>roster.value?[...towerOrder(roster.value,fromFloor.value)]:null);
const ready=computed(()=>opening.value?.slice(0,maxTeam.value).map(({index})=>request.value.team[index])??request.value.team);
const performanceRows=computed(()=>{
  const indices=roster.value?roster.value.eligible.map(r=>r.index).filter(i=>result.value.ready[i])
    .sort((a,b)=>result.value.damage[b]-result.value.damage[a]).slice(0,12):request.value.team.map((_,i)=>i);
  return indices.map(i=>({i,m:request.value.team[i]}));
});
const referenceMatch=computed(()=>validRef.value && !request.value.zoneApproach && autoSwitch.value && reference.samples.find(s=>s.mode===battleMode.value && s.target===target.value && s.tier===battle.value.tier && s.night===environment.value.night && s.seed===seed.value && s.runs===runs.value && s.team.length===team.value.length && s.team.every((m,i)=>{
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
  if(!compatible)return mismatch;
  const party=request.value.team;
  if(needsBox.value)return boxError.value||t('请先导入我的 Box，或切换到手动试队。','Import My Box or switch to a manual team.','マイボックスに取り込むか、手動編成に切り替えてください。');
  if(!party.length)return t('请先添加至少 1 只宝可梦。','Add at least one Pokémon.','ポケモンを1匹以上追加してください。');
  if(mode.value==='underground'&&party.length<maxTeam.value&&party.some(m=>m.source==='loan'))
    return t('有借入成员时，请先补齐 3 只宝可梦。','With a loan, fill all 3 Pokémon slots before simulating.','レンタルを含む場合は3匹そろえてください。');
  if(!party.every(validMember))return t('等级须为 1 至 100，异色加成为 0% 至 20% 的偶数，口味加减属性不能相同。','Use levels 1–100, a shiny bonus of 0–20% in 2% steps, and distinct taste stats.','レベルは1～100、色違いボーナスは0～20%の偶数にしてください。味で上がる能力と下がる能力は別々に選んでください。');
  if(!Number.isInteger(seed.value)||seed.value<0||seed.value>2147483647)return t('种子须为 0 至 2147483647 的整数。','Enter a whole seed from 0 to 2147483647.','シードには0～2147483647の整数を入力してください。');
  if(['elite','league','chroma','mega'].includes(battleMode.value) && party.filter(m=>index[m.id].legendary||index[m.id].mythical).length>1)return t('精英战最多上场 1 只传说或幻之宝可梦。','Choose at most one Legendary or Mythical.','エリート戦では伝説・幻のポケモンは合計1匹までです。');
  if(!roster.value&&party.filter(m=>isMegaPokemon(m.id)).length>1)return t('最多上场 1 只超级进化宝可梦。','Choose at most one Mega Evolution.','メガシンカしたポケモンは1匹までです。');
  if(party.some(overTasteCap))
    return t('带入口味的两项加成合计超过 '+targets.tasteCap+'%，请核对原值。','Imported taste bonuses exceed the combined '+targets.tasteCap+'% cap. Check the original values.','取り込んだ味のボーナスが合計'+targets.tasteCap+'%を超えています。元の値を確認してください。');
  if(guided.value&&partyIssue(request.value.mode,party,request.value.encounter))
    return t('当前队伍有重复成员或不能同时出战的形态。','Check for duplicate members or incompatible forms.','同じポケモンが重複しているか、同時に出せないフォルムが含まれています。');
  if(mode.value==='duel' && (!enemies.value.length||!enemies.value.every(validMember)))return t('请添加对手并检查等级和异色加成。','Add an opponent and check levels and shiny bonuses.','相手を追加し、レベルと色違いボーナスを確認してください。');
  if(dated.value&&!date.value)return t('请选择日期。','Choose a date.','日付を選んでください。');
  if(isFloor.value&&!forecast.value){
    const {start,end}=climb.value;
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end>floorLimit(mode.value)||start>end)
      return t('请输入 1 到 1,000 之间的整数，结束层不能低于起始层。','Use whole floors from 1 to 1,000. End must be at least Start.','1～1,000の整数を入力してください。終了階は開始階以上にしてください。');
    if(mode.value==='candy'&&start===end&&start%targets.candy.reward===0)
      return t('该层只领奖，没有战斗。请在区间内包含至少一个战斗层。','This is a reward floor. Include at least one battle floor.','この階は報酬のみで戦闘がありません。戦闘のある階を1つ以上含めてください。');
  }
  if(roster.value&&!roster.value.eligible.length)return roster.value.uniqueExcluded===party.length
    ?t('这些特殊个体都不能参加对战塔。请换用其他宝可梦。','None of these special Pokémon can enter the Tower. Choose other Pokémon.','これらの特別なポケモンはバトルタワーに参加できません。ほかのポケモンを選んでください。')
    :t(`没有可上阵的成员。请检查地区、特殊个体和起始等级要求（Lv.${roster.value.min}）。`,`No eligible members. Check region, special forms and the starting level requirement (Lv.${roster.value.min}).`,'出場できるポケモンがいません。地方、特別な個体、開始時の必要レベル（Lv.'+roster.value.min+'）を確認してください。');
  if(mode.value==='worldboss' && (!Number.isInteger(targetDmg.value)||targetDmg.value<1||targetDmg.value>1e9))return t('请输入 1 到 10 亿之间的整数伤害。','Enter a damage target between 1 and 1 billion.','目標ダメージには1～10億の整数を入力してください。');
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
  if(mode.value==='bloc')for(const m of team.value)delete m.arceusR5;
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
    delete next.arceusR5;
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
const floorText=n=>mode.value==='bloc'?t(Number(n.toFixed(2))+' 次',Number(n.toFixed(2))+' advances',Number(n.toFixed(2))+'回'):t(Number(n.toFixed(2))+' 层','Floor '+Number(n.toFixed(2)),Number(n.toFixed(2))+'階');
const changeText=computed(()=>{
  const unit=mode.value==='bloc'?t('次','advances','回'):forecast.value?t('层','floors','階'):t('个百分点','pp','ポイント');
  const change=Number(delta.value.toFixed(2));
  return (change>0?'+':'')+change+' '+unit;
});
const damageChange=computed(()=>t('场均伤害变化','Avg. damage change','平均ダメージの変化')+' '+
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
    stop(); message.value=t('模拟未完成，请检查队伍后重试。','Simulation failed. Check the party and try again.','シミュレーションが完了しませんでした。チームを確認し、もう一度お試しください。');
  }
  try {
    const current = new Worker(new URL('../utils/winRate.worker.mjs',import.meta.url),{type:'module'});
    worker=current;
    current.onerror=()=>{ if(worker===current) failure(); };
    current.onmessage=({data})=>{
      if (worker!==current) return;
      if(data?.model!==winModel||data.error==='model'){stop();message.value=mismatch;return;}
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
    current.postMessage({model:winModel,request:input});
  } catch { failure(); }
}
const rateTitle=computed(()=>mode.value==='worldboss'?t('达标率','Goal rate','達成率'):isFloor.value||['league','chapter'].includes(mode.value)?t('通关率','Clear rate','クリア率'):t('击败率','Win rate','撃破率'));
const scoreTitle=computed(()=>mode.value==='bloc'?t('平均突破','Mean advances','平均突破回数'):forecast.value?t('平均通过至','Average clear','平均クリア階'):rateTitle.value);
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
          <aside v-if="isRoster&&chooserOpen" class="chooser" :aria-label="t('选择对手','Choose opponent','相手を選ぶ')">
            <div class="rail-filter"><select v-model="region" :aria-label="t('地区','Region','地方')"><option value="">{{ t('全部地区','All regions','全地方') }}</option><option v-for="r in regions" :value="r.key" :key="r.key">{{ regionName(r.key) }}</option></select>
            <input type="search" v-model="filter" :placeholder="t('名称或编号','Name or number','名前または番号')" :aria-label="t('搜索对手','Find opponent','相手を検索')" /></div>
            <div class="rail-scroll" :key="mode+region+filter">
              <div v-for="g in grouped" :key="g.key" class="boss-group" role="group" :aria-label="regionName(g.key)">
                <b>{{ regionName(g.key) }}</b><div class="tiles">
                  <button v-for="b in g.items" :key="b.id" :title="pokeName(b.id)" :aria-pressed="b.id===target" @click="selectTarget(b.id)">
                    <PokedexSprite :mon-id="b.id" loading="lazy" alt=""/><span>{{ pokeName(b.id) }}</span>
                  </button>
                </div>
              </div>
              <small v-if="!grouped.length">{{ t('没有匹配的对手，请更换地区或搜索词。','Try another region or name.','該当する相手がいません。地方や検索語を変えてみてください。') }}</small>
            </div>
          </aside>
          <div class="battle">
            <div v-if="inChallenge" class="stages" role="group" :aria-label="t('挑战阶段','Challenge stage','挑戦段階')">
              <button v-for="(name,n) in stageLabels" :key="n" type="button" :aria-pressed="stage===n"
                :disabled="!stageFor(match,n)" @click="stage=n">{{ name }}</button>
            </div>
            <div class="controls">
              <div v-if="isFloor" class="tabs" role="group" :aria-label="t('模拟目标','Simulation goal','シミュレーションの目標')">
                <button :aria-pressed="climb.forecast" @click="climb.forecast=true">{{ t('预计层数','Floor estimate','予想到達階') }}</button>
                <button :aria-pressed="!climb.forecast" @click="climb.forecast=false">{{ t('区间通关率','Range clear rate','区間クリア率') }}</button>
              </div>
              <label v-if="mode==='chapter'">{{ t('选择章节','Chapter','章を選択') }}
                <select v-model="target">
                  <optgroup v-for="reg in targets.regions" :key="reg.key" :label="regionName(reg.key)">
                    <option v-for="ch in choices.filter(x=>x.region===reg.key)" :key="ch.id" :value="ch.id">{{ bossName(ch) }}</option>
                  </optgroup>
                </select>
              </label>
              <select v-else-if="!isRoster && choices.length>1 && mode!=='duel'" v-model="target" :aria-label="mode==='underground'?t('选择洞窟','Cavern','洞窟を選択'):t('选择对手或主题','Opponent or theme','相手またはテーマを選択')"><option v-for="b in choices" :key="b.id" :value="b.id">{{ bossName(b) }}</option></select>
              <label v-if="mode==='league'">{{ t('难度','Tier','難度') }}<select v-model="tier"><option v-for="n in 5" :key="n" :value="n">{{ t('精英 '+n+' 阶','Elite '+n,'エリート '+n) }}</option></select></label>
              <label v-if="mode==='chapterRaid'"><input type="checkbox" v-model="shinyFoe" :disabled="match.shinyOnly"/>{{ t('异色对手','Shiny opponent','色違いの相手') }}</label>
              <label v-if="dated">{{ mode==='tower'?t('日期 (UTC)','Date (UTC)','日付（UTC）'):t('日期 (巴黎)','Date (Paris)','日付（パリ）') }}<input type="date" v-model="date"/></label>
              <label v-if="battleMode==='roam'"><input type="checkbox" v-model="masterBall"/>{{ t('持有大师球','Master Ball available','マスターボールあり') }}</label>
              <label v-if="forecast && mode==='underground'">{{ t('起始层','Start','開始階') }}
                <select v-model="caveStart"><option v-for="n in targets.underground.starts" :key="n" :value="n">{{ n }}</option></select>
              </label>
              <template v-if="isFloor&&!forecast">
                <label>{{ t('起始层','Start','開始階') }}<input type="number" min="1" :max="floorLimit(mode)" v-model.number="climb.start"/></label>
                <label>{{ t('结束层','End','終了階') }}<input type="number" min="1" :max="floorLimit(mode)" v-model.number="climb.end"/></label>
              </template>
              <label v-if="mode==='bloc'">{{ t('当日口味','Taste','今日の味') }}
                <select v-model="flavor"><option v-for="[k,v] in stats" :value="k" :key="k">{{ v }}</option><option value="all">{{ t('周末 · 全口味','Weekend · All','週末 · すべての味') }}</option></select>
              </label>
              <span v-if="mode==='bloc'">{{ t('从 Lv.50 连续挑战至 R10','Start at Lv.50 and advance to R10','Lv.50からR10まで連戦') }}</span>
              <template v-if="mode==='worldboss'"><label>{{ t('目标伤害','Damage goal','目標ダメージ') }}<input type="number" min="1" max="1000000000" class="seed" v-model.number="targetDmg"/></label><label>{{ t('倍率','Boost','倍率') }}<select v-model="boost"><option v-for="n in [1,1.5,2]" :value="n" :key="n">×{{ n }}</option></select></label></template>
              <label v-if="guided&&['elite','candy','worldCatch'].includes(incoming.request.mode)"><input type="checkbox" v-model="switchSetting"/>{{ t('自动替换','Auto-switch','自動交代') }}</label>
              <span v-if="!timed&&environment.fixed">{{ environment.night?t('固定夜晚','Fixed night','夜固定'):t('固定白天','Fixed day','昼固定') }}</span>
              <select v-else-if="!timed" v-model="night" :aria-label="t('时段','Time','時間帯')"><option :value="false">{{ t('白天','Day','昼') }}</option><option :value="true">{{ t('夜晚','Night','夜') }}</option></select><span v-if="!timed">{{ weather }}</span>
            </div>
            <small v-if="mode==='league'" class="hint">{{ t('各战末位对手','Last opponent in each battle','各試合の最後の相手') }}</small>
            <div v-if="opponents.length && !isRoster && !timed && mode!=='worldCatch' && mode!=='duel'" class="opponents"><div v-for="([id,lv],i) in opponents" :key="i" class="foe"><PokedexSprite :mon-id="id" alt=""/><div><b>{{ pokeName(id) }}</b><small>Lv.{{ lv }} · {{ (isJa ? index[id].types.map(k=>typeName(k)) : isEn ? index[id].types : index[id].typesZh).join(' / ') }}</small></div></div></div>
            <div v-if="mode==='duel'">
              <div class="enemy-row" v-for="(m,i) in enemies" :key="i"><PokedexSprite :mon-id="m.id" alt=""/><b>{{ pokeName(m.id) }}</b><label>Lv.<input v-model.number="m.level" type="number" min="1" max="100"/></label><select v-model="m.rank" :aria-label="t('对手进阶','Enemy rank','相手のランク')"><option v-for="r in 6" :key="r" :value="r-1">R{{ r-1 }}</option></select><label v-if="canBeShiny(m.id)"><input type="checkbox" v-model="m.shiny"/>{{ t('异色','Shiny','色違い') }}</label><label v-if="m.shiny">{{ t('异色加成','Shiny bonus','色違いボーナス') }} +<input type="number" min="0" :max="targets.dexMax" :step="targets.dexMax/targets.dexSteps" v-model.number="m.shinyBonus" :aria-label="pokeName(m.id)+t('对手异色加成',' opponent shiny bonus','の色違いボーナス')"/>%</label><button @click="enemies.splice(i,1)">{{ t('移除','Remove','外す') }}</button></div>
              <SimSearch v-if="enemies.length<6" v-model="enemyQuery" opponent @choose="id=>{enemies.push(member(id));enemyQuery=''}"/>
            </div>
            <small v-if="isFloor" class="hint">{{ climbHint }}</small>
            <small v-else-if="isGenesectDrive(match.id)&&stageFor(match,6)" class="hint">{{ t('异色卡带需先取得异色盖诺赛克特及对应普通卡带形态。卡带没有精英 I–V。','Shiny drives require shiny Genesect and the matching regular drive form. Drives have no Elite I–V.','色違いのカセット装着フォルムには、色違いのゲノセクトと同じカセットを装着した通常色のフォルムが必要です。エリートⅠ～Ⅴはありません。') }}</small>
            <small v-else-if="battleMode==='zone'&&!stageFor(match,1)&&!stageFor(match,6)" class="hint">{{ t('本模拟器的卡带形态只开放普通捕捉。','This simulator offers normal capture only for drive forms.','このシミュレーターではカセット装着時のフォルムは通常捕獲のみ選べます。') }}</small>
            <small v-else-if="mode==='worldboss'" id="shield-bonus" class="hint">{{ t('异色加成固定为 10%，不计口味。','Shiny bonus fixed at 10%. Tastes are ignored.','色違いボーナスは10%固定で、味は反映されません。') }}</small>
            <small v-else-if="unovaNight" class="hint">{{ t('本页夜战仍按白天阵容计算，N 的末位对手为莱希拉姆。','This simulator uses the daytime roster at night. N ends with Reshiram.','このページでは夜も昼の編成を使い、Nの最後のポケモンはレシラムです。') }}</small>
          </div>
          <section v-if="roster" class="tower-source">
            <div class="bar">
              <div role="group" :aria-label="t('对战塔队伍来源','Tower team source','タワーのチーム選択')">
                <button :aria-pressed="boxMode" @click="boxMode=true">{{ t('我的 Box','My Box','マイボックス') }}</button>
                <button :aria-pressed="!boxMode" @click="boxMode=false">{{ t('手动试队','Manual team','手動編成') }}</button>
              </div>
              <a v-if="box||!boxMode" :href="boxPath">{{ box?t('管理 Box','Manage Box','ボックスを管理'):t('导入 Box','Import Box','ボックスをインポート') }} →</a>
            </div>
            <div v-if="needsBox" class="empty-box" :role="boxError?'alert':'status'">
              <p>{{ configError }}</p>
              <a :href="boxPath">{{ boxError?t('重新导入 Box','Reimport Box','再インポート'):t('导入 Box','Import Box','ボックスをインポート') }} →</a>
            </div>
            <template v-else>
              <div class="topline party-title"><strong>{{ t('开局备战','Opening lineup','開始時のメンバー') }} · {{ ready.length }} / {{ maxTeam }}</strong>
                <b>{{ t('后备','Reserves','控え') }} {{ count(roster.eligible.length-ready.length) }}</b>
              </div>
              <BoxBookmarkVersion v-if="boxMode && box" :box="box" />
              <div class="roster-note">
                <b v-if="boxMode">{{ t('已导入 '+count(request.team.length)+' 只',count(request.team.length)+' imported',count(request.team.length)+'匹を取込済み') }}</b>
                <span>{{ t('可上阵 '+count(roster.eligible.length)+' 只',count(roster.eligible.length)+' eligible','参加可能 '+count(roster.eligible.length)+'匹') }}</span>
                <span>{{ autoSwitch?t('自动换人开','Auto-switch on','自動交代オン'):t('自动换人关','Auto-switch off','自動交代オフ') }}</span>
              </div>
              <small class="hint">{{ t(`开局优先 Lv.${roster.min}–${roster.max}，更高等级仅补空位。每层重新选队。`,`Opening priority · Lv.${roster.min}–${roster.max}. Higher levels fill gaps. The lineup is refreshed each floor.`,'開始時はLv.'+roster.min+'～'+roster.max+'を優先し、それより高いレベルは空き枠だけを補います。各階で選び直します。') }}</small>
              <div v-if="boxMode" class="party-deck">
                <div v-for="(m,i) in ready" :key="i" class="unit" :style="tint(m.id)">
                  <TrainingUnit :member="m" :position="i+1" />
                </div>
              </div>
              <small v-if="roster.duplicates||roster.low||roster.excluded||roster.uniqueExcluded" class="hint">
                {{ [roster.uniqueExcluded&&t(count(roster.uniqueExcluded)+' 只特殊个体不能参加对战塔',count(roster.uniqueExcluded)+' special Pokémon cannot enter the Tower','タワーに参加できない特別な個体 '+count(roster.uniqueExcluded)+'匹'),
                  roster.duplicates&&t('同组只保留最强，合并 '+count(roster.duplicates)+' 只',count(roster.duplicates)+' duplicates removed, strongest kept','同じグループは最強の1匹を残し、'+count(roster.duplicates)+'匹を除外'),
                  roster.low&&t('低于 Lv.'+roster.min+' 的有 '+count(roster.low)+' 只',count(roster.low)+' below Lv.'+roster.min,'Lv.'+roster.min+'未満 '+count(roster.low)+'匹'),
                  roster.excluded&&t('未合流地区 '+count(roster.excluded)+' 只',count(roster.excluded)+' in an unmerged region','未合流の地方 '+count(roster.excluded)+'匹')].filter(Boolean).join(' · ') }}
              </small>
              <details v-if="roster.eligible.length>maxTeam"><summary>{{ t('查看开局后备顺序','Opening reserves','開始時の控えの順番を見る') }}</summary>
                <small>{{ opening.slice(maxTeam).map(row=>reserveLabel(request.team[row.index])).join(' › ') }}</small>
              </details>
            </template>
          </section>
          <div v-if="!useCollection||incoming" class="topline party-title">
            <strong v-if="!useCollection">{{ t('出战队伍','Party','出場チーム') }} <span>{{ request.team.length }} / {{ maxTeam }}</span></strong>
            <div v-if="incoming" class="guide-baseline">
              <b v-if="baseline?.key===situation" class="original">{{ t('原方案','Original','元のプラン') }} · {{ scoreTitle }} {{ baseline.score }}</b>
              <span v-else-if="loadingOriginal">{{ t('正在计算原方案…','Simulating the original team…','元のプランを計算中…') }}</span>
              <span v-else-if="originalKey!==situation">{{ t('挑战条件已更改，暂不对照。','Settings changed. Comparison paused.','挑戦条件が変わったため比較できません。') }}</span>
              <span v-else>{{ t('已载入推荐队伍','Guide team loaded','おすすめチームを読み込みました') }}</span>
            </div>
            <div class="actions">
              <button v-if="incoming" type="button" class="restore" :disabled="loadingOriginal" @click="resetTeam">{{ t('恢复原方案','Restore original','元のプランに戻す') }}</button>
              <button v-else-if="validRef" @click="loadExample">{{ t('载入示例','Load example','編成例を読み込む') }}</button>
              <button v-if="!useCollection" :disabled="!team.length" @click="clearTeam">{{ t('清空队伍','Clear party','チームを空にする') }}</button>
            </div>
          </div>
          <template v-if="!useCollection">
          <small v-if="team.length>maxTeam" class="reserve">{{ t('此玩法只计算前 '+maxTeam+' 只。其余队员保留在下方，可用上移按钮换入。','Only the first '+maxTeam+' fight. Move a reserve up to include it.','このモードでは先頭の'+maxTeam+'匹が出場します。控えは下に残ります。上矢印で出場枠に移せます。') }}</small>
          <div class="party-deck" :class="{compact:maxTeam===3}">
            <button v-for="(m,i) in team" :key="i" type="button" class="unit" :style="tint(m.id)" :class="{reserveRow:i>=maxTeam,loan:!!loanLabel(m)}"
              :aria-pressed="selected===i" :aria-label="unitLabel(request.team[i]??m)" :aria-describedby="fixedBonus != null && m.shiny ? 'shield-bonus' : undefined" @click="selected=i;chooseSlot(-1)">
              <TrainingUnit :member="m" :position="i>=maxTeam?t('候补','Sub','控え'):i+1" :guest="loanLabel(m)" :fixed-bonus="fixedBonus" />
            </button>
            <button v-for="slot in Math.max(0,maxTeam-team.length)" :key="'slot'+slot" type="button" class="unit empty"
              @click="chooseSlot(-1);findMember?.focus()"><b>＋</b>{{ t('添加队员','Add member','メンバーを追加') }}</button>
          </div>
          <div v-for="(m,i) in team" v-show="selected===i" :key="i" class="member" :class="{reserveRow:i>=maxTeam}">
            <div class="slot">
              <button class="identity" :aria-label="t('替换','Replace ','入れ替え対象 · ')+pokeName(m.id)" :aria-pressed="editing===i" @click="chooseSlot(editing===i ? -1 : i)"><b>{{ pokeName(m.id) }}</b><span>{{ t('替换','Swap','入れ替え') }} ⇄</span></button>
              <label>Lv.<input v-model.number="m.level" type="number" min="1" max="100" inputmode="numeric" :aria-label="pokeName(m.id)+t('等级',' level','のレベル')" /></label>
              <select v-model="m.rank" :aria-label="pokeName(m.id)+t('进阶',' rank','のランク')"><option v-for="r in 6" :key="r" :value="r-1">R{{ r-1 }}</option></select>
              <label v-if="canBeShiny(m.id)"><input v-model="m.shiny" type="checkbox" />{{ t('异色','Shiny','色違い') }}</label>
              <span v-else>{{ t('仅普通色','Regular color only','通常色のみ') }}</span>
              <select v-if="mode!=='worldboss'" class="taste-first" :value="tastes[i].first" :aria-label="pokeName(m.id)+t('喜欢的口味',' favorite flavor','の好きな味')" @change="changeTaste(i,'first',$event.target.value)">
                <option value="">{{ t('无口味','No taste','味未設定') }}</option>
                <option v-for="[k,v] in stats" :key="k" :value="k" :disabled="k===tastes[i].second||k===tastes[i].hate">{{ flavors[k] }} · {{ v }} ↑</option>
              </select>
              <div class="actions"><button :disabled="i===0" :aria-label="t('上移','Move up ','上へ ')+pokeName(m.id)" @click="move(i,-1)">↑</button><button :disabled="i===team.length-1" :aria-label="t('下移','Move down ','下へ ')+pokeName(m.id)" @click="move(i,1)">↓</button><button :aria-label="t('移除','Remove ','外す')+pokeName(m.id)" @click="remove(i)">×</button></div>
            </div>
            <div v-if="mode!=='worldboss' && (m.shiny || tastes[i].first || tastes[i].hate)" class="bonuses">
              <label v-if="m.shiny" class="dex-bonus">{{ t('异色图鉴加成','Shiny Dex bonus','色違い図鑑ボーナス') }} +<input type="number" min="0" :max="targets.dexMax" :step="targets.dexMax/targets.dexSteps" v-model.number="m.shinyBonus" :aria-label="pokeName(m.id)+t('异色图鉴加成',' shiny Dex bonus','色違い図鑑ボーナス')"/>%</label>
              <label v-if="tastes[i].first || tastes[i].hate">{{ t('忌口','Dislike','苦手な味') }}
                <select class="taste-hate" :value="tastes[i].hate" @change="changeTaste(i,'hate',$event.target.value)">
                  <option v-if="!tastes[i].hate" value="">{{ t('无','None','なし') }}</option>
                  <option v-for="[k,v] in stats" :key="k" :value="k" :disabled="k===tastes[i].first||k===tastes[i].second">{{ flavors[k] }} · {{ v }} −{{ tasteDecrease(m) }}%</option>
                </select>
              </label>
              <template v-if="tastes[i].first">
                <label>{{ tastes[i].second?t('转喂前','Before switch','切替前'):t('同味','Favorite','同じ味') }}
                  <select class="taste-level" :value="tastes[i].level" @change="changeTaste(i,'level',Number($event.target.value))">
                    <option v-if="tastes[i].level===-1" value="-1" disabled>{{ t('带入原值','Imported','取込時の値') }}{{ tastes[i].second?'':' · +'+tastePercent(m,tastes[i].first)+'%' }}</option>
                    <option v-for="(points,n) in singleLevels" :key="n" :value="n">{{ blockCount(n) }} · +{{ displayedBoost(points) }}%</option>
                  </select>
                </label>
                <label>{{ t('转喂','Switch to','別の味に切替') }}<select class="taste-second" :value="tastes[i].second" :disabled="tastes[i].level===-1&&!tastes[i].second" @change="changeTaste(i,'second',$event.target.value)">
                  <option value="">{{ t('不转喂','None','切り替えない') }}</option>
                  <option v-for="[k,v] in stats" :key="k" :value="k" :disabled="k===tastes[i].first||k===tastes[i].hate">{{ flavors[k] }} · {{ v }} ↑</option>
                </select></label>
                <label v-if="tastes[i].second" class="split-taste">{{ t('转喂后','After switch','切替後') }}
                  <select class="taste-pair" :value="tastes[i].step" :disabled="tastes[i].level===-1" @change="changeTaste(i,'step',Number($event.target.value))">
                    <option v-if="tastes[i].step===-1" value="-1">{{ statName(tastes[i].first) }} +{{ tastePercent(m,tastes[i].first) }}% / {{ statName(tastes[i].second) }} +{{ tastePercent(m,tastes[i].second) }}%</option>
                    <option v-for="([x,y],n) in splitLevels[tastes[i].level]" :key="n" :value="n">{{ blockCount(n+1) }} · {{ statName(tastes[i].first) }} +{{ displayedBoost(x) }}% / {{ statName(tastes[i].second) }} +{{ displayedBoost(y) }}%</option>
                  </select>
                </label>
                <small v-if="tastes[i].level===-1" class="taste-help">{{ t('保留带入原值。先选择同味方块数量，再调整转喂颗数。','Imported values are preserved. Choose a starting block count to edit the switch count.','取込時の値を保持しています。最初の味のポロック数を選んでから、切替後の個数を調整してください。') }}</small>
                <small v-else class="taste-help">{{ t('转喂时避开忌口。两项加成合计最多 +20%。','Avoid the disliked flavor when switching. Both boosts share a +20% cap.','苦手な味には切り替えられません。2つのボーナスは合計で最大+20%です。') }}</small>
              </template>
            </div>
            <p v-if="m.eliteGuest" class="hint">{{ t('借员使用全部可用招式，不能单独禁招。','Loaned Pokémon use all available moves. Their moves cannot be disabled.','レンタルポケモンは使える技をすべて使用します。技を個別に無効にはできません。') }}</p>
            <SimMoves v-else-if="selected===i&&mode!=='worldboss'" :key="m.id" :member="m" @change="m.ban=$event"/>
          </div>
          <SimSearch v-if="team.length<maxTeam || editing>=0" v-model="query" ref="findMember" :team="team" @choose="add">
            <div v-if="editing>=0" class="topline"><b>{{ t('替换','Replace ','入れ替え対象 · ') }}{{ pokeName(team[editing].id) }}</b><button @click="chooseSlot(-1)">{{ t('取消替换','Cancel','入れ替えを中止') }}</button></div>
          </SimSearch>
          </template>
          <p v-if="directZone" class="hint zone-scope">{{ t('仅估算满血首领战。若有前置野战，不计这四战及其造成的损伤和异常状态。','Boss-only estimate from full HP. Where four wild battles precede the boss, their damage and status effects are excluded.','全員HP満タンでのボス戦のみを推定します。道中に野生戦がある場合、その4戦で受けるダメージや状態異常は含みません。') }}</p>
          <div class="launch">
            <label>{{ t('模拟场次','Trials','試行回数') }}<select v-model="runs"><option v-for="n in (guided && incoming.request.mode==='elite' && incoming.request.runs===200 ? [100,200,1000,10000] : [100,1000,10000])" :key="n" :value="n">{{ n.toLocaleString('en-US') }}</option></select></label>
            <label>{{ t('随机种子','Random seed','乱数シード') }}<input v-model.number="seed" class="seed" type="number" min="0" max="2147483647" inputmode="numeric" /></label>
            <button v-if="!busy" class="primary" :disabled="!!configError" @click="start()">{{ incoming&&baseline?.key===situation?t('模拟并对照','Simulate and compare','試して比較'):t('开始模拟','Simulate','シミュレーション開始') }}</button>
          </div>
          <details class="rules">
            <summary>{{ t('模拟规则与限制','Rules and limitations','ルールと制限') }} · v{{ targets.version }}</summary>
            <p>{{ hint }}</p>
            <p v-if="mode!=='worldboss'">{{ t('口味按游戏显示，计算保留原始精度。转喂列表按连续换喂一种口味计算。','Taste bonuses match the game display and keep full precision for calculations. Switch options use one continuous change of flavor.','味の補正はゲームと同じ表示で、計算には丸める前の値を使います。切替後の候補は、別の味を1種類だけ続けて与えた場合です。') }}</p>
            <p v-if="roster">{{ t('同组保留六项能力总和最高的个体。每层和倒下后重选 6 只，优先按能力从高到低选取基准等级上下 10 级以内的成员。人数不足时，超过上限的成员按等级从低到高补位，同级先选能力总和较低的。','Keep the strongest member of each group by total stats. Each floor and after a knockout, pick up to six within 10 levels of the base level, strongest first. Fill empty slots with higher-level reserves, lowest level first, then lower total stats first.','同じグループでは6つの能力の合計が最も高い個体を残します。各階とひんしになるたびに6匹を選び直し、基準レベルの±10以内から能力の合計が高い順に選びます。不足分は上限を超えた個体からレベルの低い順に補い、同レベルなら能力の合計が低い方を優先します。') }}</p>
            <p v-if="!useCollection&&mode!=='worldboss'">{{ t('每只异色宝可梦单独填写游戏显示的图鉴加成，范围 0% 至 20%，每档 2%。取消勾选后不计加成。','Enter each shiny Pokémon’s Dex bonus, from 0% to 20% in 2% steps. Unchecking Shiny disables it.','色違いのポケモンごとに、ゲームに表示される図鑑ボーナスを0～20%の範囲で2%刻みで入力します。色違いのチェックを外すと補正は付きません。') }}</p>
            <p v-if="useCollection">{{ t('按新一轮爬塔计算，自动换人设置、异色图鉴加成、口味和禁用招式来自本机 Box。特殊形态与异常状态可能有偏差。','A new climb uses the switch setting, shiny Dex bonuses, tastes and disabled moves from My Box. Special forms and status effects may differ in game.','新たにタワーに挑むものとし、自動交代、色違い図鑑ボーナス、味、無効にした技はこの端末のボックスから読み込みます。特殊なフォルムや状態異常はゲームと異なる場合があります。') }}</p>
            <p v-else>{{ t('使用相同的队伍、设置和种子可复现结果。不计树果增益。路线、特殊形态和异常状态可能与实际战斗有差异。','Use the same team, settings and seed to repeat a run. Berry buffs are excluded. Routes, special forms and status effects may differ in game.','同じチーム・設定・シードで結果を再現できます。きのみの効果は含みません。ルート、特殊なフォルム、状態異常は実際の戦闘と異なる場合があります。') }}</p>
          </details>
        </div>
      </div>
    </fieldset>
    <div v-if="busy" class="launch">
      <progress :value="progress.done" :max="request.runs" />{{ progress.done }} / {{ request.runs }}
      <span v-if="depthMetric && progress.done">{{ mode==='bloc'?t('平均突破','Avg. advances','平均突破回数'):t('平均通过至','Avg. cleared','平均クリア階') }} {{ floorText(progress.mean) }}</span>
      <span v-if="!depthMetric">{{ progress.wins }} {{ roster?t('次通关','clears','回クリア'):t('胜','wins','勝') }}</span>
      <button @click="stop(); message=t('模拟已停止。','Simulation stopped.','シミュレーションを停止しました。')">{{ t('停止模拟','Stop','停止') }}</button>
    </div>
    <div v-if="!needsBox" role="status" class="notice">{{ configError || message }}</div>
    <section v-if="result" ref="report" tabindex="-1" aria-live="polite" :aria-label="t('模拟结果','Results','シミュレーション結果')" class="report">
      <div class="topline">
        <strong>{{ label }}</strong>
        <b class="samples">{{ t(count(result.n)+' 场',count(result.n)+' trials',count(result.n)+'戦') }}</b>
        <b v-if="incoming&&baseline?.key===situation">{{ originalResult?t('原方案','Original','元のプラン'):t('调整后','Edited','調整後') }}</b>
        <button v-else-if="result.n&&!incoming" @click="remember()">{{ t('设为对照','Set baseline','比較元に設定') }}</button>
      </div>
      <p v-if="result.beforeBoss!==undefined" class="hint">
        {{ t('先模拟四场野战，保留剩余 HP 和异常状态。统计仅含首领战。','Four wild battles run first. Remaining HP and status carry over. Stats cover boss battles only.','先に野生のポケモンと4回戦い、残りHPと状態異常を引き継ぎます。集計対象はボス戦のみです。') }}
        <span v-if="result.beforeBoss">{{ t('未到达首领','Did not reach the boss','ボス未到達') }} · {{ count(result.beforeBoss) }}</span>
      </p>
      <template v-if="result.n">
        <div class="settings">
          <span v-for="item in settings" :key="item">{{ item }}</span>
        </div>
        <div v-if="!sharedBattle&&!result.depth&&!result.route&&!result.bloc" class="numbers">
          <div class="dial" :style="{'--value':width(result.rate)}"><small>{{ rateTitle }}</small><strong>{{ pct(result.rate) }}</strong></div>
          <div>
            <small>{{ isFloor?t('通关 / 战败','Clears / losses','クリア / 敗北'):mode==='worldboss'?t('达标 / 未达标','Met / missed','達成 / 未達成'):t('胜 / 负','Wins / losses','勝ち / 負け') }}</small>
            <b>{{ count(result.wins) }} / {{ count(result.n-result.wins-result.levelStops) }}</b>
            <small v-if="result.levelStops">{{ t('等级不足未开战','Stopped by level requirement','レベル不足で未戦闘') }} {{ count(result.levelStops) }}</small>
          </div>
          <div><small>{{ t('场均伤害','Avg. damage','平均ダメージ') }}</small><b>{{ count(result.avgDamage) }}</b></div>
          <div><small>{{ timed?t('平均用时','Avg. time','平均所要時間'):t('平均回合','Avg. rounds','平均ターン数') }}</small><b>{{ result.avgTurns.toFixed(1) }}{{ timed?t(' 秒',' s','秒'):'' }}</b></div>
        </div>
        <BlocReport v-if="result.bloc" :result="result" :pct="pct"/>
        <RouteReport v-if="result.route&&!sharedBattle" :mode="mode" :result="result" :pct="pct"/>
        <ClimbReport v-if="result.depth" :mode="mode" :result="result" :from-floor="fromFloor" :pct="pct"/>
        <component :is="sharedBattle?EliteBattleReport:SetupOnly" :condition="request" :stats="result" :team="ready" simulator>
          <template #setup>
            <div v-if="incoming&&!originalResult&&delta!==null" class="comparison">
              <span>{{ t('原方案 → 调整后','Original → Edited','元のプラン → 調整後') }} · {{ scoreTitle }}</span>
              <b>{{ baseline.score }} → {{ resultScore }} ({{ changeText }})</b>
              <span>{{ damageChange }}</span>
            </div>
            <div v-if="baseline&&!incoming" class="comparison">
              <b v-if="delta!==null">{{ result.bloc?t('平均突破阶段变化','Change in average advances','平均突破回数の変化'):forecast?t('平均通过楼层变化','Change in avg. floor cleared','平均クリア階の変化'):t('相对对照队伍','Compared with baseline','比較元との差') }} {{ changeText }}</b>
              <span v-else>{{ t('设置不同，恢复以下条件后再比较。','Restore these settings to compare teams.','設定が異なります。次の条件に戻すと比較できます。') }}</span>
              <small v-if="delta===null">{{ baseline.label }} · {{ count(baseline.n) }} {{ t('场','trials','戦') }} · {{ baseline.settings.join(' · ') }}</small>
              <small>{{ baseline.score }} · {{ baseline.pool?t('可上阵 '+baseline.pool+' 只 · ',baseline.pool+' eligible · ','参加可能 '+baseline.pool+'匹 · '):'' }}{{ baseline.team.join(' / ') }}</small>
              <b v-if="delta!==null">{{ damageChange }}</b>
              <button @click="baseline=null">{{ t('清除对照','Clear baseline','比較を解除') }}</button>
            </div>
            <details class="used">
              <summary>{{ roster?t('核对开局队伍与后备','Check lineup and reserves','開始メンバーと控えを確認'):t('核对出战配置','Check battle setup','出場設定を確認') }}</summary>
              <div class="lineup">
                <div v-for="(m,i) in ready" :key="i">
                  {{ statLabel(m) }}
                  <BoxMoveSettings v-if="roster && !performanceRows.some(row=>row.m===m)" :ban="m.ban"/>
                </div>
              </div>
              <p v-if="roster&&roster.eligible.length>maxTeam">{{ t('开局后备顺序','Opening reserves','開始時の控えの順番') }} · {{ opening.slice(maxTeam).map(row=>statLabel(request.team[row.index])).join(' › ') }}</p>
              <p v-if="mode==='duel'">{{ t('对手','Opponents','相手') }} · {{ enemies.map(statLabel).join(' / ') }}</p>
              <p v-if="result.catchRate">{{ request.masterBall
                ? t('基础捕捉率不含大师球。期望次数和时间按每次获胜后使用大师球计算。','The base rate excludes Master Balls. Attempts and time assume a Master Ball on a win.','基本捕獲率にマスターボールは含みません。期待挑戦回数と所要時間は勝利のたびにマスターボールを使う前提です。')
                : t('基础捕捉率为无加成时胜后投球的成功率。期望次数从零次投空开始，按该形态的捕捉规则估算。','The base rate is the catch chance after a win without bonuses. Expected attempts use this form’s catch rules, starting with no missed throws.','基本捕獲率はボーナスなしで勝利後にボールを投げたときの成功率です。予想挑戦回数は捕獲失敗0回から、そのフォルムの捕獲ルールに沿って計算します。') }}</p>
              <p v-if="referenceMatch">{{ t(`同配置的本地引擎对照共 ${referenceMatch.runs} 场，${referenceMatch.wins} 胜，平均 ${referenceMatch.turns} 回合。`,`Local engine reference with the same setup won ${referenceMatch.wins} of ${referenceMatch.runs} battles in ${referenceMatch.turns} rounds on average.`,'同じ設定でのローカルエンジンの結果は'+referenceMatch.runs+'戦中'+referenceMatch.wins+'勝、平均'+referenceMatch.turns+'ターンです。') }}</p>
              <p v-if="directZone&&referenceMatch">{{ t('网页计入首轮行动，原版对照从下一轮开始计数。','The simulator counts the opening round. The game reference starts counting on the next round.','シミュレーターは最初のターンを含みます。ゲームの参考値は次のターンから数えます。') }}</p>
            </details>
          </template>
        </component>
        <RouteReport v-if="result.route&&sharedBattle" class="league-route" :mode="mode" :result="result" :pct="pct"/>
        <component v-if="!sharedBattle" :is="result.depth||result.route||result.bloc?'details':'div'">
          <summary v-if="result.depth||result.route||result.bloc">{{ t('队员表现与伤害统计','Party performance and damage','メンバーの成績とダメージ') }}</summary>
          <div class="metrics">
            <b v-if="result.depth||result.route">{{ t('场均伤害','Avg. damage','平均ダメージ') }} {{ count(result.avgDamage) }}</b>
            <span>{{ t('伤害范围','Damage range','ダメージ範囲') }} {{ count(result.min) }}–{{ count(result.max) }}</span>
            <span v-if="result.depth||result.route">{{ t('平均回合','Avg. rounds','平均ターン数') }} {{ result.avgTurns.toFixed(1) }}</span>
            <span v-if="isFloor && (!forecast || fromFloor>1)">{{ t('平均通过层数','Avg. floors cleared per run','平均クリア階数') }} {{ result.avgStage.toFixed(2) }}</span>
            <span v-if="result.route">{{ t('场均击败数','Avg. knockouts','平均撃破数') }} {{ result.avgCleared.toFixed(1) }}</span>
          </div>
          <small v-if="roster">{{ t('显示进入过备战队列、累计伤害最高的前 12 只。入队率按全部挑战计算。','Top 12 by total damage among members that joined the six. Entry rate uses all runs.','出場候補に入ったポケモンのうち、累計ダメージ上位12匹を表示します。選出率の分母は全試行です。') }}</small>
          <div class="performance">
            <article v-for="{m,i} in performanceRows" :key="i" :style="tint(m.id)">
              <TrainingRow :member="m" simulator :guest="!!loanLabel(m)" :fixed-bonus="fixedBonus" :ban="m.ban">
                <template #sprite><PokedexSprite :mon-id="m.id" :shiny="m.shiny" alt=""/></template>
                <small>{{ t('场均伤害','Avg. damage','平均ダメージ') }} {{ count(result.damage[i]/result.n) }}</small>
              </TrainingRow>
              <div class="damage-meter"><i :style="{width:width(result.damage[i]/share)}"></i></div>
              <small>{{ t('伤害占比','Share','ダメージ割合') }} <b>{{ pct(result.damage[i]/share) }}</b></small>
              <small v-if="roster">{{ t('入队率','Entry rate','選出率') }} <b>{{ pct(result.ready[i]/result.n) }}</b></small>
              <small v-else-if="mode!=='worldboss'">{{ t('存活率','Survival','生存率') }} <b>{{ pct(result.alive[i]/result.n) }}</b></small>
            </article>
          </div>
          <div v-if="isFloor&&failures.length" class="stops"><b>{{ t('未通过的楼层','Failed floors','クリアできなかった階') }}</b><span v-for="[key,n] in failures" :key="key">{{ key }} · {{ n }} {{ t('场','losses','敗') }}</span></div>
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
.performance .training-row {grid-column:1/-1}
.performance article:has(.loan) {border-color:var(--vp-c-brand-1)}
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
.sim .unit.loan {border-color:var(--vp-c-brand-1)}
.sim .unit:focus-visible {outline:2px solid var(--vp-c-brand-1);outline-offset:2px}
.sim .unit.empty b {max-width:100%;overflow-wrap:anywhere}
.sim .unit.empty {border:1px dashed var(--line);background:transparent;color:var(--quiet);box-shadow:none;font-size:13px}
.sim .unit.empty b {font-size:25px;line-height:1}
.sim .member {margin:11px 0;padding:5px 10px;background:var(--tint);border-radius:10px}
.sim .member .slot {border-top:0}
.sim .unit.reserveRow {background:var(--vp-c-bg-soft);border-style:dashed}
.sim .reserveRow :deep(.training-unit>img) {opacity:.55}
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
  .party-deck,.party-deck:has(>:nth-child(7)),.party-deck.compact:not(:has(>:nth-child(4))) {grid-template-columns:repeat(2,minmax(0,1fr))}
  .sim .member {padding:2px 5px}
  .sim .member .slot .actions button {width:31px}
  .sim .launch label {justify-content:space-between;width:100%}
  .sim .launch select {width:130px}
}
</style>
