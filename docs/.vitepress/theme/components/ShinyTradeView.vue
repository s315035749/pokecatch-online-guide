<script>
// Keep the filters through a visit to My Box in this tab, without storing any Dex data.
let lastFilters;
</script>

<script setup>
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import dex from '../../data/pokedex-full.json';
import grid from '../../data/pokedex-grid.json';
import { useLocale } from '../utils/i18n';
import { tradeConditionJa } from '../utils/ja-growth.mjs';
import { rarityLabel } from '../utils/rarity';
import { openQuickDex } from '../utils/quickDex';
import { pokemonSpriteUrl } from '../utils/sprite';
import { formatDexNum, readDexStorage, writeDexStorage } from '../utils/dexProgress';
import { bonusProgress, createTradeDex, shinyKey, shinySourceKey, tiers } from '../utils/shinyTrade.mjs';
import { useBox } from '../utils/useBox';

const { isEn, isJa, pokeName, regionName, t, localePath } = useLocale();
const { regions, byId, baseId, rank, readShinies, registeredSpecies } = createTradeDex(dex.list, grid);
const { box, error: boxError } = useBox();
const boxPath = computed(() => withBase(localePath('/tools/box')));
const regionIndex = ref(0);
const region = computed(() => regions[regionIndex.value]);
const area = computed(() => regionName(region.value.key));
const tier = ref(tiers[0]);
// Base posting fees and daily limits shown in TradeMarketRules (regional multiplier 1).
const terms = {
  common: { fee: '75,000', quota: '2–5' },
  uncommon: { fee: '300,000', quota: '2' },
  rare: { fee: '1,125,000', quota: '1' }
};
const manual = ref(null);
const source = ref(null);
const sourceSaved = ref(true);
const fromBox = computed(() => source.value === 'box');
// null means the source is unavailable. An imported empty Shiny Dex is valid.
const known = computed(() => {
  if (!fromBox.value) return manual.value;
  return box.value ? registeredSpecies(box.value.shinyDex) : null;
});
const editing = ref(false);
const query = ref('');
const saved = ref(true);
const search = ref(null);
const editButton = ref(null);
function selectSource(next) {
  source.value = next;
  writeDexStorage(shinySourceKey, next);
  sourceSaved.value = readDexStorage(shinySourceKey) === next;
}
async function toggleEditor() {
  editing.value = !editing.value;
  query.value = '';
  await nextTick();
  (editing.value ? search : editButton).value.focus();
}
const gainOrder = [3, 2, 1];
const preferredGain = ref(null);
const selected = ref(0);
// Reserve explicit requests for ranking only. Counts and bonus thresholds
// continue to use the registered Dex, even while an offer is outstanding.
const pending = computed(() => registeredSpecies(fromBox.value ? box.value?.pendingShiny ?? [] : []));
const pendingNames = computed(() => [...pending.value].map(name).join(t('、', ', ', '、')));
const imported = computed(() => box.value.mons.length + (box.value.heldSupports?.length ?? 0));
const picks = computed(() => {
  if (!known.value) return [];
  if (!pending.value.size) return rank(region.value.key, tier.value, known.value);
  return rank(region.value.key, tier.value, new Set([...known.value, ...pending.value]))
    .filter(option => !pending.value.has(baseId(option.id)));
});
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
const afterCount = computed(() => count.value + (pick.value?.gain ?? 0));
const afterBonus = computed(() => bonusProgress(afterCount.value, region.value.total).bonus);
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
  comparison.value.focus({ preventScroll: true });
  comparison.value.scrollIntoView({ block: 'start' });
}
async function choose(index) {
  selected.value = index;
  await nextTick();
  if (plan.value.getBoundingClientRect().top < 116) {
    plan.value.focus({ preventScroll: true });
    plan.value.scrollIntoView({ block: 'start' });
  }
}
// A route can pass through a different region or an already registered species.
function stepCredit(route, step) {
  if (route.added.includes(baseId(step.id))) return area.value + ' +1';
  const home = byId.get(step.id).region;
  if (home !== region.value.key) return regionName(home);
  if (pending.value.has(baseId(step.id)) && !known.value.has(baseId(step.id))) return t('待交换', 'Pending', '交換待ち');
  return known.value.has(baseId(step.id)) ? t('已登记', 'Registered', '登録済み') : t('不计入', 'Not counted', '対象外');
}
// Match both “Unown (B)” and “Unown B”, then mark the species only once.
const searchText = value => value.toLowerCase().replace(/[()（）\s]/g, '');
const lookup = computed(() => {
  const text = searchText(query.value);
  if (!text) return region.value.ids;
  const matches = new Set(dex.list.filter(m =>
    [m.nameZh, m.nameEn, pokeName(m.id), '#' + m.id, '#' + formatDexNum(m)].some(key => searchText(key).includes(text))
  ).map(m => baseId(m.id)));
  return region.value.ids.filter(id => matches.has(id));
});
function viaLabel(via) {
  return t(via.zh, via.en, tradeConditionJa(via.zh));
}
function name(id) {
  const m = byId.get(id);
  return t(m.nameZh, m.nameEn, pokeName(id));
}
function toggle(id) {
  if (fromBox.value) return;
  const set = manual.value;
  if (set.has(id)) set.delete(id);
  else set.add(id);
  resetPicks();
  const value = JSON.stringify([...set]);
  writeDexStorage(shinyKey, value);
  saved.value = readDexStorage(shinyKey) === value;
}
function refreshManual(event) {
  if (event.key !== shinyKey && event.key !== null) return;
  manual.value = readShinies(readDexStorage(shinyKey));
  saved.value = true;
}
watch([regionIndex, tier, known], () => {
  resetPicks();
  query.value = '';
  if (!known.value) editing.value = false;
});
onMounted(() => {
  if (lastFilters) {
    regionIndex.value = lastFilters.region;
    tier.value = lastFilters.tier;
  }
  manual.value = readShinies(readDexStorage(shinyKey));
  window.addEventListener('storage', refreshManual);
  const choice = readDexStorage(shinySourceKey);
  if (choice === 'manual' || choice === 'box') source.value = choice;
  else if (manual.value.size) source.value = 'manual';
  else if (lastFilters?.fromBox) source.value = 'box';
  // Follow the first import, even from another tab, until a source is chosen.
  watch([box, boxError], () => {
    if (!source.value && !editing.value && !manual.value.size && (box.value || boxError.value)) source.value = 'box';
  }, { immediate: true });
});
onBeforeUnmount(() => {
  window.removeEventListener('storage', refreshManual);
  lastFilters = { region: regionIndex.value, tier: tier.value, fromBox: fromBox.value };
});
</script>

