<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useLocale } from '../utils/i18n';
import { challengeRegion, eliteScope, eliteNight } from '../utils/eliteBoxGate.mjs';
import { challengeRow } from '../utils/eliteBoxTarget.mjs';
import { battleEnvironment } from '../utils/winModes.mjs';
import { sideForSimulation, useBoxClock } from '../utils/boxTeam/simulation.mjs';
import { rememberFields } from '../utils/boxTeam/session';
import { cardBonuses, guestAccess, guestVersion, needsReplayChoice } from '../utils/eliteBoxGuest.mjs';
import { bossOnlyZone, captureAccess } from '../utils/eliteBoxGoal.mjs';
import { pityCounter, throwBudget } from '../utils/captureClock.mjs';
import { eliteSource } from '../utils/eliteBoxStages.mjs';
import targets from '../../data/win-targets.json';
import model from '../../data/win-rules.json';

const props = defineProps<{
  box: {linkTo?: string | null; mons: unknown[]};
  revision: number | string;
  target: {id: number | string; tier: number; encounter?:string; forme?:number};
}>();
const emit = defineEmits<{
  change: [value: {ready: boolean; night: boolean; context: Record<string, unknown>}];
}>();
const { t, tf, regionName } = useLocale();
const { night } = useBoxClock();
const phase = computed(() => eliteNight(props.target.id, night.value));
const bossConditions = computed(() => {
  if(!bossOnlyZone(props.target))return '';
  const env=battleEnvironment('zone',challengeRow(props.target),phase.value);
  const weather:Record<string,string>={
    clear:t('晴朗','Clear','晴れ'), storm:t('雷暴','Thunderstorm','雷雨'),
    snow:t('下雪','Snow','雪'), ash:t('火山灰','Volcanic ash','火山灰')
  };
  return [env.night?t('夜间','Night','夜'):t('白天','Day','昼'),weather[env.weather]].join(' · ');
});
const region = computed(() => challengeRegion(props.target));
const side = computed(() => sideForSimulation(props.box, region.value));
const choice = ref('');
rememberFields('elite/'+region.value,{choice});
const link = computed(() => side.value !== undefined ? side.value : choice.value === 'home' ? null : choice.value || undefined);
const enabled=ref(false),rank=ref(5),bonus=ref<number|string>(20),taste=ref(true);
rememberFields('elite/guest',{enabled,rank,bonus,taste});
const teamCount=ref(1);
const goal=ref('rate');
// Live capture progress and the current window are not in compact imports.
const canThrow=ref(false);
const misses=ref<number|string>(0);
const blocked=computed(()=>captureAccess(props.target,props.box));
const counter=computed(()=>goal.value==='capture'&&pityCounter(props.target.encounter,props.target.id));
const invalidMisses=computed(()=>counter.value&&(!Number.isSafeInteger(misses.value)||Number(misses.value)<0));
const nextBall=computed(()=>{
  if(!counter.value||invalidMisses.value)return null;
  const base=counter.value==='legTries'?targets.normalCatch:targets.catchRate;
  return Number((100*throwBudget(counter.value,base,Number(misses.value)).nextRate).toFixed(4));
});
rememberFields('elite',{teamCount});
rememberFields('elite/goal/'+[props.target.encounter??'elite',props.target.forme??props.target.id,props.target.tier].join('/'),{goal,misses});
const attempt=ref(4);
rememberFields('elite/guest/'+props.target.id,{attempt});
const askReplay=computed(()=>needsReplayChoice(props.target));
const best=computed(()=>askReplay.value?attempt.value:undefined);
const reason=computed(()=>guestAccess(props.target,link.value,best.value));
const borrowing=computed(()=>enabled.value&&!reason.value);
const messages: Record<string,[string,string,string]>={
  roam:['普通游走使用冒险队，不能借员。','Roaming uses the adventure party. Guests cannot join.','通常の徘徊戦は冒険チームで戦うため、ポケモンを借りられません。'],
  replay:['精英 V 复战会移除借员，只推荐自有队。','Elite V rematches remove guests. Only owned teams apply.','エリート V の再挑戦では借りたポケモンが外れるため、自前のチームのみ表示します。'],
  region:['借员和目标需在同一侧。','The guest and target must be on the same side of the link.','借りるポケモンと挑戦先は、接続中の2地域のうち同じ側にいる必要があります。']
};
const context = computed(() => ({
  simulation:true, eliteModel:guestVersion, linkTo:link.value, eliteTeamCount:teamCount.value, eliteRoster:borrowing.value?'guest':'own',
  eliteGoal:goal.value,...goal.value==='capture'&&{eliteCanThrow:canThrow.value},
  ...counter.value&&!invalidMisses.value&&{eliteMisses:misses.value},
  ...best.value!==undefined&&{eliteBest:best.value},
  ...borrowing.value&&{eliteGuest:{rank:rank.value,bonus:bonus.value,taste:taste.value}}
}));
const check = computed(() => eliteScope({ ...props, night: phase.value, context: context.value }));
watch([check,invalidMisses,blocked], ([value]) => emit('change', {
  ready: value.status === 'ready'&&!invalidMisses.value&&(goal.value!=='capture'||(!blocked.value&&canThrow.value)),
  night: phase.value, context: context.value
}), {immediate:true});
</script>

