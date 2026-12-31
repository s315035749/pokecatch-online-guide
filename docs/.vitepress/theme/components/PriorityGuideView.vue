<script setup lang="ts">
import { computed, ref } from 'vue';
import priorityData from '../../data/priority.json';
import { secondEgg, eggColor } from '../../../../shared/manaphy-egg.mjs';
import { matchesPriority } from '../utils/priorityRanking.mjs';
import { priorityTier } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import PokemonSlot from './PokemonSlot.vue';

const { t, tf, isEn, isJa, pokeName, typeName } = useLocale();
const { trTerm, trSceneTag, trTargetBuild } = useDomainI18n();

const GROWTH_ITEM: Record<string, [string, string]> = {
  '异色（闪光）': ['Shiny', '色違い'],
  '满口味性格（Taste）': ['Max Flavor (Taste)', '味の強化（最大）'],
  '地下宝石 Rank 1': ['Underground Gem Rank 1', '地下のジュエル ランク1'],
  '地下宝石 Rank 2': ['Underground Gem Rank 2', '地下のジュエル ランク2'],
  '地下宝石 Rank 3': ['Underground Gem Rank 3', '地下のジュエル ランク3'],
  '地下宝石 Rank 4': ['Underground Gem Rank 4', '地下のジュエル ランク4'],
  '地下宝石 Rank 5（满阶）': ['Underground Gem Rank 5 (Max)', '地下のジュエル ランク5（最大）']
};

const GROWTH_EXTRA: Record<string, [string, string]> = {
  '培育屋产糖果效率 ×10；普通宠孵蛋易获取': ['×10 Daycare Candy generation; easy to breed Shiny on non-Legendaries.', '育て屋でのアメ獲得効率が10倍。伝説以外はタマゴから色違いを狙いやすい。'],
  '对战塔商店 20 BP 换口味糖，性价比极高': ['20 BP Pokéblocks in Battle Tower Shop; highest early cost-efficiency.', 'バトルタワーのショップで20 BPでポロックと交換でき、序盤の費用対効果が高い。'],
  '突破精英 I 骑拉帝纳/捷克罗姆硬门槛关键档': ['Key threshold for Elite I Giratina / Zekrom prerequisites.', 'ギラティナとゼクロムのエリートIの条件を満たすために重要。'],
  '突破精英 III/IV 盖诺赛克特硬门槛，解锁全卡带': ['Required for Elite III/IV Genesect drives & late-stage unlocks.', 'ゲノセクトのエリートIII・IVの条件を満たし、全カセットを解放するために必要。'],
  '终局高层对战塔 / 地下大洞窟深层冲榜': ['High-floor Battle Tower & deep Underground pushing.', '終盤のバトルタワー上層や地下大洞窟の深層で記録を狙う。'],
  '高难精英 IV/V 速刷与世界 Boss 冲分': ['Elite IV/V farming & World Boss leaderboard pushing.', '高難度のエリートIV・Vの周回やワールドボスのスコア稼ぎに。'],
  '全属性直接翻倍；每阶升级经验需求 ×1.5': ['Doubles all base stats (EXP requirement scales ×1.5 per rank).', '全能力が約2倍。ランクが1上がるごとに必要経験値が1.5倍。']
};

function trGrowthItem(s: string): string {
  return GROWTH_ITEM[s] ? t(s, ...GROWTH_ITEM[s]) : trTerm(s);
}

function trGrowthExtra(s: string): string {
  return GROWTH_EXTRA[s] ? t(s, ...GROWTH_EXTRA[s]) : trTerm(s);
}

function trStatMult(s: string): string {
  if (isJa.value) return s.replace('主攻或速度单项最高', '攻撃・特攻・素早さのいずれか最大').replace('全属性', '全能力');
  if (!isEn.value) return s;
  return s
    .replace('全属性直接翻倍；每阶升级经验需求 ×1.5', 'All stats ×2.01 (EXP ×1.5/rank)')
    .replace('主攻或速度单项最高', 'Atk/SpA/Spe up to')
    .replace('全属性', 'All stats');
}

