<script setup>
import {computed,ref} from 'vue';
import {useLocale} from '../utils/i18n';
import {dexRows,dexTeam,dexThreshold,guestSteps,syncLine} from '../utils/eliteDex.mjs';
import {isCapture} from '../utils/eliteCore.mjs';
import EliteLineup from './EliteLineup.vue';
import {fullTraining} from '../utils/eliteTraining.mjs';

const props=defineProps({lines:Array,anchor:Object,target:Object,regions:Object});
const {t,tf,regionName,pokeName}=useLocale();
const original=props.anchor.request.team;
const guest=original.find(m=>m.eliteGuest);
const hasOwned=props.lines.some(l=>l.guestBonus===null);
const dex=ref(6),loan=ref(guest?8:null);
const line=computed(()=>syncLine(props.lines,loan.value));
const team=computed(()=>dexTeam(original,props.regions,line.value,dex.value));
const areas=computed(()=>[...new Set(team.value.filter(m=>m.shiny&&!m.eliteGuest).map(m=>props.regions[m.id]))].map(regionName).join(t('、',', ', '、')));
const rows=computed(()=>dexRows(line.value,props.target));
const selected=computed(()=>rows.value.find(r=>r.dex===dex.value));
const first=computed(()=>rows.value.find(r=>r.passes));
const low=computed(()=>dexRows(line.value,props.target,true).filter(r=>r.n));
const single=computed(()=>props.lines.filter(l=>l.axis!=='all'&&l.guestBonus===loan.value)
  .map(l=>({...l,rows:dexRows(l,props.target).filter(r=>r.n)})));
const rates=computed(()=>guestSteps.map(sb=>dexRows(syncLine(props.lines,sb),props.target).find(r=>r.dex===dex.value)));
const previousLoan=computed(()=>rates.value[guestSteps.indexOf(loan.value)-1]);
const pct=n=>'+'+n+'%';
const rate=r=>r.n?Number(r.rate.toFixed(2))+'%':t('缺测','No data', '未測定');
const change=r=>r.delta==null?'—':(r.delta>0?'+':'')+Number(r.delta.toFixed(2));
const status=r=>!r.n?t('缺测','No data', '未測定'):r.passes?t('达标','Met', '達成'):t('未达标','Below', '未達成');
</script>

