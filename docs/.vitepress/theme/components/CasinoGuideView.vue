<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { withBase } from 'vitepress';
import casinoData from '../../data/casino.json';
import { casinoTab } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import PokemonSlot from './PokemonSlot.vue';

const { t, tf, isEn, localePath } = useLocale();
const activeTab = casinoTab;
onMounted(async () => {
  if (window.location.hash !== '#sec-coin-pusher') return;
  activeTab.value = 'pachi';
  await nextTick();
  document.getElementById('sec-coin-pusher')!.scrollIntoView({ block: 'start' });
});
const { slots, prizesSummary: totals, pachinko, coinPusher: pusher } = casinoData;
// 旧版生成数据没有槽宽。普通天降占用一次投币，但不推进胡地进化石计数。
const { binWidths, cooldownMs = 1400 } = pusher as typeof pusher & { binWidths?: number[]; cooldownMs?: number };
const firstDisplay = pusher.eligibleThreshold + Math.floor((pusher.eligibleThreshold - 1) / (pusher.skyEvery - 1));
const regularPrizes = casinoData.casinos.flatMap(c => c.prizes);
const milestones = pachinko.shinyPity.map(s => ({
  ...s,
  regularPrice: regularPrizes.find(p => p.id === s.id)?.price
}));
const fastest = pachinko.multipliers.reduce((a, b) => a.intervalMs < b.intervalMs ? a : b);
const budgetInput = ref<HTMLInputElement>();
const targetCoins = ref(0);
const sourceLabel = ref('');

// 预算速算器（单位：万金币）
const budgetWan = ref<number>(500);
const prizeFilter = ref<'all' | 'exclusive' | 'achieve' | 'wild'>('all');

const budgetPresets = computed(() => [
  { label: t('50 万', '500k'), wan: 50 },
  { label: t('100 万', '1M'), wan: 100 },
  { label: t('500 万', '5M'), wan: 500 },
  { label: t('2,000 万', '20M'), wan: 2000 },
  { label: t('5,000 万', '50M'), wan: 5000 },
  { label: t('1.5 亿', '150M'), wan: 15000 }
]);

const targetCoinPresets = computed(() => [
  { label: t('多边兽 (600 币)', 'Porygon (600 Coins)'), coins: 600 },
  { label: t('玉虹全兑成就 (1,372 币)', 'Celadon Full Exchange (1,372 Coins)'), coins: 1372 },
  { label: t('原 3 只独占兑换目标 (6,400 币)', 'Former 3-exclusive goal (6,400 Coins)'), coins: 6400 },
  ...milestones.map((s, index) => ({
    label: tf('弹珠机第 {n} 档：异色{p}（{c}）', 'Pachinko tier {n}: Shiny {p} ({c})', {
      n: index + 1, p: isEn.value ? s.nameEn : s.nameZh, c: coinsLabel(s.at)
    }),
    coins: s.at
  }))
]);

const MULTS = [1, 5, 10, 50, 100, 250] as const;
const SPEED_MAP: Record<number, number> = { 1: 1, 5: 1.5, 10: 2, 50: 3, 100: 4, 250: 5 };

const calcResult = computed(() => {
  const wan = Math.max(1, Number(budgetWan.value) || 0);
  const gold = wan * 10000;
  // 按「至少能转 200 次吃满 7-7-7 / BAR 大奖期望」选最高可用倍率
  let recMult = 1;
  for (const m of MULTS) {
    if (Math.floor(gold / (2500 * m)) >= 200) recMult = m;
  }
  const spins = Math.floor(gold / (2500 * recMult));
  const estCoins = Math.round((gold / 2500) * casinoData.slots.evCoinsPerSpin1x);
  const speed = SPEED_MAP[recMult] || 1;
  const skipNote = recMult >= 10
    ? t('自动跳过皮卡丘演出', 'Auto-skips Pikachu intro')
    : t('保留基础演出（可连点跳过）', 'Base animation (click again to skip)');
  return { gold, recMult, spins, estCoins, speed, skipNote };
});

function setBudgetByTargetCoins(coins: number, label = '') {
  sourceLabel.value = label;
  targetCoins.value = coins;
  budgetWan.value = Math.max(1, Math.ceil((coins * casinoData.slots.goldPerCoin) / 10000));
}