function trBreedNoteText(note: string): string {
  if (!note) return note;
  const fixed: Record<string, [string, string]> = {
    '培育屋可孵蛋（异色亲代 1/16，配靛莓果 1/8）': ['Breedable in Daycare (1/16 Shiny parent, 1/8 with Belue Berry)', '育て屋でタマゴを入手可能（色違いの親で1/16、ベリブのみを使うと1/8）'],
    '完成任务后培育屋可孵蛋（异色亲代 1/16，配靛莓果 1/8）': ['Breedable after quest completion (1/16 Shiny parent, 1/8 with Belue Berry)', 'クエスト達成後にタマゴを入手可能（色違いの親で1/16、ベリブのみを使うと1/8）'],
    '传说不可孵蛋（优先宝石升阶）': ['Legendaries cannot breed (prioritize Gem Rank upgrades)', '伝説はタマゴから入手不可（ジュエルでのランクアップを優先）'],
    '培育屋禁产蛋名单（仅野生/定点刷闪）': ['Unbreedable list (wild / static Shiny only)', '育て屋ではタマゴが見つからないため、野生か固定シンボルで色違いを狙う'],
    '仅产霏欧纳蛋，无法通过孵蛋产出玛纳霏本体': ['Produces Phione Eggs only; cannot breed Manaphy itself', 'フィオネのタマゴしか見つからないため、マナフィは入手不可'],
    '无法生蛋（只能野生或活动/系统直接刷闪）': ['Cannot breed (wild/event/system Shiny only)', 'タマゴからは入手不可。野生、イベント、システム配布で色違いを狙う']
  };
  return fixed[note] ? t(note, ...fixed[note]) : trTerm(note);
}

const props = withDefaults(
  defineProps<{
    mode?: 'all' | 'shiny' | 'rank';
  }>(),
  {
    mode: 'all'
  }
);

const activeTab = ref<'regular' | 'legend' | 'growth'>(
  props.mode === 'rank' ? 'legend' : 'regular'
);
const tierFilter = priorityTier;
const query = ref('');

const effectiveListType = computed<'regular' | 'legend' | 'growth'>(() => {
  if (props.mode === 'shiny') return 'regular';
  if (props.mode === 'rank') return 'legend';
  return activeTab.value;
});

// 识别当前榜单中出现频率最高的通用孵蛋说明，提至列表顶部展示一次
const sharedBreedNote = computed(() => {
  const src = effectiveListType.value === 'regular' ? priorityData.regularPriority : priorityData.legendPriority;
  const counts = new Map<string, number>();
  for (const item of src) {
    if (!item.breedNote) continue;
    counts.set(item.breedNote, (counts.get(item.breedNote) || 0) + 1);
  }
  let topNote = '';
  let topCnt = 0;
  for (const [note, cnt] of counts.entries()) {
    if (cnt > topCnt) {
      topNote = note;
      topCnt = cnt;
    }
  }
  return topCnt >= Math.ceil(src.length * 0.5) ? topNote : '';
});

