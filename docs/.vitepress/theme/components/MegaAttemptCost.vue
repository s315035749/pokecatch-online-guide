<script setup lang="ts">
import { computed, ref } from 'vue';
import { megaPityCost, megaTargetCost } from '../../../../scripts/mega-pity.mjs';
import guide from '../../data/mega-guide.json';
import { guideJa } from '../utils/ja-guide.locale.mjs';
import { useLocale } from '../utils/i18n';

const { t, tf } = useLocale();
type Ownership = 'none' | 'normal' | 'shiny' | 'both';
const props = defineProps<{
  option: { key: string; label: string; curve: { base: number; after: number; step: number; guarantee: number; gap?: number } };
  stone?: typeof guide.stones[number];
  shiny?: boolean;
}>();
const stone = props.stone;
const shared = stone?.dualRule === 'split_90_10';
const pool = stone?.sources.find(s => s.channel === 'wild' || s.channel === 'geode')?.candidates ?? [];
const others = guide.stones.filter(s => s.key !== stone?.key && pool.includes(s.key));
const owned = ref<Ownership>('none');
const otherSlots = ref(others.map(() => 2));
const alreadyOwned = computed(() => owned.value === 'both' || owned.value === (props.shiny ? 'shiny' : 'normal'));
const goal = computed(() => props.shiny ? t('异色石', 'shiny stone', '色違い用の石') : t('普通石', 'normal stone', '通常色用の石'));
const misses = ref<Record<string, number | ''>>({});
const failures = computed({
  get: () => misses.value[props.option.key] ?? 0,
  set: (n: number | '') => { misses.value[props.option.key] = n; }
});
const attempts = ref<number | ''>(10);
const isSpot = computed(() => props.option.key === 'spot');
const isChapter = computed(() => props.option.key.startsWith('chapter_raid'));
const unit = computed(() => isSpot.value ? t('有效判定', 'eligible checks', '有効判定')
  : isChapter.value ? t('同色胜场', 'matching wins', '同じ色のボスへの勝利')
  : props.option.key === 'geode' ? t('开启晶洞', 'geodes opened', 'ジオード開封') : t('有效掉落判定', 'eligible drop rolls', '有効なドロップ判定'));

function pct(n: number) {
  return Number((n * 100).toFixed(2)) + '%';
}

const result = computed(() => {
  const { curve } = props.option;
  const dry = failures.value, count = attempts.value;
  if (dry === '' || count === '' || !Number.isSafeInteger(dry) || dry < 0 || dry >= curve.guarantee ||
      !Number.isSafeInteger(count) || count < 1) return null;
  const next = megaPityCost(curve, dry, count);
  const target = shared ? megaTargetCost(curve, dry, count, props.shiny, owned.value === 'none', otherSlots.value) : next;
  const chance = count < target.guarantee && target.cumulative > 0.9999 ? '>99.99%' : pct(target.cumulative);
  return { ...target, chance, next };
});
</script>

