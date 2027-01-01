<script setup lang="ts">
import { useLocale } from '../utils/i18n';
import megaGuide from '../../data/mega-guide.json';

defineEmits<{ stones: []; cost: [] }>();
const { t, tf } = useLocale();
const { mechanics } = megaGuide;
const geodeCurve = mechanics.geodePity;
const pct = (value: number) => Number((value * 100).toFixed(2)) + '%';
const rollPct = (value: number) => value ? value.toFixed(3) + '%' : '0%';
const bands = mechanics.geode4Bands;
type WeightedBand = typeof bands[number] & {
  wallWeight: number; wallTotal: number; guardWeight: number; guardTotal: number;
};
// Published older guides contain roll percentages but no separate pool totals.
const pools = bands.filter((row): row is WeightedBand => 'guardTotal' in row);
const drops = pools.length ? pools.filter(row => row.wallWeight > 0 || row.guardWeight > 0) : bands;
</script>

<template>
  <section id="sec-geode-shop" class="pc-panel geodes">
    <div class="pc-section-title">{{ t('至尊晶洞 · 楼层、宝石与超级石', 'Supreme Geodes · floors, gems and Mega Stones', '至高のジオード · 出現階とジュエル、メガストーン') }}</div>
    <p class="pc-meta">{{ tf('游戏 {version} · 满池单抽直接获得至尊晶洞的概率。每趟会抽多次，实际收益取决于解锁的掉落项、经过的楼层和抽取次数。', 'Game {version} · Chance of a direct Supreme Geode drop per roll with all drops unlocked. A run includes multiple rolls. Your yield depends on unlocked drops, floors visited and roll count.', { version: megaGuide.gameVersion }, 'ゲーム {version}・全ドロップ解放時に、抽選1回で至高のジオードが直接出る確率です。1回の探索では複数回抽選され、入手数は解放状況や通過した階、抽選回数によって変わります。') }}</p>
    <div class="pc-table-wrap">
      <table class="pc-table geode-rates" :aria-label="t('满池单抽概率', 'Chance per roll with all drops unlocked', '全解放時の抽選1回あたりの確率')">
        <thead><tr>
          <th scope="col">{{ t('楼层', 'Floors', '階層') }}</th>
          <th scope="col">{{ t('墙壁单抽', 'Wall roll', '壁・1回') }}</th>
          <th scope="col">{{ t('守卫单抽', 'Guard roll', '番人・1回') }}</th>
        </tr></thead>
        <tbody>
          <tr v-for="row in drops" :key="row.band">
            <th scope="row">{{ row.band }}</th>
            <td class="pc-num">{{ rollPct(row.wallPct) }}</td>
            <td class="pc-num">{{ rollPct(row.guardPct) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <details v-if="pools.length" class="geode-weights">
      <summary>{{ t('查看各楼层权重', 'Show weights by floor', '階層別の抽選の重みを見る') }}</summary>
      <div class="pc-table-wrap">
        <table class="pc-table">
          <caption>{{ t('至尊晶洞权重 / 该格满池总权重', 'Supreme Geode weight / total weight for this roll', '至高のジオードの重み / 全解放時の重みの合計') }}</caption>
          <thead><tr>
            <th scope="col">{{ t('楼层', 'Floors', '階層') }}</th>
            <th scope="col">{{ t('墙壁', 'Wall', '壁') }}</th>
            <th scope="col">{{ t('守卫', 'Guard', '番人') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="row in pools" :key="row.band">
              <th scope="row">{{ row.band }}</th>
              <td>{{ row.wallWeight }} / {{ row.wallTotal }}</td>
              <td>{{ row.guardWeight }} / {{ row.guardTotal }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
    <ul class="geode-notes">
      <li>{{ t('每次开启至尊晶洞必得 1 枚至尊宝石，从 9 种属性中随机选择。', 'Each Supreme Geode awards one Supreme Gem of a random type from the nine-type pool.', '至高のジオードを開けると、9タイプの中からランダムで至高のジュエルが1個手に入ります。') }}</li>
      <li>{{ t('通关卡洛斯联盟后，额外出石时从化石翼龙、大钢蛇和勾魂眼的石头中等概率选一种未集齐的，再判定颜色。', 'After the Kalos League, a bonus stone is chosen evenly among incomplete Aerodactylite, Steelixite and Sablenite, then its color is rolled.', 'カロスリーグ制覇後は、追加のメガストーンが出ると、プテラ・ハガネール・ヤミラミのうちまだ全色そろっていない石から等確率で1種類が選ばれ、その後に色が決まります。') }}</li>
      <li v-if="geodeCurve">{{ tf('基础概率 {base}，从第 {start} 个起每次增加 {step} 个百分点。平均开启 {avg} 个，最迟第 {last} 个出石。三种石头共用计数，出石清零，低阶晶洞不计。', 'Base chance: {base}. Add {step} percentage points per opening from geode {start}. Average: {avg} openings. Guaranteed by geode {last}. Any stone resets the shared counter. Lower tiers do not count.', { base: pct(geodeCurve.base), start: geodeCurve.firstBoost, step: geodeCurve.step * 100, avg: geodeCurve.expectedOpens?.toFixed(2), last: geodeCurve.guarantee }, '最初は{base}で、{start}個目からは開けるたびに{step}ポイントずつ上がります。平均{avg}個、遅くとも{last}個目で入手できます。カウントは3種類で共通で、入手するとリセットされます。下位のジオードは対象外です。') }}</li>
      <li v-else>{{ tf('每个至尊晶洞的额外出石概率为 {rate}，没有保底。', 'Each Supreme Geode has a {rate} bonus stone chance, without pity.', { rate: pct(mechanics.geodeStoneRate) }, '至高のジオード1個につき、追加でメガストーンが出る確率は{rate}です。確定入手はありません。') }}</li>
      <li>{{ t('地下柜台目前不出售至尊宝石。', 'The Underground Counter does not currently sell Supreme Gems.', '地下通路の交換所では現在、至高のジュエルを購入できません。') }}</li>
    </ul>
    <div class="geode-links">
      <button type="button" @click="$emit('stones')">{{ t('查看三种超级石', 'View all three Mega Stones', '3種類のメガストーンを見る') }} →</button>
      <button type="button" @click="$emit('cost')">{{ t('保底计算', 'Drop calculator', '確定入手までの計算') }} →</button>
    </div>
  </section>
</template>

<style scoped>
.geodes { scroll-margin-top: 155px; margin-block: 10px; min-width: 0; }
.geodes .pc-table { font-variant-numeric: tabular-nums; }
.geodes tbody th { background: transparent; color: inherit; }
.geodes tr > :not(:first-child) { text-align: right; }
.geode-rates tbody tr:last-child { color: var(--vp-c-brand-1); font-weight: 700; }
.geode-weights summary { cursor: pointer; color: var(--vp-c-brand-1); font-weight: 600; padding-block: 10px; }
.geode-weights caption { padding: 8px; color: var(--pc-muted); font-size: var(--pc-fs-sm); }
@media (max-width: 540px) {
  .geodes .pc-table :is(th, td) { padding: 8px 4px; white-space: normal; font-size: var(--pc-fs-xs); }
}
.geode-notes { line-height: 1.6; font-size: var(--pc-fs-md); padding-inline-start: 20px; }
.geode-links { display: flex; gap: 6px 18px; flex-wrap: wrap; }
.geode-links button { color: var(--vp-c-brand-1); font-weight: 600; min-height: 36px; }
</style>
