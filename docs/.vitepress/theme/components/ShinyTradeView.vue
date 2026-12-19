<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import dex from '../../data/pokedex-full.json';
import grid from '../../data/pokedex-grid.json';
import { useLocale } from '../utils/i18n';
import { rarityLabel } from '../utils/rarity';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import { readDexStorage, writeDexStorage } from '../utils/dexProgress';
import { bonusProgress, createTradeDex, shinyKey, tiers } from '../utils/shinyTrade.mjs';

const { isEn, regionName, t } = useLocale();
const { regions, byId, rank, readShinies } = createTradeDex(dex.list, grid);
const regionIndex = ref(0);
const region = computed(() => regions[regionIndex.value]);
const area = computed(() => regionName(region.value.key));
const tier = ref(tiers[0]);
const known = ref(new Set());
const editing = ref(false);
const query = ref('');
const gainOrder = [3, 2, 1];
const preferredGain = ref(null);
const selected = ref(0);
const picks = computed(() => rank(region.value.key, tier.value, known.value));
const groups = computed(() => gainOrder.map(gain => ({
  gain, rows: picks.value.filter(option => option.gain === gain)
})));
const activeGroup = computed(() => groups.value.find(group =>
  group.gain === preferredGain.value && group.rows.length
) ?? groups.value.find(group => group.rows.length));
const pageSize = 8;
const page = ref(1);
const plan = ref(null);
const comparison = ref(null);
const pageCount = computed(() => Math.ceil((activeGroup.value?.rows.length ?? 0) / pageSize));
const pageStart = computed(() => (page.value - 1) * pageSize);
const visiblePicks = computed(() => activeGroup.value?.rows.slice(pageStart.value, pageStart.value + pageSize) ?? []);
const pick = computed(() => visiblePicks.value[selected.value] ?? visiblePicks.value[0]);
const count = computed(() => region.value.ids.filter(id => known.value.has(id)).length);
const progress = computed(() => bonusProgress(count.value, region.value.total));
const missing = computed(() => (progress.value.next ?? count.value) - count.value);
function resetPicks(gain = null) {
  preferredGain.value = gain;
  page.value = 1;
  selected.value = 0;
}
function selectGroup(gain) {
  if (activeGroup.value?.gain !== gain) resetPicks(gain);
}
async function goToPage(n) {
  if (n === page.value || n < 1 || n > pageCount.value) return;
  page.value = n;
  selected.value = 0;
  await nextTick();
  if (comparison.value?.getBoundingClientRect().top < 72) comparison.value.scrollIntoView({ block: 'start' });
}
async function choose(index) {
  selected.value = index;
  await nextTick();
  if (plan.value?.getBoundingClientRect().top < 60) plan.value.scrollIntoView({ block: 'start' });
}
// A route can pass through a different region or an already registered species.
function stepCredit(route, step) {
  if (route.added.includes(step.id)) return area.value + ' +1';
  const home = byId.get(step.id).region;
  if (home !== region.value.key) return regionName(home);
  return known.value.has(step.id) ? t('已登记', 'Registered') : t('不计入', 'Not counted');
}
const lookup = computed(() => {
  const text = query.value.trim().toLowerCase();
  return region.value.ids.filter(id => {
    const m = byId.get(id);
    return `${m.nameZh} ${m.nameEn} #${id}`.toLowerCase().includes(text);
  });
});
function name(id) {
  const m = byId.get(id);
  return t(m.nameZh, m.nameEn);
}
function toggle(id) {
  const set = known.value;
  if (set.has(id)) set.delete(id);
  else set.add(id);
  resetPicks();
  writeDexStorage(shinyKey, JSON.stringify([...set]));
}
watch([regionIndex, tier], () => { resetPicks(); query.value = ''; });
onMounted(() => { known.value = readShinies(readDexStorage(shinyKey)); });
</script>