<template>
  <div class="ed">
    <div class="ed-meta">
      <strong>{{ t('固定练度 · 异色图鉴','Fixed training · Shiny Dex', '育成固定・色違い図鑑') }}</strong>
      <span v-if="fullTraining(anchor)">{{ t('全队 Lv.100 R5 · 口味满喂','All Lv.100 R5 · Max taste', '全員 Lv.100 R5・味の好み最大') }}</span>
      <span>{{ tf('击败率 ≥ {n}% 达标','Target ≥ {n}% wins',{n:dexThreshold(target)}, '撃破率 {n}% 以上で達成') }}</span>
      <span>{{ anchor.measured }} · {{ t('暂不可模拟','Replay unavailable', '現在シミュレーション不可') }}</span>
    </div>
    <div class="ed-body">
      <div class="ed-controls">
        <div v-if="guest&&hasOwned" class="ed-role">
          <button type="button" :aria-pressed="loan!==null" @click="loan??=8">{{ t('借一只','One loan', '1匹借りる') }}</button>
          <button type="button" :aria-pressed="loan===null" @click="loan=null">{{ t('全自有对照','All-owned control', '全員自前の場合') }}</button>
        </div>
        <template v-if="loan!==null">
          <div class="ed-caption">{{ t('好友卡图鉴（非亲密度）','Loan card Dex (not friendship)', 'フレンドの図鑑ボーナス（親密度とは別）') }} · {{ pokeName(guest.id) }}</div>
          <div class="ed-guests" :aria-label="t('固定好友卡图鉴','Fix loan card Dex', 'フレンドの図鑑を固定')" role="group">
            <button v-for="(sb,i) of guestSteps" :key="sb" type="button" :aria-pressed="sb===loan" @click="loan=sb">
              <b>{{ pct(sb) }}</b><span>{{ rate(rates[i]) }}</span>
            </button>
          </div>
          <div>{{ tf('自有 {d} 时各好友档的击败率','Win rates at {d} owned Dex',{d:pct(dex)}, '自前 {d} でのフレンドの図鑑別撃破率') }}<template v-if="selected.n&&previousLoan?.n"> · {{ tf('较好友 {d} 变化 {v} 点','{v} pp vs. {d} loan',{d:pct(loan-2),v:change({delta:selected.rate-previousLoan.rate})}, 'フレンド {d} との差 {v} ポイント') }}</template></div>
        </template>
        <strong class="ed-areas">{{ t('自有同步','Owned together', '自前は全地域共通') }} · {{ areas }}</strong>
        <div class="ed-readout" aria-live="polite">
          <div class="ed-caption">{{ t('自有图鉴','Your Dex', '自前の図鑑') }} {{ pct(dex) }}<template v-if="loan!==null"> · {{ t('好友','Loan', 'フレンド') }} {{ pct(loan) }}</template></div>
          <div class="ed-score"><b>{{ rate(selected) }}</b><span v-if="selected.n">{{ selected.wins }}/{{ selected.n }} · {{ status(selected) }}</span></div>
          <template v-if="selected.n">
            <span v-if="selected.wins">{{ tf('胜均 {n} 回合','{n} turns per win',{n:Number((selected.turns/selected.wins).toFixed(2))}, '勝利時平均 {n} ターン') }} · </span>
            {{ tf('战败 {n}','{n} losses',{n:selected.n-selected.wins}, '敗北 {n}') }}
            <div v-if="isCapture(target)">{{ tf('投球 {b} · 实捕 {s}','{b} throws · {s} caught',{b:selected.balls,s:selected.stored}, '投球 {b}・捕獲成功 {s}') }}</div>
          </template>
        </div>
        <button v-if="first" type="button" class="ed-first" @click="dex=first.dex">
          {{ t('已测档中首个达标','First tested pass', '実測で初めて達成した段階') }} · {{ t('自有','Yours', '自前') }} {{ pct(first.dex) }} → {{ rate(first) }}
        </button>
        <span v-else>{{ rows.some(r=>r.n)?t('已测档均未达标','No tested level meets the target', '実測した全段階で未達成'):t('这档好友图鉴暂无数据','No trials for this loan bonus', 'このフレンドの図鑑段階は未測定') }}</span>
      </div>
      <div class="ed-chart" role="group" :aria-label="t('切换自有图鉴','Change your Dex', '自前の図鑑を切り替え')">
        <div class="ed-grid ed-column"><span>{{ t('自有','Yours', '自前') }}</span><span>{{ t('击败率','Win rate', '撃破率') }}</span><span>{{ t('较上档','Δ pp', '前段階比') }}</span><span>{{ t('结果','Result', '結果') }}</span></div>
        <button v-for="r in rows" :key="r.dex" class="ed-grid ed-row" type="button" :aria-pressed="dex===r.dex" @click="dex=r.dex">
          <b>{{ pct(r.dex) }}</b>
          <strong><i v-if="r.n" :style="{width:r.rate+'%'}"></i>{{ r.n?rate(r):'—' }}</strong>
          <span>{{ change(r) }}</span><span>{{ status(r) }}</span>
        </button>
        <div class="ed-note">{{ t('初始参考为自有 +6%','Start at +6% owned', '初期値の目安は自前 +6%') }}{{ loan===null?'':t('、好友 +8%',' and +8% loan', '、フレンド +8%') }}{{ t('。相邻变化按百分点计。','. Changes in percentage points.', '。前段階との差はパーセントポイントで表示します。') }}</div>
      </div>
    </div>
    <EliteLineup compact :team="team" />
    <details v-if="single.length" :key="loan" class="ed-extra">
      <summary>{{ t('只提高一个地区','Raise one region only', '1地域だけ上げる') }}</summary>
      <div v-for="s in single" :key="s.axis" class="ed-regional">
        <strong>{{ regionName(s.axis) }}</strong>
        <span>{{ Object.entries(s.fixed).map(([k,v])=>regionName(k)+' '+pct(v)).join(t('、',', ', '、')) }} {{ t('固定','fixed', '固定') }}</span>
        <div v-for="r in s.rows" :key="r.dex">{{ pct(r.dex) }} → {{ rate(r) }} ({{ r.wins }}/{{ r.n }}) · {{ status(r) }}<template v-if="r.delta!=null"> · {{ change(r) }} {{ t('个百分点','pp', 'ポイント') }}</template></div>
      </div>
    </details>
    <details v-if="low.length" class="ed-extra">
      <summary>{{ t('自有低于 +6% · 仅供研究','Below +6% owned · Research only', '自前 +6% 未満・研究用') }}</summary>
      <div v-for="r in low" :key="r.dex">{{ pct(r.dex) }} → {{ rate(r) }} ({{ r.wins }}/{{ r.n }})</div>
    </details>
  </div>