async function estimateTarget(coins: number, label: string) {
  setBudgetByTargetCoins(coins, label);
  activeTab.value = 'slots';
  await nextTick();
  budgetInput.value?.focus({ preventScroll: true });
  budgetInput.value?.scrollIntoView({ block: 'center' });
}

function resetTarget() {
  sourceLabel.value = '';
  targetCoins.value = 0;
}

function useBudget(wan: number) {
  resetTarget();
  budgetWan.value = wan;
}

function coinsLabel(n: number) {
  return tf('{n} 币', '{n} Coins', { n: n.toLocaleString('en-US') });
}

function fmtGold(n: number) {
  if (isEn.value) {
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 10_000) return `${Math.round(n / 1_000).toLocaleString()}k`;
    return n.toLocaleString();
  }
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(2)} 亿`;
  if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString()} 万`;
  return n.toLocaleString();
}

function shinySpriteUrl(id: number) {
  return `${import.meta.env.BASE_URL}sprites/pokemon/shiny/${id}.png`;
}

const prizeFilters = computed(() => [
  { key: 'all', label: tf('全部 {n} 项', 'All {n}', { n: totals.totalCount }) },
  { key: 'exclusive', label: t('独占或限定季', 'Exclusive or seasonal') },
  { key: 'achieve', label: t('有全兑成就的游戏城', 'Achievement locations') },
  { key: 'wild', label: t('野外或剧情可得', 'Wild or story') }
] as const);

const filteredCasinos = computed(() => {
  return casinoData.casinos
    .map((c) => {
      const prizes = c.prizes.filter((p) => {
        if (prizeFilter.value === 'all') return true;
        if (prizeFilter.value === 'exclusive') return p.tag === 'exclusive' || p.tag === 'seasonal';
        if (prizeFilter.value === 'achieve') return c.hasAchievement;
        return p.tag === 'wild' || p.tag === 'achieve';
      });
      return { ...c, prizes };
    })
    .filter((c) => c.prizes.length > 0);
});

const goldenRules = computed(() => [
  {
    title: t('倍率不影响每枚代币的平均成本', 'The average cost per Coin is the same at every multiplier'),
    desc: tf(
      '×1 到 ×250 均为 {g} ₽/币（每 100 万 ≈ {c} 币）。',
      '×1 to ×250 all cost {g} ₽/Coin (~{c} Coins per 1M).',
      { g: casinoData.slots.goldPerCoin.toLocaleString(), c: casinoData.slots.coinsPer1MGold }
    )
  },
  {
    title: t('优先保证能转 200 次', 'Aim for at least 200 spins'),
    desc: t(
      '在能转满 200 次的倍率中选最高档。转数越少，越容易错过 7-7-7 或 BAR 大奖。',
      'Use the highest bet that allows 200 spins. Short runs are more likely to miss the 7-7-7 or BAR jackpot.'
    )
  },
  {
    title: t('从 ×10 起自动跳过演出', 'Skip the intro at ×10 and above'),
    desc: t(
      '×10 起动画提速至 2–5 倍，自动跳过皮卡丘演出。例如，预算 1.5 亿 ₽ 时可选 ×250。',
      'At ×10 and above, reels run 2–5 times faster and skip the Pikachu intro. For example, a budget of 150M Gold allows ×250.'
    )
  },
  {
    title: t('弹珠机不返代币', 'Pachinko never pays out Coins'),
    desc: t(
      '弹珠机 5 币/球，不返币。缺代币只能转老虎机（开自动，或旋转中再点按钮立即停轮）。',
      'Pachinko costs 5 Coins/ball and never refunds Coins. Farm Coins in Slots (use Auto or click Spin mid-roll to stop reels).'
    )
  }
]);
</script>

