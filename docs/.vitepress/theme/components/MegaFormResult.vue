<script setup lang="ts">
import { computed } from 'vue';
import { withBase } from 'vitepress';
import guide from '../../data/mega-guide.json';
import { useLocale } from '../utils/i18n';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl, shinySpriteUrl } from '../utils/sprite';

type Stone = typeof guide.stones[number];
type Route = { source: Stone['sources'][number]; places?: Stone['wildLocations'] };
const props = defineProps<{
  form: typeof guide.forms[number];
  stone?: Stone;
  raid?: typeof guide.legendRaids[number];
  routes: Route[];
  shiny: boolean;
  showHint?: boolean;
  openNow: boolean | null;
  accent: string;
}>();
defineEmits<{ boss: []; chapter: []; geode: [] }>();

const { t, tf, localePath, isEn } = useLocale();
const chapter = guide.chapterRaids.find(r => r.megaId === props.form.id);
const pickup = props.stone?.pickup;
const name = computed(() => t(props.form.nameZh, props.form.nameEn));
const wildTargets = computed(() => {
  const wild = props.stone?.sources.find(s => s.channel === 'wild');
  return props.form.family.filter(mon => wild?.familyIds?.includes(mon.id))
    .map(mon => t(mon.zh, mon.en)).join(' / ');
});
function milestone(source: Route['source']) {
  const base = t(props.form.baseNameZh, props.form.baseNameEn);
  switch (source.rollUnit) {
    case 'rank': return tf('持有同色 R{rank} {base}', 'Own a matching Rank {rank} {base}', { rank: source.rank, base });
    case 'hatched': return t('在培育屋孵出同色袋兽，或持有已孵出的同色袋兽', 'Hatch a matching Kangaskhan at Day Care or own one hatched earlier');
    case 'towerBest': return tf('对战塔最高达到 {floor} 层', 'Reach Battle Tower floor {floor}', { floor: source.floor });
    case 'eggsWhileNursing': return tf('同色差不多娃娃留在培育屋期间，累计孵 {n} 颗蛋', 'Hatch {n} eggs while a matching Audino stays at Day Care', { n: source.eggs });
  }
}
</script>

