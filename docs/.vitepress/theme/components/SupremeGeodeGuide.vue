<script setup lang="ts">
import { useLocale } from '../utils/i18n';
import megaGuide from '../../data/mega-guide.json';

defineEmits<{ stones: []; cost: [] }>();
const { t, tf } = useLocale();
const { mechanics } = megaGuide;
const geodeCurve = mechanics.geodePity;
const pct = (value: number) => Number((value * 100).toFixed(2)) + '%';
</script>

<template>
  <section id="sec-geode-shop" class="pc-panel geodes">
    <div class="pc-section-title">{{ t('至尊晶洞 · 楼层、宝石与超级石', 'Supreme Geodes · floors, gems and Mega Stones') }}</div>
    <div class="pc-table-wrap" style="margin-bottom: 12px;">
      <table class="pc-table">
        <thead>
          <tr>
            <th>{{ t('楼层区间', 'Floor Band') }}</th>
            <th>{{ t('晶洞权重', 'Weight') }}</th>
            <th>{{ t('满池墙壁单抽', 'Wall Roll*') }}</th>
            <th>{{ t('满池守卫单抽', 'Guard Roll*') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(gb, idx) in megaGuide.mechanics.geode4Bands" :key="gb.band">
            <td><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.band }}</strong><template v-else>{{ gb.band }}</template></td>
            <td class="pc-num"><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.weight }}</strong><template v-else>{{ gb.weight }}</template></td>
            <td class="pc-num"><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.wallPct ? `${gb.wallPct.toFixed(3)}%` : '0%' }}</strong><template v-else>{{ gb.wallPct ? `${gb.wallPct.toFixed(3)}%` : '0%' }}</template></td>
            <td class="pc-num"><strong v-if="idx === megaGuide.mechanics.geode4Bands.length - 1">{{ gb.guardPct ? `${gb.guardPct.toFixed(3)}%` : '0%' }}</strong><template v-else>{{ gb.guardPct ? `${gb.guardPct.toFixed(3)}%` : '0%' }}</template></td>
          </tr>
        </tbody>
      </table>
    </div>
    <ul class="geode-notes">
      <li>{{ t('每次开启至尊晶洞必得 1 枚至尊宝石，从 9 种属性中随机选择。', 'Each Supreme Geode awards one Supreme Gem of a random type from the nine-type pool.') }}</li>
      <li>{{ t('通关卡洛斯联盟后，额外出石时从化石翼龙、大钢蛇和勾魂眼的石头中等概率选一种未集齐的，再判定颜色。', 'After the Kalos League, a bonus stone is chosen evenly among incomplete Aerodactylite, Steelixite and Sablenite, then its color is rolled.') }}</li>
      <li v-if="geodeCurve">{{ tf('基础概率 {base}，从第 {start} 个起每次增加 {step} 个百分点。平均开启 {avg} 个，最迟第 {last} 个出石。三种石头共用计数，出石清零，低阶晶洞不计。', 'Base chance: {base}. Add {step} percentage points per opening from geode {start}. Average: {avg} openings. Guaranteed by geode {last}. Any stone resets the shared counter. Lower tiers do not count.', { base: pct(geodeCurve.base), start: geodeCurve.firstBoost, step: geodeCurve.step * 100, avg: geodeCurve.expectedOpens?.toFixed(2), last: geodeCurve.guarantee }) }}</li>
      <li v-else>{{ tf('每个至尊晶洞的额外出石概率为 {rate}，没有保底。', 'Each Supreme Geode has a {rate} bonus stone chance, without pity.', { rate: pct(mechanics.geodeStoneRate) }) }}</li>
      <li>{{ t('地下柜台目前不出售至尊宝石。', 'The Underground Counter does not currently sell Supreme Gems.') }}</li>
    </ul>
    <div class="geode-links">
      <button type="button" @click="$emit('stones')">{{ t('查看三种超级石', 'View all three Mega Stones') }} →</button>
      <button type="button" @click="$emit('cost')">{{ t('保底计算', 'Drop calculator') }} →</button>
    </div>
  </section>
</template>

<style scoped>
.geodes { scroll-margin-top: 155px; margin-block: 10px; min-width: 0; }
.geode-notes { line-height: 1.6; font-size: var(--pc-fs-md); padding-inline-start: 20px; }
.geode-links { display: flex; gap: 6px 18px; flex-wrap: wrap; }
.geode-links button { color: var(--vp-c-brand-1); font-weight: 600; min-height: 36px; }
</style>
