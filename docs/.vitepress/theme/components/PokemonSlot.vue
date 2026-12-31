<script setup lang="ts">
import { computed, h, ref, watch } from 'vue';
import pokemonIndex from '../../data/pokemon-index.json';
import metaData from '../../data/meta.json';
import { getTypeTextColor } from '../utils/typeColor';
import { openQuickDex } from '../utils/quickDex';
import { isMegaPokemon, useLocale } from '../utils/i18n';
import { pokemonSpriteId, pokemonSpriteUrl, shinySpriteUrl } from '../utils/sprite';

const { isEn, isJa, pokeName, t, tf, typeName } = useLocale();

type PokeInfo = {
  id: number;
  num: number;
  nameZh: string;
  nameEn?: string;
  baseNameZh?: string;
  types: string[];
  typesZh: string[];
};

const props = withDefaults(
  defineProps<{
    id: number;
    name?: string;
    slotNo?: number;
    subText?: string;
    badgeText?: string;
    badgeTone?: 'ok' | 'warn' | 'neutral' | 'brand' | 'purple';
    variant?: 'card' | 'compact' | 'inline' | 'mini' | 'avatar';
    size?: 'sm' | 'md' | 'lg';
    highlight?: boolean;
    shiny?: boolean;
    caption?: string;
    buddyRank?: number | null;
    buddyTip?: string;
    showBuddySkip?: boolean;
    disableDexLink?: boolean;
    spriteLink?: boolean;
  }>(),
  {
    variant: 'card',
    size: 'md',
    badgeTone: 'neutral',
    highlight: false,
    shiny: false,
    buddyRank: null,
    showBuddySkip: false,
    disableDexLink: false,
    spriteLink: true
  }
);

function pixelRect(x: number, y: number, width: number, height: number) {
  return h('rect', { x, y, width, height });
}

const ShinyIcon = () => h('svg', {
  class: 'ps-shiny-icon', viewBox: '0 0 11 11', width: 13, height: 13,
  'shape-rendering': 'crispEdges', 'aria-hidden': 'true'
}, [
  h('g', { fill: '#181c24' }, [pixelRect(4, 0, 3, 11), pixelRect(0, 4, 11, 3), pixelRect(3, 3, 5, 5)]),
  h('g', { fill: '#facc15' }, [pixelRect(5, 1, 1, 9), pixelRect(1, 5, 9, 1), pixelRect(4, 4, 3, 3)]),
  h('g', { fill: '#ffffff' }, [pixelRect(5, 4, 1, 3), pixelRect(4, 5, 3, 1)])
]);

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥'];
const buddyCircled = computed(() =>
  props.buddyRank && props.buddyRank >= 1 && props.buddyRank <= 6
    ? CIRCLED_NUMS[props.buddyRank - 1]
    : props.buddyRank
      ? String(props.buddyRank)
      : ''
);

const pokedex = pokemonIndex as Record<string, PokeInfo>;
const typeMap = metaData.types as Record<string, { zh: string; en?: string; color: string }>;
const imgStage = ref(0);

watch(
  [() => props.id, () => props.shiny],
  () => {
    imgStage.value = 0;
  }
);

const info = computed(() => pokedex[String(props.id)]);
const displayName = computed(() => {
  if (isJa?.value) return pokeName(props.id);
  if (isEn.value && info.value?.nameEn && (!props.name || /[\u4e00-\u9fff]/.test(props.name))) {
    return info.value.nameEn;
  }
  if (!isEn.value && info.value?.nameZh && isMegaPokemon(props.id)) {
    return info.value.nameZh;
  }
  return props.name || info.value?.nameZh || `#${props.id}`;
});
const dexNum = computed(() => info.value?.num ?? props.id);
const mappedFormSpriteId = computed(() => pokemonSpriteId(props.id, dexNum.value));
const spriteCandidates = computed(() => {
  const urls = [pokemonSpriteUrl(mappedFormSpriteId.value)];
  if (props.shiny && (props.variant === 'card' || (props.id >= 1 && props.id <= 721) || isMegaPokemon(props.id))) {
    urls.unshift(shinySpriteUrl(props.id));
  }
  if (mappedFormSpriteId.value !== dexNum.value) urls.push(pokemonSpriteUrl(dexNum.value));
  return urls;
});
const imgFailed = computed(() => imgStage.value >= spriteCandidates.value.length);