<template>
  <article class="mega-card" :id="'mega-pick-' + form.id" :data-stone="stone?.key"
    :aria-label="name" :style="{ '--dex-accent': accent }">
    <button type="button" class="dex-head" aria-haspopup="dialog" @click="openQuickDex(form.id)"
      :aria-label="tf('查看{mon}图鉴', 'Open {mon} in the Pokédex', { mon: name })">
      <img :src="shiny ? shinySpriteUrl(form.id) : pokemonSpriteUrl(form.id)"
        width="60" height="60" alt="" loading="lazy" />
      <span class="identity">
        <strong><span v-if="shiny" class="spark">✦ </span>{{ name }} <small>#{{ form.id }}</small></strong>
        <span>{{ stone ? t(stone.stoneZh, stone.stoneEn) : t('直接捕获 · 无需超级石', 'Catch directly · No stone needed') }}</span>
      </span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>
      </svg>
    </button>
    <template v-if="stone">
      <div v-if="showHint" class="source">
        <span>{{ t(stone.hintZh, stone.hintEn) }}</span>
        <small>{{ isEn ? stone.stoneZh : stone.stoneEn }} · {{ stone.stoneFr }}</small>
      </div>
      <div v-for="{ source, places } in routes" :key="source.channel + source.color" class="source">
        <template v-if="source.channel === 'story'">
          <b>{{ t('主线剧情 · 仅普通', 'Story · Normal only') }}</b>
          <span>{{ t(stone.normalSourcesZh[0], stone.normalSourcesEn[0]) }}</span>
        </template>
        <template v-else-if="source.channel === 'wild'">
          <b>{{ tf('野外击败{targets}', 'Defeat wild {targets}', { targets: wildTargets }) }}</b>
          <span v-for="place in places" :key="place.en">{{ t(place.zh, place.en) }}</span>
          <small v-if="form.baseId === 214">{{ t('朋友狩猎不掉落这颗石头。', 'This stone does not drop in Friend Safari.') }}</small>
        </template>
        <template v-else-if="source.channel === 'spot' && pickup">
          <b>{{ tf('带队拾取 · 携带{team}', 'Team pickup · Bring {team}', { team: t(pickup.teamZh, pickup.teamEn) }) }}</b>
          <span>{{ t(pickup.placeZh, pickup.placeEn) }} · {{ t(pickup.whenZh, pickup.whenEn) }}</span>
          <span>{{ t('在此战斗，等拾取点出现。', 'Battle here until the pickup appears.') }}</span>
        </template>
        <template v-else-if="source.channel === 'chapter_raid' && chapter">
          <b>{{ chapter.shinyOnly ? t('章节团体战 · 击败可尔妮（仅异色）', 'Chapter raid · Beat Korrina (shiny only)')
            : t('章节团体战 · 击败同色首领', 'Chapter raid · Beat the matching boss') }}</b>
          <span>Ch.{{ chapter.chapter }} {{ t(chapter.placeZh, chapter.placeEn) }} · {{ t(chapter.weatherZh, chapter.weatherEn) }}</span>
          <div class="availability">
            <span v-if="openNow !== null" :class="{ open: openNow }">{{ openNow ? t('本小时开放', 'Open this hour') : t('本小时未排期 · 不含雾莲果延长', 'Not scheduled this hour · Excludes Rowap extensions') }}</span>
            <button type="button" @click="$emit('chapter')">{{ t('开战条件与配队', 'Conditions & teams') }} →</button>
          </div>
        </template>
        <template v-else-if="source.channel === 'geode'">
          <b>{{ t('地下通道 · 150 层起', 'Underground · Floor 150+') }}</b>
          <button type="button" @click="$emit('geode')">{{ t('开启至尊晶洞 · 查看楼层', 'Open Supreme Geodes · Floors') }} →</button>
        </template>
        <template v-else-if="source.channel === 'casino'">
          <a :href="withBase(localePath('/reference/casino#sec-coin-pusher'))">{{ t('密阿雷市游戏城 · 推币机', 'Lumiose Game Corner · Coin Pusher') }} →</a>
          <span>{{ tf('累计投入 {n} 枚有效币，再把石头推入第 2 或第 4 奖槽。', 'Make {n} eligible drops, then push the stone into prize slot 2 or 4.', { n: guide.mechanics.coinPusher.eligibleThreshold.toLocaleString() }) }}</span>
        </template>
        <template v-else-if="source.channel === 'milestone'">
          <b>{{ source.rollUnit === 'towerBest' ? (source.color === 'normal' ? t('普通石', 'Normal stone') : t('异色石', 'Shiny stone'))
            : source.rollUnit === 'rank' ? t('升阶奖励', 'Rank reward') : t('培育屋', 'Day Care') }}</b>
          <span>{{ milestone(source) }}</span>
        </template>
      </div>
    </template>
    <div v-else-if="raid" class="source">
      <b>{{ t('周二传说团体战', 'Tuesday Legendary Raid') }} · {{ t(raid.zoneZh, raid.zoneEn) }}</b>
      <span>{{ tf('持有{base}，在该首领开放的周二挑战（巴黎时间）。', 'Own {base} and challenge this boss on its Tuesday (Paris time).', { base: t(raid.baseNameZh, raid.baseNameEn) }) }}</span>
      <span v-if="shiny">{{ t('先捕获普通形态并通关精英 V，再挑战异色捕获战。', 'Catch the normal form and clear Elite V to unlock the shiny battle.') }}</span>
      <button type="button" @click="$emit('boss')">{{ t('首领与配队', 'Boss & teams') }} →</button>
    </div>
  </article>
</template>

<style scoped>
.mega-card {
  min-width: 0;
  padding: 13px 15px 14px 17px;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
  position: relative;
  overflow-wrap: anywhere;
  color: var(--vp-c-text-1);
}
.mega-card::before {
  content: '';
  position: absolute;
  inset: 11px auto 11px 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: color-mix(in srgb, var(--dex-accent) 75%, transparent);
}
.dex-head { display: flex; align-items: center; gap: 11px; width: 100%; text-align: start; }
.dex-head img {
  flex: none;
  image-rendering: pixelated;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dex-accent) 12%, var(--pc-surface));
  border: 1px solid color-mix(in srgb, var(--dex-accent) 25%, var(--pc-border));
}
.identity { flex: 1; display: grid; gap: 3px; color: var(--pc-muted); font-size: var(--pc-fs-sm); line-height: 1.4; }
.identity strong { font-size: 1rem; color: var(--vp-c-text-1); }
.identity small { color: var(--pc-muted); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
.spark { color: light-dark(#ad6700, #ffd168); }
.dex-head svg { color: var(--pc-muted); flex: none; }
.dex-head:hover :is(strong, svg), .dex-head:focus-visible strong { color: var(--accent); }
.mega-card:has(.dex-head:hover) { border-color: var(--dex-accent); box-shadow: var(--pc-shadow-sm); }
.source {
  display: grid;
  gap: 3px;
  padding-top: 9px;
  margin-top: 10px;
  border-top: 1px dashed var(--pc-border);
  line-height: 1.55;
  font-size: var(--pc-fs-sm);
}
.source b { font-weight: 650; color: var(--accent); }
.source small, .availability { font-size: var(--pc-fs-sm); color: var(--pc-muted); }
.availability { display: flex; align-items: center; flex-wrap: wrap; gap: 0 12px; }
.availability .open { color: light-dark(#147159, #71dfbc); font-weight: 650; }
.source a, .source button { justify-self: start; min-height: 32px; text-align: start; color: var(--accent); font-weight: 600; }
.source a:hover, .source button:hover { text-decoration: underline; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
