<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import casinoData from '../../data/casino.json';
import { casinoTab } from '../utils/pageContext';
import { guideJa } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';
import PokemonSlot from './PokemonSlot.vue';

const { isJa, t, tf, isEn, localePath } = useLocale();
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
const targetKey = ref('');
const budgetWan = ref<number | ''>(500);
const ownedCoins = ref<number | ''>(0);
const prizeFilter = ref<'all' | 'achieve' | 'other' | 'exchange'>('all');

const budgetPresets = computed(() => [
  { label: t('50 万', '500k', '50万'), wan: 50 },
  { label: t('100 万', '1M', '100万'), wan: 100 },
  { label: t('500 万', '5M', '500万'), wan: 500 },
  { label: t('2,000 万', '20M', '2,000万'), wan: 2000 },
  { label: t('5,000 万', '50M', '5,000万'), wan: 5000 },
  { label: t('1.5 亿', '150M', '1.5億'), wan: 15000 }
]);

const targetGroups = computed(() => [
  {
    label: t('全兑成就', 'Full exchanges', '全景品交換の実績'),
    items: casinoData.casinos.filter(c => c.hasAchievement).map(c => ({
      key: c.region, label: isJa?.value ? guideJa(c.nameZh) : isEn.value ? c.nameEn : c.nameZh, coins: c.totalCoins
    }))
  },
  {
    label: t('弹珠机 · 单档投入', 'Pachinko · per tier', 'パチンコ・1段階分の投入額'),
    items: milestones.map((s, i) => ({
      key: 'tier-' + s.id, coins: s.at,
      label: tf('第 {n} 档 · 异色{p}', 'Tier {n} · Shiny {p}', { n: i + 1, p: isJa?.value ? guideJa(s.nameZh) : isEn.value ? s.nameEn : s.nameZh }, '第{n}段階・色違いの{p}')
    }))
  },
  {
    label: t('推币机 · 从零起算', 'Coin pusher · from zero', 'コインプッシャー・0から開始'),
    items: [{ key: 'pusher', label: t('胡地进化石首次出盘', 'First Alakazite drop onto the tray', 'フーディナイトが初めて出るまで'), coins: firstDisplay * pusher.cost }]
  },
  ...casinoData.casinos.map(c => ({
    label: isJa?.value ? guideJa(c.nameZh) : isEn.value ? c.nameEn : c.nameZh,
    items: c.prizes.map(p => ({
      key: c.region + '-' + p.id, label: isJa?.value ? guideJa(p.nameZh) : isEn.value ? p.nameEn : p.nameZh, coins: p.price
    }))
  }))
]);
const target = computed(() => targetGroups.value.flatMap(g => g.items).find(p => p.key === targetKey.value));
const missing = computed(() => {
  const owned = ownedCoins.value;
  if (!target.value || owned === '' || !Number.isSafeInteger(owned) || owned < 0) return null;
  return Math.max(0, target.value.coins - owned);
});

// Use the fastest listed bet that still buys 200 full spins, or the base bet.
function betFor(gold: number) {
  return slots.budgetComparison.filter(row => gold >= 200 * row.betGold).at(-1) ?? slots.budgetComparison[0];
}
const suggestedWan = computed(() => {
  if (!missing.value) return 0;
  const baseSpins = missing.value / slots.evCoinsPerSpin1x;
  const bet = betFor(Math.ceil(baseSpins * slots.baseBet / 10000) * 10000);
  return Math.ceil(Math.ceil(baseSpins / bet.mult) * bet.betGold / 10000);
});
watch(ownedCoins, () => {
  if (suggestedWan.value) budgetWan.value = suggestedWan.value;
});
const validBudget = computed(() => typeof budgetWan.value === 'number' &&
  Number.isInteger(budgetWan.value) && budgetWan.value >= 1 && budgetWan.value <= 500000);
const calcResult = computed(() => {
  const gold = Number(budgetWan.value) * 10000;
  const bet = betFor(gold);
  const spins = Math.floor(gold / bet.betGold);
  const estCoins = Math.round(spins * bet.mult * slots.evCoinsPerSpin1x);
  return { gold, bet, spins, estCoins, left: gold - spins * bet.betGold };
});

function pickTarget(key: string) {
  targetKey.value = key;
  if (suggestedWan.value) budgetWan.value = suggestedWan.value;
}