</template>

<style scoped>
.ed {margin-top:10px;font-size:12px;color:var(--muted);overflow-wrap:anywhere;--wash:color-mix(in srgb,var(--blue) 9%,var(--vp-c-bg))}
.ed-meta,.ed-score,.ed-role {display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px}
.ed-meta strong {color:var(--ink);font-size:14px}
.ed-meta span:last-child {margin-left:auto}
.ed-body {display:grid;grid-template-columns:1fr 1.15fr;gap:16px;margin:10px 0 12px}
.ed-controls {display:flex;flex-direction:column;gap:7px;min-width:0}
.ed button {cursor:pointer;font:inherit;border:1px solid var(--line);border-radius:7px;min-height:32px}
.ed button:hover,.ed button:focus-visible {border-color:var(--blue)}
.ed button[aria-pressed=true] {border-color:var(--blue);color:var(--blue);background:var(--wash);font-weight:650}
.ed button[aria-pressed=true] b::before,.ed-role [aria-pressed=true]::before {content:'✓';margin-right:2px}
.ed-role button {padding:4px 10px}
.ed-caption,.ed-areas {color:var(--ink);font-weight:600;font-size:13px}
.ed-guests {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
.ed-guests button {display:grid;place-items:center;line-height:1.55;padding:5px 0;font-size:12px}
.ed-guests span {font-size:11px}
.ed-readout {padding:9px 12px;border-radius:9px;background:var(--vp-c-bg-soft)}
.ed-score b {font-size:23px;color:var(--ink)}
.ed button.ed-first {color:var(--blue);font-weight:650;padding:6px;min-height:36px}
.ed-grid {display:grid;grid-template-columns:21% 33% 24% 22%;width:100%;text-align:center;align-items:center}
.ed-column {margin-bottom:4px}
.ed button.ed-row {border-color:transparent;border-radius:6px;min-height:35px;font-size:13px;margin:1px 0}
.ed button.ed-row:is(:hover,:focus-visible,[aria-pressed=true]) {border-color:var(--blue)}
.ed-row b,.ed-row strong {color:var(--ink)}
.ed-row strong {isolation:isolate;position:relative;background:var(--vp-c-bg-soft);line-height:1.8;border-radius:4px}
.ed-row i {position:absolute;inset:0 auto 0 0;background:color-mix(in srgb,var(--blue) 17%,transparent);z-index:-1;border-radius:4px}
.ed-note {margin-top:6px}
.ed-extra {margin-top:8px}
.ed-extra summary {cursor:pointer;color:var(--blue);font-weight:600;padding:5px 0}
.ed-regional {padding:6px 0;border-top:1px solid var(--line)}
.ed-regional strong {margin-right:10px;color:var(--ink)}
@container(max-width:800px){.ed-body{grid-template-columns:minmax(0,1fr);gap:10px}.ed-meta span:last-child{margin-left:0}}
@container(max-width:370px){.ed-guests{grid-template-columns:repeat(4,minmax(0,1fr))}.ed button.ed-row{font-size:12px}.ed-role{gap:4px}.ed-role button{padding-inline:6px}}
</style>