<template>
  <div class="casino-wrap">
    <template v-if="activeTab === 'slots'">
      <section class="calculator">
        <h2 class="pc-section-title">{{ t('老虎机预算', 'Slot budget') }}</h2>
        <div class="calc-layout">
          <div class="budget-controls">
            <label for="casino-budget-input">{{ t('金币预算（万 ₽）', 'Gold budget (×10,000 ₽)') }}</label>
            <div class="budget-row">
              <input
                id="casino-budget-input"
                ref="budgetInput"
                v-model.number="budgetWan"
                type="number"
                min="1"
                max="500000"
                step="50"
                class="pc-input"
                aria-describedby="casino-budget-total"
                @input="resetTarget"
              />
              <span id="casino-budget-total">{{ calcResult.gold.toLocaleString('en-US') }} ₽</span>
            </div>
            <div class="pc-seg presets" role="group" :aria-label="t('快捷预算', 'Budget presets')">
              <button
                v-for="p in budgetPresets"
                :key="p.wan"
                type="button"
                class="pc-seg-btn"
                :class="{ active: budgetWan === p.wan }"
                :aria-pressed="budgetWan === p.wan"
                @click="useBudget(p.wan)"
              >{{ p.label }}</button>
            </div>
          </div>

          <div class="calc-result-grid" role="status" aria-atomic="true">
            <div class="bet-line">
              <span>{{ t('建议倍率', 'Recommended bet') }}</span>
              <strong>×{{ calcResult.recMult }}</strong>
              <span>{{ tf('每转 {g} ₽', '{g} ₽ per spin', { g: (slots.baseBet * calcResult.recMult).toLocaleString('en-US') }) }}</span>
            </div>
            <div class="returns">
              <div>
                {{ t('可转次数', 'Spins') }}
                <strong>{{ calcResult.spins.toLocaleString('en-US') }}</strong>
              </div>
              <div>
                {{ t('预计代币', 'Expected Coins') }}
                <strong>≈ {{ calcResult.estCoins.toLocaleString('en-US') }}</strong>
              </div>
            </div>
            <span v-if="calcResult.spins < 200" class="caution">
              {{ t('不足 200 转，建议先攒到 50 万 ₽。', 'Under 200 spins. Save up to 500,000 ₽ first.') }}
            </span>
            <span v-else>{{ t('可转满 200 次，实际代币数仍有波动。', 'Enough for 200 spins. Actual payouts vary.') }}</span>
            <span>{{ tf('动画 {s}×', 'Speed: {s}×', { s: calcResult.speed }) }} · {{ calcResult.skipNote }}</span>
          </div>

          <div class="target-control">
            <label for="casino-target">{{ t('按代币目标估算预算', 'Estimate budget by Coin target') }}</label>
            <select
              id="casino-target"
              class="pc-select"
              :value="sourceLabel ? 'source' : targetCoins"
              @change="setBudgetByTargetCoins(Number(($event.target as HTMLSelectElement).value))"
            >
              <option :value="0" disabled>{{ t('选择兑换或保底目标', 'Choose a prize or milestone') }}</option>
              <option v-if="sourceLabel" value="source" disabled>{{ sourceLabel }} · {{ coinsLabel(targetCoins) }}</option>
              <option v-for="preset in targetCoinPresets" :key="preset.coins" :value="preset.coins">{{ preset.label }}</option>
            </select>
            <span v-if="targetCoins" class="muted">
              {{ tf('目标 {n} 币，按平均成本估算，不保证达标。', 'Target: {n} Coins. This average cost does not guarantee the target.', { n: targetCoins.toLocaleString('en-US') }) }}
            </span>
          </div>
        </div>
        <details class="pc-details">
          <summary>{{ t('查看倍率选择和代币规则', 'How bets and payouts work') }}</summary>
          <dl class="rule-list">
            <div v-for="rule in goldenRules" :key="rule.title">
              <dt>{{ rule.title }}</dt>
              <dd>{{ rule.desc }}</dd>
            </div>
          </dl>
        </details>
      </section>

      <section>
        <h2 id="casino-comparison" class="pc-section-title">{{ t('100 万金币的倍率对比', 'Bet comparison for 1M Gold') }}</h2>
        <div class="pc-table-wrap" tabindex="0" role="region" aria-labelledby="casino-comparison">
          <table class="pc-table casino-table">
            <thead>
              <tr>
                <th scope="col">{{ t('倍率', 'Bet') }}</th>
                <th scope="col">{{ t('每转花费', 'Cost per spin') }}</th>
                <th scope="col">{{ t('转数', 'Spins') }}</th>
                <th scope="col">{{ t('动画速度', 'Speed') }}</th>
                <th scope="col">{{ t('建议起始预算', 'Suggested budget') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in slots.budgetComparison" :key="row.mult">
                <td><strong>×{{ row.mult }}</strong></td>
                <td>{{ row.betGold.toLocaleString('en-US') }} ₽</td>
                <td>{{ row.spinsPer1M }}</td>
                <td>{{ row.speedMult }}× {{ row.skipIntro ? t('跳过演出', 'Skip intro') : '' }}</td>
                <td>≥ {{ fmtGold(row.safeBudgetWan * 10000) }} ₽</td>
              </tr>
            </tbody>
          </table>
        </div>
        <details class="pc-details">
          <summary id="coin-stats">{{ t('查看 100 万金币的代币分布', 'Coin payouts for 1M Gold') }}</summary>
          <div class="pc-table-wrap" tabindex="0" role="region" aria-labelledby="coin-stats">
            <table class="pc-table casino-table">
              <thead>
                <tr>
                  <th scope="col">{{ t('倍率', 'Bet') }}</th>
                  <th scope="col">{{ t('平均代币', 'Mean Coins') }}</th>
                  <th scope="col">{{ t('中位数 (P50)', 'Median (P50)') }}</th>
                  <th scope="col">{{ t('第 10 百分位 (P10)', '10th percentile (P10)') }}</th>
                  <th scope="col">{{ t('零代币概率', 'Zero payout') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in slots.budgetComparison" :key="row.mult">
                  <td><strong>×{{ row.mult }}</strong></td>
                  <td>{{ row.avgCoins }}</td>
                  <td>{{ row.p50Coins }}</td>
                  <td>{{ row.p10Coins }}</td>
                  <td :class="{ caution: row.zeroPct >= 5 }">{{ row.zeroPct }}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </template>

    <template v-else-if="activeTab === 'prizes'">
      <section>
        <h2 class="pc-section-title">{{ t('奖品兑换预算', 'Prize costs') }}</h2>
        <div class="prize-summary">
          <div>
            <strong>{{ t('全兑成就', 'Full-exchange achievements') }}</strong>
            <span>{{ tf('玉虹 {k} 币，雷文 {u} 币', 'Celadon: {k} Coins. Nimbasa: {u} Coins.', {
              k: totals.kantoAchieveCoins.toLocaleString('en-US'), u: totals.unovaAchieveCoins.toLocaleString('en-US')
            }) }}</span>
          </div>
          <div>
            <strong>{{ tf('{n} 区共 {m} 项', '{m} prizes in {n} regions', { n: casinoData.casinos.length, m: totals.totalCount }) }}</strong>
            <span>{{ coinsLabel(totals.totalAllCoins) }} · ≈ {{ fmtGold(totals.totalAllEstGold) }} ₽</span>
          </div>
          <div>
            <strong>{{ tf('游戏城独占 {n} 项', 'Game Corner exclusives: {n}', { n: totals.exclusiveCount }) }}</strong>
            <span v-if="totals.exclusiveCount">{{ coinsLabel(totals.totalExclusiveCoins) }} · ≈ {{ fmtGold(totals.totalExclusiveEstGold) }} ₽</span>
            <span v-else>{{ t('可先查野外或剧情来源。', 'Check wild or story sources first.') }}</span>
          </div>
        </div>
        <div class="prize-filter-bar pc-seg" role="group" :aria-label="t('按兑换建议筛选', 'Filter by recommendation')">
          <button
            v-for="filter in prizeFilters"
            :key="filter.key"
            type="button"
            class="pc-seg-btn"
            :aria-pressed="prizeFilter === filter.key"
            :class="{ active: prizeFilter === filter.key }"
            @click="prizeFilter = filter.key"
          >{{ filter.label }}</button>
        </div>
        <div v-if="!filteredCasinos.length" class="empty" role="status">
          {{ t('没有符合筛选条件的奖品。', 'No prizes match this filter.') }}
          <button type="button" class="action" @click="prizeFilter = 'all'">{{ t('查看全部奖品', 'Show all prizes') }}</button>
        </div>
      </section>

      <section v-for="c in filteredCasinos" :key="c.region" class="region">
        <h2 class="pc-section-title">
          {{ isEn ? `${c.regionEn} · ${c.nameEn}` : `${c.regionZh} · ${c.nameZh}` }}
          <span v-if="c.hasAchievement">{{ t('有全兑成就', 'Full-exchange achievement') }}</span>
        </h2>
        <div class="region-info">
          <span>{{ tf('需{b}', 'Requires the {b} Badge', { b: isEn ? c.badgeEn : c.badgeZh }) }}</span>
          <strong>{{ tf('全换 {c} 币（约 {g} ₽）', 'All prizes: {c} Coins (≈ {g} ₽)', { c: c.totalCoins.toLocaleString('en-US'), g: fmtGold(c.totalEstGold) }) }}</strong>
        </div>
        <div v-for="p in c.prizes" :key="p.id" class="prize-row">
          <PokemonSlot :id="p.id" :name="isEn ? p.nameEn || p.nameZh : p.nameZh" :sub-text="`Lv.${p.level}`" variant="inline" />
          <div class="price">
            <strong>{{ coinsLabel(p.price) }}</strong>
            <span>≈ {{ fmtGold(p.estGold) }} ₽</span>
          </div>
          <div class="verdict">
            <strong :class="p.tag">{{ isEn ? p.tagLabelEn || p.tagLabel : p.tagLabel }}</strong>
            <details v-if="p.altSources.length">
              <summary>{{ t('查看其他来源', 'Other sources') }}</summary>
              <div v-for="source in (isEn && p.altSourcesEn?.length ? p.altSourcesEn : p.altSources)" :key="source">{{ source }}</div>
            </details>
            <span v-else>{{ t('仅游戏城可得，无野外或剧情来源。', 'Only available at the Game Corner.') }}</span>
          </div>
          <button
            class="action"
            type="button"
            :aria-label="tf('估算兑换{p}的预算', 'Estimate budget for {p}', { p: isEn ? p.nameEn || p.nameZh : p.nameZh })"
            @click="estimateTarget(p.price, isEn ? p.nameEn || p.nameZh : p.nameZh)"
          >
            {{ t('估算预算', 'Estimate budget') }}
          </button>
        </div>
      </section>
    </template>

    <template v-else>
      <section>
        <h2 class="pc-section-title">{{ t('弹珠机异色奖励', 'Guaranteed shiny rewards') }}</h2>
        <div class="pachi-cost">
          <strong>{{ tf('每球 {n} 币，不返代币。', '{n} Coins per ball. No Coin refunds.', { n: pachinko.coinsPerBall }) }}</strong>
          <span>{{ isEn ? pachinko.unlockNoteEn : pachinko.unlockNote }}</span>
          <span>{{ tf('各倍率每球单价相同。×{q} 最快，每次 {c} 币，发射间隔 {ms} ms。', 'The unit cost is fixed. ×{q} is fastest: {c} Coins per batch, {ms} ms between balls.', {
            q: fastest.qty, c: fastest.cost, ms: fastest.intervalMs
          }) }}</span>
        </div>
        <div class="pity-info">{{ t(
          '每档单独计数，跨地区保留进度。投满本档所需代币后自动发奖，每档限领一次。多投的代币转入下一档；如果下一档尚未解锁，投币不累积。',
          'Each tier has its own Coin target. Progress carries across regions. Each reward is granted automatically once. Extra Coins count toward the next tier only if it is already unlocked.'
        ) }}</div>
        <ol class="milestones">
          <li v-for="(s, index) in milestones" :key="s.id">
            <img :src="shinySpriteUrl(s.id)" alt="" width="64" height="64" loading="lazy" />
            <div class="shiny">
              <strong>{{ tf('异色{p}', 'Shiny {p}', { p: isEn ? s.nameEn : s.nameZh }) }}</strong>
              <span>{{ tf('第 {n} 档', 'Tier {n}', { n: index + 1 }) }} · {{ isEn ? s.unlockEn : s.unlock }}</span>
              <span v-if="s.regularPrice">{{ tf('普通兑换：{c} 币', 'Non-shiny exchange: {c} Coins', { c: s.regularPrice.toLocaleString('en-US') }) }}</span>
            </div>
            <div class="price">
              <strong>{{ coinsLabel(s.at) }}</strong>
              <span>{{ tf('{b} 球，约 {g} ₽', '{b} balls, ≈ {g} ₽', { b: (s.at / pachinko.coinsPerBall).toLocaleString('en-US'), g: fmtGold(s.estGold) }) }}</span>
            </div>
            <button
              type="button"
              class="action"
              :aria-label="tf('估算第 {n} 档预算', 'Estimate tier {n} budget', { n: index + 1 })"
              @click="estimateTarget(s.at, tf('弹珠机第 {n} 档', 'Pachinko tier {n}', { n: index + 1 }))"
            >
              {{ t('估算预算', 'Estimate budget') }}
            </button>
          </li>
        </ol>
        <details class="pc-details">
          <summary>{{ t('查看底袋奖励和三个入洞的掉落概率', 'Pocket rewards and drop rates for the three holes') }}</summary>
          <dl class="reward-list">
            <div>
              <dt>{{ t('左右金钱袋', 'Side pockets') }}</dt>
              <dd>{{ tf('每球返还 {g} ₽', '{g} ₽ per ball', { g: pachinko.sidePocketGold }) }}</dd>
            </div>
            <div>
              <dt>{{ t('正中稀有袋', 'Center pocket') }}</dt>
              <dd>{{ tf('必得 {r}', 'Guaranteed: {r}', { r: isEn ? pachinko.centerPocketRewardEn || pachinko.centerPocketReward : pachinko.centerPocketReward }) }}</dd>
            </div>
            <div>
              <dt>{{ t('失误袋', 'Miss pocket') }}</dt>
              <dd>{{ t('无奖励', 'No reward') }}</dd>
            </div>
            <div>
              <dt>{{ t('左右碰撞靶', 'Side bumpers') }}</dt>
              <dd>{{ t('攒满后另送经验糖果（S、M、XL、特大轮换）。', 'Fully charged bumpers grant bonus Exp. Candy (S, M, XL rotation).') }}</dd>
            </div>
            <div v-for="d in pachinko.holeDrops" :key="d.tier">
              <dt>{{ isEn ? d.tierEn || d.tier : d.tier }}</dt>
              <dd>{{ isEn ? d.itemsEn || d.items : d.items }}</dd>
            </div>
          </dl>
        </details>
      </section>

      <section id="sec-coin-pusher" style="scroll-margin-top: 150px">
        <h2 class="pc-section-title">{{ t('卡洛斯推币机', 'Kalos coin pusher') }}</h2>
        <div class="pusher">
          <PokemonSlot :id="70651" :sub-text="t('胡地进化石 · 普通 / 异色', 'Alakazite · Normal / Shiny')" variant="inline" />
          <strong>{{ tf('通关卡洛斯联盟后解锁。每次投币消耗 {cost} 枚代币。', 'Clear the Kalos League to unlock. Each drop costs {cost} Coins.', { cost: pusher.cost }) }}</strong>
          <a :href="withBase(localePath('/reference/mega?tab=lookup&cat=casino'))">{{ t('查看超级胡地', 'View Mega Alakazam') }}</a>
        </div>
        <p class="pity-info">{{ tf(
          '第 {n} 枚有效币让胡地进化石从中央出盘，计数随即归零。只有把石头推入底部从左数第 2 或第 4 槽，才能获奖。',
          'Eligible drop {n} releases Alakazite from the center and resets the counter. To win it, push the stone into the second or fourth bottom slot from the left.',
          { n: pusher.eligibleThreshold.toLocaleString('en-US') }
        ) }}</p>
        <details class="pc-details">
          <summary>{{ t('查看投币次数、槽宽和颜色规则', 'Drop counts, slot widths and colors') }}</summary>
          <ul>
            <li>{{ tf('每投 {n} 枚币触发一次普通天降，这一枚不计入有效币。两项进度都从零开始且没有其他暂停时，第 {drops} 次投币出盘，共消耗 {cost} 枚代币。', 'Every {n}th drop triggers a regular sky prize and does not count toward Alakazite. With both counters at zero and no other pauses, the stone appears on drop {drops}, after spending {cost} Coins.', {
              n: pusher.skyEvery, drops: firstDisplay.toLocaleString('en-US'), cost: (firstDisplay * pusher.cost).toLocaleString('en-US')
            }) }}</li>
            <li v-if="binWidths">{{ tf('底槽从左到右的宽度为 {widths}。中央是空槽。', 'Bottom slot widths from left to right: {widths}. The center slot pays nothing.', { widths: binWidths.join(' / ') }) }}</li>
            <li>{{ tf('石头在排队、空中、盘面上或发奖时暂停计数。石头落入空槽或从侧边掉出时不发奖，暂停 {s} 秒后重新累计有效币。', 'Counting pauses while the stone is queued, airborne, on the tray or being awarded. If it falls into an empty slot or off the side, you win nothing. Counting restarts after {s} seconds.', { s: cooldownMs / 1000 }) }}</li>
            <li>{{ t('获奖时才决定颜色。两色都缺时，普通占 90%，异色占 10%。已有一色时，必得另一色。', 'Color is decided at payout. If both colors are missing, the odds are 90% normal and 10% shiny. If you have one color, you get the other.') }}</li>
            <li>{{ t('使用中的石头也算持有。两色齐全后停止计数。推币机与兑换、弹珠机分别计数。', 'Stones in use count as owned. Counting stops once you own both colors. Redemptions and Pachinko do not advance this counter.') }}</li>
          </ul>
        </details>
      </section>
    </template>
  </div>
</template>

<style scoped>
.casino-wrap {
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  font-size: var(--pc-fs-md);
  font-variant-numeric: tabular-nums;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.casino-wrap section, .calc-layout > *, .prize-row > *, .milestones li > * { min-width: 0; }
.casino-wrap h2.pc-section-title {
  margin: 0 0 12px !important;
  border: 0;
  font-size: var(--pc-fs-xl) !important;
}
.casino-wrap .pc-section-title span, .action, .pusher a, .verdict summary {
  color: var(--accent);
  font-size: var(--pc-fs-sm);
  font-weight: 700;
}
.casino-wrap :is(.action, summary, a) {
  cursor: pointer;
  padding-block: 9px;
  min-height: 40px;
  line-height: 1.6;
}
.casino-wrap :is(.action, summary, a):hover { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
.casino-wrap .pc-details { padding: 2px 12px; margin-top: 12px; }
.casino-wrap .pc-details[open] { padding-bottom: 12px; }
.casino-wrap .pc-details[open] summary { margin-bottom: 2px; }
.casino-wrap .pc-details ul { margin: 0; padding-inline-start: 20px; }
.casino-wrap .pc-details li { max-width: 65ch; margin: 6px 0; }
.casino-wrap dl, .casino-wrap dd { margin: 0; }
.casino-wrap dt { font-weight: 750; color: var(--accent); }
.casino-wrap dd { max-width: 65ch; }
.rule-list > div + div, .reward-list > div + div { border-top: 1px solid var(--pc-border); }
.rule-list > div, .reward-list > div { padding-block: 8px; }
.reward-list > div { display: grid; grid-template-columns: minmax(130px, 24%) 1fr; gap: 4px 12px; }
.muted, .region-info, .price span, .shiny span, .pity-info, .verdict div {
  font-size: var(--pc-fs-sm);
  color: var(--pc-muted);
}
.casino-wrap .caution, .seasonal { color: var(--pc-warn); font-weight: 700; }

/* The result stays alongside both controls, including when the target is a long name. */
.calc-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  gap: 14px 22px;
}
.budget-controls, .target-control { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
.calc-layout label, .region-info strong { font-weight: 700; color: var(--vp-c-text-1); }
.budget-row, .bet-line, .region-info, .pusher, .pachi-cost {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
}
.budget-row .pc-input, .target-control .pc-select {
  width: 100%;
  max-width: none;
  min-width: 0;
  height: 42px;
  font-size: var(--pc-fs-lg);
}
.budget-row .pc-input { flex: 1 1 110px; font-weight: 750; scroll-margin-block: 150px; }
.budget-row span { color: var(--pc-muted); }
.target-control .pc-select { text-overflow: ellipsis; }
.casino-wrap .pc-seg { display: grid; }
.casino-wrap .pc-seg-btn {
  height: auto;
  min-height: 38px;
  white-space: normal;
  padding: 6px 8px;
  overflow-wrap: anywhere;
}
.presets { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.calc-result-grid {
  grid-area: 1 / 2 / 3 / 3;
  display: grid;
  align-content: center;
  gap: 6px;
  background: var(--tint);
  border-block: 2px solid var(--keyline);
  border-top-color: var(--accent);
  padding: 14px 18px;
}
.calc-result-grid > span { font-size: var(--pc-fs-sm); }
.bet-line { color: var(--accent); font-weight: 750; }
.bet-line strong, .returns strong {
  display: block;
  font-size: var(--pc-fs-xl);
  line-height: 1.4;
  letter-spacing: 0;
  font-weight: 850;
}
.bet-line span:last-child { margin-inline-start: auto; color: var(--vp-c-text-1); }
.returns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding-block: 12px;
  margin-block: 6px;
  border-block: 1px dashed var(--keyline);
}
.returns div + div { padding-inline-start: 14px; border-inline-start: 1px solid var(--keyline); }
.returns strong { margin-top: 3px; color: var(--accent); }
.casino-wrap .pc-table-wrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.casino-wrap .casino-table :is(td, th) {
  text-align: right;
  white-space: nowrap;
  padding: 10px;
  border: 0;
  border-bottom: 1px solid var(--pc-border);
}
.casino-wrap .casino-table :is(td, th):first-child { text-align: left; }
.casino-table strong { color: var(--accent); }

.prize-summary {
  display: grid;
  grid-template-columns: 1.2fr 1fr 1fr;
  gap: 12px 18px;
  padding-block: 4px 16px;
}
.prize-summary > div, .price, .shiny { display: grid; gap: 2px; }
.prize-summary strong, .price strong, .achieve { color: var(--accent); }
.prize-filter-bar { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.empty { text-align: center; padding: 16px 0; }
.region-info {
  justify-content: space-between;
  background: var(--tint);
  border-bottom: 1px solid var(--keyline);
  padding: 8px 12px;
}
.prize-row, .casino-wrap .milestones li {
  display: grid;
  grid-template-columns: minmax(145px, 1fr) minmax(90px, .7fr) minmax(0, 1.4fr) auto;
  align-items: center;
  padding: 10px 12px;
  gap: 4px 14px;
  border-bottom: 1px solid var(--pc-border);
  line-height: 1.5;
}
.prize-row:hover, .milestones li:hover { background: var(--tint); }
.verdict { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; }
.verdict details[open] { flex-basis: 100%; }
.exclusive { color: var(--pc-danger); }
.wild { color: var(--pc-ok); }
.pachi-cost {
  padding: 12px 16px;
  border-inline-start: 3px solid var(--accent);
  background: var(--tint);
}
.pachi-cost strong { color: var(--accent); }
.pachi-cost span:last-child { flex-basis: 100%; }
.pity-info { margin: 12px 0 6px; }
.casino-wrap .milestones { padding: 0; margin: 0; list-style: none; }
.casino-wrap .milestones li {
  grid-template-columns: 64px 1fr 1fr auto;
  margin: 0;
}
.milestones img { width: 64px; height: 64px; image-rendering: pixelated; object-fit: contain; }
.milestones .price strong { font-size: var(--pc-fs-xl); }
.pusher { justify-content: space-between; }

@container (max-width: 740px) {
  .calc-layout, .prize-summary { grid-template-columns: minmax(0, 1fr); }
  .calc-result-grid { grid-area: auto; padding: 12px; }
  .presets { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .prize-filter-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .prize-summary { gap: 8px; }
  .prize-summary > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; }
  .prize-row { grid-template-columns: minmax(0, 1fr) auto; padding-inline: 4px; }
  .prize-row .price { text-align: right; }
  .action { justify-self: end; }
  .casino-wrap .milestones li { grid-template-columns: 58px minmax(0, 1fr) auto; padding: 10px 2px; gap: 4px 8px; }
  .milestones img { grid-row: 1 / 3; height: 58px; width: 58px; }
  .milestones .shiny { grid-column: 2 / -1; }
  .casino-wrap .casino-table :is(td, th) { padding: 8px; }
}
@container (max-width: 520px) {
  .presets { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .reward-list > div { grid-template-columns: minmax(0, 1fr); }
  .verdict { display: block; }
  .verdict summary { width: fit-content; }
  .casino-wrap .pc-seg-btn { min-height: 42px; }
  .casino-wrap .casino-table :is(td, th) { padding: 8px 6px; }
  .casino-wrap .casino-table :is(td, th):first-child {
    position: sticky;
    left: 0;
    background-color: var(--tint);
    box-shadow: 1px 0 var(--keyline);
  }
}
@container (max-width: 380px) {
  .casino-wrap .milestones li { grid-template-columns: 50px minmax(0, 1fr); }
  .milestones .action { grid-column: 2; justify-self: start; }
  .bet-line span:last-child { margin-inline-start: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .casino-wrap :is(.pc-seg-btn, .pc-select, .pc-input) { transition: none; }
}
</style>