const fullList = computed(() => {
  const src = effectiveListType.value === 'regular' ? priorityData.regularPriority : priorityData.legendPriority;
  return src.map((item, i) => ({ ...item, place: i + 1 }));
});
const currentList = computed(() => {
  const q = query.value.trim().toLowerCase();
  return fullList.value.filter((item) => {
    if (tierFilter.value !== 'all' && item.tier !== tierFilter.value) return false;
    if (!q) return true;
    if (matchesPriority(item, q, pokeName(item.id, item.nameZh))) return true;
    if (/^#?\d+$/.test(q)) return false;
    return (
      item.reasons.some((r) => r.toLowerCase().includes(q) || trSceneTag(r).toLowerCase().includes(q)) ||
      item.targetBuild.toLowerCase().includes(q) ||
      trTargetBuild(item.targetBuild).toLowerCase().includes(q)
    );
  });
});

function clearFilters() {
  tierFilter.value = 'all';
  query.value = '';
}
</script>

<template>
  <div class="prio-wrap">
    <div class="guide-content">
      <!-- 仅旧汇总页显示 3 个 Tab -->
      <div v-if="mode === 'all'" class="pc-tabs" role="group" :aria-label="t('养成优先级榜单切换', 'Switch priority tab', '育成優先度ランキングの切り替え')">
        <button
          type="button"
          :aria-pressed="activeTab === 'regular'"
          class="pc-tab"
          :class="{ active: activeTab === 'regular' }"
          @click="activeTab = 'regular'"
        >
          {{ t('非传说', 'Non-legendary', '伝説・幻以外') }}
        </button>
        <button
          type="button"
          :aria-pressed="activeTab === 'legend'"
          class="pc-tab"
          :class="{ active: activeTab === 'legend' }"
          @click="activeTab = 'legend'"
        >
          {{ t('传说与幻兽', 'Legendary & Mythical', '伝説・幻') }}
        </button>
        <button
          type="button"
          :aria-pressed="activeTab === 'growth'"
          class="pc-tab"
          :class="{ active: activeTab === 'growth' }"
          @click="activeTab = 'growth'"
        >
          {{ t('收益与孵蛋规则', 'Stats & breeding', '強化効果とタマゴの仕組み') }}
        </button>
      </div>

      <!-- 优先级榜单 -->
      <template v-if="effectiveListType !== 'growth'">
        <div class="pc-controls">
          <input
            v-model="query"
            class="pc-input"
            type="search"
            :placeholder="t('名称、图鉴编号、用途或练度', 'Name, Dex number, role or build', '名前、図鑑番号、用途、育成目標')"
            :aria-label="t('搜索名称、图鉴编号、用途或练度', 'Search by name, Dex number, role or build', '名前、図鑑番号、用途、育成目標で検索')"
          />

          <span class="pc-meta" role="status">
            {{ tf('显示 {n} / {total}', 'Showing {n} of {total}', { n: currentList.length, total: fullList.length }, '{total}匹中{n}匹を表示') }}{{ tierFilter !== 'all' ? ` (${tierFilter})` : '' }}
          </span>

          <button v-if="tierFilter !== 'all' || query" type="button" class="pc-btn pc-btn-sm" @click="clearFilters">
            {{ t('清空筛选', 'Clear Filters', '絞り込みを解除') }}
          </button>
        </div>

        <div v-if="currentList.length" class="shared-note">
          <strong>v{{ priorityData.gameVersion }}</strong>
          {{ t('按各组旧版得分排序，筛选保留原顺位。', 'Ranked by historical score within each group. Filters keep original ranks.', 'グループごとに旧版のスコア順で表示。絞り込んでも元の順位を維持します。') }}
          <span v-if="sharedBreedNote && currentList.some(item => item.breedNote === sharedBreedNote)">
            {{ effectiveListType === 'regular' ? t('本组可孵蛋。', 'This group can breed.', 'このグループはタマゴから入手できます。') : t('本组无法通过孵蛋获取本体。', 'This group cannot hatch from eggs.', 'このグループはタマゴから直接入手できません。') }}
          </span>
        </div>

        <div v-if="!currentList.length" class="pc-empty">
          {{ t('没有匹配的推荐对象。清空筛选条件后可查看全部优先级榜单。', 'No matching entries. Clear filters to show all.', '一致する候補がありません。絞り込みを解除すると全順位を表示できます。') }}
        </div>

        <div v-else class="prio-list">
          <div
            v-for="item in currentList"
            :key="item.id"
            class="prio-card"
            :class="`tier-${item.tier.toLowerCase()}`"
          >
            <div class="prio-left">
              <div class="prio-place">
                <strong>{{ item.place }}</strong>
                <span class="tier-badge" :class="`tb-${item.tier.toLowerCase()}`">{{ item.tier }}</span>
              </div>
              <PokemonSlot
                :id="item.id"
                :name="pokeName(item.id, item.nameZh)"
                :sub-text="`#${item.num} · ${item.typesZh.map((tz, i) => typeName(item.types[i], tz)).join(' / ')}`"
                variant="inline"
              />
              <span class="prio-score">{{ t('旧版分', 'Score', '旧スコア') }} <b>{{ item.priorityScore.toFixed(1) }}</b></span>
            </div>

            <div class="prio-mid">
              <div class="build-line">
                <span class="build-label">{{ t('旧版目标', 'Target', '旧育成目標') }}</span>
                <strong>{{ trTargetBuild(item.targetBuild) }}</strong>
              </div>
              <div class="reasons">{{ item.reasons.map(r => trSceneTag(r)).join(' · ') }}</div>
              <div v-if="item.breedNote && item.breedNote !== sharedBreedNote" class="breed-note">
                {{ trBreedNoteText(item.breedNote) }}
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- 进阶优先专属补充：全养成数值收益表 -->
      <div v-if="mode === 'rank' || effectiveListType === 'growth'" class="pc-section-box">
        <div class="pc-section-title">
          <span>v{{ priorityData.gameVersion }} · {{ t('养成增益对照', 'Stat gains', '育成による能力の変化') }}</span>
        </div>
        <div class="pc-table-wrap">
          <table class="pc-table growth-table">
            <thead>
              <tr>
                <th>{{ t('养成项目', 'System', '育成項目') }}</th>
                <th>{{ t('面板增益', 'Stat Gain', '能力の上昇量') }}</th>
                <th>{{ t('实战定位与说明', 'Role & Notes', '用途と補足') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="g in priorityData.growthTable" :key="g.item">
                <td><strong>{{ trGrowthItem(g.item) }}</strong></td>
                <td class="gain">{{ trStatMult(g.statMult) }}</td>
                <td>{{ trGrowthExtra(g.extra) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <!-- 异色推荐专属补充：培育屋机制 -->
      <details v-if="mode === 'shiny' || effectiveListType === 'growth'" class="pc-details">
        <summary>{{ t('培育屋解锁、异色概率与产蛋限制', 'Daycare unlock, shiny odds and breeding limits', '育て屋の解放条件・色違いの確率・タマゴの制限') }}</summary>
        <ul class="mech-list">
          <li><strong>{{ t('解锁条件', 'Unlock', '解放条件') }}</strong>{{ t('：', ': ', '：') }}{{ t(priorityData.pensionMechanics.unlock, 'Defeat Misty at Cerulean Gym for the Cascade Badge', 'ハナダジムでカスミに勝ち、ブルーバッジを入手する') }}</li>
          <li><strong>{{ t('闪光概率跃升', 'Shiny Rate Progression', '色違いの確率') }}</strong>{{ t('：', ': ', '：') }}{{ tf('野生 {w} → 培育屋基础孵蛋 {b} → 异色亲代 {s} → 异色亲代 + 靛莓果 {sb}', 'Wild {w} → Daycare Base {b} → Shiny Parent {s} → Shiny Parent + Belue Berry {sb}', {
            w: isJa ? '1 / 2048（0.049%）' : isEn ? '1 / 2048 (0.049%)' : priorityData.pensionMechanics.wildShinyRate,
            b: isJa ? '1 / 512（0.195%、野生の4倍）' : isEn ? '1 / 512 (0.195%, 4× Wild)' : priorityData.pensionMechanics.eggBaseShinyRate,
            s: isJa ? '1 / 16（6.25%）' : isEn ? '1 / 16 (6.25%, Shiny Parent)' : priorityData.pensionMechanics.eggShinyParentRate,
            sb: isJa ? '1 / 8（12.5%、メタモンにベリブのみを与えると確率が2倍）' : isEn ? '1 / 8 (12.5%, Shiny Parent + Belue Berry on Ditto ×2)' : priorityData.pensionMechanics.eggShinyParentWithBerry
          }, '野生 {w} → 育て屋の基本確率 {b} → 色違いの親 {s} → 色違いの親＋ベリブのみ {sb}') }}</li>
          <li><strong>{{ t('靛莓果来源', 'Belue Berry Source', 'ベリブのみの入手方法') }}</strong>{{ t('：', ': ', '：') }}{{ t(priorityData.pensionMechanics.belueBerrySource, 'Trade 250 BP at the Battle Tower shop after reaching floor 75. Ditto can store 4 berries, one per egg.', 'バトルタワー75階以上のショップで250 BPと交換。メタモンには最大4個まで持たせられ、タマゴ1個につき1個消費します。') }}</li>
          <li><strong>{{ t('产蛋与孵化', 'Egg cycle', 'タマゴの発見とふか') }}</strong>{{ t('：', ': ', '：') }}{{ tf('产蛋 {e} 小时 + 孵化 {h} 小时（配合异色亲代产糖果效率 ×10）。孵化器已满时，剧情/刷图掉蛋（含第 70 章大晴天首访必掉的燃烧虫蛋）会自动进入等待队列，空出蛋位后自动开始孵化。', 'Egg laying {e}h + Hatching {h}h (Shiny parents yield ×10 Candy rate). When incubators are full, story/zone Egg drops (including Ch.70 Sunny first-visit Larvesta Egg) enter a waiting queue automatically.', {
            e: priorityData.pensionMechanics.eggTimeHours,
            h: priorityData.pensionMechanics.hatchTimeHours
          }, 'タマゴの発見まで{e}時間、ふかまで{h}時間。色違いの親がいるとアメの獲得効率が10倍になります。ふかそうちが満杯のとき、ストーリーや探索で得たタマゴ（第70章の快晴時の初訪問で必ずもらえるメラルバのタマゴも含む）は自動で順番待ちになり、空き次第ふかが始まります。') }}</li>
          <li><strong>{{ t('糖果与经验产出', 'Candy & EXP Output', 'アメと経験値') }}</strong>{{ t('：', ': ', '：') }}{{ tf('每 {m} 分钟结算一次糖果与家族经验。离线糖果最多累计 8 小时，按每次结算时的等级依次计算经验。', 'Candy and family XP are awarded every {m} minutes. Up to 8 hours of offline candy count, with XP calculated at the current level for each interval.', { m: priorityData.pensionMechanics.candyIntervalMin }, '{m}分ごとにアメと系統の経験値を獲得します。オフラインのアメは最大8時間分まで。経験値は各回のレベルに応じて順に計算されます。') }}</li>
          <li><strong>{{ t('玛纳霏任务蛋', 'Manaphy quest Eggs', 'マナフィのクエストのタマゴ') }}</strong>{{ t('：', ': ', '：') }}{{ t(secondEgg.zh, secondEgg.en, 'マナフィをかえした後、さらにタマゴを100個かえします。進捗はゲーム内の図鑑で確認できます。マナフィを手持ちに入れ、第59章の220番水道、第60章の223番水道、第66章の226番水道のいずれかを訪れると、2個目のクエストのタマゴが必ず手に入ります。') }} {{ t(eggColor.zh, eggColor.en, '1個目は必ず通常色です。2個目は基本的に色違いですが、所持するマナフィが全て色違いの場合は通常色になります。どちらも色違い確率アップの影響を受けません。') }}</li>
          <li><strong>{{ t('百变怪与任务宝可梦', 'Ditto and quest Pokémon', 'メタモンとクエスト対象のポケモン') }}</strong>{{ t('：', ': ', '：') }}{{ t('百变怪永久拥有 2 个槽位（第 2 只作为普通亲代产百变怪蛋并赚取家族经验）；花岩怪、洛托姆及其 5 种形态完成各自任务后均已开放孵蛋，洛托姆形态孵出同形态。', 'Ditto permanently has 2 slots (the 2nd acts as a regular parent laying Ditto Eggs & earning family EXP). Spiritomb, Rotom, and all 5 Rotom forms can breed once their quests are completed, and Rotom forms hatch the same form.', 'メタモンの枠は常に2つです。2匹目は通常の親としてメタモンのタマゴを作り、系統の経験値を獲得します。ミカルゲ、ロトムとその5つのフォルムは、それぞれのクエスト達成後にタマゴを入手できます。ロトムは親と同じフォルムで生まれます。') }}</li>
          <li><strong>{{ t('禁止产蛋名单', 'Unbreedable List', 'タマゴが見つからないポケモン') }}</strong>{{ t('：', ': ', '：') }}{{ isJa ? priorityData.pensionMechanics.noEggNames.map(n => trTerm(n)).join('、') + '（ほかに通常の伝説・幻のポケモン。マナフィからはフィオネのタマゴが見つかります）。' : isEn ? priorityData.pensionMechanics.noEggNames.map((n) => trTerm(n)).join(', ') + ' (plus standard Legendaries & Mythicals; Manaphy produces Phione Eggs).' : priorityData.pensionMechanics.noEggNames.join('、') + '（以及常规传说/幻兽；玛纳霏可产霏欧纳蛋）。' }}</li>
        </ul>
      </details>
    </div>
  </div>
</template>

<style scoped>
.prio-wrap { container-type: inline-size; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.guide-content .pc-tabs { flex-wrap: wrap; gap: 4px; }
.guide-content .pc-tab { white-space: normal; min-height: 40px; }
.guide-content .pc-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.guide-content .pc-input { flex: 1 1 250px; min-width: 0; max-width: min(100%, 380px); min-height: 40px; }
.shared-note {
  background: var(--tint);
  border-inline-start: 3px solid var(--accent);
  line-height: 1.6;
  padding: 8px 12px;
  margin-bottom: 6px;
  font-size: 14px;
}
.shared-note strong { color: var(--accent); margin-inline-end: 6px; }
.reasons, .build-label, .breed-note, .prio-score { font-size: 14px; color: var(--pc-muted); }
.build-label { margin-inline-end: 8px; }
.prio-card { display: grid; grid-template-columns: minmax(300px, 37%) minmax(0, 1fr); gap: 6px 22px; padding: 12px 4px; align-items: center; border-bottom: 1px solid var(--keyline); }
.prio-card:is(:hover, :focus-within) { background: var(--tint); }
.prio-left { min-width: 0; display: flex; align-items: center; gap: 10px; }
.prio-place { display: grid; text-align: center; line-height: 1.4; min-width: 26px; }
.prio-place strong { font-size: 17px; color: var(--vp-c-text-1); }
.tier-badge { font-size: 14px; font-weight: 700; color: var(--accent); }
.prio-score { margin-inline-start: auto; display: grid; text-align: end; flex-shrink: 0; }
.prio-score b { font-size: 16px; color: var(--accent); }
.guide-content :deep(:is(button, input, summary):focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.tb-t1 { color: var(--vp-c-text-1); }
.tb-t2 { color: var(--pc-muted); }
.build-line { font-size: 16px; margin-bottom: 3px; }
.breed-note { color: var(--pc-warn); }
.guide-content .growth-table { display: table; width: 100%; min-width: 0; table-layout: fixed; }
.growth-table :is(th, td) { white-space: normal; padding: 10px 8px; }
.growth-table .gain, .guide-content summary { color: var(--accent); font-weight: 700; }
.guide-content summary { cursor: pointer; }
.mech-list { line-height: 1.65; max-width: 65ch; }
@container (max-width: 730px) {
  .guide-content .pc-input { font-size: 16px; }
  .guide-content .pc-controls { gap: 4px 8px; }
  .guide-content .pc-tab { flex: 1 1 0; min-width: 0; font-size: 14px; line-height: 1.3; min-height: 36px; padding: 5px 3px; }
  .prio-left { gap: 6px; }
  .prio-left :deep(.ps-avatar-name-text) { white-space: normal; overflow-wrap: anywhere; }
  .prio-card { grid-template-columns: minmax(0, 1fr); }
  .guide-content .growth-table, .growth-table tbody { display: block; }
  .growth-table thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
  .growth-table tr { display: grid; padding: 10px 0; border-bottom: 1px solid var(--keyline); }
  .growth-table td { border: 0; padding: 2px 6px; }
}
</style>