const types = computed(() => {
  const p = info.value;
  if (!p) return [];
  return p.types.map((tp, i) => ({
    key: tp,
    label: typeName(tp, p.typesZh[i]),
    color: typeMap[tp]?.color || '#7c8696',
    textColor: getTypeTextColor(tp)
  }));
});

const primaryColor = computed(() => types.value[0]?.color || '#7c8696');
const primaryTextColor = computed(() => getTypeTextColor(types.value[0]?.key || ''));
const spriteUrl = computed(() => spriteCandidates.value[imgStage.value]);

function onImgError() {
  imgStage.value++;
}

function onDexClick() {
  openQuickDex(props.id);
}
</script>

<template>
  <!-- 完整队槽卡片（6 格主推队 / 起步队） -->
  <div
    v-if="variant === 'card'"
    class="ps-card"
    :class="{ highlight }"
    :style="{ '--ps-accent': primaryColor }"
  >
    <div v-if="badgeText || slotNo || $slots['card-badge']" class="ps-card-top">
      <span v-if="slotNo" class="ps-slot-no">{{ slotNo }}</span>
      <slot name="card-badge">
        <span v-if="badgeText" class="ps-corner-badge" :class="`tone-${badgeTone}`">
          {{ badgeText }}
        </span>
      </slot>
    </div>

    <button
      v-if="!disableDexLink && spriteLink"
      type="button"
      class="ps-avatar-box ps-dex-hit"
      :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を開く')"
      :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を見る')"
      @click.stop="onDexClick"
    >
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="76"
        height="76"
        class="ps-sprite"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
      <span class="ps-dex-dot" aria-hidden="true">↗</span>
    </button>
    <div v-else class="ps-avatar-box">
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="76"
        height="76"
        class="ps-sprite"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
    </div>

    <div class="ps-name" :title="displayName">
      <span class="ps-avatar-name-text">{{ displayName }}</span>
      <slot v-if="shiny" name="card-shiny"><ShinyIcon /></slot>
    </div>

    <div class="ps-types">
      <span
        v-for="tp in types"
        :key="tp.key"
        class="pc-type-pill"
        :data-type="tp.key"
        :style="{ backgroundColor: tp.color, color: tp.textColor }"
      >
        {{ tp.label }}
      </span>
    </div>

    <div
      v-if="buddyRank"
      class="ps-buddy-pill"
      :class="buddyRank === 1 ? 'b-first' : buddyRank <= 3 ? 'b-high' : 'b-normal'"
      :title="buddyTip || tf('第 {rank} 顺位设为伙伴', 'Buddy priority #{rank}', { rank: buddyRank }, '相棒の優先順位は{rank}番目')"
    >
      {{ t('♥ 伙伴', '♥ Buddy ','♥ 相棒') }}{{ buddyCircled }}
    </div>
    <div
      v-else-if="showBuddySkip"
      class="ps-buddy-pill b-skip"
      :title="buddyTip || t('Lv.5 挂件位无需设伙伴', 'Lv.5 filler slot — no Buddy needed','Lv.5の補助枠は相棒の設定不要')"
    >
      {{ t('免设伙伴', 'Skip Buddy','相棒設定不要') }}
    </div>

    <slot name="card-training">
      <div v-if="subText" class="ps-sub" :title="subText">{{ subText }}</div>
    </slot>
  </div>

  <!-- 无边框内联模式（用于已在卡片/行容器内的场景，避免框中套框） -->
  <div v-else-if="variant === 'inline'" class="ps-inline">
    <span v-if="slotNo" class="ps-mini-order">{{ slotNo }}</span>
    <button
      v-if="!disableDexLink && spriteLink"
      type="button"
      class="ps-sprite-link"
      :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を開く')"
      :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を見る')"
      @click.stop="onDexClick"
    >
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="40"
        height="40"
        class="ps-sprite-sm"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-sm" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
      <span class="ps-dex-dot ps-dex-dot-sm" aria-hidden="true">↗</span>
    </button>
    <template v-else>
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="40"
        height="40"
        class="ps-sprite-sm"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-sm" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
    </template>
    <div class="ps-compact-body">
      <div class="ps-compact-name">
        <span class="ps-compact-title">
          <span class="ps-avatar-name-text">{{ displayName }}</span>
          <ShinyIcon v-if="shiny" />
        </span>
        <span v-if="badgeText" class="ps-inline-badge" :class="`tone-${badgeTone}`">
          {{ badgeText }}
        </span>
      </div>
      <div v-if="subText" class="ps-compact-sub">{{ subText }}</div>
    </div>
  </div>

  <!-- 紧凑横向卡（独立展示的敌方成员等） -->
  <div
    v-else-if="variant === 'compact'"
    class="ps-compact"
    :class="{ highlight }"
    :style="{ '--ps-accent': primaryColor }"
  >
    <span v-if="slotNo" class="ps-mini-order">{{ slotNo }}</span>
    <button
      v-if="!disableDexLink && spriteLink"
      type="button"
      class="ps-sprite-link"
      :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を開く')"
      :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を見る')"
      @click.stop="onDexClick"
    >
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="40"
        height="40"
        class="ps-sprite-sm"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-sm" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
      <span class="ps-dex-dot ps-dex-dot-sm" aria-hidden="true">↗</span>
    </button>
    <template v-else>
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="40"
        height="40"
        class="ps-sprite-sm"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-sm" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
    </template>
    <div class="ps-compact-body">
      <div class="ps-compact-name">
        <span class="ps-compact-title">
          <span class="ps-avatar-name-text">{{ displayName }}</span>
          <ShinyIcon v-if="shiny" />
        </span>
        <span v-if="badgeText" class="ps-inline-badge" :class="`tone-${badgeTone}`">
          {{ badgeText }}
        </span>
      </div>
      <div v-if="subText" class="ps-compact-sub">{{ subText }}</div>
    </div>
  </div>

  <!-- 头像格（支持小/中/大三种尺寸，中/大直接显示名称） -->
  <span
    v-else-if="variant === 'avatar'"
    class="ps-avatar-chip"
    :class="[`av-${size}`, { highlight }]"
    :style="{ '--ps-accent': primaryColor }"
    :title="[displayName, caption, buddyTip, shiny && t('异色', 'Shiny','色違い')].filter(Boolean).join(' · ')"
  >
    <span v-if="slotNo" class="ps-avatar-idx">{{ slotNo }}</span>
    <span
      v-if="buddyRank"
      class="ps-avatar-buddy"
      :class="buddyRank === 1 ? 'b-first' : buddyRank <= 3 ? 'b-high' : 'b-normal'"
      :title="buddyTip || tf('第 {rank} 顺位设为伙伴', 'Buddy priority #{rank}', { rank: buddyRank }, '相棒の優先順位は{rank}番目')"
    >
      ♥{{ buddyRank }}
    </span>
    <button
      v-if="!disableDexLink && !spriteLink"
      type="button"
      class="ps-avatar-dex-btn"
      :class="{ 'below-buddy': Boolean(buddyRank) }"
      :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を開く')"
      :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を見る')"
      @click.stop="onDexClick"
    >
      ↗
    </button>
    <button
      v-if="!disableDexLink && spriteLink"
      type="button"
      class="ps-avatar-sprite-link"
      :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を開く')"
      :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を見る')"
      @click.stop="onDexClick"
    >
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        :width="size === 'lg' ? 68 : size === 'md' ? 52 : 40"
        :height="size === 'lg' ? 68 : size === 'md' ? 52 : 40"
        class="ps-sprite-av"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-av" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
      <span
        class="ps-avatar-dex-badge"
        :class="{ 'below-buddy': Boolean(buddyRank) }"
        aria-hidden="true"
      >
        ↗
      </span>
    </button>
    <template v-else>
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        :width="size === 'lg' ? 68 : size === 'md' ? 52 : 40"
        :height="size === 'lg' ? 68 : size === 'md' ? 52 : 40"
        class="ps-sprite-av"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-av" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
    </template>
    <span v-if="size === 'sm' && shiny" class="ps-small-shiny" :title="t('异色', 'Shiny','色違い')"><ShinyIcon /></span>
    <span v-if="size !== 'sm'" class="ps-avatar-name">
      <span class="ps-avatar-name-text">{{ displayName }}</span>
      <ShinyIcon v-if="shiny" />
    </span>
    <span v-if="caption" class="ps-avatar-cap">{{ caption }}</span>
  </span>

  <!-- 迷你头像标签（用于 1~3 人简短配置行） -->
  <span v-else class="ps-mini" :class="{ highlight }">
    <span v-if="slotNo" class="ps-mini-order">{{ slotNo }}</span>
    <button
      v-if="!disableDexLink && spriteLink"
      type="button"
      class="ps-mini-sprite-link"
      :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を開く')"
      :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を見る')"
      @click.stop="onDexClick"
    >
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="28"
        height="28"
        class="ps-sprite-xs"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-xs" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
    </button>
    <template v-else>
      <img
        v-if="!imgFailed"
        :src="spriteUrl"
        :alt="displayName"
        width="28"
        height="28"
        class="ps-sprite-xs"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="ps-fallback-xs" :style="{ backgroundColor: primaryColor, color: primaryTextColor }">
        {{ displayName.slice(0, 1) }}
      </span>
    </template>
    <span class="ps-mini-name">
      <span class="ps-avatar-name-text">{{ displayName }}</span>
      <ShinyIcon v-if="shiny" />
    </span>
    <button
      v-if="!disableDexLink"
      type="button"
      class="ps-mini-dex-btn"
      :title="tf('点击打开 {name} 临时图鉴', 'Open {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を開く')"
      :aria-label="tf('查看 {name} 临时图鉴', 'View {name} quick Pokédex', { name: displayName }, '{name}の簡易図鑑を見る')"
      @click.stop="onDexClick"
    >
      ↗
    </button>
  </span>
