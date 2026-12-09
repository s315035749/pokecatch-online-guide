<script setup lang="ts">
import { computed, ref } from 'vue';
import { withBase } from 'vitepress';
import casinoData from '../../data/casino.json';
import { casinoTab } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import PokemonSlot from './PokemonSlot.vue';

const { t, tf, isEn, pokeName, localePath } = useLocale();
const activeTab = casinoTab;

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
  { label: t('3 只独占全换 (6,400 币)', '3 Exclusives (6,400 Coins)'), coins: 6400 },
  { label: t('弹珠机 1 阶闪光 (25,000 币)', 'Pachinko Shiny Pity #1 (25,000 Coins)'), coins: 25000 }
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

function setBudgetByTargetCoins(coins: number) {
  budgetWan.value = Math.max(1, Math.ceil((coins * casinoData.slots.goldPerCoin) / 10000));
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
    title: t('全倍率期望完全相等', 'Identical EV Across All Multipliers'),
    desc: tf(
      '×1 到 ×250 均为 {g} ₽/币（每 100 万 ≈ {c} 币）。',
      '×1 to ×250 all cost {g} ₽/Coin (~{c} Coins per 1M).',
      { g: casinoData.slots.goldPerCoin.toLocaleString(), c: casinoData.slots.coinsPer1MGold }
    )
  },
  {
    title: t('预算至少切够 200 转', 'Budget for At Least 200 Spins'),
    desc: t(
      '小预算开高倍转数太少，容易吃不到 7-7-7 / BAR 大奖而亏损。',
      'Over-betting a small bankroll misses 7-7-7 / BAR jackpots and loses Coins.'
    )
  },
  {
    title: t('够钱优先选 ≥×10 档', 'Use ≥×10 Once You Can Afford 200 Spins'),
    desc: t(
      '×10 起动画提速 2×~5× 并自动跳过皮卡丘演出；预算 ≥1.5 亿开 ×250。',
      '×10 and above speed up reels 2×–5× and auto-skip the Pikachu intro. At ≥150M Gold, use ×250.'
    )
  },
  {
    title: t('弹珠机绝不产代币', 'Pachinko Never Pays Back Coins'),
    desc: t(
      '弹珠机 5 币/球，不返币。缺代币只能转老虎机（开自动，或旋转中再点按钮立即停轮）。',
      'Pachinko costs 5 Coins/ball and never refunds Coins. Farm Coins in Slots (use Auto or click Spin mid-roll to stop reels).'
    )
  }
]);
</script>