<template>
  <section class="eb-settings" data-elite-settings>
    <label v-if="side === undefined">
      {{ tf('这份旧 Box 分为两地。{region}属于哪一侧？','This older Box has two sides. Which includes {region}?',{region:regionName(region)}, '旧形式のボックスは2つの地域に分かれています。{region}はどちらですか？') }}
      <select v-model="choice" class="pc-select" data-elite-field="linkTo">
        <option value="" disabled>{{ t('选择地区归属','Choose side', '地域の所属を選択') }}</option>
        <option value="home">{{ t('原有地区','Home side', '元の地域') }}</option>
        <option :value="region">{{ t('正在连接的新地区','Newly linked side', '接続中の新しい地域') }}</option>
      </select>
    </label>
    <div v-if="check.reason === 'NO_LEGAL_TEAM'" role="status" data-elite-issue="NO_LEGAL_TEAM">
      {{ t('这个地区没有可出战的成员，请检查地区归属。','No eligible members here. Check the linked region.', 'この地域に出場できるポケモンがいません。地域の所属を確認してください。') }}
    </div>
    <div v-else-if="check.reason==='RULE_MISMATCH'" role="status">{{ t('本关资料与战斗模型不匹配，暂停计算。','Encounter data and battle model differ. Calculation unavailable.','ステージ情報とバトルモデルが一致しないため計算できません。') }}</div>
    <div v-else-if="check.status === 'invalid'" role="status">{{ t('请检查目标和 Box 文件。','Check your target and Box file.', '対象とボックスのファイルを確認してください。') }}</div>
    <template v-else-if="check.status==='ready'">
      <small data-elite-model>{{ t('战斗模型','Battle model','バトルモデル') }} {{ model.version }}<template v-if="model.version!==eliteSource.release.version"> · {{ tf('旧版估算，不适用于 {v}','Legacy estimates do not apply to {v}',{v:eliteSource.release.version},'旧版の推定値は {v} には適用できません') }}</template></small>
      <div class="goal" role="group" :aria-label="t('配队目标','Search goal','編成の目標')">
        <button type="button" data-elite-goal="rate" :aria-pressed="goal==='rate'" @click="goal='rate'">{{ t('胜率最高','Highest win rate','勝率優先') }}</button>
        <button type="button" data-elite-goal="time" :aria-pressed="goal==='time'" @click="goal='time'">{{ t('最快打赢一次','Fastest win','最短で1勝') }}</button>
        <button type="button" data-elite-goal="capture" :aria-pressed="goal==='capture'" :disabled="!!blocked" @click="goal='capture'">{{ t('最快捕获一次','Fastest catch','最短で捕獲') }}</button>
      </div>
      <p v-if="bossConditions" data-elite-boss-only>
        {{ tf('仅估算满血首领战（{env}）。不含前四场野战及其消耗，无法估算完整捕获时间。','Boss only at full HP ({env}). The four wild battles and their effects are excluded. Total catch time is unavailable.',{env:bossConditions},'全員HP満タンでボス戦のみを推定します（{env}）。道中の野生戦4回とその消耗を含まないため、捕獲までの総時間は算出できません。') }}
      </p>
      <p v-if="blocked==='no-throw'">{{ t('该关不投球。','No ball is thrown here.','このステージでは捕獲できません。') }}</p>
      <p v-else-if="blocked==='caught'">{{ t('已记录捕获，无法估算再次捕获。','Catch recorded. A repeat catch cannot be estimated.','捕獲済みのため、再捕獲時間は算出できません。') }}</p>
      <p v-else-if="blocked==='roaming'">{{ t('再次遭遇的等待时间未知，无法比较捕获时间。','Time to the next encounter is unknown. Catch time is unavailable.','再遭遇までの待ち時間が不明なため、捕獲時間は比較できません。') }}</p>
      <template v-else-if="!blocked&&goal==='capture'">
        <label class="guest-toggle"><input type="checkbox" v-model="canThrow" data-elite-can-throw>
          {{ t('确认当前可挑战此形态，获胜后可投球','I can challenge this form now and throw a ball on a win','この姿に今挑戦でき、勝利時にボールを投げられる') }}
        </label>
        <label v-if="counter">
          <template v-if="counter==='cx'">{{ t('此异色超级团战已投空次数','Failed throws on this shiny Mega raid','この色違いメガレイドでの捕獲失敗回数') }}</template>
          <template v-else-if="counter==='mc'">{{ t('此普通超级团战已投空次数','Failed throws on this regular Mega raid','この通常メガレイドでの捕獲失敗回数') }}</template>
          <template v-else>{{ t('此形态已投空次数（保底）','Failed throws on this form (pity)','この姿での捕獲失敗回数（救済）') }}</template>
          <input class="pc-select" type="number" min="0" step="1" v-model.number="misses" data-elite-misses>
        </label>
        <p v-if="invalidMisses" role="alert">{{ t('请填非负整数。','Enter a non-negative integer.','0以上の整数を入力してください。') }}</p>
        <small v-else-if="nextBall!=null" data-next-ball>{{ tf('获胜后下一球捕获率 {p}%','Next throw after victory: {p}%',{ p: nextBall }, '勝利後の次の1球の捕獲率 {p}%') }}</small>
        <p>{{ t('按可捕获、窗口持续开放和普通球估算，含投空与重开，不计等待活动和操作时间。','Assumes an eligible catch, an open window and regular balls. Includes misses and resets, excluding event waits and input time.','捕獲可能な期間中に通常のボールを使う想定です。捕獲失敗と再挑戦を含み、開催待ちや操作時間は除きます。') }}</p>
      </template>
      <p v-if="goal==='time'">{{ t('4× 战斗时间，计入败场和重试，不计前路与等待。','4× battle time includes losses and retries, excluding travel and waits.','4倍速で敗北と再挑戦を含むバトル時間です。移動・待機は除きます。') }}</p>
      <label v-if="askReplay">{{ t('精英 V 挑战类型','Elite V attempt', 'エリート V の挑戦種別') }}
        <select v-model="attempt" class="pc-select" data-guest-previous>
          <option :value="4">{{ t('首次挑战 V','First clear attempt', 'V に初挑戦') }}</option>
          <option :value="5">{{ t('已通关，准备复战','Rematch', 'クリア済み・再挑戦') }}</option>
        </select>
      </label>
      <div class="preferences">
        <div class="roster" role="group" :aria-label="t('配队方式','Team source', '編成方法')">
          <button type="button" data-elite-own :aria-pressed="!borrowing" @click="enabled=false">
            {{ t('全自有','Owned only', 'すべて自前') }}
          </button>
          <button type="button" data-elite-guest :aria-pressed="borrowing" :disabled="!!reason" @click="enabled=true">
            {{ t('借一只','One guest', '1匹借りる') }}
          </button>
        </div>
        <div class="count">
          <strong>{{ t('推荐队数','Teams to recommend', 'おすすめチーム数') }}</strong>
          <div class="roster count-options" role="group" :aria-label="t('推荐队数','Teams to recommend', 'おすすめチーム数')">
            <button v-for="n in [1,5,10]" :key="n" type="button" :data-team-count="n"
              :aria-pressed="teamCount===n" @click="teamCount=n">{{ n }}</button>
          </div>
        </div>
      </div>
      <p>{{ t('每队比较 1–6 只的合法编队。','Compares legal parties of 1–6 Pokémon.','1〜6匹の編成を比較します。') }}</p>
      <p v-if="reason" data-guest-reason>{{ t(...messages[reason]) }}</p>
      <div v-else-if="enabled" class="guest">
        <p>{{ t('按已解锁预演，每队借一只。请在游戏确认好友已挂出、两地联盟已通过且今天可借。',
          'Assumes access and one guest. Check the friend listing, both regional League clears and daily availability in game.', '解放済みとして1匹借ります。貸出状況、両地方のリーグクリア、当日の利用可否をゲーム内で確認してください。') }}</p>
        <div class="guest-fields">
          <label>{{ t('借员等级 100 · 进阶','Lv. 100 guest · Rank', '借りるポケモン Lv.100・ランク') }}
            <select class="pc-select" v-model="rank" data-guest-rank>
              <option v-for="n in 6" :key="n" :value="n-1">R{{ n-1 }}</option>
            </select>
          </label>
          <label>{{ t('好友卡颜色与图鉴','Card color and Dex', '借りるポケモンの色と図鑑ボーナス') }}
            <select class="pc-select" v-model="bonus" data-guest-bonus>
              <option value="normal">{{ t('普通色','Regular', '通常色') }}</option>
              <option v-for="n in cardBonuses" :key="n" :value="n">{{ t('异色','Shiny', '色違い') }} +{{ n }}%</option>
            </select>
          </label>
        </div>
        <label class="guest-toggle"><input type="checkbox" v-model="taste" data-guest-taste>
          {{ t('满口味加较高攻击，减另一攻击','Max taste for the stronger attack, lower the other', '味の好みは最大まで育成。攻撃と特攻の高い方を上げ、もう一方を下げます。') }}
        </label>
        <p>{{ t('借员招式全开。同一好友每天最多借三只。','Guests use all moves. Up to three per friend each day.', '借りるポケモンは全技を使用します。同じフレンドからは1日3匹まで借りられます。') }}
          {{ target.encounter==='chapterRaid'?t('章节团战不消耗借员。','Chapter raids do not spend a use.', '章のレイドでは借用回数を消費しません。'):
            target.encounter==='league'?t('联盟通关时消耗。','A League clear spends a use.','リーグクリア時に消費します。'):
            target.tier?t('首次通过未记过的阶才消耗。','A new stage clear spends a use.', '各段階の初回クリア時だけ借用回数を消費します。'):
            t('新步骤捕获成功才消耗。','Only a successful catch on a new step spends a use.', '新しい段階で捕獲に成功したときだけ借用回数を消費します。') }}</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.eb-settings { font-size:14px;color:var(--vp-c-text-2); }
