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
    <div class="pc-section-title">{{ t('至尊晶洞 · 楼层、宝石与超级石', 'Supreme Geodes · floors, gems and Mega Stones', '至高のジオード · 出現階とジュエル、メガストーン') }}</div>
    <div class="pc-table-wrap" style="margin-bottom: 12px;">
      <table class="pc-table">
        <thead>
          <tr>
            <th>{{ t('楼层区间', 'Floor Band', '階層') }}</th>
            <th>{{ t('晶洞权重', 'Weight', '抽選の重み') }}</th>
            <th>{{ t('满池墙壁单抽', 'Wall Roll*', '壁1回の確率（全解放）') }}</th>
            <th>{{ t('满池守卫单抽', 'Guard Roll*', '番人1回の確率（全解放）') }}</th>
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
.geode-notes { line-height: 1.6; font-size: var(--pc-fs-md); padding-inline-start: 20px; }
.geode-links { display: flex; gap: 6px 18px; flex-wrap: wrap; }
.geode-links button { color: var(--vp-c-brand-1); font-weight: 600; min-height: 36px; }
</style>