<template>
  <section class="attempts">
    <div v-if="stone && !alreadyOwned" class="baseline">
      <span>{{ unit }}</span>
      <span>{{ tf('{event}基础概率 {rate} · 最迟第 {n} 次', 'Base {event} chance {rate} · by attempt {n}', {
        rate: pct(option.curve.base), n: option.curve.guarantee, event: isSpot ? t('拾取点', 'pickup', '拾える場所') : shared ? t('任意出石', 'any-drop', 'いずれかの石の出現') : t('出石', 'drop', '石の出現')
      }, '{event}の基本確率は{rate}、遅くとも{n}回目') }}</span>
    </div>
    <div v-if="stone" class="inventory" :class="{ single: !others.length || alreadyOwned }">
      <label>{{ others.length
        ? tf('{stone}（含使用中）', '{stone} (including in use)', { stone: t(stone.stoneZh, stone.stoneEn, guideJa(stone.stoneZh)) }, '{stone}（使用中を含む）')
        : t('已持有的石头（含使用中）', 'Owned stones, including in use', '所持している石（使用中を含む）') }}
        <select v-model="owned" class="pc-input">
          <option value="none">{{ t('两色都缺', 'Neither color', '両方未所持') }}</option>
          <option value="normal">{{ t('只有普通石', 'Normal only', '通常色用のみ') }}</option>
          <option value="shiny">{{ t('只有异色石', 'Shiny only', '色違い用のみ') }}</option>
          <option value="both">{{ t('两色都有', 'Both colors', '両方所持') }}</option>
        </select>
      </label>
      <template v-if="!alreadyOwned">
        <label v-for="(s, i) in others" :key="s.key">{{ t(s.stoneZh, s.stoneEn, guideJa(s.stoneZh)) }}
          <select v-model="otherSlots[i]" class="pc-input">
            <option :value="2">{{ t('两色都缺', 'Missing both', '両方未所持') }}</option>
            <option :value="1">{{ t('还缺一色', 'Missing one', 'あと1色') }}</option>
            <option :value="0">{{ t('已集齐', 'Complete', '両色入手済み') }}</option>
          </select>
        </label>
      </template>
    </div>
    <p v-if="stone && alreadyOwned" class="held">{{ tf('已持有目标{goal}，无需继续刷取。使用中的石头要先确认能否返还。', 'You already own the {goal}. If it is in use, check the return rules first.', { goal }, '目標の{goal}は入手済みです。使用中の場合は返却できるか確認しましょう。') }}</p>
    <template v-else>
      <div v-if="stone && result" class="preview">
        <span>{{ tf('下次获得{goal}', 'Next roll · {goal}', { goal }, '次に{goal}を入手するまで') }} <b>{{ pct(result.rate) }}</b></span>
        <span>{{ tf('平均还需 {mean} 次，最多 {max} 次', '{mean} more on average, at most {max}', { mean: result.expected.toFixed(2), max: result.guarantee }, '平均あと{mean}回、最大{max}回') }}</span>
      </div>
      <p v-if="stone && shared" class="note">
        <template v-if="others.length">{{ t('每次出石先在未集齐的石种中均分。', 'Each drop picks equally among incomplete stones. ', '石の種類は、両色がそろっていない種類から等確率で選ばれます。') }}</template>
        {{ owned === 'none'
          ? t('抽到该石后，普通占 90%，异色占 10%。先出另一色，下次抽到该石必补缺色。', 'For this stone, the first drop is 90% normal and 10% shiny. The second fills the missing color.', 'この石が選ばれたら通常色用90%、色違い用10%。別の色が先に出た場合、次は不足している色が必ず出ます。')
          : t('再抽到该石必出缺少的颜色。', 'The next drop of this stone fills the missing color.', '次にこの石が出るときは不足している色で確定です。') }}
      </p>
      <p v-if="stone && isChapter" class="note">
        {{ shiny ? (owned === 'normal' ? t('已有普通石，首领必为异色。', 'With the normal stone, every boss is shiny.', '通常色用を持っているため、ボスは必ず色違いです。') : t('普通石还没拿到，首领有 10% 概率为异色。', 'Before the normal stone, 10% of bosses are shiny.', '通常色用が未入手のため、ボスは10%で色違いになります。')) : t('只计算普通首领的胜场。', 'Only normal boss wins count.', '通常色のボスに勝った回数だけを数えます。') }}
        {{ t('普通、异色分别保底，战败不计。', 'Each color has its own counter. Losses do not count.', '通常色と色違いの天井は別です。負けた回数は含みません。') }}
      </p>
      <details :open="!stone" class="calc">
        <summary v-if="stone">{{ t('按已失败次数计算保底', 'Calculate from past misses', '失敗回数から天井を計算') }}</summary>
        <summary v-else>{{ t('计算下一次出石或出现拾取点', 'Next drop or pickup', '次の石や拾える場所が出るまでを計算') }}</summary>
        <p v-if="stone" class="note">{{ isChapter ? t('填写连续未掉石的同色胜场。', 'Enter matching wins without a drop.', '同じ色のボスに勝って石が出なかった連続回数を入力します。')
          : isSpot ? t('只计未出现拾取点的有效判定。出现后清零，请及时拾取。', 'Count eligible checks without a pickup. A spawn resets the counter. Collect it to resume.', '拾える場所が出なかった有効判定のみ数えます。出現時にリセットされるので、すぐに拾いましょう。')
          : t('从上次出石后开始计数。共享计数时，掉落任一候选石都会清零。', 'Count from the last drop. Any drop in the shared pool resets the counter.', '前回石が出た直後から数えます。共有カウントでは候補のどれかが出ると0に戻ります。') }}</p>
        <p v-if="option.key.startsWith('wild:')" class="note">{{ t('按判定次数填写。群战胜利后每个敌人判一次，出石即停。五只全未出石算五次失败。', 'Enter rolls. Hordes roll once per foe after victory until a stone drops. Five foes with no drop count as five misses.', '判定回数を入力します。群れバトル勝利時は敵ごとに判定し、石が出たら終了。5匹とも出なければ失敗5回です。') }}</p>
        <div class="fields">
          <label>{{ t('已连续失败', 'Past misses', '連続失敗回数') }}<input v-model.number="failures" type="number" class="pc-input" min="0" :max="option.curve.guarantee - 1" step="1" /></label>
          <label>{{ t('计划再试', 'Planned attempts', '追加で試す回数') }}<input v-model.number="attempts" class="pc-input" type="number" min="1" step="1" /></label>
        </div>
        <div aria-live="polite">
          <template v-if="result">
            <div class="caption">{{ stone ? tf('目标 · {goal}', 'Target · {goal}', { goal }, '目標・{goal}') : t('任意出石或拾取点', 'Any drop or pickup', 'いずれかの石または拾える場所') }} · {{ unit }}</div>
            <dl class="results">
              <div><dt>{{ t('下次概率', 'Next attempt', '次の確率') }}</dt><dd>{{ pct(result.rate) }}</dd></div>
              <div><dt>{{ tf('再试 {n} 次内命中', 'Within {n} attempts', { n: attempts }, 'あと{n}回以内の成功率') }}</dt><dd>{{ result.chance }}</dd></div>
              <div><dt>{{ t('平均还需', 'Mean remaining', '平均残り') }}</dt><dd>{{ result.expected.toFixed(2) }}</dd></div>
              <div><dt>{{ t('最多还需', 'Maximum remaining', '最大残り') }}</dt><dd>{{ result.guarantee }}</dd></div>
            </dl>
            <p v-if="shared" class="note">{{ tf('不限定石种和颜色时，下次概率 {rate}，平均还需 {avg} 次，最多 {cap} 次。', 'Any drop or pickup · next chance {rate}, {avg} more on average, at most {cap}.', { rate: pct(result.next.rate), avg: result.next.expected.toFixed(2), cap: result.next.guarantee }, '石の種類や色を問わない場合、次回は{rate}、平均あと{avg}回、最大{cap}回です。') }}</p>
            <p v-if="result.expectedAdditionalBattles != null" class="note">{{ tf('从下次有效判定算起，每隔 {gap} 场判定并立即拾取，平均还要打 {avg} 场，最多 {max} 场。不含等到下次判定的战斗。', 'After the next eligible check, checking every {gap} battles and collecting immediately takes another {avg} battles on average, at most {max}. This excludes the wait for the first check.', { gap: option.curve.gap, avg: result.expectedAdditionalBattles.toFixed(2), max: result.guaranteedAdditionalBattles }, '次の有効判定から{gap}戦ごとに判定し、すぐに拾う場合は平均あと{avg}戦、最大{max}戦。次の判定までの戦闘は含みません。') }}</p>
          </template>
          <p v-else>{{ tf('连续失败须为 0 到 {max} 之间的整数，计划再试须为正整数。', 'Enter 0–{max} whole misses and a positive whole number of planned attempts.', { max: option.curve.guarantee - 1 }, '連続失敗は0～{max}の整数、追加回数は1以上の整数を入力してください。') }}</p>
        </div>
      </details>
    </template>
  </section>