<template>
  <div class="casino-wrap">
    <!-- Tab 1：老虎机省钱攻略 -->
    <template v-if="activeTab === 'slots'">
      <!-- 交互式预算→最优倍率速算器 -->
      <div class="pc-panel">
        <div class="pc-section-title" style="margin-bottom: 12px;">
          <span>{{ t('预算 → 最优倍率速算器', 'Bankroll → Optimal Multiplier Calculator') }}</span>
        </div>

        <div class="calc-box">
          <div class="calc-input-col">
            <div class="calc-field">
              <label class="calc-label" for="casino-budget-input">{{ t('当前准备投入的金币（万 ₽）', 'Gold Budget (in 10,000 ₽)') }}</label>
              <div class="calc-input-row">
                <input
                  id="casino-budget-input"
                  v-model.number="budgetWan"
                  type="number"
                  min="1"
                  max="500000"
                  step="50"
                  class="pc-input calc-num-input"
                />
                <span class="pc-meta">{{ isEn ? `×10k ₽ (= ${fmtGold(calcResult.gold)} ₽)` : `万 ₽（= ${fmtGold(calcResult.gold)} ₽）` }}</span>
              </div>
            </div>

            <div class="calc-presets">
              <span class="pc-meta">{{ t('快捷预算：', 'Presets: ') }}</span>
              <button
                v-for="p in budgetPresets"
                :key="p.wan"
                type="button"
                class="pc-chip"
                :class="{ active: budgetWan === p.wan }"
                @click="budgetWan = p.wan"
              >
                {{ p.label }}
              </button>
            </div>

            <div class="calc-presets">
              <span class="pc-meta">{{ t('按目标反推：', 'By Target Coins: ') }}</span>
              <button
                v-for="tgt in targetCoinPresets"
                :key="tgt.coins"
                type="button"
                class="pc-chip"
                @click="setBudgetByTargetCoins(tgt.coins)"
              >
                {{ tgt.label }}
              </button>
            </div>
          </div>

          <div class="calc-result-grid">
            <div class="calc-kpi primary">
              <span class="ck-lbl">{{ t('推荐最稳倍率', 'Recommended Bet') }}</span>
              <strong class="ck-val">×{{ calcResult.recMult }}</strong>
              <span class="ck-sub">{{ tf('单转 {g} ₽', '{g} ₽ / spin', { g: fmtGold(2500 * calcResult.recMult) }) }}</span>
            </div>
            <div class="calc-kpi">
              <span class="ck-lbl">{{ t('可转次数 / 速度', 'Spins / Speed') }}</span>
              <strong class="ck-val">{{ tf('{n} 转', '{n} spins', { n: calcResult.spins.toLocaleString() }) }}</strong>
              <span class="ck-sub">{{ calcResult.speed }}× {{ t('动画', 'speed') }} · {{ calcResult.skipNote }}</span>
            </div>
            <div class="calc-kpi">
              <span class="ck-lbl">{{ t('预计到手代币', 'Expected Coins') }}</span>
              <strong class="ck-val ok">≈ {{ calcResult.estCoins.toLocaleString() }} {{ t('币', 'Coins') }}</strong>
              <span class="ck-sub">{{ calcResult.spins >= 200 ? t('转数充足，方差低不易亏', '200+ spins — low variance') : t('转数不足 200，建议多攒钱再转', 'Under 200 spins — save more Gold first') }}</span>
            </div>
          </div>
        </div>

        <div class="rules-grid">
          <div v-for="r in goldenRules" :key="r.title" class="rule-card">
            <strong class="rule-title">{{ r.title }}</strong>
            <span class="rule-desc">{{ r.desc }}</span>
          </div>
        </div>
      </div>

      <!-- 100 万金币预算各倍率对比表 -->
      <div class="pc-panel">
        <div class="pc-section-title" style="margin-bottom: 12px;">
          <span>{{ t('100 万金币各倍率对比', '1M Gold by Multiplier') }}</span>
        </div>

        <div class="pc-table-wrap">
          <table class="pc-table casino-table">
            <thead>
              <tr>
                <th>{{ t('倍率', 'Bet') }}</th>
                <th>{{ t('单转花费', 'Cost / Spin') }}</th>
                <th>{{ t('100 万可转', 'Spins / 1M') }}</th>
                <th>{{ t('动画速度', 'Anim Speed') }}</th>
                <th>{{ t('期望均值', 'Mean EV') }}</th>
                <th>{{ t('中位数 (P50)', 'Median (P50)') }}</th>
                <th>{{ t('保底 (P10)', 'Floor (P10)') }}</th>
                <th>{{ t('颗粒无收率', 'Zero Return%') }}</th>
                <th>{{ t('建议起手金币', 'Safe Bankroll') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in casinoData.slots.budgetComparison" :key="row.mult">
                <td><strong>×{{ row.mult }}</strong></td>
                <td class="pc-num">{{ fmtGold(row.betGold) }} ₽</td>
                <td class="pc-num">{{ row.spinsPer1M }} {{ t('转', 'spins') }}</td>
                <td class="pc-num">{{ row.speedMult }}×{{ row.skipIntro ? t('（跳演出）', ' (Skip)') : '' }}</td>
                <td class="pc-num">{{ row.avgCoins }} {{ t('币', 'Coins') }}</td>
                <td class="pc-num">
                  <strong :class="row.p50Coins >= 700 ? 'text-ok' : row.p50Coins < 400 ? 'text-danger' : ''">
                    {{ row.p50Coins }} {{ t('币', 'Coins') }}
                  </strong>
                </td>
                <td class="pc-num">{{ row.p10Coins }} {{ t('币', 'Coins') }}</td>
                <td class="pc-num">
                  <span
                    class="pc-badge"
                    :class="row.zeroPct === 0 ? 'pc-badge-ok' : row.zeroPct < 5 ? 'pc-badge-warn' : 'pc-badge-danger'"
                  >
                    {{ row.zeroPct }}%
                  </span>
                </td>
                <td class="pc-num">≥ {{ fmtGold(row.safeBudgetWan * 10000) }} ₽</td>
              </tr>
            </tbody>
          </table>
        </div>

      </div>
    </template>

    <!-- Tab 2：5 区奖品避坑省钱表 -->
    <template v-else-if="activeTab === 'prizes'">
      <div class="pc-panel">
        <div class="prize-summary-row">
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('仅换 3 只真独占（最省钱）', 'True Exclusives Only (Cheapest)') }}</div>
            <div class="pc-kpi-val ok">{{ casinoData.prizesSummary.totalExclusiveCoins.toLocaleString() }} {{ t('币', 'Coins') }}</div>
            <div class="pc-meta">{{ tf('约 {g} ₽（立省超 1,800 万）', '~{g} ₽ (saves over 18M Gold)', { g: fmtGold(casinoData.prizesSummary.totalExclusiveEstGold) }) }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('两项全兑成就预算', 'Full-Exchange Achievement Cost') }}</div>
            <div class="pc-kpi-val">
              {{ tf('玉虹 {k} · 雷文 {u}', 'Celadon {k} · Nimbasa {u}', { k: casinoData.prizesSummary.kantoAchieveCoins.toLocaleString(), u: casinoData.prizesSummary.unovaAchieveCoins.toLocaleString() }) }}
            </div>
            <div class="pc-meta">{{ t('仅关都玉虹与合众雷文含全兑换成就', 'Only Celadon (Kanto) & Nimbasa (Unova) have full-buy achievements') }}</div>
          </div>
          <div class="pc-kpi">
            <div class="pc-kpi-label">{{ t('5 区 28 只全换总计', 'All 28 Prizes Across 5 Regions') }}</div>
            <div class="pc-kpi-val">{{ casinoData.prizesSummary.totalAllCoins.toLocaleString() }} {{ t('币', 'Coins') }}</div>
            <div class="pc-meta">{{ tf('约 {g} ₽（大部分野外可白抓）', '~{g} ₽ (most catchable in the wild)', { g: fmtGold(casinoData.prizesSummary.totalAllEstGold) }) }}</div>
          </div>
        </div>

        <div class="prize-filter-bar">
          <div class="pc-seg" role="group" :aria-label="t('按兑换建议筛选', 'Filter by recommendation')">
            <button
              type="button"
              class="pc-seg-btn"
              :class="{ active: prizeFilter === 'all' }"
              @click="prizeFilter = 'all'"
            >
              {{ tf('全部 {n} 只', 'All {n}', { n: casinoData.prizesSummary.totalCount }) }}
            </button>
            <button
              type="button"
              class="pc-seg-btn"
              :class="{ active: prizeFilter === 'exclusive' }"
              @click="prizeFilter = 'exclusive'"
            >
              {{ t('独占 / 仅限定季', 'Exclusive / Seasonal') }}
            </button>
            <button
              type="button"
              class="pc-seg-btn"
              :class="{ active: prizeFilter === 'achieve' }"
              @click="prizeFilter = 'achieve'"
            >
              {{ t('含全兑成就游戏城', 'Achievement Corners') }}
            </button>
            <button
              type="button"
              class="pc-seg-btn"
              :class="{ active: prizeFilter === 'wild' }"
              @click="prizeFilter = 'wild'"
            >
              {{ t('可野外/剧情白嫖', 'Wild / Story Free') }}
            </button>
          </div>
        </div>

        <div class="casinos-stack">
          <div v-for="c in filteredCasinos" :key="c.region" class="casino-region-box">
            <div class="cr-head">
              <div class="cr-title-row">
                <strong>{{ isEn ? `${c.regionEn} · ${c.nameEn}` : `${c.regionZh} · ${c.nameZh}` }}</strong>
                <span class="pc-tag">{{ tf('需 {b}', 'Requires {b}', { b: isEn ? c.badgeEn || c.badgeZh : c.badgeZh }) }}</span>
                <span v-if="c.hasAchievement" class="pc-badge pc-badge-purple">{{ t('含全兑成就', 'Has Achievement') }}</span>
              </div>
              <span class="pc-meta">
                {{ tf('全换 {c} 币（约 {g} ₽）', 'Full buy: {c} Coins (~{g} ₽)', { c: c.totalCoins.toLocaleString(), g: fmtGold(c.totalEstGold) }) }}
              </span>
            </div>

            <div class="pc-table-wrap">
              <table class="pc-table">
                <thead>
                  <tr>
                    <th>{{ t('宝可梦', 'Pokémon') }}</th>
                    <th>{{ t('所需代币', 'Coins') }}</th>
                    <th>{{ t('期望金币', 'Est. Gold') }}</th>
                    <th>{{ t('兑换建议', 'Verdict') }}</th>
                    <th>{{ t('替代白嫖途径（野生 / 剧情）', 'Free Alternative (Wild / Story)') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="p in c.prizes" :key="`${c.region}-${p.id}`">
                    <td>
                      <PokemonSlot
                        :id="p.id"
                        :name="isEn ? p.nameEn || p.nameZh : p.nameZh"
                        :sub-text="`Lv.${p.level}`"
                        variant="inline"
                      />
                    </td>
                    <td class="pc-num"><strong>{{ p.price.toLocaleString() }}</strong></td>
                    <td class="pc-num">{{ fmtGold(p.estGold) }} ₽</td>
                    <td>
                      <span
                        class="pc-badge"
                        :class="
                          p.tag === 'exclusive'
                            ? 'pc-badge-danger'
                            : p.tag === 'seasonal'
                              ? 'pc-badge-warn'
                              : p.tag === 'achieve'
                                ? 'pc-badge-purple'
                                : 'pc-badge-ok'
                        "
                      >
                        {{ isEn ? p.tagLabelEn || p.tagLabel : p.tagLabel }}
                      </span>
                    </td>
                    <td class="alt-src-cell">
                      <template v-if="p.altSources.length">
                        {{ (isEn && p.altSourcesEn?.length ? p.altSourcesEn : p.altSources).join(isEn ? '; ' : '；') }}
                      </template>
                      <span v-else class="pc-meta">{{ t('无野生或剧情获取，仅游戏城可得', 'Game Corner exclusive (no wild/story source)') }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Tab 3：弹珠机与闪光保底 -->
    <template v-else>
      <div class="pc-panel">
        <div class="pachi-alert">
          <strong>{{ t('重要避坑：弹珠机只消耗代币（固定 5 代币/球），永远不返还代币。', 'Warning: Pachinko only spends Coins (5 Coins/ball) and never refunds Coins.') }}</strong>
          <span v-if="!isEn">{{ casinoData.pachinko.unlockNote }}；各倍率单价完全相同，直接选 <code>×100</code>（发射间隔仅 20ms）最省时间。</span>
          <span v-else>{{ casinoData.pachinko.unlockNoteEn }}; cost per ball is identical at all multipliers, so pick <code>×100</code> (20ms interval) to save time.</span>
        </div>

        <div class="pc-section-title" style="margin: 14px 0 12px;">
          <span>{{ t('累积投币 100% 必出闪光保底（4 阶）', 'Guaranteed Shiny Milestones (4 Tiers)') }}</span>
          <span class="pc-meta">{{ t('满额自动发放到队伍/PC，进度跨地区保留', 'Auto-delivered to Party/PC; counter carries across regions') }}</span>
        </div>

        <div class="pity-grid">
          <div v-for="(s, idx) in casinoData.pachinko.shinyPity" :key="s.id" class="pity-card">
            <div class="pity-top">
              <span class="pc-badge pc-badge-purple">{{ tf('第 {n} 阶保底', 'Milestone #{n}', { n: idx + 1 }) }}</span>
              <span class="pc-meta">{{ isEn ? s.unlockEn || s.unlock : s.unlock }}</span>
            </div>
            <div class="pity-main">
              <img :src="shinySpriteUrl(s.id)" :alt="`${pokeName(s.id, s.nameZh)} ${t('闪光', 'Shiny')}`" width="64" height="64" class="pity-sprite" loading="lazy" />
              <div class="pity-info">
                <strong class="pity-name">{{ isEn ? s.nameEn || pokeName(s.id, s.nameZh) : s.nameZh }} ✨</strong>
                <div class="pity-cost">{{ s.at.toLocaleString() }} {{ t('代币', 'Coins') }}</div>
                <div class="pc-meta">{{ tf('约 {g} ₽（{b} 颗弹珠）', '~{g} ₽ ({b} balls)', { g: fmtGold(s.estGold), b: (s.at / 5).toLocaleString() }) }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="pc-panel">
        <div class="pc-section-title" style="margin-bottom: 12px;">
          <span>{{ t('弹珠机底袋与三入洞掉落表', 'Pachinko Bottom Pockets & Target Hole Drops') }}</span>
          <span class="pc-meta">{{ t('左右碰撞靶攒满另赠经验糖果（S / M / XL / 特大轮换）', 'Charging side bumpers grants bonus Exp. Candy (S / M / XL rotation)') }}</span>
        </div>

        <div class="pachi-pockets-row">
          <div class="pocket-chip">
            <strong>{{ t('左右金钱袋', 'Side Coin Pockets') }}</strong>
            <span>{{ tf('每球返还 {g} ₽', 'Returns {g} ₽ / ball', { g: casinoData.pachinko.sidePocketGold }) }}</span>
          </div>
          <div class="pocket-chip rare">
            <strong>{{ t('正中稀有袋', 'Center Rare Pocket') }}</strong>
            <span>{{ tf('必得 {r}', 'Guaranteed {r}', { r: isEn ? casinoData.pachinko.centerPocketRewardEn || casinoData.pachinko.centerPocketReward : casinoData.pachinko.centerPocketReward }) }}</span>
          </div>
          <div class="pocket-chip">
            <strong>{{ t('失误袋', 'Miss Pocket') }}</strong>
            <span>{{ t('无奖励', 'No reward') }}</span>
          </div>
        </div>

        <div class="pc-table-wrap" style="margin-top: 12px;">
          <table class="pc-table">
            <thead>
              <tr>
                <th>{{ t('入洞奖励档位', 'Hole Drop Tier') }}</th>
                <th>{{ t('掉落道具与权重', 'Items & Drop Rates') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="d in casinoData.pachinko.holeDrops" :key="d.tier">
                <td style="white-space: nowrap;"><strong>{{ isEn ? d.tierEn || d.tier : d.tier }}</strong></td>
                <td>{{ isEn ? d.itemsEn || d.items : d.items }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 卡洛斯推币机（胡地进化石） -->
      <div class="pc-panel">
        <div class="pc-section-title" style="margin-bottom: 12px;">
          <span>{{ t('卡洛斯推币机（胡地进化石）', 'Kalos Coin Pusher (Alakazite)') }}</span>
          <a class="pc-btn pc-btn-sm" :href="withBase(localePath('/reference/mega?tab=raids'))" style="text-decoration: none;">
            {{ t('查看超级进化资料', 'Mega Reference') }} →
          </a>
        </div>
        <div style="margin-bottom: 10px;">
          <PokemonSlot :id="70651" :sub-text="t('胡地进化石 · 普通 / 异色', 'Alakazite · Normal / Shiny')" variant="inline" />
        </div>
        <ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; font-size: var(--pc-fs-sm); line-height: 1.55;">
          <li>{{ t('解锁条件：通关卡洛斯联盟后开放推币机，每次投币消耗 10 游戏城代币。', 'Unlock: Opens after clearing the Kalos League; costs 10 Game Corner Coins per drop.') }}</li>
          <li>{{ t('出盘保底：两色未齐且盘面与待落队列无石时，第 2,000 次合资格投币必定在中央展示位排入 1 颗胡地进化石（每 100 枚的普通天降分支优先，不推进计数）。', 'Spawn pity: While missing a color and no stone is on tray/queue, the 2,000th eligible coin spawns Alakazite at center (every-100th sky drop skips the counter).') }}</li>
          <li>{{ t('落槽结算：推入有效奖槽后发放（双缺时 90% 普通 / 10% 异色，已有一色必给另一色）；落入侧边损失格会回传并触发 1,400 ms 冷却，之后重新累计。', 'Award: Awarded only when pushed into a prize slot (90% normal / 10% shiny when missing both; guaranteed missing color next); side-loss resets counter after a 1,400 ms cooldown.') }}</li>
        </ul>
      </div>
    </template>
  </div>
</template>

<style scoped>
.calc-box {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.2fr);
  gap: 16px;
  padding: 16px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
}

@media (max-width: 960px) {
  .calc-box {
    grid-template-columns: 1fr;
  }
}

.calc-input-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.calc-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.calc-label {
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.calc-input-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.calc-num-input {
  width: 150px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.calc-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.calc-result-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 600px) {
  .calc-result-grid {
    grid-template-columns: 1fr;
  }
}

.calc-kpi {
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  display: flex;
  flex-direction: column;
  gap: 4px;
  justify-content: center;
}

.calc-kpi.primary {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.ck-lbl {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  font-weight: 600;
}

.ck-val {
  font-size: var(--pc-fs-xl);
  font-weight: 800;
  color: var(--vp-c-text-1);
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.calc-kpi.primary .ck-val {
  color: var(--vp-c-brand-1);
}

.ck-val.ok {
  color: var(--pc-ok);
}

.ck-sub {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  line-height: 1.4;
}

.rules-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}

@media (max-width: 1080px) {
  .rules-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .rules-grid {
    grid-template-columns: 1fr;
  }
}

.rule-card {
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rule-title {
  font-size: var(--pc-fs-md);
  color: var(--vp-c-text-1);
}

.rule-desc {
  font-size: var(--pc-fs-xs);
  color: var(--pc-muted);
  line-height: 1.55;
}

.casino-table {
  min-width: 780px;
}

.text-ok {
  color: var(--pc-ok);
}

.text-danger {
  color: var(--pc-danger);
}

.prize-summary-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

@media (max-width: 820px) {
  .prize-summary-row {
    grid-template-columns: 1fr;
  }
}

.prize-filter-bar {
  margin-bottom: 14px;
}

.casinos-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.casino-region-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cr-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.cr-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: var(--pc-fs-md);
}

.alt-src-cell {
  font-size: var(--pc-fs-xs);
  color: var(--vp-c-text-2);
  line-height: 1.5;
}

.pachi-alert {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-warn);
  background: var(--pc-warn-bg);
  font-size: var(--pc-fs-sm);
  color: var(--vp-c-text-1);
  line-height: 1.5;
}

.pity-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 1080px) {
  .pity-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .pity-grid {
    grid-template-columns: 1fr;
  }
}

.pity-card {
  padding: 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pity-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.pity-main {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pity-sprite {
  width: 60px;
  height: 60px;
  object-fit: contain;
  image-rendering: pixelated;
  background: var(--vp-c-bg-soft);
  border-radius: var(--pc-r-md);
  flex-shrink: 0;
}

.pity-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.pity-name {
  font-size: var(--pc-fs-md);
  color: var(--vp-c-text-1);
}

.pity-cost {
  font-size: var(--pc-fs-lg);
  font-weight: 800;
  color: var(--vp-c-brand-1);
  font-variant-numeric: tabular-nums;
}

.pachi-pockets-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 640px) {
  .pachi-pockets-row {
    grid-template-columns: 1fr;
  }
}

.pocket-chip {
  padding: 10px 14px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg);
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: var(--pc-fs-sm);
}

.pocket-chip.rare {
  border-color: var(--pc-ok);
  background: var(--pc-ok-bg);
}
</style>