.eb-settings label { display:grid;gap:5px; }
.eb-settings select,.eb-settings input[type=number] { width:min(100%,320px);min-width:0;min-height:40px; }
.roster {display:grid;grid-template-columns:1fr 1fr;gap:5px;max-width:355px;background:var(--tint);padding:4px;border-radius:10px;margin:4px 0}
.preferences {display:flex;flex-wrap:wrap;align-items:center;gap:0 22px}
.preferences > .roster {flex:1 1 260px}
.count {display:flex;align-items:center;gap:10px;flex:1 1 286px;max-width:355px}
.count strong {font-size:13px;color:var(--vp-c-text-1)}
.count-options {grid-template-columns:repeat(3,1fr);flex:1}
.count-options button {min-width:38px}
.goal {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;border-radius:10px;background:var(--tint);max-width:540px;margin:4px 0}
.goal button {line-height:1.3;padding:5px 3px;overflow-wrap:anywhere;text-wrap:balance}
:is(.roster,.goal) button {border-radius:7px;min-height:38px;font-size:14px;font-weight:700;color:var(--vp-c-text-2);cursor:pointer}
:is(.roster,.goal) button[aria-pressed=true] {background:var(--accent);color:white;box-shadow:0 2px 4px #152e4424}
:is(.roster,.goal) button:disabled {opacity:.6;cursor:not-allowed}
:is(.roster,.goal) button:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.eb-settings .guest-toggle {display:flex;align-items:center;gap:8px;min-height:36px;cursor:pointer;color:var(--vp-c-text-1);font-weight:600}
.guest-toggle input {width:17px;height:17px;flex-shrink:0;accent-color:var(--accent)}
.eb-settings p {font-size:13px;line-height:1.55;margin:3px 0;overflow-wrap:anywhere}
.guest {padding:10px 12px;background:var(--tint);border-radius:10px}
.guest-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:6px 12px;margin:8px 0}
</style>