async function estimateTarget(key: string) {
  pickTarget(key);
  activeTab.value = 'slots';
  await nextTick();
  budgetInput.value?.focus({ preventScroll: true });
  budgetInput.value?.scrollIntoView({ block: 'center' });
}

function coinsLabel(n: number) {
  return tf('{n} 币', '{n} Coins', { n: n.toLocaleString('en-US') }, 'コイン{n}枚');
}

function fmtGold(n: number) {
  if (isJa?.value) return new Intl.NumberFormat('ja-JP', { notation: 'compact', maximumFractionDigits: 2 }).format(n);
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

// A location entry can point back to the same exchange. Show only distinct routes.
const casinos = casinoData.casinos.map(c => ({
  ...c,
  prizes: c.prizes.map(p => ({
    ...p,
    routes: p.altSources.flatMap((zh, i) => zh.startsWith(c.nameZh) ? [] : [{ zh, en: p.altSourcesEn[i] }])
  }))
}));
const prizeFilters = computed(() => [
  { key: 'all', label: tf('全部 {n} 项', 'All {n}', { n: totals.totalCount }, '全{n}件') },
  { key: 'achieve', label: t('全兑成就', 'Achievements', '全景品交換の実績') },
  { key: 'other', label: t('可另行取得', 'Other sources', '別の入手方法あり') },
  { key: 'exchange', label: t('仅列兑换', 'Exchange listed only', '交換のみ掲載') }
] as const);

const filteredCasinos = computed(() => casinos
  .map(c => ({
    ...c, prizes: c.prizes.filter(p => {
      if (prizeFilter.value === 'all') return true;
      if (prizeFilter.value === 'achieve') return c.hasAchievement;
      return prizeFilter.value === 'other' ? p.routes.length > 0 : !p.routes.length;
    })
  }))
  .filter(c => c.prizes.length));

const goldenRules = computed(() => [
  {
    title: t('倍率不影响每枚代币的平均成本', 'The average cost per Coin is the same at every multiplier', '倍率を変えてもコイン1枚の平均費用は同じ'),
    desc: tf(
      '×1 到 ×250 每枚代币平均约 {g} ₽，花满 100 万约得 {c} 币。未满一转的余额保留。',
      'Each Coin costs about {g} ₽ on average. Spending 1M yields about {c} Coins. Unspent Gold stays in your wallet.',
      { g: casinoData.slots.goldPerCoin.toLocaleString(), c: casinoData.slots.coinsPer1MGold }, '×1～×250のどの倍率でも、コイン1枚あたり平均約{g}₽。100万₽で約{c}枚です。1回分に満たない残金は手元に残ります。'
    )
  },
  {
    title: t('优先保证能转 200 次', 'Aim for at least 200 spins', 'まず200回回せる予算を確保'),
    desc: t(
      '在能转满 200 次的倍率中选最高档，兼顾速度与波动。200 转也可能错过 7-7-7 或 BAR 大奖。',
      'Pick the fastest bet that allows 200 spins. Even 200 spins can miss both the 7-7-7 and BAR jackpots.', '200回以上回せる最大の倍率なら、速さと収支のばらつきのバランスが取れます。200回でも7-7-7やBARが出ないことがあります。'
    )
  },
  {
    title: t('从 ×10 起自动跳过演出', 'Skip the intro at ×10 and above', '×10以上で演出を自動スキップ'),
    desc: t(
      '×10 起动画提速至 2–5 倍，自动跳过皮卡丘演出。例如，预算 1.5 亿 ₽ 时可选 ×250。',
      'At ×10 and above, reels run 2–5 times faster and skip the Pikachu intro. For example, a budget of 150M Gold allows ×250.', '×10以上ではアニメーションが2～5倍速になり、ピカチュウの演出も自動で飛ばします。予算1.5億₽なら×250を選べます。'
    )
  },
  {
    title: t('弹珠机不返代币', 'Pachinko never pays out Coins', 'パチンコではコインは戻りません'),
    desc: t(
      '弹珠机 5 币/球，不返币。缺代币只能转老虎机（开自动，或旋转中再点按钮立即停轮）。',
      'Pachinko costs 5 Coins/ball and never refunds Coins. Farm Coins in Slots (use Auto or click Spin mid-roll to stop reels).', '1球5枚でコインの払い戻しはありません。足りない分はスロットで集めましょう。自動回転のほか、回転中にもう一度押してすぐに止めることもできます。'
    )
  }
]);
</script>

<template>
  <div class="casino-wrap">
    <template v-if="activeTab === 'slots'">
      <section class="calculator">
        <h2 class="pc-section-title">{{ t('老虎机预算', 'Slot budget', 'スロットの予算') }}</h2>
        <div class="calc-layout">
          <div class="target-control">
            <label for="casino-target">{{ t('想用代币换什么？', 'What are you saving for?', 'コインの使い道') }}</label>
            <select
              id="casino-target" class="pc-select" :value="targetKey"
              @change="pickTarget(($event.target as HTMLSelectElement).value)"
            >
              <option value="">{{ t('只看金币预算', 'Budget only', '所持金だけで計算') }}</option>
              <optgroup v-for="group in targetGroups" :key="group.label" :label="group.label">
                <option v-for="item in group.items" :key="item.key" :value="item.key">{{ item.label }} · {{ coinsLabel(item.coins) }}</option>
              </optgroup>
            </select>
            <template v-if="target">
              <label class="budget-row">
                {{ t('已有代币', 'Coins on hand', '所持コイン') }}
                <input class="pc-input" v-model.number="ownedCoins" type="number" inputmode="numeric" min="0" step="1" />
              </label>
              <span v-if="missing === null" class="caution" role="alert">{{ t('请输入 0 或正整数。', 'Enter zero or a positive whole number.', '0以上の整数を入力してください。') }}</span>
              <button v-else-if="missing && budgetWan !== suggestedWan" type="button" class="action" @click="budgetWan = suggestedWan">
                {{ tf('按缺口估算 · 填入 {g} ₽', 'Use estimated budget of {g} ₽', { g: (suggestedWan * 10000).toLocaleString('en-US') }, '不足分から計算・{g}₽を入力') }}
              </button>
              <span v-if="targetKey.startsWith('tier-')" class="muted">{{ t('仅算本档从零开始的投入，先确认前一档已领、本档已解锁。', 'This covers one tier from zero. Claim the previous reward and unlock this tier first.', 'この段階を0から始める場合の費用です。前の報酬を受け取り、今の段階を解放してから使ってください。') }}</span>
              <span v-if="targetKey === 'pusher'" class="muted">{{ t('两项计数从零开始且无额外暂停。出盘后还要推入第 2 或第 4 槽。', 'Both counters start at zero with no extra pauses. Push the stone into slot 2 or 4 to win.', '両方のカウントが0で、ほかに中断がない場合です。出た石を左から2番目か4番目のポケットに入れる必要があります。') }}</span>
            </template>
          </div>
          <div class="budget-controls">
            <label for="casino-budget-input">{{ t('金币预算（万 ₽）', 'Gold budget (×10,000 ₽)', '予算（万₽）') }}</label>
            <div class="budget-row">
              <input
                id="casino-budget-input"
                ref="budgetInput"
                v-model.number="budgetWan"
                type="number"
                min="1"
                max="500000"
                step="1" inputmode="numeric"
                class="pc-input"
                aria-describedby="casino-budget-total"
                :aria-invalid="!validBudget"
              />
              <span id="casino-budget-total">
                <template v-if="validBudget">{{ calcResult.gold.toLocaleString('en-US') }} ₽</template>
                <span v-else class="caution" role="alert">{{ t('请填 1 至 500,000 的整数。', 'Enter a whole number from 1 to 500,000.', '1～500,000の整数を入力してください。') }}</span>
              </span>
            </div>
            <div class="pc-seg presets" role="group" :aria-label="t('快捷预算', 'Budget presets', '予算を選ぶ')">
              <button
                v-for="p in budgetPresets"
                :key="p.wan"
                type="button"
                class="pc-seg-btn"
                :class="{ active: budgetWan === p.wan }"
                :aria-pressed="budgetWan === p.wan"
                @click="budgetWan = p.wan"
              >{{ p.label }}</button>
            </div>
          </div>

          <div class="calc-result-grid" role="status" aria-atomic="true">
            <div v-if="target && missing !== null" class="goal">
              <strong>{{ target.label }} · {{ coinsLabel(target.coins) }}</strong>
              <span v-if="missing">{{ tf('还差 {n} 币', '{n} Coins short', { n: missing.toLocaleString('en-US') }, 'あとコイン{n}枚') }}</span>
              <span v-else>{{ t('已有代币足够，无需再转。', 'You have enough Coins. No more spins needed.', 'コインは足りています。これ以上回す必要はありません。') }}</span>
            </div>
            <template v-if="validBudget && missing !== 0 && (!target || missing !== null)">
              <div class="bet-line">
                <span>{{ t('建议倍率', 'Recommended bet', 'おすすめ倍率') }}</span>
                <strong>×{{ calcResult.bet.mult }}</strong>
                <span>{{ tf('每转 {g} ₽', '{g} ₽ per spin', { g: calcResult.bet.betGold.toLocaleString('en-US') }, '1回{g}₽') }}</span>
              </div>
              <div class="returns">
                <div>
                  {{ t('可转次数', 'Spins', '回せる回数') }}
                  <strong>{{ calcResult.spins.toLocaleString('en-US') }}</strong>
                </div>
                <div>
                  {{ t('预计代币', 'Expected Coins', '獲得コインの目安') }}
                  <strong>≈ {{ calcResult.estCoins.toLocaleString('en-US') }}</strong>
                </div>
              </div>
              <span v-if="missing && calcResult.estCoins < missing" class="caution">
                {{ tf('按均值仍差约 {n} 币。', 'Still about {n} Coins short on average.', { n: (missing - calcResult.estCoins).toLocaleString('en-US') }, '平均でもあと約{n}枚必要です。') }}
              </span>
              <span v-if="calcResult.spins < 200" class="caution">{{ t('不足 200 转，收益波动较大。', 'Under 200 spins. Payouts can vary widely.', '200回未満では結果にばらつきがあります。') }}</span>
              <span v-if="calcResult.left">{{ tf('剩余 {n} ₽ 不够再转一次。', '{n} ₽ left over after whole spins.', { n: calcResult.left.toLocaleString('en-US') }, '残り{n}₽ではもう1回回せません。') }}</span>
              <span>{{ tf('动画 {s}×', '{s}× speed', { s: calcResult.bet.speedMult }, '演出{s}倍速') }} · {{ calcResult.bet.skipIntro ? t('自动跳过演出', 'Intro skipped', '演出を自動スキップ') : t('再点一次可停轮', 'Tap again to stop', 'もう一度押すと停止') }}</span>
              <span class="muted">{{ t('代币按平均收益估算，达到目标即可停转。', 'Payouts are averages. Stop once you have enough Coins.', '獲得コインは平均値です。目標に届いたら止めましょう。') }}</span>
            </template>
            <span v-else-if="!validBudget || (target && missing === null)" class="muted">{{ t('修正输入后即可查看预算。', 'Correct the input to see the budget.', '入力内容を直すと予算を確認できます。') }}</span>
          </div>
        </div>
        <details class="pc-details">
          <summary>{{ t('查看倍率选择和代币规则', 'How bets and payouts work', '倍率の選び方とコインのルール') }}</summary>
          <dl class="rule-list">
            <div v-for="rule in goldenRules" :key="rule.title">
              <dt>{{ rule.title }}</dt>
              <dd>{{ rule.desc }}</dd>
            </div>
          </dl>
        </details>
      </section>

      <section>
        <h2 id="casino-comparison" class="pc-section-title">{{ t('按当前预算比较倍率', 'Compare bets for your budget', 'この予算で倍率を比較') }}</h2>
        <div class="pc-table-wrap" tabindex="0" role="region" aria-labelledby="casino-comparison">
          <table class="pc-table casino-table">
            <thead>
              <tr>
                <th scope="col">{{ t('倍率', 'Bet', '倍率') }}</th>
                <th scope="col">{{ t('每转花费', 'Cost per spin', '1回の費用') }}</th>
                <th scope="col">{{ t('可转次数', 'Spins', '回せる回数') }}</th>
                <th scope="col">{{ t('动画速度', 'Speed', '演出速度') }}</th>
                <th scope="col">{{ t('转满 200 次需', 'Cost of 200 spins', '200回分の費用') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in slots.budgetComparison" :key="row.mult"
                :aria-current="validBudget && missing !== 0 && row.mult === calcResult.bet.mult ? 'true' : undefined">
                <th scope="row"><strong>×{{ row.mult }}</strong></th>
                <td>{{ row.betGold.toLocaleString('en-US') }} ₽</td>
                <td>{{ validBudget ? Math.floor(calcResult.gold / row.betGold).toLocaleString('en-US') : '—' }}</td>
                <td>{{ row.speedMult }}× {{ row.skipIntro ? t('跳过演出', 'Skip intro', '演出スキップ') : '' }}</td>
                <td>{{ fmtGold(row.betGold * 200) }} ₽</td>
              </tr>
            </tbody>
          </table>
        </div>
        <details class="pc-details">
          <summary id="coin-stats">{{ t('查看 100 万金币的代币分布', 'Coin payouts for 1M Gold', '100万₽で得られるコインの分布') }}</summary>
          <p class="muted">{{ t('每档以 100 万 ₽ 模拟 20,000 次。零代币指整笔预算一枚也没拿到。', '20,000 simulated runs per bet with 1M ₽ each. Zero payout means no Coins over the entire run.', '倍率ごとに予算100万₽で20,000回試行。0枚は予算を使い切っても1枚も得られなかった場合です。') }}</p>
          <div class="pc-table-wrap" tabindex="0" role="region" aria-labelledby="coin-stats">
            <table class="pc-table casino-table">
              <thead>
                <tr>
                  <th scope="col">{{ t('倍率', 'Bet', '倍率') }}</th>
                  <th scope="col">{{ t('转数', 'Spins', '回転数') }}</th>
                  <th scope="col">{{ t('平均代币', 'Mean Coins', '平均コイン数') }}</th>
                  <th scope="col">{{ t('中位数 (P50)', 'Median (P50)', '中央値（P50）') }}</th>
                  <th scope="col">{{ t('第 10 百分位 (P10)', '10th percentile (P10)', '下位10%点（P10）') }}</th>
                  <th scope="col">{{ t('零代币概率', 'Zero payout', '0枚の確率') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in slots.budgetComparison" :key="row.mult">
                  <td><strong>×{{ row.mult }}</strong></td>
                  <td>{{ row.spinsPer1M }}</td>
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
        <h2 class="pc-section-title">{{ t('奖品兑换预算', 'Prize costs', '景品交換の予算') }}</h2>
        <div class="prize-summary">
          <div>
            <strong>{{ t('全兑成就', 'Full-exchange achievements', '全景品交換の実績') }}</strong>
            <span>{{ tf('玉虹 {k} 币，雷文 {u} 币', 'Celadon · {k} Coins, Nimbasa · {u} Coins', {
              k: totals.kantoAchieveCoins.toLocaleString('en-US'), u: totals.unovaAchieveCoins.toLocaleString('en-US')
            }, 'タマムシで{k}枚、ライモンで{u}枚') }}</span>
          </div>
          <div>
            <strong>{{ t('只想补图鉴？', 'Filling your Pokédex?', '図鑑を埋めたいときは？') }}</strong>
            <span>{{ t('先查其他来源。「仅列兑换」表示本表缺少其他路线，可点宝可梦核对进化和获取条件。', 'Check other sources first. If only an exchange is listed here, select the Pokémon to check evolution and other ways to get it.', 'ほかの入手方法も確認しましょう。「交換のみ掲載」はこの表に別ルートがないという意味です。ポケモンを選ぶと進化や入手条件を確認できます。') }}</span>
          </div>
        </div>
        <div class="prize-filter-bar pc-seg" role="group" :aria-label="t('按兑换建议筛选', 'Filter by recommendation', '交換の目安で絞り込む')">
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
          {{ t('没有符合筛选条件的奖品。', 'No prizes match this filter.', '条件に合う景品がありません。') }}
          <button type="button" class="action" @click="prizeFilter = 'all'">{{ t('查看全部奖品', 'Show all prizes', 'すべての景品を表示') }}</button>
        </div>
      </section>

      <section v-for="c in filteredCasinos" :key="c.region" class="region">
        <h2 class="pc-section-title">
          {{ t(c.regionZh, c.regionEn, guideJa(c.regionZh)) + ' · ' + t(c.nameZh, c.nameEn, guideJa(c.nameZh)) }}
          <span v-if="c.hasAchievement">{{ t('有全兑成就', 'Full-exchange achievement', '全景品交換の実績あり') }}</span>
        </h2>
        <div class="region-info">
          <span>{{ tf('需{b}', 'Requires the {b} Badge', { b: isJa ? guideJa(c.badgeZh) : isEn ? c.badgeEn : c.badgeZh }, '{b}が必要') }}</span>
          <strong>{{ tf('本店全换 {c} 币（约 {g} ₽）', 'Entire shop · {c} Coins (≈ {g} ₽)', { c: c.totalCoins.toLocaleString('en-US'), g: fmtGold(c.totalEstGold) }, 'この店の全景品に{c}枚（約{g}₽）') }}</strong>
          <button v-if="c.hasAchievement" type="button" class="action" @click="estimateTarget(c.region)">{{ t('估算全兑预算', 'Budget for all prizes', '全景品の予算を見積もる') }}</button>
        </div>
        <div v-for="p in c.prizes" :key="p.id" class="prize-row">
          <PokemonSlot :id="p.id" :name="isJa ? guideJa(p.nameZh) : isEn ? p.nameEn || p.nameZh : p.nameZh" :sub-text="`Lv.${p.level}`" variant="inline" />
          <div class="price">
            <strong>{{ coinsLabel(p.price) }}</strong>
            <span>≈ {{ fmtGold(p.estGold) }} ₽</span>
          </div>
          <div class="verdict">
            <template v-if="p.routes.length">
              <span>{{ t(p.routes[0].zh, p.routes[0].en, guideJa(p.routes[0].zh)) }}</span>
              <details v-if="p.routes.length > 1">
                <summary>{{ t('更多来源', 'More sources', 'ほかの入手方法') }}</summary>
                <div v-for="source in p.routes.slice(1)" :key="source.zh">{{ t(source.zh, source.en, guideJa(source.zh)) }}</div>
              </details>
            </template>
            <span v-else>{{ t('本表仅列兑换', 'Only exchange listed here', 'この表では交換のみ') }}</span>
          </div>
          <button
            class="action"
            type="button"
            :aria-label="tf('估算兑换{p}的预算', 'Estimate budget for {p}', { p: isJa ? guideJa(p.nameZh) : isEn ? p.nameEn || p.nameZh : p.nameZh }, '{p}の交換予算を見積もる')"
            @click="estimateTarget(c.region + '-' + p.id)"
          >
            {{ t('估算预算', 'Estimate budget', '予算を見積もる') }}
          </button>
        </div>
      </section>
    </template>

    <template v-else>
      <section>
        <h2 class="pc-section-title">{{ t('弹珠机异色奖励', 'Guaranteed shiny rewards', 'パチンコの色違い報酬') }}</h2>
        <div class="pachi-cost">
          <strong>{{ tf('每球 {n} 币，不返代币。', '{n} Coins per ball. No Coin refunds.', { n: pachinko.coinsPerBall }, '1球{n}枚。コインの払い戻しはありません。') }}</strong>
          <span>{{ isJa ? guideJa(pachinko.unlockNote) : isEn ? pachinko.unlockNoteEn : pachinko.unlockNote }}</span>
          <a href="#sec-coin-pusher">{{ t('推币机 · 胡地进化石', 'Coin pusher · Alakazite', 'コインプッシャー・フーディナイト') }} ↓</a>
          <span>{{ tf('各倍率每球单价相同。×{q} 最快，每次 {c} 币，发射间隔 {ms} ms。', 'The unit cost is fixed. ×{q} is fastest: {c} Coins per batch, {ms} ms between balls.', {
            q: fastest.qty, c: fastest.cost, ms: fastest.intervalMs
          }, '倍率を変えても1球の単価は同じです。最速の×{q}は1回{c}枚、発射間隔は{ms}ミリ秒です。') }}</span>
        </div>
        <div class="pity-info">{{ t(
          '每档单独计数，跨地区保留进度。投满本档所需代币后自动发奖，每档限领一次。多投的代币转入下一档；如果下一档尚未解锁，投币不累积。',
          'Each tier has its own Coin target. Progress carries across regions. Each reward is granted automatically once. Extra Coins count toward the next tier only if it is already unlocked.', '投入枚数は段階ごとに数え、別の地方でも引き継ぎます。必要枚数に達すると各段階につき1回、自動で報酬を受け取れます。超過分は次の段階が解放済みの場合のみ繰り越します。'
        ) }}</div>
        <ol class="milestones">
          <li v-for="(s, index) in milestones" :key="s.id">
            <img :src="shinySpriteUrl(s.id)" alt="" width="64" height="64" loading="lazy" />
            <div class="shiny">
              <strong>{{ tf('异色{p}', 'Shiny {p}', { p: isJa ? guideJa(s.nameZh) : isEn ? s.nameEn : s.nameZh }, '色違いの{p}') }}</strong>
              <span>{{ tf('第 {n} 档', 'Tier {n}', { n: index + 1 }, '第{n}段階') }} · {{ isJa ? guideJa(s.unlock) : isEn ? s.unlockEn : s.unlock }}</span>
              <span v-if="s.regularPrice">{{ tf('普通兑换：{c} 币', 'Non-shiny exchange: {c} Coins', { c: s.regularPrice.toLocaleString('en-US') }, '通常の交換は{c}枚') }}</span>
            </div>
            <div class="price">
              <strong>{{ coinsLabel(s.at) }}</strong>
              <span>{{ tf('{b} 球，约 {g} ₽', '{b} balls, ≈ {g} ₽', { b: (s.at / pachinko.coinsPerBall).toLocaleString('en-US'), g: fmtGold(s.estGold) }, '{b}球、約{g}₽') }}</span>
            </div>
            <button
              type="button"
              class="action"
              :aria-label="tf('估算第 {n} 档预算', 'Estimate tier {n} budget', { n: index + 1 }, '第{n}段階の予算を見積もる')"
              @click="estimateTarget('tier-' + s.id)"
            >
              {{ t('估算预算', 'Estimate budget', '予算を見積もる') }}
            </button>
          </li>
        </ol>
        <details class="pc-details">
          <summary>{{ t('查看底袋奖励和三个入洞的掉落概率', 'Pocket rewards and drop rates for the three holes', '下部のポケットの報酬と3つの穴のドロップ率') }}</summary>
          <dl class="reward-list">
            <div>
              <dt>{{ t('左右金钱袋', 'Side pockets', '左右のお金ポケット') }}</dt>
              <dd>{{ tf('每球返还 {g} ₽', '{g} ₽ per ball', { g: pachinko.sidePocketGold }, '1球につき{g}₽獲得') }}</dd>
            </div>
            <div>
              <dt>{{ t('正中稀有袋', 'Center pocket', '中央のレアポケット') }}</dt>
              <dd>{{ tf('必得 {r}', 'Guaranteed: {r}', { r: isJa ? guideJa(pachinko.centerPocketReward) : isEn ? pachinko.centerPocketRewardEn || pachinko.centerPocketReward : pachinko.centerPocketReward }, '必ず{r}を獲得') }}</dd>
            </div>
            <div>
              <dt>{{ t('失误袋', 'Miss pocket', 'はずれポケット') }}</dt>
              <dd>{{ t('无奖励', 'No reward', '報酬なし') }}</dd>
            </div>
            <div>
              <dt>{{ t('左右碰撞靶', 'Side bumpers', '左右のバンパー') }}</dt>
              <dd>{{ t('攒满后另送经验糖果（S、M、XL、特大轮换）。', 'Fully charged bumpers grant bonus Exp. Candy (S, M, XL and Big in rotation).', 'ゲージが満タンになると、けいけんアメを追加で獲得します（S、M、XL、特大の順）。') }}</dd>
            </div>
            <div v-for="d in pachinko.holeDrops" :key="d.tier">
              <dt>{{ isJa ? guideJa(d.tier) : isEn ? d.tierEn || d.tier : d.tier }}</dt>
              <dd>{{ isJa ? guideJa(d.items) : isEn ? d.itemsEn || d.items : d.items }}</dd>
            </div>
          </dl>
        </details>
      </section>

      <section id="sec-coin-pusher" style="scroll-margin-top: 150px">
        <h2 class="pc-section-title">{{ t('卡洛斯推币机', 'Kalos coin pusher', 'カロスのコインプッシャー') }}</h2>
        <div class="pusher">
          <PokemonSlot :id="70651" :sub-text="t('胡地进化石 · 普通 / 异色', 'Alakazite · Normal / Shiny', 'フーディナイト・通常／色違い')" variant="inline" />
          <strong>{{ tf('通关卡洛斯联盟后解锁。每次投币消耗 {cost} 枚代币。', 'Clear the Kalos League to unlock. Each drop costs {cost} Coins.', { cost: pusher.cost }, 'カロスリーグ制覇後に解放。1回につきコイン{cost}枚を使います。') }}</strong>
          <a :href="withBase(localePath('/reference/mega?tab=lookup&cat=casino'))">{{ t('查看超级胡地', 'View Mega Alakazam', 'メガフーディンを見る') }}</a>
        </div>
        <p class="pity-info">{{ tf(
          '第 {n} 枚有效币让胡地进化石从中央出盘，计数随即归零。只有把石头推入底部从左数第 2 或第 4 槽，才能获奖。',
          'Eligible drop {n} releases Alakazite from the center and resets the counter. To win it, push the stone into the second or fourth bottom slot from the left.',
          { n: pusher.eligibleThreshold.toLocaleString('en-US') }, '有効な投入が{n}枚に達すると中央からフーディナイトが出て、カウントが0に戻ります。景品になるのは下段の左から2番目か4番目に押し込んだときだけです。'
        ) }}</p>
        <button class="action" type="button" @click="estimateTarget('pusher')">
          {{ tf('从零到首次出盘约需 {n} 币 · 估算预算', 'First release from zero · {n} Coins · Estimate budget', { n: (firstDisplay * pusher.cost).toLocaleString('en-US') }, '初回出現まで約{n}枚・予算を見積もる') }}
        </button>
        <details class="pc-details">
          <summary>{{ t('查看投币次数、槽宽和颜色规则', 'Drop counts, slot widths and colors', '投入回数・ポケットの幅・色の決まり方') }}</summary>
          <ul>
            <li>{{ tf('每投 {n} 枚币触发一次普通天降，这一枚不计入有效币。两项进度都从零开始且没有其他暂停时，第 {drops} 次投币出盘，共消耗 {cost} 枚代币。', 'Every {n}th drop triggers a regular sky prize and does not count toward Alakazite. With both counters at zero and no other pauses, the stone appears on drop {drops}, after spending {cost} Coins.', {
              n: pusher.skyEvery, drops: firstDisplay.toLocaleString('en-US'), cost: (firstDisplay * pusher.cost).toLocaleString('en-US')
            }, '{n}枚ごとに通常のコインが降り、その1枚は有効数に入りません。両カウントが0でほかに中断がなければ、{drops}回目に石が出ます。合計{cost}枚必要です。') }}</li>
            <li v-if="binWidths">{{ tf('底槽从左到右的宽度为 {widths}。中央是空槽。', 'Bottom slot widths from left to right: {widths}. The center slot pays nothing.', { widths: binWidths.join(' / ') }, '下段の幅は左から{widths}。中央ははずれです。') }}</li>
            <li>{{ tf('石头在排队、空中、盘面上或发奖时暂停计数。石头落入空槽或从侧边掉出时不发奖，暂停 {s} 秒后重新累计有效币。', 'Counting pauses while the stone is queued, airborne, on the tray or being awarded. If it falls into an empty slot or off the side, you win nothing. Counting restarts after {s} seconds.', { s: cooldownMs / 1000 }, '石が待機中・落下中・盤上にある間と景品を受け取る間はカウントが止まります。はずれや横から落ちた場合は報酬がなく、{s}秒後にカウントを再開します。') }}</li>
            <li>{{ t('获奖时才决定颜色。两色都缺时，普通占 90%，异色占 10%。已有一色时，必得另一色。', 'Color is decided at payout. If both colors are missing, the odds are 90% normal and 10% shiny. If you have one color, you get the other.', '色は受け取り時に決まります。両方未所持なら通常90%、色違い10%。片方だけ持っていれば、もう一方が必ず出ます。') }}</li>
            <li>{{ t('使用中的石头也算持有。两色齐全后停止计数。推币机与兑换、弹珠机分别计数。', 'Stones in use count as owned. Counting stops once you own both colors. Redemptions and Pachinko do not advance this counter.', '使用中の石も所持扱いです。両色がそろうとカウントは止まります。景品交換やパチンコとは別に数えます。') }}</li>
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
.casino-wrap .caution { color: var(--pc-warn); font-weight: 700; }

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
.goal { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 8px; color: var(--accent); }
.target-control .action { justify-self: start; text-align: start; padding-block: 3px; }
.pachi-cost a { color: var(--accent); }
.casino-wrap :is(button, summary, a, input, select):focus-visible, .casino-wrap .pc-table-wrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.casino-wrap .casino-table :is(td, th) {
  text-align: right;
  white-space: nowrap;
  padding: 10px;
  border: 0;
  border-bottom: 1px solid var(--pc-border);
}
.casino-wrap .casino-table :is(td, th):first-child { text-align: left; }
.casino-table strong { color: var(--accent); }
.casino-wrap .casino-table tr[aria-current] :is(th, td) { background: var(--tint); font-weight: 700; }
.casino-wrap .casino-table tr[aria-current] th { box-shadow: inset 3px 0 var(--accent); }

.prize-summary {
  display: grid;
  grid-template-columns: 1fr 1.5fr;
  gap: 12px 18px;
  padding-block: 4px 16px;
}
.prize-summary > div, .price, .shiny { display: grid; gap: 2px; }
.prize-summary strong, .price strong { color: var(--accent); }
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
