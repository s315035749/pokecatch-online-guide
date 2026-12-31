<script>
export const choices=[
  ['elite','精英挑战','Elite Challenge','M3 6l5 4 4-7 4 7 5-4-2 11H5z M6 21h12','エリートチャレンジ'],
  ['mega','超级团体战捕捉','Mega capture','M3 12h6a3 3 0 0 0 6 0h6A9 9 0 1 1 3 12a9 9 0 0 1 18 0 M9 12a3 3 0 1 1 6 0','メガレイド捕獲'],
  ['chapterRaid','章节超级团体战','Chapter Mega','M3 3h6l3 2 3-2h6v16h-6l-3 2-3-2H3z M12 5v16 M6 8h3 M15 8h3 M6 12h3 M15 12h3','章別メガレイド'],
  ['bloc','宝可方块首领','Pokéblock boss','M12 2l10 5v10l-10 5-10-5V7z M2 7l10 5 10-5 M12 12v10 M7 5l10 5','ポロックボス'],
  ['worldboss','世界首领护盾','World shield','M12 2L3 6v5q0 7 9 11 9-4 9-11V6z M12 6v11 M7 10h10','ワールドボスのシールド'],
  ['worldCatch','世界首领捕捉','World capture','M12 3a9 9 0 1 0 .1 0 M12 1v5m0 12v5M1 12h5m12 0h5 M12 9l3 3-3 3-3-3z','ワールドボス捕獲'],
  ['chapter','地区开荒','Region exploration','M3 21V4l6-2 6 3 6-2v17l-6 2-6-3z M9 2v17 M15 5v17','地方攻略'],
  ['league','精英联盟','Elite League','M6 3h12v5q0 7-6 7T6 8z M6 5H2v2q0 5 5 5 M18 5h4v2q0 5-5 5 M12 15v5 M7 21h10','エリートリーグ'],
  ['tower','对战塔','Battle Tower','M5 21l2-10-3-4V2h4v3h3V2h2v3h3V2h4v5l-3 4 2 10z M7 11h10 M12 17v4','バトルタワー'],
  ['candy','糖果工厂','Candy Factory','M6 10l4-4 8 8-4 4z M7 9H2l2-7 6 4 M16 16l5-1-1 7-6-4 M10 14l4-4','アメ工場'],
  ['underground','地下通道','Underground','M2 20l3-12 7-6 7 6 3 12z M8 20l1-8 3-3 3 3 1 8','地下通路'],
  ['duel','自定义对战','Custom battle','M3 3h4l13 14-3 3L3 7z M16 20l5-5 M14 7l3-4h4v4l-4 4 M9 15l-5 5 M3 15l6 6','カスタム対戦']
];
</script>

<script setup>
import {ref} from 'vue';
import {useLocale} from '../utils/i18n';

defineProps({mode:String});
const emit=defineEmits(['choose']);
const {t}=useLocale();
const open=ref(false);
</script>

<template>
  <div class="modes" :class="{open}">
    <button v-for="[key,zh,en,path,ja] in choices" :key="key" type="button" :data-mode="key"
      :aria-pressed="mode===key" @click="emit('choose',key);open=false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="path"/></svg>{{ t(zh,en,ja) }}
    </button>
    <button type="button" class="toggle" :aria-expanded="open" @click="open=!open">{{ open?t('收起','Close','閉じる'):t('切换玩法','Switch mode','モード変更') }} {{ open?'▴':'▾' }}</button>
  </div>
</template>

<style scoped>
.modes {display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin:14px 0}
.modes button {display:flex;align-items:center;justify-content:center;gap:7px;padding:7px 4px;font:inherit;font-weight:650;line-height:1.25;border:1px solid var(--pc-border);border-radius:9px;background:var(--pc-surface);color:inherit;min-height:43px;cursor:pointer}
.modes button:lang(ja) {text-wrap:balance}
.modes button:hover {border-color:var(--accent);background:var(--tint)}
.modes svg {width:21px;height:21px;flex:none;fill:none;stroke:var(--accent);stroke-width:1.9;stroke-linejoin:round;stroke-linecap:round}
.modes [aria-pressed=true] {background:#125883;color:#fff;border-color:#125883;box-shadow:inset 0 -3px #0a3f66}
.modes [aria-pressed=true] svg {stroke:#ffda79}
.modes .toggle {display:none}
@container(max-width:890px){.modes {grid-template-columns:repeat(4,1fr)}}
@container(max-width:650px){
  .modes {grid-template-columns:1.35fr 1fr;margin:10px 0}
  .modes:not(.open) button[aria-pressed=false] {display:none}
  .modes .toggle {display:flex}
  .modes.open {grid-template-columns:repeat(3,minmax(0,1fr))}
  .modes.open button {flex-direction:column;gap:4px;font-size:13px}
  .modes.open .toggle {grid-column:1/-1;flex-direction:row}
}
</style>