</template>

<style scoped>
.attempts { margin-block: 12px; font-size: var(--pc-fs-md); line-height: 1.55; }
.baseline { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 10px 0; font-size: var(--pc-fs-sm); }
.baseline span:first-child { font-weight: 650; color: var(--accent); }
.attempts:has(.calc[open]) .preview { display: none; }
.inventory, .fields, .results { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit,minmax(min(100%, 11rem),1fr)); }
.inventory.single label { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; }
.attempts .inventory.single select.pc-input { flex: 1 1 10rem; max-width: 15rem; }
.attempts label { display: grid; gap: 4px; min-width: 0; font-size: var(--pc-fs-sm); }
.attempts .pc-input { width: 100%; max-width: none; min-width: 0; min-height: 40px; font-size: 16px; }
.fields { grid-template-columns: repeat(2,minmax(0,1fr)); margin-block: 10px; }
.results { margin: 8px 0; grid-template-columns: repeat(4,minmax(0,1fr)); }
.results dd, .preview b { color: var(--accent); font-size: 1.18rem; font-weight: 700; font-variant-numeric: tabular-nums; margin: 0; }
.preview { display: flex; gap: 2px 22px; align-items: baseline; flex-wrap: wrap; margin: 10px 0 6px; padding: 10px 12px; background: var(--tint); border-radius: 8px; }
.caption, .held { font-weight: 650; color: var(--accent); }
.attempts .note { margin: 6px 0; line-height: 1.55; font-size: var(--pc-fs-sm); color: var(--pc-muted); }
.calc summary { cursor: pointer; font-weight: 650; color: var(--accent); padding: 10px 0; margin: 0; }
@media (max-width: 680px) {
  .results { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .attempts .inventory.single select.pc-input { max-width: none; }
}
</style>
