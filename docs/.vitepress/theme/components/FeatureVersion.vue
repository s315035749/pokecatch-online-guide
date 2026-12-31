<script setup>
import {computed, nextTick, ref} from 'vue';
import {useData} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {releases} from '../../../../shared/feature-releases.mjs';

const props=defineProps({feature:String,label:String});
const {page}=useData();
const {t,isJa}=useLocale();
const historyJa=ref(null);
const failed=ref(false);
const id=computed(()=>props.feature || page.value.relativePath.replace(/^(?:en|ja)\//,'').replace(/\.md$/,''));
const name=computed(()=>props.label || page.value.title);
const entries=computed(()=>releases[id.value]);
const dialog=ref(null);
const open=ref(false);
async function show(){
  open.value=true;
  await nextTick();
  dialog.value.showModal();
  if (isJa.value) {
    failed.value=false;
    try {
      const {releasesJa}=await import('../../../../shared/feature-releases-ja.mjs');
      historyJa.value=releasesJa[id.value] ?? {};
    } catch (error) {
      failed.value=true;
      console.error(error);
    }
  }
}
</script>

<template>
  <button v-if="entries" type="button" class="feature-version" :data-feature="id"
    :class="{'version-home':id.startsWith('home/')}" aria-haspopup="dialog"
    :title="t('查看更新记录','View release history', '更新履歴を見る')"
    :aria-label="name+' v'+entries[0].version+' · '+t('查看更新记录','View release history', '更新履歴を見る')" @click="show">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v5l3 2"/>
    </svg>v{{ entries[0].version }}
  </button>
  <Teleport v-if="open" to="body">
    <dialog class="pc-feature-dialog" ref="dialog" :aria-label="name+' · '+t('更新记录','Release history', '更新履歴')"
      @close="open=false" @click.self="dialog.close()">
      <div>
        <header>
          <div><small>{{ t('功能更新记录','Feature history', '機能の更新履歴') }}</small><h2>{{ name }}</h2></div>
          <button type="button" :aria-label="t('关闭','Close', '閉じる')" autofocus @click="dialog.close()">
            <svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m4 4 12 12M4 16 16 4"/></svg>
          </button>
        </header>
        <p v-if="failed" role="alert">更新履歴を読み込めませんでした。閉じてもう一度お試しください。</p>
        <p v-else-if="isJa && !historyJa" role="status">読み込み中…</p>
        <ol v-else>
          <li v-for="(r,i) in entries" :key="r.version">
            <div class="release-line">
              <b>v{{ r.version }}</b>
              <span v-if="!i">{{ t('当前','Current', '最新版') }}</span>
              <time :datetime="r.date">{{ r.baseline?t('开始记录 · ','Tracked since ', '記録開始日 '):'' }}{{ r.date }}</time>
            </div>
            <p>{{ t(r.zh,r.en,historyJa?.[r.version]) }}</p>
          </li>
        </ol>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
button.feature-version {
  display:inline-flex; align-items:center; gap:5px; flex:none; white-space:nowrap;
  vertical-align:middle; min-height:26px; padding:2px 9px; border:1px solid #91dcff9c;
  border-radius:7px; color:#d3f3ff; background:#11436f; cursor:pointer;
  font:700 13px/1.4 var(--vp-font-family-base); font-variant-numeric:tabular-nums; letter-spacing:.01em;
  text-shadow:none; box-shadow:none; transition:background-color .15s;
}
button.feature-version:hover { background:#185780;color:white }
button.feature-version.version-home {margin-inline-start:9px;color:var(--vp-c-brand-1);border-color:var(--vp-c-divider);background:var(--vp-c-bg-soft)}
button.feature-version.version-home:hover {border-color:currentColor}
button.feature-version:focus-visible,.pc-feature-dialog button:focus-visible {outline:2px solid currentColor;outline-offset:3px}
.pc-feature-dialog {margin:auto;width:min(428px,calc(100vw - 32px));max-height:85dvh;overflow:auto;padding:0;
  border:1px solid var(--vp-c-divider);border-radius:14px;background:var(--vp-c-bg);color:var(--vp-c-text-1);box-shadow:0 20px 65px #07182750}
.pc-feature-dialog::backdrop {background:rgba(8,21,39,.55)}
.pc-feature-dialog>div {padding:21px 23px 23px}
.pc-feature-dialog header,.release-line {display:flex;align-items:center;gap:9px}
.pc-feature-dialog header {justify-content:space-between;align-items:flex-start}
.pc-feature-dialog small {font-size:13px;color:var(--vp-c-text-2)}
.pc-feature-dialog h2 {font-size:21px;font-weight:750;line-height:1.4;margin:3px 0 0}
.pc-feature-dialog button {display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:8px;background:var(--vp-c-bg-soft);cursor:pointer}
.pc-feature-dialog ol {padding:0;margin:0;list-style:none}
.pc-feature-dialog li {margin-top:17px;padding-top:16px;border-top:1px solid var(--vp-c-divider)}
.release-line {flex-wrap:wrap;font-size:14px;line-height:1.5}
.release-line b {font-weight:750}
.release-line span {border-radius:5px;padding:1px 6px;font-size:12px;color:var(--vp-c-brand-1);background:var(--vp-c-brand-soft);font-weight:600}
.release-line time {margin-left:auto;color:var(--vp-c-text-2);font-size:13px}
.pc-feature-dialog p {font-size:14px;line-height:1.75;margin:7px 0 0}
</style>