</template>

<style scoped>
.ps-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 12px 10px 10px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--pc-surface);
  box-shadow: var(--pc-shadow-xs);
  transition: border-color 0.16s var(--pc-ease), transform 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
  min-width: 0;
}

.ps-card:hover {
  border-color: color-mix(in srgb, var(--ps-accent, var(--vp-c-brand-1)) 65%, var(--pc-border));
  transform: translateY(-2px);
  box-shadow: var(--pc-shadow-sm);
}

.ps-card.highlight {
  border-color: var(--vp-c-brand-1);
  background: var(--pc-surface);
  box-shadow: 0 0 0 1px var(--vp-c-brand-soft), var(--pc-shadow-sm);
}

.ps-card-top {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  min-height: 22px;
  margin-bottom: 4px;
}

.ps-slot-no {
  width: 22px;
  height: 22px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  color: var(--pc-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ps-corner-badge {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  padding: 1px 7px;
  border-radius: var(--pc-r-pill);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
  max-width: calc(100% - 26px);
  overflow: hidden;
  text-overflow: ellipsis;
}

.tone-ok {
  color: var(--pc-ok);
  background: var(--pc-ok-bg);
}

.tone-warn {
  color: var(--pc-warn);
  background: var(--pc-warn-bg);
}

.tone-brand {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.tone-purple {
  color: var(--pc-purple);
  background: var(--pc-purple-bg);
}

.tone-neutral {
  color: var(--pc-muted);
  background: var(--vp-c-default-soft);
}

.ps-avatar-box {
  width: 78px;
  height: 78px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: radial-gradient(
    circle at 50% 56%,
    color-mix(in srgb, var(--ps-accent, #7c8696) 20%, var(--pc-surface)) 0%,
    color-mix(in srgb, var(--ps-accent, #7c8696) 6%, var(--vp-c-bg-soft)) 72%
  );
  border: 1px solid color-mix(in srgb, var(--ps-accent, #7c8696) 20%, var(--pc-border));
  margin: 2px 0 6px;
}

:global(.dark) .ps-avatar-box {
  background: radial-gradient(
    circle at 50% 54%,
    color-mix(in srgb, var(--ps-accent, #94a3b8) 28%, #283348) 0%,
    color-mix(in srgb, var(--ps-accent, #94a3b8) 8%, #161d2a) 75%
  );
  border-color: color-mix(in srgb, var(--ps-accent, #94a3b8) 32%, var(--pc-border));
}

.ps-sprite {
  width: 76px;
  height: 76px;
  object-fit: contain;
  image-rendering: pixelated;
}

.ps-fallback {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  font-size: 18px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.ps-name {
  font-size: var(--pc-fs-md);
  font-weight: 700;
  color: var(--vp-c-text-1);
  line-height: 1.35;
}

.ps-types {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
  margin-top: 6px;
}

.ps-sub {
  margin-top: 8px;
  font-size: var(--pc-fs-xs);
  line-height: 1.45;
  color: var(--pc-muted);
  padding-top: 6px;
  border-top: 1px solid var(--pc-border);
  width: 100%;
  word-break: break-word;
}

/* Inline（无框，消除多层嵌套） */
.ps-inline {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  max-width: 100%;
}

/* Compact（独立展示的小卡） */
.ps-compact {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--pc-r-md);
  border: 1px solid var(--pc-border);
  background: var(--vp-c-bg-soft);
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.ps-compact.highlight {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.ps-sprite-sm {
  width: 40px;
  height: 40px;
  object-fit: contain;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.ps-fallback-sm {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  font-size: var(--pc-fs-md);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ps-compact-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

.ps-compact-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  font-size: var(--pc-fs-md);
  font-weight: 700;
  line-height: 1.35;
  color: var(--vp-c-text-1);
  min-width: 0;
}

.ps-inline-badge {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  line-height: 1.4;
  padding: 1px 7px;
  border-radius: var(--pc-r-sm);
  white-space: nowrap;
  flex-shrink: 0;
}

.ps-compact-sub {
  font-size: var(--pc-fs-xs);
  line-height: 1.4;
  color: var(--pc-muted);
}

/* Avatar（支持小 40px / 中 52px / 大 68px 三档可配置） */
.ps-avatar-chip {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4px 6px;
  border-radius: var(--pc-r-sm);
  background: radial-gradient(
    circle at 50% 42%,
    color-mix(in srgb, var(--ps-accent, transparent) 12%, var(--pc-surface)) 0%,
    var(--pc-surface) 74%
  );
  border: 1px solid var(--pc-border);
  min-width: 50px;
  transition: border-color 0.16s var(--pc-ease), background-color 0.16s var(--pc-ease), transform 0.16s var(--pc-ease), box-shadow 0.16s var(--pc-ease);
}

:global(.dark) .ps-avatar-chip {
  background: radial-gradient(
    circle at 50% 42%,
    color-mix(in srgb, var(--ps-accent, #94a3b8) 18%, #222d40) 0%,
    var(--pc-surface) 74%
  );
}

.ps-avatar-chip.av-sm {
  padding: 2px 5px;
  min-width: 48px;
}

.ps-avatar-chip.av-md {
  padding: 5px 8px;
  min-width: 82px;
}

.ps-avatar-chip.av-lg {
  padding: 8px 10px;
  min-width: 0;
  width: 100%;
  border-radius: var(--pc-r-md);
}

.ps-avatar-chip:hover {
  border-color: color-mix(in srgb, var(--ps-accent, var(--vp-c-brand-1)) 65%, var(--pc-border));
  transform: translateY(-1px);
  box-shadow: var(--pc-shadow-xs);
}

.ps-avatar-chip.highlight {
  border-color: var(--pc-warn);
  background: var(--pc-warn-bg);
}

.ps-avatar-idx {
  position: absolute;
  top: 2px;
  left: 5px;
  font-size: var(--pc-fs-xs);
  line-height: 1.2;
  font-weight: 700;
  color: var(--pc-muted);
  opacity: 0.72;
  pointer-events: none;
}

.ps-sprite-av {
  object-fit: contain;
  image-rendering: pixelated;
}

.av-sm .ps-sprite-av {
  width: 40px;
  height: 40px;
}

.av-md .ps-sprite-av {
  width: 52px;
  height: 52px;
}

.av-lg .ps-sprite-av {
  width: 68px;
  height: 68px;
}

.ps-fallback-av {
  width: 34px;
  height: 34px;
  margin: 4px;
  border-radius: 50%;
  font-size: var(--pc-fs-sm);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.ps-name,
.ps-compact-title,
.ps-mini-name,
.ps-avatar-name {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  max-width: 100%;
  min-width: 0;
}

.ps-avatar-name {
  font-size: var(--pc-fs-xs);
  font-weight: 600;
  line-height: 1.3;
  color: var(--vp-c-text-1);
  max-width: 96px;
  width: 100%;
}

.ps-avatar-name-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.ps-shiny-icon {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  vertical-align: -1px;
  filter: drop-shadow(0 0 2px rgba(250, 204, 21, 0.45));
}

:global(.dark .ps-shiny-icon) {
  filter: drop-shadow(0 0 2px rgba(250, 204, 21, 0.7));
}

.av-lg .ps-avatar-name {
  font-size: var(--pc-fs-sm);
  max-width: 100%;
  margin-top: 2px;
}

.ps-avatar-cap {
  font-size: var(--pc-fs-xs);
  line-height: 1.25;
  color: var(--pc-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ps-avatar-chip.highlight .ps-avatar-cap {
  color: var(--pc-warn);
  font-weight: 600;
}

/* Mini（简短配置行） */
.ps-mini {
  display: inline-flex;
  max-width: 100%;
  min-width: 0;
  align-items: center;
  gap: 5px;
  padding: 2px 9px 2px 5px;
  border-radius: var(--pc-r-sm);
  background: var(--vp-c-bg-soft);
  font-size: var(--pc-fs-sm);
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.ps-mini.highlight {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.ps-mini-order {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--vp-c-default-soft);
  color: var(--pc-muted);
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ps-sprite-xs {
  width: 28px;
  height: 28px;
  object-fit: contain;
  image-rendering: pixelated;
}

.ps-fallback-xs {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  font-size: var(--pc-fs-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* 设为伙伴顺序徽标（大卡 + 头像条） */
.ps-buddy-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 2px 9px;
  border-radius: var(--pc-r-pill);
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.45;
  letter-spacing: 0.01em;
  cursor: help;
}

.ps-buddy-pill.b-first {
  background: #db2777;
  color: #ffffff;
  box-shadow: 0 0 0 2px rgba(219, 39, 119, 0.18);
}

.ps-buddy-pill.b-high {
  background: rgba(219, 39, 119, 0.12);
  color: #be185d;
}

.ps-buddy-pill.b-normal {
  background: var(--vp-c-bg-soft);
  color: var(--pc-muted);
  border: 1px solid var(--pc-border);
}

.ps-buddy-pill.b-skip {
  background: transparent;
  color: var(--pc-muted);
  font-weight: 500;
  opacity: 0.72;
}

.ps-avatar-buddy {
  position: absolute;
  top: 2px;
  right: 3px;
  padding: 0 4px;
  border-radius: var(--pc-r-pill);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.ps-avatar-buddy.b-first {
  background: #db2777;
  color: #ffffff;
}

.ps-avatar-buddy.b-high {
  background: rgba(219, 39, 119, 0.14);
  color: #be185d;
}

.ps-avatar-buddy.b-normal {
  background: var(--vp-c-bg-soft);
  color: var(--pc-muted);
}

:global(.dark) .ps-buddy-pill.b-high,
:global(.dark) .ps-avatar-buddy.b-high {
  background: rgba(244, 114, 182, 0.2);
  color: #f9a8d4;
}

/* 宝可梦图标 → 临时图鉴弹窗按钮 */
.ps-dex-hit {
  position: relative;
  border: none;
  padding: 0;
  text-decoration: none !important;
  cursor: pointer;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

.ps-dex-hit:hover {
  transform: translateY(-1px);
  box-shadow: 0 0 0 2px var(--vp-c-brand-1);
}

.ps-sprite-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: var(--pc-r-sm);
  cursor: pointer;
  text-decoration: none !important;
  flex-shrink: 0;
  transition: background-color 0.14s ease, box-shadow 0.14s ease;
}

.ps-sprite-link:hover {
  background: var(--vp-c-brand-soft);
  box-shadow: 0 0 0 1.5px var(--vp-c-brand-1);
}

.ps-dex-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--vp-c-bg);
  border: 1px solid var(--pc-border);
  color: var(--pc-muted);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.ps-dex-dot-sm {
  width: 15px;
  height: 15px;
  font-size: 9.5px;
  right: -3px;
  bottom: -2px;
}

.ps-dex-hit:hover .ps-dex-dot,
.ps-sprite-link:hover .ps-dex-dot {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #ffffff;
}

.ps-avatar-sprite-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  text-decoration: none !important;
  cursor: pointer;
}

.ps-avatar-dex-btn,
.ps-avatar-dex-badge {
  position: absolute;
  top: 2px;
  right: 3px;
  width: 16px;
  height: 16px;
  padding: 0;
  border-radius: 4px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--pc-border);
  color: var(--pc-muted);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  text-decoration: none !important;
  z-index: 2;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.ps-avatar-dex-btn.below-buddy,
.ps-avatar-dex-badge.below-buddy {
  top: 19px;
}

.ps-avatar-dex-btn:hover,
.ps-avatar-sprite-link:hover .ps-avatar-dex-badge {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #ffffff;
}

.ps-mini-sprite-link {
  display: inline-flex;
  align-items: center;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  text-decoration: none !important;
}

.ps-mini-dex-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  color: var(--pc-muted);
  cursor: pointer;
  text-decoration: none !important;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.ps-mini-dex-btn:hover {
  background: var(--vp-c-brand-1);
  color: #ffffff;
}
.ps-small-shiny { position: absolute; left: 3px; bottom: 2px; pointer-events: none; }
.ps-card .ps-name, .ps-avatar-chip .ps-avatar-name, .ps-avatar-chip .ps-avatar-cap {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
  text-align: center;
}
.ps-card .ps-avatar-name-text, .ps-avatar-chip .ps-avatar-name-text,
.ps-card .ps-corner-badge { white-space: normal; overflow-wrap: anywhere; }
.ps-card .ps-slot-no {
  color: white;
  background: var(--ink, #424b62);
  border: 0;
  border-radius: 3px;
  font-weight: 800;
}
.ps-card .ps-avatar-box {
  border: none;
  border-radius: 4px;
  background: color-mix(in srgb, var(--ps-accent) 12%, var(--pc-surface));
  box-shadow: inset 0 -4px color-mix(in srgb, var(--ps-accent) 52%, var(--pc-border));
  width: 100%;
  max-width: 130px;
}
.ps-card .ps-avatar-box .ps-sprite { max-width: 100%; }
.ps-card .ps-buddy-pill { font-size: 13px; }
@media (prefers-reduced-motion: reduce) {
  .ps-card:hover, .ps-avatar-chip:hover, .ps-dex-hit:hover { transform: none; }
}
</style>