<template>
  <div class="trades">
    <div class="filters">
      <div class="pc-seg" role="group" :aria-label="t('换入稀有度', 'Trade rarity')">
        <button v-for="key in tiers" :key="key" class="pc-seg-btn" :class="{ active: tier === key }"
          :aria-pressed="tier === key" @click="tier = key">{{ rarityLabel(key, isEn) }}</button>
      </div>
      <label class="region">{{ t('目标地区', 'Target region') }}
        <select v-model="regionIndex" class="pc-select">
          <option v-for="(r, i) in regions" :key="r.key" :value="i">{{ regionName(r.key) }}</option>
        </select>
      </label>
      <button class="edit" :aria-expanded="editing" @click="editing = !editing; query = ''">
        {{ editing ? t('完成', 'Done') : t('勾选已有异色', 'Edit Shiny Dex') }}
      </button>
    </div>

    <div v-if="editing" class="editor pc-panel">
      <div class="line">
        <strong>{{ t(`${area}已有异色`, `${area} Shinies`) }} · {{ count }}/{{ region.total }}</strong>
        <input v-model="query" type="search" class="pc-input" :aria-label="t('查找异色', 'Find Shiny')"
          :placeholder="t('名称或编号', 'Name or number')" />
      </div>
      <div class="checklist" :key="region.key">
        <label v-for="id in lookup" :key="id">
          <input type="checkbox" :checked="known.has(id)" @change="toggle(id)" />
          <img :src="pokemonSpriteUrl(id)" width="36" height="36" loading="lazy" alt="" />
          {{ name(id) }}
        </label>
        <span v-if="!lookup.length">{{ t('本地区无匹配', 'No match in this region') }}</span>
      </div>
    </div>

    <section ref="plan" class="pc-panel plan" aria-live="polite">
      <template v-if="pick">
        <div class="line headline">
          <div>{{ pick === picks[0] ? t('先换', 'First pick') : t('换入', 'Trade for') }}
            <strong>{{ name(pick.id) }}</strong>
          </div>
          <div class="gain">{{ t(`${area}图鉴`, `${area} Dex`) }} <strong>+{{ pick.gain }}</strong></div>
        </div>
        <div class="route" :class="{ long: pick.steps.some(s => s.via && (isEn ? s.via.en : s.via.zh).length > (isEn ? 9 : 5)) }">
          <template v-for="(step, i) in pick.steps" :key="step.id">
            <div v-if="i" class="via">
              {{ t(step.via.zh, step.via.en) }}<span aria-hidden="true"></span>
            </div>
            <button class="mon" @click="openQuickDex(step.id)">
              <img :src="pokemonSpriteUrl(step.id)" alt="" width="88" height="88" />
              <span>{{ name(step.id) }}</span>
              <small v-if="pick.gain !== pick.steps.length" :class="{ credited: pick.added.includes(step.id) }">{{ stepCredit(pick, step) }}</small>
            </button>
          </template>
        </div>
      </template>
      <div v-else class="empty">
        {{ !progress.next ? t(`${area}异色图鉴已集齐`, `${area} Shiny Dex complete`)
          : t('这一档没有可补的图鉴，试试其他稀有度。', 'No new entries in this tier. Try another rarity.') }}
      </div>
      <div class="progress">
        <div class="line">
          <strong>{{ t(`${area}异色图鉴`, `${area} Shiny Dex`) }}　{{ count }} / {{ region.total }}</strong>
          <span>{{ t('异色属性加成', 'Shiny stat bonus') }} <b>+{{ progress.bonus }}%</b></span>
        </div>
        <div class="bar" aria-hidden="true">
          <div :style="{ width: count / region.total * 100 + '%' }"></div>
          <div v-if="pick" class="projected" :style="{ width: pick.gain / region.total * 100 + '%' }"></div>
        </div>
        <div class="line next" v-if="progress.next">
          <span>{{ t(`再集 ${missing} 种达 +${progress.bonus + 2}%`, `${missing} more for +${progress.bonus + 2}%`) }}</span>
          <strong v-if="pick">{{ pick.gain >= missing ? t('本次可达标', 'Reaches next bonus')
            : t(`完成后还差 ${missing - pick.gain} 种`, `${missing - pick.gain} left after this route`) }}</strong>
        </div>
      </div>
    </section>
    <section v-if="picks.length" ref="comparison" class="compare" :aria-label="t('同档推荐', 'Same-tier picks')">
      <div class="compare-head">
        <strong class="pc-section-title">{{ t('同档推荐', 'Same-tier picks') }}</strong>
        <div class="pc-seg gain-switch" role="group" :aria-label="t('新增图鉴种数', 'New Dex entries')">
          <button v-for="group in groups" :key="group.gain" type="button" class="pc-seg-btn"
            :class="{ active: activeGroup?.gain === group.gain }" :disabled="!group.rows.length"
            :aria-pressed="activeGroup?.gain === group.gain" @click="selectGroup(group.gain)">
            {{ t(`+${group.gain} 种`, group.gain === 1 ? '+1 entry' : `+${group.gain} entries`) }}
            <span>({{ group.rows.length }})</span>
          </button>
        </div>
        <span class="rule">{{ t('同档异色互换，目标须已登记普通色', 'Same tier · Regular entry required') }}</span>
      </div>
      <div class="pick-list">
        <button v-for="(option, i) in visiblePicks" :key="option.id" type="button" class="pick-row"
          :aria-pressed="pick?.id === option.id" @click="choose(i)">
          <span class="sequence">{{ pageStart + i + 1 }}</span>
          <span class="mini-route">
            <template v-for="(step, j) in option.steps" :key="step.id">
              <span v-if="j" aria-hidden="true" class="arrow">→</span>
              <span class="mini-mon" :class="{ start: !j }">
                <img :src="pokemonSpriteUrl(step.id)" width="64" height="64" alt="" loading="lazy" />
                <span>{{ name(step.id) }}</span>
                <small v-if="option.gain !== option.steps.length" :class="{ credited: option.added.includes(step.id) }">{{ stepCredit(option, step) }}</small>
              </span>
            </template>
          </span>
        </button>
      </div>
      <nav v-if="pageCount > 1" class="pick-pages" :aria-label="t('同档推荐分页', 'Recommendation pages')">
        <button type="button" :disabled="page === 1" :aria-label="t('上一页', 'Previous page')" @click="goToPage(page - 1)">‹</button>
        <button v-for="n in pageCount" :key="n" type="button" :aria-current="n === page ? 'page' : undefined"
          :aria-label="t(`第 ${n} 页`, `Page ${n}`)" @click="goToPage(n)">{{ n }}</button>
        <button type="button" :disabled="page === pageCount" :aria-label="t('下一页', 'Next page')" @click="goToPage(page + 1)">›</button>
      </nav>
    </section>
  </div>