<template>
  <div class="trades">
    <div class="filters">
      <div class="pc-seg" role="group" :aria-label="t('换入稀有度', 'Trade rarity', '交換で受け取るレア度')">
        <button v-for="key in tiers" :key="key" class="pc-seg-btn" :class="{ active: tier === key }"
          :aria-pressed="tier === key" @click="tier = key">{{ rarityLabel(key, isEn, isJa) }}</button>
      </div>
      <label class="region"><span>{{ t('目标地区', 'Target region', '対象の地方') }}</span>
        <select v-model="regionIndex" class="pc-select" :aria-label="t('目标地区', 'Target region', '対象の地方')">
          <option v-for="(r, i) in regions" :key="r.key" :value="i">{{ regionName(r.key) }}</option>
        </select>
      </label>
      <div class="pc-seg source" role="group" :aria-label="t('异色图鉴来源', 'Shiny Dex source', '色違い図鑑のデータ')">
        <button type="button" class="pc-seg-btn" :class="{ active: !fromBox }" :aria-pressed="!fromBox"
          @click="selectSource('manual')">{{ t('手动勾选', 'Manual', '手動で選択') }}</button>
        <button type="button" class="pc-seg-btn" :class="{ active: fromBox }" :aria-pressed="fromBox"
          @click="selectSource('box')">{{ t('我的 Box', 'My Box', 'マイボックス') }}</button>
      </div>
      <button v-if="known" ref="editButton" class="edit" :aria-expanded="editing" @click="toggleEditor">
        <template v-if="editing">{{ t('完成', 'Done', '完了') }}</template>
        <template v-else>{{ fromBox ? t('查看', 'View', '確認') : t('勾选', 'Edit', '編集') }}<span>{{ t('异色登记', ' Shiny Dex', '（色違い図鑑）') }}</span></template>
      </button>
    </div>

    <div v-if="fromBox" class="source-note" role="status">
      <template v-if="known">
        <strong>{{ t(`已导入 ${imported} 只`, `${imported} Pokémon imported`, imported + '匹を読み込み済み') }}</strong>
        <BoxBookmarkVersion :box="box" />
        <p v-if="pendingNames" class="pending-trades">
          <strong>{{ t('待换异色', 'Pending Shiny requests', '交換待ちの色違い') }}</strong> · {{ pendingNames }}
          <br>{{ t('暂不重复推荐，成交前不增加登记数。',
            'These requests are skipped and give no new Dex credit until the trades complete.',
            '候補の重複を避け、成立前の分は登録数に加えません。') }}
        </p>
        {{ t(`六区异色登记 ${known.size} 种（只读），含曾持有的异色。游戏有新进度时请`, `Shiny Dex · ${known.size} species (read-only), including past registrations. After in-game changes,`, '6地方の色違い図鑑に' + known.size + '種登録済み（閲覧のみ）。過去に入手した色違いも含みます。ゲームが進んだら再度読み込んでください。') }}
        <a :href="boxPath">{{ t('重新导入 Box', 'reimport My Box', 'マイボックスを再読み込み') }} →</a>
      </template>
      <template v-else>
        {{ boxError || t('尚未导入 Box。导入后即可按异色图鉴推荐。', 'Import My Box to get picks based on your Shiny Dex.', 'マイボックスが未登録です。読み込むと色違い図鑑に合わせた候補が表示されます。') }}
        <a :href="boxPath">{{ t('前往我的 Box', 'Open My Box', 'マイボックスを開く') }} →</a>
      </template>
    </div>
    <p v-if="!sourceSaved" role="alert">{{ t('浏览器未能保存来源选择，仅本页生效。', 'Source preference could not be saved. It applies only to this page.', 'データ元の選択を保存できませんでした。このページでのみ有効です。') }}</p>

    <div v-if="editing && known" class="editor pc-panel" @keydown.esc="toggleEditor">
      <div class="line">
        <strong>{{ t(`${area}异色登记`, `${area} Shiny Dex`, area + 'の色違い登録') }} · {{ count }}/{{ region.total }}</strong>
        <input ref="search" v-model="query" type="search" class="pc-input" :aria-label="t('查找异色', 'Find Shiny', '色違いを探す')"
          :placeholder="t('名称或编号', 'Name or number', '名前または番号')" />
      </div>
      <p v-if="!fromBox" class="edit-note">{{ t('只勾选已登记的异色。手动记录保存在本浏览器，与 Box 分开。', 'Mark registered Shinies only. Manual entries stay in this browser, separate from My Box.', '図鑑に登録済みの色違いだけを選んでください。手動の記録はマイボックスと分けてこのブラウザに保存します。') }}</p>
      <div class="checklist" :key="region.key">
        <label v-for="id in lookup" :key="id">
          <input type="checkbox" :checked="known.has(id)" :disabled="fromBox" @change="toggle(id)" />
          <img :src="pokemonSpriteUrl(id)" width="36" height="36" loading="lazy" alt="" />
          <span v-if="id === 201"><small>#201</small> {{ t('未知图腾（任一形态）', 'Unown (any form)', 'アンノーン（どの姿でも可）') }}</span>
          <span v-else-if="id === 666"><small>#666</small> {{ t('彩粉蝶（任一花纹）', 'Vivillon (any pattern)', 'ビビヨン（どの模様でも可）') }}</span>
          <span v-else><small>#{{ formatDexNum(byId.get(id)) }}</small> {{ name(id) }}</span>
        </label>
        <span v-if="!lookup.length">{{ t('本地区无匹配', 'No match in this region', 'この地方には該当するポケモンがいません。') }}</span>
      </div>
    </div>

    <p v-if="!fromBox && !saved" role="alert">{{ t('本次修改只在当前页生效。请允许浏览器存储后重新勾选。', 'Changes only apply on this page. Enable browser storage and mark the entries again.', '今回の変更はこのページでのみ有効です。ブラウザの保存を許可し、もう一度選んでください。') }}</p>

    <section v-if="known" ref="plan" class="pc-panel plan" tabindex="-1" :aria-label="t('换入方案', 'Trade plan', '交換プラン')" aria-live="polite">
      <template v-if="pick">
        <div class="line headline">
          <div>{{ pick === picks[0] ? t('优先换入', 'First pick', '最優先で受け取る') : t('换入', 'Trade for', '受け取る') }}
            <strong>{{ name(pick.id) }}</strong> <small>#{{ formatDexNum(byId.get(pick.id)) }}</small>
          </div>
          <div class="gain">{{ t(`${area}图鉴`, `${area} Dex gain`, area + '図鑑') }} <strong>+{{ pick.gain }}</strong></div>
        </div>
        <div class="trade-body">
          <div class="route" :class="{ long: pick.steps.some(s => s.via && viaLabel(s.via).length > (isEn ? 9 : 5)) }">
            <template v-for="(step, i) in pick.steps" :key="step.id">
              <div v-if="i" class="via">
                {{ viaLabel(step.via) }}<span aria-hidden="true"></span>
              </div>
              <button class="mon" @click="openQuickDex(step.id)">
                <img :src="pokemonSpriteUrl(step.id)" alt="" width="88" height="88" />
                <span>{{ name(step.id) }}</span>
                <small v-if="pick.gain !== pick.steps.length" :class="{ credited: pick.added.includes(baseId(step.id)) }">{{ stepCredit(pick, step) }}</small>
              </button>
            </template>
          </div>
          <div class="requirements">
            <span v-if="baseId(pick.id) === 201">{{ pick.id === 201
              ? t('普通档选 A。', 'Request A in the Common tier.', '通常枠ではAを選びます。')
              : t('罕见档可选 B–Z、! 或 ?，任一字形都计入未知图腾。', 'For Uncommon, request B–Z, ! or ?. Any letter counts toward Unown.', '「ややめずらしい」ではB〜Z、！、？を選べます。どの姿でもアンノーンとして登録されます。') }}</span>
            <span v-else>{{ t('用同档异色交换，无需先登记普通色。', 'Offer a Shiny of the same rarity. No regular Dex entry needed.', '同じレア度の色違いを交換に出します。通常色の事前登録は不要です。') }}</span>
            <span v-if="pick.steps[1]?.arrival">{{ t('自动进化成功时，前后两种都登记，只留下进化后的个体。', 'If it evolves on arrival, both species register. You keep only the evolution.', '交換時に自動進化すると、進化前と進化後の両方が図鑑に登録され、手元には進化後の1匹だけが残ります。') }}</span>
            <div class="terms">
              <span>{{ t('手续费', 'Fee', '手数料') }} <b>{{ terms[tier].fee }} ₽</b> {{ t('（地区倍率 ×1）', '(region ×1)', '（地方倍率 ×1）') }}</span>
              <span>{{ t('本档日限', 'Daily limit', '1日の上限') }} <b>{{ terms[tier].quota }}</b>{{ t(' 次', '', '回') }}</span>
            </div>
          </div>
        </div>
      </template>
      <div v-else class="empty">
        {{ !progress.next ? t(`${area}异色图鉴已集齐`, `${area} Shiny Dex complete`, area + 'の色違い図鑑が完成しました')
          : region.key === 'kanto' && count === region.total - 1 && !known.has(132)
            ? t('只差百变怪。它计入图鉴，但异色百变怪无法交换。', 'Only Ditto is missing. It counts toward the Dex, but Shiny Ditto cannot be traded.', '残りはメタモンだけです。図鑑の対象ですが、色違いのメタモンは交換できません。')
            : t('这一档没有可补的图鉴，试试其他稀有度。', 'No new entries in this tier. Try another rarity.', 'このレア度では新たに登録できません。別のレア度を選んでください。') }}
      </div>
      <div class="progress">
        <div class="line">
          <strong>{{ t(`${area}异色图鉴`, `${area} Shiny Dex`, area + 'の色違い図鑑') }}　{{ count }}<template v-if="pick"> → {{ afterCount }}</template> / {{ region.total }}</strong>
          <span>{{ t('异色属性加成', 'Shiny stat bonus', '色違いの能力ボーナス') }} <b>+{{ progress.bonus }}%<template v-if="afterBonus > progress.bonus"> → +{{ afterBonus }}%</template></b></span>
        </div>
        <div class="bar" aria-hidden="true">
          <div :style="{ width: count / region.total * 100 + '%' }"></div>
          <div v-if="pick" class="projected" :style="{ width: pick.gain / region.total * 100 + '%' }"></div>
        </div>
        <div class="line next" v-if="progress.next">
          <span>{{ t(`集满 ${progress.next} 种达 +${progress.bonus + 2}%`, `+${progress.bonus + 2}% at ${progress.next} entries`, progress.next + '種で +' + (progress.bonus + 2) + '%') }}</span>
          <strong v-if="pick">{{ pick.gain >= missing ? t('本次可达标', 'Reaches next bonus', '今回で達成可能')
            : t(`完成后还差 ${missing - pick.gain} 种`, `${missing - pick.gain} left after this route`, '完了後はあと' + (missing - pick.gain) + '種') }}</strong>
        </div>
      </div>
    </section>
    <details class="trade-rules">
      <summary>{{ t('挂单限制与进化登记', 'Listing limits and Dex credit', '出品の制限と進化時の図鑑登録') }}</summary>
      <ul>
        <li>{{ t('指定异色无需先登记普通色。请核对双方地区和形态，异色百变怪不能交换。', 'Request a Shiny without registering its regular form first. Check both regions and forms. Shiny Ditto cannot be traded.', '色違いの指定には通常色の登録は不要です。双方の地方とフォルムを確認してください。色違いのメタモンは交換できません。') }}</li>
        <li>{{ t('挂单预留当日同档 1 次额度。普通档起始 2 次，城都、神奥、卡洛斯冠军徽章各加 1 次。额度按巴黎午夜重置。', 'Each listing reserves one trade in its tier. Common starts at two per day. Johto, Sinnoh and Kalos Champion badges each add one. Limits reset at midnight in Paris.', '出品すると同じレア度の当日枠を1回分確保します。通常枠は最初は1日2回で、ジョウト・シンオウ・カロスのチャンピオンバッジごとに1回ずつ増えます。枠はパリ時間の午前0時にリセットされます。') }}</li>
        <li>{{ t('无人接单时，180 分钟到期退还宝可梦和手续费。主动撤回不退手续费。', 'If no one accepts within 180 minutes, you get the Pokémon and fee back. Withdrawing early costs the fee.', '180分以内に交換が成立しなければポケモンと手数料が戻ります。自分で取り下げると手数料は戻りません。') }}</li>
        <li>{{ t('新增数按路线完成后本区未登记的种数计算。家族容量可能阻止进化或让重复个体转为经验，请先核对游戏内预览。', 'Gains count missing species in this region if you complete the route. Check the in-game preview for family limits that can block evolution or turn a duplicate into XP.', '増加数は進化ルートを完了したときに、この地方で新しく登録される種類数です。系統の所持上限で進化が止まったり、重複分が経験値に変わったりするため、ゲーム内のプレビューを確認してください。') }}</li>
      </ul>
      <a :href="withBase(localePath('/reference/trade-market'))">{{ t('查看交易市场与需求', 'Check market demand', '交換市場と需要を見る') }} →</a>
    </details>
    <section v-if="picks.length" ref="comparison" tabindex="-1" class="compare" :aria-label="t('同档推荐', 'Same-tier picks', '同じレア度のおすすめ')">
      <div class="compare-head">
        <strong class="pc-section-title">{{ t('同档推荐', 'Same-tier picks', '同じレア度のおすすめ') }}</strong>
        <div class="pc-seg gain-switch" role="group" :aria-label="t('新增图鉴种数', 'New Dex entries', '図鑑に新しく登録できる種類数')">
          <button v-for="group in groups" :key="group.gain" type="button" class="pc-seg-btn"
            :class="{ active: activeGroup?.gain === group.gain }" :disabled="!group.rows.length"
            :aria-pressed="activeGroup?.gain === group.gain" @click="selectGroup(group.gain)">
            {{ t(`+${group.gain} 种`, group.gain === 1 ? '+1 entry' : `+${group.gain} entries`, '+' + group.gain + '種') }}
            <span>({{ group.rows.length }})</span>
          </button>
        </div>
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
                <small v-if="option.gain !== option.steps.length" :class="{ credited: option.added.includes(baseId(step.id)) }">{{ stepCredit(option, step) }}</small>
              </span>
            </template>
          </span>
        </button>
      </div>
      <nav v-if="pageCount > 1" class="pick-pages" :aria-label="t('同档推荐分页', 'Recommendation pages', 'おすすめのページ切り替え')">
        <button type="button" :disabled="page === 1" :aria-label="t('上一页', 'Previous page', '前へ')" @click="goToPage(page - 1)">‹</button>
        <button v-for="n in pageCount" :key="n" type="button" :aria-current="n === page ? 'page' : undefined"
          :aria-label="t(`第 ${n} 页`, `Page ${n}`, n + 'ページ目')" @click="goToPage(n)">{{ n }}</button>
        <button type="button" :disabled="page === pageCount" :aria-label="t('下一页', 'Next page', '次へ')" @click="goToPage(page + 1)">›</button>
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
.source-note { margin-top: 8px; color: var(--pc-muted); font-size: 13px; }
.source-note a { white-space: nowrap; }
.edit { color: var(--accent); margin-left: auto; font-weight: 700; min-height: 40px; }
.plan.pc-panel { margin: 12px 0 0; padding: 0; overflow: hidden; border-color: var(--keyline); }
.headline { padding: 16px 22px 0; font-size: 15px; color: var(--pc-muted); }
.headline strong { color: var(--vp-c-text-1); font-size: 22px; margin-left: 4px; font-weight: 800; }
.gain strong { color: var(--accent); font-size: 25px; }
.trade-body { display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(270px, 1fr); align-items: center; gap: 14px; padding: 0 22px; }
.headline small { display:inline-block; margin-inline-start:5px; }
.headline small, .edit-note, .checklist small, .terms { color: var(--pc-muted); font-size: 13px; }
.requirements { border-inline-start: 1px solid var(--pc-border-strong); padding-inline-start: 20px; margin-block: 14px; }
.requirements > span { display: block; }
.terms { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 8px; }
.terms b { font-size: 15px; color: var(--vp-c-text-1); white-space: nowrap; }
.trades .edit-note { margin: 8px 0; line-height: 1.5; }
.trades .trade-rules { margin: 4px 0 8px; padding: 0; color: var(--pc-muted); }
.trades .trade-rules summary { margin: 0; padding-block: 9px; color: var(--accent); cursor: pointer; font-weight: 650; }
.trade-rules ul { margin-block: 4px 8px; line-height: 1.55; }
.trades :is(button, select, input, summary, a, .plan, .compare):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.trades .checklist input:focus-visible { outline-offset: 1px; }
.route { display: flex; justify-content: center; align-items: flex-start; padding: 14px 10px 22px; }
.mon { display: grid; justify-items: center; flex: 0 1 138px; min-width: 0; overflow-wrap: anywhere; font-weight: 700; font-size: 16px; }
.mon img { image-rendering: pixelated; width: 96px; height: auto; aspect-ratio: 1; background: radial-gradient(ellipse 42% 6% at 50% 81%,var(--tint) 95%,transparent); }
.pending-trades { margin: 6px 0; overflow-wrap: anywhere; }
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
.checklist label:only-child { grid-column: 1 / -1; }
.checklist label:has(:disabled) { cursor: default; }
.checklist label:hover:has(:enabled), .checklist label:has(:checked) { background: var(--tint); }
.checklist input { width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--ink); }
.checklist img { image-rendering: pixelated; }
.compare { margin-top: 8px; }
.compare-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 8px; }
.compare-head .pc-section-title { margin: 0; color: var(--vp-c-text-1); font-size: 16px; }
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
  .trade-body { grid-template-columns: minmax(0,1fr); padding: 0 12px; gap: 0; }
  .requirements { padding: 10px 0 12px; border: 0; border-top: 1px solid var(--pc-border); margin: 0; font-size: 13px; }
  .terms { margin-top: 4px; justify-content: space-between; }
}
@container (max-width: 600px) {
  .compare-head { gap: 6px 10px; }

  .gain-switch { order: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .trades .gain-switch .pc-seg-btn { padding-inline: 2px; min-height: 36px; white-space: normal; line-height: 1.25; }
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
  .source { width: auto; }
  .region span { display: none; }
  .edit span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .edit { min-width: 40px; }
  .region .pc-select { padding-inline: 8px 26px; background-position: right 6px center; }
  .trades .pc-seg-btn { flex: 1 auto; padding-inline: 5px; }
  .headline { padding: 12px 12px 0; font-size: 13px; gap: 4px; }
  .headline strong { font-size: 18px; }
  .gain strong { font-size: 21px; }
  .progress, .editor.pc-panel { padding: 12px; font-size: 13px; }
  .progress .line { gap: 4px 8px; }
  .route { padding: 8px 0 12px; }
  .checklist label { gap: 3px; }
  .mon { font-size: 13px; flex-basis: 96px; }
  .mon img { width: 76px; max-width: 100%; }
  .via { flex-basis: 62px; margin-top: 19px; }
  .long { flex-direction: column; padding: 12px 18px; gap: 6px; }
  .long .mon { display: flex; gap: 10px; flex: auto; font-size: 15px; }
  .long img { width: 54px; }
  .long .via { display: flex; align-items: center; gap: 16px; flex: auto; margin: 0 0 0 17px; text-align: left; }
  .long .via span { width: 20px; margin: 0; order: -1; transform: rotate(90deg); flex-shrink: 0; }

  .editor .pc-input { width: 100%; }
  .checklist { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 285px) {
  .filters { column-gap: 4px; }
  .trades .source .pc-seg-btn { padding-inline: 3px; }
}
</style>