</template>

<style scoped>
.trades { font-size: 14px; line-height: 1.5; font-variant-numeric: tabular-nums; container-type: inline-size; }
.filters, .line, .region { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.line { justify-content: space-between; }
.region { gap: 8px; }
.trades .pc-select, .trades .pc-input { height: 40px; max-width: 100%; font-size: 14px; }
.trades .pc-seg-btn { height: 36px; padding-inline: 12px; }
.edit { color: var(--accent); margin-left: auto; font-weight: 700; min-height: 40px; }
.plan.pc-panel { margin: 12px 0 0; padding: 0; overflow: hidden; border-color: var(--keyline); }
.headline { padding: 16px 22px 0; font-size: 15px; color: var(--pc-muted); }
.headline strong { color: var(--vp-c-text-1); font-size: 22px; margin-left: 4px; font-weight: 800; }
.gain strong { color: var(--accent); font-size: 25px; }
.route { display: flex; justify-content: center; align-items: flex-start; padding: 14px 10px 22px; }
.mon { display: grid; justify-items: center; flex: 0 1 138px; min-width: 0; overflow-wrap: anywhere; font-weight: 700; font-size: 16px; }
.mon img { image-rendering: pixelated; width: 96px; height: auto; aspect-ratio: 1; background: radial-gradient(ellipse 42% 6% at 50% 81%,var(--tint) 95%,transparent); }
.mon:hover, .next strong, .progress b { color: var(--accent); }
.mon small { color: var(--pc-muted); font-weight: 500; font-size: 13px; }
.via { margin-top: 26px; flex: 0 2 130px; text-align: center; color: var(--accent); font-size: 13px; font-weight: 650; line-height: 1.3; }
.via span { display: block; position: relative; margin: 9px auto 0; width: 78%; height: 2px; background: currentColor; }
.via span::after { content: ''; position: absolute; top: -3px; right: 0; width: 8px; height: 8px; border: solid currentColor; border-width: 2px 2px 0 0; transform: rotate(45deg); }
.progress { padding: 14px 22px; background: var(--tint); border-top: 1px solid var(--keyline); }
.bar { display: flex; height: 8px; margin: 9px 0; background: var(--pc-border-strong); border-radius: 3px; overflow: hidden; }
.bar div { background: var(--accent); }
.bar .projected { background: #22bd94; }
.next, .region { color: var(--pc-muted); font-size: 13px; }
.empty { padding: 36px 16px; text-align: center; }
.editor .pc-input { width: 175px; }
.checklist { display: grid; grid-template-columns: repeat(auto-fill, minmax(154px, 1fr)); max-height: 232px; overflow: auto; margin-top: 10px; }
.checklist label { display: flex; align-items: center; min-height: 44px; font-size: 13px; padding: 2px 4px; cursor: pointer; overflow-wrap: anywhere; }
.checklist label:hover, .checklist label:has(:checked) { background: var(--tint); }
.checklist input { width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--ink); }
.checklist img { image-rendering: pixelated; }
.compare { margin-top: 14px; }
.compare-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 8px; }
.compare-head .pc-section-title { margin: 0; color: var(--vp-c-text-1); font-size: 16px; }
.rule { margin-left: auto; font-size: 13px; color: var(--vp-c-text-2); }
.trades .gain-switch .pc-seg-btn { min-height: 34px; height: auto; padding: 4px 12px; }
.gain-switch span { margin-left: 2px; font-weight: 500; }
.gain-switch .pc-seg-btn:disabled { opacity: .48; cursor: default; pointer-events: none; }
.plan, .compare { scroll-margin-top: calc(var(--vp-nav-height, 64px) + 52px); }
.pick-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 20px;
  border-bottom: 1px solid var(--pc-border);
}
.pick-row, .mini-route, .mini-mon { display: flex; align-items: center; }
.pick-row {
  min-width: 0;
  gap: 8px;
  padding: 8px 16px 12px 8px;
  border-top: 1px solid var(--pc-border);
  font-size: 16px;
  line-height: 1.35;
}
.pick-row:hover { background: var(--tint); }
.pick-row[aria-pressed=true] { box-shadow: inset 3px 0 var(--accent); background: var(--tint); }
.sequence { flex: none; width: 2em; font-size: 15px; font-weight: 650; color: var(--vp-c-text-2); text-align: center; }
.pick-row[aria-pressed=true] .sequence, .pick-row[aria-pressed=true] .start { color: var(--accent); }
.mini-route { flex: 1; min-width: 0; align-items: flex-start; gap: 4px; }
.mini-mon { min-width: 0; flex: 1; flex-direction: column; text-align: center; overflow-wrap: anywhere; color: var(--vp-c-text-1); }
.mini-mon.start { font-weight: 750; }
.mini-mon img { image-rendering: pixelated; width: 64px; height: 64px; object-fit: contain; }
.mini-mon:only-child { flex-direction: row; text-align: left; gap: 14px; }
.mini-mon small, .mon small { font-size: 13px; font-weight: 500; margin-top: 3px; color: var(--vp-c-text-2); }
.trades small.credited { color: var(--accent); font-weight: 700; }
.arrow { flex: none; color: var(--vp-c-text-2); font-size: 18px; line-height: 64px; }
.pick-pages { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px; padding-top: 14px; }
.pick-pages button { min-height: 38px; min-width: 38px; border-radius: 5px; font-size: 15px; font-weight: 650; }
.pick-pages button:first-child, .pick-pages button:last-child { font-size: 22px; line-height: 1; }
.pick-pages button:hover:not(:disabled) { color: var(--accent); background: var(--tint); }
.pick-pages button[aria-current=page], .pick-pages button[aria-current=page]:hover { color: white; background: var(--ink); }
.pick-pages button:disabled { opacity: .45; cursor: default; }
@container (max-width: 790px) {
  .pick-list { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 600px) {
  .compare-head { gap: 6px 10px; }
  .compare-head .rule { font-size: 13px; }
  .gain-switch { order: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .trades .gain-switch .pc-seg-btn { padding-inline: 2px; min-height: 36px; }
  .gain-switch span { margin-left: 0; }
  .pick-row { gap: 2px; padding: 6px 4px 10px; font-size: 14px; }
  .mini-route { gap: 1px; }
  .mini-mon img { width: 56px; height: 56px; }
  .arrow { line-height: 56px; font-size: 14px; }
  .sequence { width: 1.7em; font-size: 14px; }
  .pick-pages { gap: 2px; }
  .pick-pages button { min-width: 30px; }
  .filters { gap: 8px; }
  .pc-seg { width: 100%; }
  .trades .pc-seg-btn { flex: 1 auto; padding-inline: 5px; }
  .headline { padding: 12px 12px 0; font-size: 13px; gap: 4px; }
  .headline strong { font-size: 18px; }
  .gain strong { font-size: 21px; }
  .progress, .editor.pc-panel { padding: 12px; font-size: 13px; }
  .progress .line { gap: 4px 8px; }
  .route { padding: 10px 4px 18px; }
  .mon { font-size: 13px; flex-basis: 96px; }
  .mon img { width: 76px; }
  .via { flex-basis: 62px; margin-top: 19px; }
  .long { flex-direction: column; padding: 12px 18px; gap: 6px; }
  .long .mon { display: flex; gap: 10px; flex: auto; font-size: 15px; }
  .long img { width: 54px; }
  .long .via { display: flex; align-items: center; gap: 16px; flex: auto; margin: 0 0 0 17px; text-align: left; }
  .long .via span { width: 20px; margin: 0; order: -1; transform: rotate(90deg); flex-shrink: 0; }

  .editor .pc-input { width: 100%; }
  .checklist { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
