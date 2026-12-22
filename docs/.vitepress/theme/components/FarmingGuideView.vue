<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import farmingData from '../../data/farming-0.6.29.json';
import { farmingTab, syncFarmingTabFromUrl } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { farmLabelColumn, farmingAxis, placeFarmLabels } from '../utils/farmingScatter';
import { pokemonSpriteUrl } from '../utils/sprite';
import PokemonSlot from './PokemonSlot.vue';
const { t, tf, isEn, pokeName } = useLocale();
const activeTab = farmingTab;
const urlSynced = ref(false);
function handlePopState() {
  if (!window.location.hash && !new URL(window.location.href).searchParams.has('tab')) activeTab.value = 'exp';
  syncFarmingTabFromUrl();
}
onMounted(() => {
  if (!window.location.hash && !new URL(window.location.href).searchParams.has('tab')) activeTab.value = 'exp';
  syncFarmingTabFromUrl();
  urlSynced.value = true;
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', handlePopState);
  }
});
onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', handlePopState);
  }
});
watch(activeTab, (tab) => {
  if (!urlSynced.value || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (tab === 'exp') {
    url.searchParams.delete('tab');
  } else {
    url.searchParams.set('tab', tab);
  }
  if (url.hash === '#exp' || url.hash === '#gold' || url.hash === '#belue' || url.hash === '#soul') {
    url.hash = '';
  }
  const next = url.pathname + url.search + url.hash;
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(window.history.state, '', next);
  }
});
type Mode = 'standard' | 'fast' | 'offline';
type Route = typeof farmingData.routes[number];
type View = 'both' | 'resource' | 'money';
type Range = { mean: number; min: number; max: number };
const { source, rules, regions } = farmingData;
const soul = rules.soul;
const mode = ref<Mode>('standard');
const view = ref<View>('both');
const region = ref('');
const pre = ref(false);
const scope = ref<'pre'|'local'|'end'|'low100'>('pre');
const ranking = computed(() => farmingData.regional.filter(r => r.phase === scope.value && r.mode === mode.value && (!region.value || r.region === region.value)));
const offlineExamples = computed(() => farmingData.offlineExamples.filter(x => !region.value || region.value===x.region));
function leagueOpportunity(key:string, best:number) {
  if (scope.value !== 'pre' || mode.value === 'fast') return '';
  const r=farmingData.preLeagues.find(x=>x.region===key);
  if (!r || !r.available.includes(mode.value)) return '';
  const m=r[mode.value];
  const gap=Math.max(0, best-m.direct.mean);
  return tf('联盟：到账 {cash}/h，单只经验 {xp}/h。','League: {cash} wallet gold/h, {xp} XP per trainee/h.', {cash:compact(m.direct.mean),xp:compact(m.xp.mean)}) + (gap>0 ? tf(' 比本区最高到账少 {gap}/h。',' {gap}/h below the best wallet rate.',{gap:compact(gap)}) : '');
}
const firstPay = computed(() => farmingData.firstPay.filter(r => !region.value || r.region === region.value));
const spot = (v:{label:string[],daytime:string,league:boolean}) => loc(v.label) + (v.league ? '' : ' · ' + (v.daytime === 'night' ? t('夜','Night') : t('昼','Day')));
const rank = ref('');
// Batch training is the default. Selecting per-trainee XP can change the best team.
const alt = ref(activeTab.value==='exp');
const picked = ref('');
const mapChoice = ref(0);
const exp = computed(() => activeTab.value === 'exp');
const gold = computed(() => activeTab.value === 'gold');
const berry = computed(() => activeTab.value === 'belue');
const ghosts = computed(() => activeTab.value === 'soul');
const drops = computed(() => berry.value || ghosts.value);
const loc = (names: string[]) => names[isEn.value ? 1 : 0];
const area = (k: string) => loc(regions[k as keyof typeof regions]);
const mon = (id: number) => id === 64602 ? t('焰白酋雷姆','White Kyurem') : pokeName(id);
const tier = (r: Pick<Route,'tier'>) => r.tier === 'full' ? t('Rank 5 满口味','Rank 5, max taste') : 'Rank 0';
const num = (v: number, digits = 0) => v.toLocaleString(isEn.value ? 'en-US' : 'zh-CN', {maximumFractionDigits:digits});
const compact = (v: number, digits = 1) => {
  if (v >= 10000 && !isEn.value) return num(v / 10000, digits) + '万';
  if (v >= 1000000) return num(v / 1000000, digits) + 'M';
  if (v >= 1000 && isEn.value) return num(v / 1000, digits) + 'k';
  return num(v,2);
};
const slots = (r: Route) => r.trainees.length ? tf('{a}带{b}','{a} + {b} trainees',{a:r.ids.length,b:r.trainees.length}) : t('六人队','Full team');
const dayName = (r: Route) => r.daytime === 'night' ? t('夜','Night') : t('昼','Day');
const locationLabel = (r: Route) => [area(r.region),loc(r.label)].join(' ');
const mapName = (r: Route) => {
  const branch = r.chapter === 84 ? (r.daytime==='night' ? t('黑色市','Black City') : t('白森林','White Forest')) : '';
  return [locationLabel(r),r.end===r.chapter ? dayName(r) : '',branch].filter(Boolean).join(' · ');
};
const name = (r: Route) => [mapName(r),r.ids.length===6 ? '' : r.ids.map(mon).join(' + '),slots(r),tier(r)].filter(Boolean).join(' · ');
const money = computed(() => t('金币（含道具）','Gold incl. items'));
const resource = computed(() => {
  if (exp.value) return alt.value ? t('全队经验','Party XP') : t('单只经验','XP per trainee');
  if (gold.value) return t('到账金币','Wallet gold');
  return `${berry.value ? t('靛莓果','Belue') : t('灵魂','Souls')} · ${alt.value ? t('实掉','observed') : t('期望','expected')}`;
});
const views = computed((): {id:View;label:string}[] => {
  const short = exp.value ? t('经验','XP') : gold.value ? t('到账','Wallet') : berry.value ? t('靛莓果','Belue') : t('灵魂','Souls');
  const only = (x:string) => t(`只看${x}`,`${x} only`);
  if (gold.value) return [
    {id:'both',label:t('金币对比','Compare gold')},
    {id:'money',label:t('含道具','With items')},
    {id:'resource',label:t('只看到账','Wallet only')},
  ];
  return [{id:'both',label:short+' + '+t('金币','gold')},
    {id:'resource',label:only(short)}, {id:'money',label:only(t('金币','Gold'))}];
});
const xMetric = (r: Route) => r[mode.value].total;
function yMetric(r: Route): Range {
  const m=r[mode.value];
  if (exp.value) return alt.value ? m.partyXp : m.xp;
  if (gold.value) return m.direct;
  if (berry.value) return alt.value ? m.berry : m.berryExpected;
  return alt.value ? m.souls : m.soulExpected!;
}
const x = (r:Route) => xMetric(r).mean;
const y = (r:Route) => yMetric(r).mean;
const byMoney = computed(() => view.value==='money' || (gold.value && view.value==='both'));
const value = (r:Route) => byMoney.value ? x(r) : y(r);
const routes = computed(() => {
  const pool:Route[] = [...farmingData.routes];
  if(exp.value && pre.value && mode.value!=='fast') {
    // Expose a measured mode only. No extrapolation of truncated first clears.
    for(const row of farmingData.preLeagues) if(row.available.includes(mode.value)) pool.push(row as unknown as Route);
  }
  return pool.filter(r => {
  if (exp.value) return r.kind==='exp' && r.preClear===pre.value;
  if (berry.value) return r.kind==='gold' && r[mode.value].odds>0 && r[mode.value].towns>0;
  return r.kind===activeTab.value;
  });
});
const choices = computed(() => Object.keys(regions).filter(k => routes.value.some(r=>r.region===k)));
const matches = computed(() => routes.value.filter(r => (!region.value || region.value===r.region) && (!rank.value || r.tier===rank.value)));
const first = computed(() => farmingData.first.filter(r => (!region.value || region.value===r.region) && (!rank.value || r.tier===rank.value)));
const rankBy = (score:(r:Route)=>number) => (a:Route,b:Route) => score(b)-score(a) || a[mode.value].losses/a[mode.value].n-b[mode.value].losses/b[mode.value].n || a.chapter-b.chapter;
const ranked = computed(() => [...matches.value].sort(rankBy(value)));
// Only the paired-metric training view controls for the same carry. Single
// metric rankings still choose the best measured team for each location.
const sameTeam = computed(() => exp.value && !pre.value && view.value==='both');
const whiteSolo = (r:Route) => r.ids.length===1 && r.ids[0]===64602 && r.level===100 && r.tier==='full';
const leaders = computed(() => {
  const best = new Map<number,Route>();
  for (const row of ranked.value) {
    const picked = best.get(row.chapter);
    if (!picked || (sameTeam.value && whiteSolo(row) && !whiteSolo(picked))) best.set(row.chapter,row);
  }
  return [...best.values()].sort(rankBy(value));
});
const selected = computed(()=>ranked.value.find(r=>r.id===picked.value)
  ?? leaders.value.find(r=>r.chapter===mapChoice.value) ?? leaders.value[0]);
function selectMap(r:Route){mapChoice.value=r.chapter;picked.value='';}
const selection = ref<HTMLElement>();
async function selectFromChart(r:Route) {
  selectTeam(r);
  await nextTick();
  const panel = selection.value!;
  if (panel.getBoundingClientRect().top < 160) {
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start' });
  }
}
function chooseView(next: View){
  // A single-metric chart ranks each chapter by its best matching team.
  // Keep the chapter in focus, without pinning a lower-yield team as its leader.
  if(next!==view.value){picked.value='';view.value=next;}
}
function selectTeam(r:Route){mapChoice.value=r.chapter;picked.value=r.id;}
function chooseChapter(event:Event){
  const row=leaders.value.find(r=>r.chapter===Number((event.target as HTMLSelectElement).value));
  if(row)selectMap(row);
}
function chooseAlternative(event:Event){
  const row=alternatives.value.find(r=>r.id===(event.target as HTMLSelectElement).value);
  if(row)selectTeam(row);
}
const alternatives = computed(()=>ranked.value.filter(r=>r.chapter===selected.value?.chapter));
const league = computed(()=>exp.value && !!selected.value && selected.value.end>selected.value.chapter);
const coreName = (r:Route)=>r.ids.length===6 ? slots(r) : r.ids.map(mon).join(' + ');
const teamLabel = (r:Route)=>[r.end===r.chapter?dayName(r):'',coreName(r),r.trainees.length ? slots(r) : '',tier(r)].filter(Boolean).join(' · ');
// Only compare the same chapter, time of day and investment. Safari hours
// span a full rotation and are not League completions.
const safari = computed(() => {
  const m = selected.value?.[mode.value];
  return exp.value && !!m && 'rotation' in m && !!m.rotation?.length;
});
const compare = computed(()=>{
  const focus=selected.value;
  if(!focus || !exp.value || focus.preClear)return [];
  const same=alternatives.value.filter(r=>r.tier===focus.tier && r.daytime===focus.daytime && r.level===focus.level);
  const show=same.filter(r=>r.ids.length<=2||r.id===focus.id);
  return show.sort((a,b)=>a.ids.length-b.ids.length || b[mode.value].partyXp.mean-a[mode.value].partyXp.mean);
});
const sameHours=computed(()=>compare.value.every(r=>r[mode.value].n===selected.value?.[mode.value].n));
// Use completed runs, never individual battles or the unfinished last run.
function clearRate(r: Route) {
  const { runClears, losses } = r[mode.value];
  if (runClears == null || runClears + losses === 0) return null;
  return 100 * runClears / (runClears + losses);
}
const rateText = (r: Route) => {
  const rate = clearRate(r);
  return rate == null ? '—' : num(rate, 2) + '%';
};
const showRate = computed(() => compare.value.some(r => clearRate(r) != null));
const rateLabel = computed(() => t('通关率','Clear rate'));
const compareNote=computed(()=>{
  if(!(league.value || safari.value) || view.value==='money')return '';
  const solo=selected.value?.ids.length===1?selected.value:compare.value.find(r=>r.ids.length===1);
  const pair=compare.value.find(r=>r.ids.length===2);
  if(!solo||!pair||!sameHours.value||selected.value?.ids.length===3)return '';
  const a=solo[mode.value],b=pair[mode.value];
  if(a.n!==b.n || a.seeds.join()!==b.seeds.join())return '';
  if(a.leagueClears===0)return t('这组单带样本未通关。','This solo team recorded no clears.');
  if(!b.partyXp.mean||!a.xp.mean)return '';
  const gain=(ratio:number)=>num(Math.abs(ratio-1)*100,1)+'%';
  if(a.partyXp.mean<=0)return '';
  const total=a.partyXp.mean/b.partyXp.mean,each=b.xp.mean/a.xp.mean;
  if(total>1 && each>1)return tf('{lead} 单带时全队经验多 {total}，双带时每只多 {each}。','Solo {lead} gives {total} more party XP. Two carries give {each} more XP per trainee.',{lead:mon(solo.ids[0]),total:gain(total),each:gain(each)});
  if(total<=1 && each>1)return tf('双带的单只经验多 {each}，全队经验多 {total}。','Two carries give {each} more XP per trainee and {total} more party XP.',{each:gain(each),total:gain(1/total)});
  return '';
});
const stats = computed(() => selected.value?.[mode.value]);
watch(activeTab,tab=>{reset();alt.value=tab==='exp';view.value='both';});
watch([pre,region,rank],()=>{picked.value='';mapChoice.value=0;});
watch(pre, v=>{if(v && rank.value==='full')rank.value='';});
function reset(){scope.value='pre';rank.value='';region.value='';pre.value=false;picked.value='';mapChoice.value=0;}
const chart = ref<HTMLElement>();
const width = ref(780);
const small = computed(()=>width.value<510);
let resize: ResizeObserver | undefined;
let resizeFrame = 0;
onMounted(()=>{
  if (!chart.value) return;
  width.value=chart.value.clientWidth||780;
  // A new plot width can also change its height. Commit only width changes,
  // outside the observer delivery cycle, to avoid synchronous resize loops.
  resize = new ResizeObserver(([entry]) => {
    const next = Math.floor(entry.contentRect.width);
    cancelAnimationFrame(resizeFrame);
    if (next > 0 && next !== width.value) {
      resizeFrame = requestAnimationFrame(() => { width.value = next; });
    }
  });
  resize.observe(chart.value);
});
onBeforeUnmount(() => {
  resize?.disconnect();
  cancelAnimationFrame(resizeFrame);
});
const limit = 10;
const expanded = ref(true);
// Select by measured yields, without a fixed regional roster. Removing
// duplicates before filling the last four places keeps the list at ten.
const featured = computed(() => {
  const pool = leaders.value;
  const primary = pool.slice(0,6);
  const other = [...pool].sort(rankBy(gold.value ? y : x));
  const shortlist = [...new Set([...primary,...other])].slice(0,limit);
  const focus = selected.value;
  return shortlist.map(r => focus && r.chapter === focus.chapter ? focus : r);
});
const sorted = computed(() => leaders.value.slice(0,limit));
const outsideChart = computed(() => !(view.value==='both' ? featured.value : sorted.value)
  .some(r => r.id === selected.value?.id));
const left = computed(() => small.value ? 56 : 70);
const tagWidth = computed(() => isEn.value ? (small.value ? 120 : 138) : (small.value ? 108 : 116));
const tagHeight = 58;

const bottom = 52;
const inset = 24;
const scales = computed(() => ({
  x:farmingAxis(featured.value.map(x),small.value ? 2 : width.value<760 ? 4 : 7, expanded.value),
  y:farmingAxis(featured.value.map(y),6,expanded.value),
}));
const uneven = computed(() => scales.value.x.expanded || scales.value.y.expanded);
const layout = computed(() => {
  const {x: horizontal, y: vertical} = scales.value;
  const count = featured.value.length;
  const height = count>7 ? 452 : 372;
  const rightEdge = width.value-32;
  const project = (h:number,right:number, start = left.value) => {
    const xPos = (v:number) => start + (right-start)*horizontal.project(v);
    const yPos = (v:number) => h-bottom - (h-bottom-inset)*vertical.project(v);
    const raw = featured.value.map(r=>({r,rawX:xPos(x(r)),rawY:yPos(y(r))}));
    return {raw,xPos,yPos,height:h,right,start};
  };
  if (width.value>=620 || count<=4) {
    for (const h of [height,height+72]) {
      const plot = project(h,rightEdge);
      const labels = placeFarmLabels(plot.raw,{left:left.value+5,right:width.value-5,
        top:3,bottom:h-bottom-4,width:tagWidth.value,height:tagHeight});
      if (labels) return {...plot,points:labels};
    }
  }
  // A dense group near zero needs room for short labels to the left of
  // its dots. Move the whole horizontal scale, including the origin.
  if (width.value>=740) {
    for (const gap of [62,106,144]) {
      const plot=project(height+32,rightEdge,left.value+gap);
      const labels=placeFarmLabels(plot.raw,{left:left.value+5,right:width.value-5,
        top:3,bottom:plot.height-bottom-4,width:tagWidth.value,height:tagHeight});
      if(labels) return {...plot,points:labels};
    }
  }
  const h = Math.max(height,count*(tagHeight+6)+bottom+inset);
  const plot = project(h,Math.max(left.value+30,width.value-tagWidth.value-19));
  const points = farmLabelColumn(plot.raw,width.value-tagWidth.value-3,inset,h-bottom,tagWidth.value);
  return {...plot,points};
});
const chartHeight = computed(() => layout.value.height);
// Keep measured centres fixed. Budget each dot half the nearest gap,
// including the outside half of its stroke. Labels retain their full hit area.
const points = computed(() => {
  const anchors = layout.value.points;
  return anchors.map(p => {
    const nearest = Math.min(...anchors.filter(q => q !== p)
      .map(q => Math.hypot(q.rawX-p.rawX, q.rawY-p.rawY)));
    const edge = Math.max(0, (nearest - Math.min(1.5, nearest * 0.2)) / 2);
    const stroke = Math.min(1.6, edge * 0.3);
    const cap = edge - stroke/2;
    const radius = Math.min(5,cap);
    const selectedRadius = Math.min(6.5,cap);
    const halo = Math.min(11, nearest - radius - stroke/2 - 0.5);
    return { ...p, stroke, radius, selectedRadius, halo:Math.max(0,halo), hit:Math.min(9,nearest/2) };
  });
});
// Position the text inside the 44px target using its intrinsic dimensions.
// Align to the nearest edge of the target, not its centre, so short names stay
// beside their point. A close pair still gets leaders to disambiguate it.
type PlotPoint = (typeof points.value)[number];
const hoverMap = ref('');
const focusMap = ref('');
const highlighted = (p: PlotPoint) => p.r.id === (hoverMap.value || focusMap.value);
const hasLeader = (p: PlotPoint) =>
  Math.hypot(p.endX - p.rawX, p.endY - p.rawY) > 15 ||
  points.value.some(q => q !== p && Math.hypot(q.rawX - p.rawX, q.rawY - p.rawY) < 28);
function markerStyle(p: PlotPoint) {
  const align = (delta: number, margin: number) =>
    Math.abs(delta) <= margin ? 'center' : delta < 0 ? 'flex-start' : 'flex-end';
  return {
    left: p.x + 'px', top: p.y + 'px', width: tagWidth.value + 'px', height: tagHeight + 'px',
    justifyContent: align(p.endX - p.x, tagWidth.value / 5),
    alignItems: align(p.endY - p.y, 7),
  };
}
const xTicks = computed(() => scales.value.x.ticks);
const narrowAxis = computed(() => layout.value.right-layout.value.start < (xTicks.value.length-1)*64);
const showOtherTeam = (r:Route) => sameTeam.value && !whiteSolo(r);
const allMatched = computed(() => sameTeam.value && featured.value.every(whiteSolo));
const comparisonLabel = computed(() => {
  if (!sameTeam.value) return exp.value ? t('联盟前','Pre-League') : t('每小时收益','Hourly yields');
  if (!featured.value.some(whiteSolo)) return t('按各地点实测阵容比较','Teams shown by location');
  if (!allMatched.value) return t('焰白酋雷姆 1 带 5，其他阵容单独标注','White Kyurem + 5 unless noted');
  return t('满配焰白酋雷姆 1 带 5','Maxed White Kyurem + 5 trainees');
});
const markerTeam = (r:Route) => r.ids.map(mon).join(' + ');
const teamHint = (r:Route) => [markerTeam(r),slots(r),tier(r)].join(' · ');
const pointValue = (v:number) => compact(v, !isEn.value && v>=10000000 ? 0 : 1).replaceAll(',','');
const xPos = (v:number) => layout.value.xPos(v);
const yPos = (v:number) => layout.value.yPos(v);

const showBoth=computed(()=>view.value==='both');
const displayAmount=(r:Route)=>compact(value(r),2);
const displayLeader=computed(()=>sorted.value[0]);
const preOdds=computed(()=>farmingData.routes.find(r=>r.preClear && r.region==='kanto' && r[mode.value].odds>0)?.[mode.value].odds);
const endOdds=computed(()=>farmingData.routes.find(r=>!r.preClear && r.region==='kanto' && r[mode.value].odds>0)?.[mode.value].odds);
const sampleSize = (r:Route) => tf('{n} 组 × 1 小时','{n} × 1 h',{n:r[mode.value].n});
function teamSummary(r:Route) {
  const m = r[mode.value];
  return [
    name(r), sampleSize(r),
    view.value==='money' ? '' : t('单只经验 /h','XP each /h') + ' ' + num(m.xp.mean),
    view.value==='money' ? '' : t('全队经验 /h','Party XP /h') + ' ' + num(m.partyXp.mean),
    view.value==='resource' ? '' : money.value + ' /h ' + num(x(r)),
    showRate.value ? rateLabel.value + ' ' + rateText(r) : ''
  ].filter(Boolean).join(' · ');
}
const chapterLabel = (r:Route) => tf('第 {ch} 章','Ch. {ch}',{ch:r.chapter===r.end?r.chapter:r.chapter+'–'+r.end});
const labelFor = (r:Route) => [name(r),view.value==='resource'?'':`${money.value} ${num(x(r))}`,view.value==='money'?'':`${resource.value} ${num(y(r),drops.value?2:0)}`].filter(Boolean).join(' · ');
const extent = (v: Range) => `${num(v.min,2)}–${num(v.max,2)}`;
const clockLabel=(n:number)=>`${String(n).padStart(2,'0')}:00`;
const night=`${clockLabel(rules.phases[2])}–${clockLabel(rules.phases[0])}`;
const day=`${clockLabel(rules.phases[1])}–${clockLabel(rules.phases[2])}`;
</script>
<template>
  <div class="farm-wrap">
    <div class="farm-controls">
      <div class="switch" role="group" :aria-label="t('展示指标','Displayed metrics')">
        <button v-for="v in views" :key="v.id" type="button" :aria-pressed="view===v.id" @click="chooseView(v.id)">{{ v.label }}</button>
      </div>
      <select v-model="mode" :aria-label="t('结算方式','Mode')">
        <option value="standard">{{ t('在线模拟 · 1120 ms','Online model · 1120 ms') }}</option>
        <option value="fast">{{ t('快速模拟 · 650 ms','Fast model · 650 ms') }}</option>
        <option value="offline">{{ t('离线','Offline') }}</option>
      </select>
      <details class="more-filters">
        <summary>{{ t('筛选','Filters') }}{{ [region ? area(region) : '',pre?t('联盟前','Pre-League'):'',rank ? (rank==='full'?'R5':'R0'):''].filter(Boolean).map(v=>' · '+v).join('') }}</summary>
        <div class="filter-row">
          <label v-if="!gold && view!=='money'">{{ t('指标','Metric') }}
            <select v-model="alt" :aria-label="t('统计口径','Measure')">
        <option :value="false">{{ exp ? t('单只经验','XP per trainee') : t('期望产量','Expected drops') }}</option>
        <option :value="true">{{ exp ? t('全队经验','Party XP') : t('实际掉落','Observed drops') }}</option>
      </select>
          </label>
          <label v-if="exp">{{ t('进度','Progress') }}<select v-model="pre"><option :value="false">{{ t('全区通关','All Leagues cleared') }}</option><option :value="true">{{ t('本区联盟前','Pre-League') }}</option></select></label>
          <label v-if="!ghosts">{{ t('地区','Region') }}<select v-model="region"><option value="">{{ t('全部','All') }}</option><option v-for="k in choices" :key="k" :value="k">{{ area(k) }}</option></select></label>
          <label>{{ t('培养','Investment') }}<select v-model="rank"><option value="">{{ t('全部','All') }}</option><option value="r0">Rank 0</option><option v-if="!pre" value="full">{{ t('Rank 5 满口味','Rank 5, max taste') }}</option></select></label>
          <button type="button" class="text-link" @click="reset">{{ t('清除筛选','Reset filters') }}</button>
        </div>
      </details>
    </div>
    <div ref="chart" class="chart">
      <template v-if="selected && stats">
        <section ref="selection" class="pc-panel selection" tabindex="-1" aria-live="polite"
          :aria-label="t('当前挂机方案','Selected farming route')">
          <div class="choice">
            <label class="map-picker">
              <strong>{{ mapName(selected) }}</strong>
              <select :value="selected.chapter" :aria-label="t('切换地点','Choose map')" @change="chooseChapter">
                <option v-for="r in leaders" :key="r.chapter" :value="r.chapter">{{ chapterLabel(r) }} · {{ locationLabel(r) }}</option>
              </select>
            </label>
            <label v-if="alternatives.length>1" class="map-picker team-picker">
              {{ t('切换方案','Change setup') }}
              <select :value="selected.id" @change="chooseAlternative">
                <option v-for="r in alternatives" :key="r.id" :value="r.id">{{ teamLabel(r) }}</option>
              </select>
            </label>
          </div>
          <div class="setup">
            <span>{{ chapterLabel(selected) }}</span>
            <span v-if="selected.chapter===selected.end">{{ selected.daytime==='night' ? night : day }}</span>
            <span>{{ pre ? t('本区联盟前','Pre-League') : t('全区通关','All Leagues cleared') }}</span>
            <span>Lv.{{ selected.level }} · {{ tier(selected) }}</span>
            <span v-if="selected.trainees.length">{{ t('带练位','Trainees') }} Lv.5</span>
            <span v-if="safari">{{ tf('{n} 种属性平均','Average over {n} types',{n:rules.safariTypes.length}) }}</span>
            <span v-if="sameHours" class="sample">{{ sampleSize(selected) }}</span>
          </div>
          <template v-if="compare.length>1">
            <div class="team-grid" :class="[view, { 'no-rate': !showRate }]">
              <div class="team-head">
                <span>{{ t('主力','Carries') }}</span>
                <span v-if="view!=='money'">{{ t('单只经验 /h','XP each /h') }}</span>
                <span v-if="view!=='money'">{{ t('全队经验 /h','Party XP /h') }}</span>
                <span v-if="view!=='resource'">{{ t('含道具金币 /h','Gold incl. items /h') }}</span>
                <span v-if="showRate" class="clear-rate">{{ rateLabel }}</span>
              </div>
              <button v-for="r in compare" :key="r.id" type="button" :aria-pressed="selected.id===r.id" :title="name(r)" :aria-label="teamSummary(r)" @click="selectTeam(r)">
                <span class="team-name"><img v-for="id in r.ids" :key="id" :src="pokemonSpriteUrl(id)" alt="" width="32" height="32" />
                  <span>{{ coreName(r) }}<small>{{ slots(r) }}<template v-if="!sameHours"> · {{ sampleSize(r) }}</template></small></span>
                  <small v-if="showRate" class="inline-rate">{{ rateLabel }} {{ rateText(r) }}</small>
                </span>
                <span v-if="view!=='money'" :class="{best:!alt && !byMoney}">{{ compact(r[mode].xp.mean) }}</span>
                <span v-if="view!=='money'" :class="{best:alt && !byMoney}">{{ compact(r[mode].partyXp.mean) }}</span>
                <span v-if="view!=='resource'" :class="{best:byMoney}">{{ compact(x(r),2) }}</span>
                <span v-if="showRate" class="clear-rate" :data-caption="rateLabel+' '">{{ rateText(r) }}</span>
              </button>
            </div>
            <p v-if="compareNote" class="tradeoff">{{ compareNote }}</p>
          </template>
          <template v-else>
            <div class="lineup"><span v-for="id in selected.ids" :key="id"><img :src="pokemonSpriteUrl(id)" alt="" width="32" height="32" />{{ mon(id) }}</span><small v-if="selected.trainees.length">{{ slots(selected) }}</small></div>
            <dl class="measures">
              <div v-if="view!=='money'"><dt>{{ resource }} /h</dt><dd>{{ compact(y(selected),2) }}</dd></div>
              <div v-if="drops && view!=='money'"><dt>{{ alt?t('期望产量','Expected drops'):t('实际掉落','Observed drops') }} /h</dt><dd>{{ num(berry ? (alt?stats.berryExpected.mean:stats.berry.mean) : (alt?stats.soulExpected?.mean??0:stats.souls.mean),2) }}</dd></div>
              <div v-if="view!=='resource'"><dt>{{ money }} /h</dt><dd>{{ compact(x(selected),2) }}</dd></div>
              <div v-if="view!=='resource' && !(gold && view==='both') && stats.sales"><dt>{{ t('到账金币','Wallet gold') }} /h</dt><dd>{{ compact(stats.direct.mean,2) }}</dd></div>
              <div v-if="view!=='resource' && stats.sales"><dt>{{ t('可售道具折价','Item resale value') }} /h</dt><dd>{{ compact(stats.sales,2) }}</dd></div>
            </dl>
            <p v-if="(league || safari) && clearRate(selected) != null" class="condition">{{ rateLabel }} {{ rateText(selected) }}</p>
          </template>
          <div class="instructions">
            <span v-if="mode==='fast'">{{ t('650 ms 仅用于模拟，游戏内没有此固定档位。','650 ms is a simulation setting only.') }}</span>
            <span v-if="league && pre">{{ t('从联盟首章开始，只开联盟循环。仅统计已领首胜且整小时未首通的样本。','Start at the first League chapter and loop only the League. Samples cover full hours after first rewards and before a clear.') }}</span>
            <span v-else-if="selected.end>selected.chapter">{{ t('从联盟首章开始，只开联盟循环。','Start at the first League chapter and loop only the League.') }}</span>
            <span v-else-if="berry">{{ t('集齐本区 8 枚徽章后，循环本章刷城镇事件。','Collect all eight regional badges, then loop this chapter for town events.') }}</span>
            <span v-else-if="ghosts">{{ tf('先收服指定的 {n} 种幽灵，再击败神奥野生幽灵。','Catch the {n} required Ghost types, then defeat wild Ghosts in Sinnoh.',{n:soul.caught.length}) }}</span>
            <span v-else-if="!safari">{{ t('只勾选本章循环。','Loop only this chapter.') }}</span>
            <span v-if="compare.length>1 && view!=='resource' && stats.sales">{{ tf('每小时到账 {cash}，道具折价 {items}。','Per hour you get {cash} wallet gold and {items} in item value.',{cash:compact(stats.direct.mean,2),items:compact(stats.sales,2)}) }}</span>
            <span v-if="view!=='resource' && stats.sales">{{ t('道具出售后才到账。','Sell items to collect their value.') }}</span>
            <span v-if="ghosts && view!=='money' && y(selected)>0">{{ tf('按此速度集齐 {n} 颗约需 {h} 小时。','At this rate, {n} souls take about {h} hours.',{n:soul.need,h:num(soul.need/y(selected),1)}) }}</span>
            <span v-if="outsideChart">{{ t('下图未列出当前方案。','The chart below excludes this selection.') }}</span>
          </div>
          <details v-if="ghosts" class="pc-details">
            <summary>{{ t('前置图鉴与夜间捕获','Required catches and the night encounter') }}</summary>
            <p>{{ tf('集齐 {n} 颗后，夜间（{time}）到灵魂之塔遇见 Lv.{lv} 花岩怪。满额或已领到花岩怪后停止掉落。','With {n} souls, visit Hallowed Tower at night ({time}) for Lv.{lv} Spiritomb. Drops stop at the cap or after claiming Spiritomb.',{n:soul.need,time:night,lv:soul.level}) }}</p>
            <div class="lineup"><PokemonSlot v-for="id in soul.caught" :key="id" :id="id" :name="mon(id)" variant="avatar" size="sm" /></div>
          </details>
        </section>
        <p class="version-note">
          {{ tf('实测版本 {version}','Measured in {version}',{version:source.version}) }}
          <template v-if="exp"> · {{ t('0.6.292 已调整重复捕获经验，实际升级速度可能变化。','Duplicate XP changed in 0.6.292. Leveling speed may vary.') }}</template>
          <template v-else-if="gold"> · {{ t('按重复挂机统计，不含一次性首胜奖励。','Repeat income excludes first-win bonuses.') }}</template>
        </p>
        <template v-if="showBoth">
          <div class="yield-map">
          <div class="scale-tools">
            <span>{{ comparisonLabel }}</span>
            <div class="scale-switch" role="group" :aria-label="t('坐标比例','Axis scale')">
              <button type="button" :aria-pressed="expanded" @click="expanded=true">{{ t('放大密集区','Spread points') }}</button>
              <button type="button" :aria-pressed="!expanded" @click="expanded=false">{{ t('等距','Linear') }}</button>
            </div>
          </div>
          <div class="axis-label"><b><svg class="axis-icon" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M8 1h4v4h3v3h4v4h-4v3h-3v4H8v-4H5v-3H1V8h4V5h3z"/><path fill="#fff" d="M9 5h2v4h4v2h-4v4H9v-4H5V9h4z"/></svg>{{ resource }} /h ↑</b><span class="scale-note">{{ uneven ? t('非等距刻度','Uneven scale') : t('从零等距','Linear from zero') }}</span></div>
          <div class="plot" :style="{height:chartHeight+'px'}" role="group" :aria-label="`${resource} × ${money}`">
            <svg :viewBox="`0 0 ${width} ${chartHeight}`" preserveAspectRatio="none" aria-hidden="true">
              <path class="axis-base" :d="`M${layout.start} ${inset}V${chartHeight-bottom}H${layout.right}`" />
              <g v-for="(v,i) in xTicks" :key="'x'+v">
                <line :x1="xPos(v)" :x2="xPos(v)" :y1="inset" :y2="chartHeight-bottom" class="gridline vertical" />
                <line class="axis-base" :x1="xPos(v)" :x2="xPos(v)" :y1="chartHeight-bottom" :y2="chartHeight-bottom+5" />
                <text :x="xPos(v)" :y="chartHeight-bottom+20+(narrowAxis && i%2 ? 17 : 0)" text-anchor="middle">{{ compact(v) }}</text>
              </g>
              <g v-for="v in scales.y.ticks" :key="'y'+v">
                <line :x1="left" :x2="layout.right" :y1="yPos(v)" :y2="yPos(v)" class="gridline" />
                <line class="axis-base" :x1="left-5" :x2="left" :y1="yPos(v)" :y2="yPos(v)" />
                <text :x="left-8" :y="yPos(v)+4" text-anchor="end">{{ compact(v) }}</text>
              </g>
              <g v-for="p in points" :key="p.r.id" class="trace" :class="{chosen:p.r.id===selected.id, lit:highlighted(p)}">
                <line v-if="hasLeader(p)" :x1="p.rawX" :y1="p.rawY" :x2="p.endX" :y2="p.endY" />
                <circle v-if="p.r.id===selected.id" :cx="p.rawX" :cy="p.rawY" :r="p.halo" class="halo" />
              </g>
              <g v-for="p in points" :key="'dot-'+p.r.id" class="trace" :class="{chosen:p.r.id===selected.id, lit:highlighted(p)}">
                <circle :cx="p.rawX" :cy="p.rawY" :r="p.r.id===selected.id ? p.selectedRadius : p.radius" :stroke-width="p.stroke" class="pin" />
                <circle :cx="p.rawX" :cy="p.rawY" :r="p.hit" class="target" @click="selectFromChart(p.r)"
                  @mouseenter="hoverMap=p.r.id" @mouseleave="hoverMap=''" />
              </g>
            </svg>
            <button v-for="p in points" :key="p.r.id" type="button" class="marker" :class="{lit:highlighted(p), 'lane-label':layout.right !== width-32}"
              :aria-pressed="p.r.id===selected.id" :title="labelFor(p.r)" :aria-label="labelFor(p.r)"
              :style="markerStyle(p)" @mouseenter="hoverMap=p.r.id" @mouseleave="hoverMap=''"
              @focus="focusMap = p.r.id" @blur="focusMap=''"
              @click="selectFromChart(p.r)">
              <span class="marker-place">
                <span class="map-title">{{ locationLabel(p.r) }}</span>
                <small v-if="showOtherTeam(p.r)" class="map-alt" :title="teamHint(p.r)">{{ markerTeam(p.r) }}</small>
                <small v-else class="map-numbers"><span>{{ pointValue(y(p.r)) }}</span><span>{{ pointValue(x(p.r)) }}</span></small>
              </span>
            </button>
          </div>
          <div class="axis-label bottom"><b><svg class="axis-icon" viewBox="0 0 20 20" aria-hidden="true"><path fill="#a5611d" d="M6 1h8v2h3v3h2v8h-2v3h-3v2H6v-2H3v-3H1V6h2V3h3z"/><path fill="#ffca4b" d="M6 3h8v2h2v2h1v6h-1v2h-2v2H6v-2H4v-2H3V7h1V5h2z"/><path fill="#fff3ad" d="M6 5h6v2H8v4H6z"/><path fill="#db8322" d="M10 8h3v6h-3z"/></svg>{{ money }} /h →</b></div>
          </div>
        </template>
        <div v-else class="ranking">
          <div class="axis-label"><b>{{ byMoney ? money : resource }} /h</b><span>{{ t('从高到低','Highest first') }}</span></div>
          <button v-for="r in sorted" :key="r.id" type="button" :aria-pressed="r.id===selected.id" :aria-label="labelFor(r)" @click="selectFromChart(r)">
            <span class="row-name">{{ mapName(r) }}<small>{{ r.ids.length === 1 ? mon(r.ids[0]) : slots(r) }} · {{ r.tier==='full' ? 'R5' : 'R0' }}</small></span>
            <span class="track"><i :style="{width:(100*value(r)/(value(displayLeader)||1))+'%'}"></i></span><b>{{ displayAmount(r) }}</b>
          </button>
        </div>
        <details class="pc-details notes">
          <summary>{{ t('收益范围与计算规则','Yield ranges and calculation rules') }}</summary>
          <p>{{ t('每小时实测范围','Observed range per hour') }}
            <template v-if="view!=='money'"> · {{ resource }} {{ extent(yMetric(selected)) }}</template>
            <template v-if="view!=='resource'"> · {{ money }} {{ extent(xMetric(selected)) }}</template>
          </p>
          <p v-if="exp">{{ t('单只经验取带练位平均实收，全队经验合计六只实收。0.6.292 中，已进阶成员不能靠高等级重复捕获直接追平。低等级重复捕获的家族经验可能减少，孵化不受此限制。','XP per trainee averages the trainee slots. Party XP sums all six. In 0.6.292, ranked Pokémon no longer match the level of higher-level duplicates. Low-level duplicates can award less family XP. Daycare hatches are exempt.') }}</p>
          <p v-if="exp && view!=='money'">{{ t('带练位经验 /h','Trainee XP /h') }} · {{ selected.trainees.map((id,i)=>`${mon(id)} ${num(stats.slotXp[i])}`).join(' · ') }}</p>
          <p v-if="drops">{{ t('期望按有效次数乘掉率计算，实掉按背包净增统计。','Expected drops use eligible events × probability. Observed drops are net bag gains.') }}</p>
          <p v-if="ghosts">{{ tf('每小时有效判定 {n} 次，每次掉率 {p}%。','{n} eligible rolls per hour, {p}% chance each.',{n:num(stats.rolls??0,1),p:soul.rate*100}) }}</p>
          <p v-if="berry">{{ tf('每小时 {n} 次城镇事件，单次掉率约 {p}%。','{n} town events per hour, {p}% chance each.',{n:num(stats.towns,1),p:num(stats.odds*100,2)}) }}</p>
          <p v-if="showBoth">{{ t('图中先列主指标前 6 个地点，再按另一项补至 10 个。比较倍数时选等距刻度。','The chart shows up to six locations by the main metric, then fills up to ten by the other. Use Linear to compare ratios.') }}</p>
          <p v-if="(league || safari) && clearRate(selected) != null">{{ t('通关率按已结束的轮次计算，整轮通关次数除以通关与败退次数之和。','Clear rate counts completed runs divided by completed runs plus retreats. Unfinished runs are excluded.') }}</p>
          <p v-if="stats.winRate!=null">{{ tf('战斗胜率 {p}%，仅计已结束战斗。','Battle win rate is {p}% across finished battles.',{p:num(stats.winRate*100,2)}) }} <template v-if="stats.skips">{{ tf('共跳过首领 {n} 次。','Boss skips: {n}.',{n:stats.skips}) }}</template></p>
          <p>{{ tf('每小时击败 {n} 只。','{n} KOs per hour.',{n:num(stats.ko)}) }} <template v-if="stats.battleMs!=null">{{ tf('战斗占用约 {min} 分钟/小时。','About {min} min/h spent in battle.',{min:num(stats.battleMs/60000,1)}) }}</template></p>
          <p class="meta">{{ t('挂机模拟版本','Farming engine') }} {{ source.version }} · Build {{ source.build }}</p>
        </details>
        <details v-if="(gold || exp) && mode!=='fast'" class="pc-details region-pay">
          <summary>{{ t('各地区固定队伍的金币与带练经验','Gold and XP with fixed regional teams') }}</summary>
          <label>{{ t('比较进度','Compare progress') }}
            <select v-model="scope">
              <option value="pre">{{ t('本区未通关 · R0','Before local clear · R0') }}</option>
              <option value="local">{{ t('本区已通关 · R0','After local clear · R0') }}</option>
              <option value="low100">{{ t('全区通关 · R0','All cleared · R0') }}</option>
              <option value="end">{{ t('全区通关 · R5 六人队','All cleared · full team R5') }}</option>
            </select>
          </label>
          <p>{{ scope==='end' ? t('满级六人队没有带练位。','The max-level team has no trainee slots.') : t('本表独立比较各区固定三带三队伍。前两档主力从 Lv.83 起，全区通关档从 Lv.100 起。','This table compares fixed regional teams of three carries and three trainees. Carries start at Lv.83 locally or Lv.100 after all clears.') }}</p>
          <div class="regional-grid" v-for="row in ranking" :key="row.region">
            <strong>{{ area(row.region) }}</strong>
            <span v-for="v in row.winners" :key="v.metric">
              <small>{{ v.metric==='direct' ? t('到账 /h','Wallet /h') : v.metric==='total' ? t('含道具 /h','With items /h') : t('全队经验 /h','Team XP /h') }}</small>
              {{ spot(v) }} · <b>{{ compact(v.value) }}</b> <small>{{ v.n }} h</small>
            </span>
            <small v-if="scope==='pre'">{{ leagueOpportunity(row.region, row.winners.find(v=>v.metric==='direct')?.value ?? 0) }}</small>
            <small>{{ row.ids.map(mon).join(t('、',', ')) }}</small>
          </div>
          <p>{{ t('按本表固定队伍和进度比较，不跟随图表培养筛选。在线按每步 1120 ms，离线用游戏原版结算。从联盟首章开始，仅勾联盟循环。仅计完整一小时，首通样本不参与排名。','These comparisons use fixed teams and progress, independent of chart investment filters. Online: 1120 ms per step. Offline: original settlement. League runs start in chapter one with only League looping. Only full hours without first clears qualify.') }}</p>
        </details>
        <details v-if="gold || exp" class="pc-details">
          <summary>{{ t('联盟首胜奖励与重复挂机','First wins and repeat League rewards') }}</summary>
          <p>{{ t('每章按训练家位置记录首胜。未通关时首胜 1.8 倍，此后 0.5 倍；通关后也为 0.5 倍。首领按独立记录结算：基础奖励先乘 1.25，首次全额，未通关重打取 50%，通关后重打取 10%。','First wins are tracked per trainer slot in each chapter. Before clearing, trainers pay 1.8× once, then 0.5×. After clearing they pay 0.5×. Bosses have separate records: base × 1.25, then 100% on first win, 50% on pre-clear repeats, 10% after clearing.') }}</p>
          <p>{{ t('下列为各区联盟首章四位训练家合计，不含首领、增益或跨区折扣。只把首次多出的部分加到开荒预算一次。','Totals below cover the four trainers in the first League chapter, excluding bosses, buffs and regional discounts. Add only the extra amount once to a progression budget.') }}</p>
          <p v-if="firstPay.length && firstPay.every(x=>x.first===firstPay[0].first && x.repeat===firstPay[0].repeat)">{{ tf('每区首章：首次 {first}，重复 {repeat}，一次性多得 {extra}。','First chapter in each region: {first} on first wins, {repeat} on repeats, {extra} extra once.',{first:num(firstPay[0].first),repeat:num(firstPay[0].repeat),extra:num(firstPay[0].first-firstPay[0].repeat)}) }}</p>
          <template v-else>
          <p v-for="row in firstPay" :key="row.region">{{ area(row.region) }} · {{ t('首次','First') }} {{ num(row.first) }} · {{ t('重复','Repeat') }} {{ num(row.repeat) }} · {{ t('一次性差额','One-time extra') }} +{{ num(row.first-row.repeat) }}</p>
          </template>
          <p>{{ t('离线不会主动挑战首领。未通关且未开循环时，遇到首领会回当前章节；只勾联盟时，循环目标可能是联盟首章。另选普通章节会参与轮换。已通关则依次推进联盟各章。','Offline play skips boss challenges. Before clearing, meeting a boss without looping restarts the current chapter. League-only looping may target its first chapter. Adding a normal chapter enables rotation. After clearing, the League advances chapter by chapter.') }}</p>
        </details>
        <details v-if="exp && pre && mode==='offline' && offlineExamples.length" class="pc-details">
          <summary>{{ t('从联盟中途离线，带练速度会变吗？','Does starting midway through a League change offline XP?') }}</summary>
          <p>{{ t('想在未通关联盟的中间章节离线带练，先关闭循环。败退仍可能回到首章。','Turn looping off to train offline midway through an uncleared League. A loss can still reset you to the first chapter.') }}</p>
          <p>{{ tf('Lv.83 满口味焰白酋雷姆一带五，关闭循环，每版各 10 组 × 1 小时。下列为 {a} → {b}。','Lv.83 White Kyurem with max taste and five trainees, looping off. 10 × 1 h per version, {a} → {b}.',{a:source.control,b:source.version}) }}</p>
          <p v-for="row in offlineExamples" :key="row.region">{{ area(row.region) }} · {{ tf('第 {n} 章起步','Start in chapter {n}',{n:row.chapter}) }} · {{ t('单只经验 /h','XP each /h') }} {{ compact(row.before,2) }} → {{ compact(row.after,2) }} ({{ num(row.change,2) }}%)</p>
        </details>
        <details v-if="exp && pre" class="pc-details">
          <summary>{{ t('首次挑战联盟的 15 分钟通关率','First League clears within 15 minutes') }}</summary>
          <p>{{ t('在线每步 1,120 毫秒，每组最多 15 分钟。耗时、到账金币和单只经验取首通成功样本的平均值。到账金币含首胜奖励，不计入挂机时薪。','Online at 1,120 ms per step, up to 15 minutes per run. Time, wallet gold and XP per trainee are averages of successful first clears. Gold includes one-time rewards and is excluded from hourly rankings.') }}</p>
          <p v-for="r in first" :key="r.id">{{ area(r.region) }} · {{ tier(r) }} · Lv.{{ r.level }} · {{ r.ids.map(mon).join(t('、',', ')) }} · {{ r.runs ? num(100*r.success/r.runs,2)+'%' : '—' }} ({{ r.success }}/{{ r.runs }})<template v-if="r.ms != null && r.xp != null"> · {{ num(r.ms/60000,1) }} min<template v-if="r.gold != null"> · {{ tf('到账 {gold} 金币','{gold} wallet gold',{gold:num(r.gold)}) }}</template> · {{ num(r.xp) }} XP</template></p>
        </details>
        <details v-if="activeTab === 'belue'" class="pc-details">
          <summary>{{ t('靛莓果的用途和其他来源','Using Belue Berries and other sources') }}</summary>
          <p>{{ tf('城镇事件最短刷新间隔 {s} 秒。昼夜和天气影响通关速度，掉率随道具池变化。','Town events have a {s} s cooldown. Time and weather can affect speed. Odds depend on the item pool.',{s:rules.townCooldown}) }}</p>
          <p v-if="preOdds && endOdds">{{ tf('关都联盟前单次掉率约 {a}%，全区通关后约 {b}%。','Kanto: {a}% before the League and {b}% after clearing all regions.',{a:num(preOdds*100,2),b:num(endOdds*100,2)}) }}</p>
          <p>{{ t('培育屋每颗蛋消耗 1 颗，异色概率翻倍，最多预存 4 颗。解锁合众且对战塔纪录达到 75 层后，商店每颗 250 BP。弹珠台第 4 档也可获得，权重 2.5。','The Day Care uses one berry per egg to double shiny odds. Store up to four. After unlocking Unova and reaching Battle Tower floor 75, pay 250 BP per berry. Pinball also offers it in tier 4 at weight 2.5.') }}</p>
        </details>
        <details class="pc-details">
          <summary>{{ t('队伍、时段和离线结算','Teams, timing and offline rewards') }}</summary>
          <ul>
            <li>{{ tf('主力非异色，无伙伴或树果增益。满口味为 {n} 点，烈空坐和固拉多加物攻、减特攻，其余相反。','Non-shiny carries with no buddy or berry boosts. Max taste: {n}. Rayquaza and Groudon boost Atk at the cost of Sp. Atk. Others do the reverse.',{n:rules.taste}) }}</li>
            <li>{{ tf('昼 {day}，夜 {night}，均按游戏当地时间。在线两档是固定步长模拟，实际速度受设备、页面和动画影响。','Day {day}, night {night}, in local game time. Online estimates use fixed step times. Actual speed depends on device, screen and animations.',{day,night}) }}</li>
            <li>{{ tf('离线最多 {h} 小时，每步 {ms} 毫秒，每次捕捉事件多用 {s} 秒。经验和道具倍率均为 1。单次升级数不限，仍受地区和 Lv.100 上限约束。离线不会主动挑战首领。','Offline: up to {h} h, {ms} ms per step plus {s} s per capture event. XP and items both use 1×. No separate level-gain limit; regional caps and Lv.100 still apply. Offline play skips boss challenges.',{h:rules.offlineHours,ms:rules.stepMs.offline,s:rules.captureMs/1000}) }}</li>
            <li>{{ tf('全区通关按卡洛斯进度。落后 1、2、3 个及以上地区的金币系数依次为 {rates}。朋友狩猎场取 {n} 种属性的等权均值。','Endgame uses Kalos progress. Gold multipliers for one, two or three or more regions behind: {rates}. Friend Safari averages all {n} types equally.',{rates:rules.behindMoney.join(' / '),n:rules.safariTypes.length}) }}</li>
          </ul>
        </details>
      </template>
      <p v-else>{{ t('没有匹配的实测方案。','No matching samples.') }} <button type="button" class="text-link" @click="reset">{{ t('清除筛选','Reset filters') }}</button></p>
    </div>
  </div>
</template>
<style scoped>
.farm-wrap { --ink: var(--vp-c-text-1); --muted: var(--vp-c-text-2); --paper: var(--vp-c-bg); --line: var(--vp-c-divider); --mark: var(--accent, var(--vp-c-brand-1)); --soft: color-mix(in srgb,var(--mark) 8%,var(--paper)); container-type: inline-size; min-width: 0; color: var(--ink); font-size: 14px; font-variant-numeric: tabular-nums; line-height: 1.55; overflow-wrap: anywhere; }
.farm-controls,.filter-row,.switch,.lineup,.lineup span,.choice,.axis-label { display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; }
.farm-controls { margin:8px 0 6px; gap:8px; }
.farm-controls .more-filters { margin:0; }
.farm-wrap :is(button,select,summary) { color:inherit; font:inherit; cursor:pointer; }
.farm-wrap :is(button,select,summary):focus-visible { outline: 2px solid var(--mark); outline-offset: 3px; }
.farm-wrap select { appearance:auto; min-width:0; max-width:100%; background:var(--paper); border:1px solid var(--line); border-radius:7px; min-height:38px; padding:5px 7px; text-overflow:ellipsis; }
.switch { padding:3px; gap:2px; background:var(--vp-c-bg-soft); border-radius:9px; margin-right:auto; }
.switch button { min-height:34px; padding:5px 12px; line-height:1.3; border-radius:6px; color:var(--muted); }
.switch button[aria-pressed=true] { color:var(--mark); background:var(--paper); font-weight:650; box-shadow:0 1px 4px #0001; }
.farm-wrap summary,.farm-wrap .text-link { color:var(--mark); font-weight:600; padding:8px 0; }
.more-filters[open] { flex-basis:100%; }
.filter-row { padding:8px 0; }
.filter-row label { display:flex; align-items:center; gap:6px; }
.context,.meta,.axis-label,.choice span,.farm-wrap dt,.farm-wrap .pc-details { color: var(--muted); }
.context { margin-bottom:12px; }
.chart { min-width:0; }
.axis-label,.choice { justify-content:space-between; gap:4px 10px; }
.axis-label.bottom { justify-content:flex-end; }
.axis-label b { font-weight:600; color:var(--ink); }
.axis-label.bottom { margin:0 0 10px; }
.axis-label span,.row-name small { font-size:13px; }
.yield-map {
  --map-ink:#173853; --map-muted:#405e75; --map-pin:#0c7882; --map-ruby:#ad243b;
  --sky:#dff4fe; --haze:#f5fcff; --glow:#fff2ce; --outline:#cadfe9;
  position:relative; isolation:isolate; margin:10px 0 15px; border-radius:14px; overflow:hidden;
  color:var(--map-ink); background:linear-gradient(170deg,var(--sky),var(--haze) 58%,var(--glow));
  box-shadow:inset 0 0 0 1px var(--outline),0 3px 0 color-mix(in srgb,var(--outline) 45%,transparent);
}
.yield-map::before {
  content:''; position:absolute; inset:auto 0 0; height:17%; z-index:-1; pointer-events:none;
  background:url('../assets/farming-horizon.svg') center bottom / 100% 290% no-repeat; opacity:.8;
}
:global(.dark .farm-wrap .yield-map) {
  --map-ink:#ecf7ff; --map-muted:#bdcfde; --map-pin:#5ce1cf; --map-ruby:#b42c4a;
  --sky:#152943; --haze:#1b344a; --glow:#3a3e46; --outline:#33556e;
}
:global(.dark .farm-wrap .yield-map::before) { opacity:.32; }
.yield-map .axis-label { padding:12px 16px 0; margin:0; color:var(--map-muted); }
.yield-map .axis-label b { display:inline-flex; align-items:center; gap:6px; color:var(--map-ink); font-size:14px; font-weight:700; }
.yield-map .axis-icon { width:18px; height:18px; color:var(--map-pin); }
.yield-map .axis-label.bottom { padding:0 12px 10px; }
.yield-map .axis-label.bottom b { padding:3px 8px; font-size:13px; background:var(--haze); border-radius:6px; }
.map-picker { position:relative; display:inline-flex; gap:9px; align-items:center; max-width:100%; }
.map-picker::after { content:''; width:6px; height:6px; border:solid var(--mark); border-width:0 2px 2px 0; transform:translateY(-2px) rotate(45deg); }
.map-picker:focus-within { outline:2px solid var(--mark); outline-offset:2px; }
.farm-wrap .map-picker select { position:absolute; inset:0; opacity:0; width:100%; height:100%; cursor:pointer; }
.plot {
  position:relative; isolation:isolate; width:100%;
  --pin:var(--map-pin);
  --guide:color-mix(in srgb,var(--map-muted) 72%,var(--sky));
}
.plot svg { display:block; width:100%; height:100%; overflow:visible; }
.plot text { font-size:13px; fill:var(--map-muted); font-variant-numeric:tabular-nums; stroke:var(--haze); stroke-width:3px; paint-order:stroke; }
.gridline { stroke:var(--map-muted); stroke-width:1; opacity:.2; stroke-dasharray:3 4; }
.axis-base { stroke:var(--map-ink); stroke-width:1.6; fill:none; }
.scale-tools { display:flex; align-items:center; justify-content:space-between; gap:6px 12px; flex-wrap:wrap; padding:12px 14px 0; font-size:13px; font-weight:600; }
.scale-switch { display:inline-flex; padding:3px; border-radius:8px; background:color-mix(in srgb,var(--map-muted) 12%,transparent); }
.scale-switch button { min-height:34px; padding:6px 10px; border-radius:6px; font-weight:600; color:var(--map-muted); }
.scale-switch button[aria-pressed=true] { color:var(--map-ink); background:var(--haze); box-shadow:0 1px 4px #24334420; }
.scale-switch button:focus-visible { outline:2px solid var(--mark); }
.scale-note { font-weight:600; }
.yield-map .axis-label b { color:var(--map-pin); }
.yield-map .axis-label.bottom b { color:#89520d; }
:global(.dark .farm-wrap .yield-map .axis-label.bottom b) { color:#ffcd72; }
.map-title,.map-alt { display:block; }
.map-title { word-break:keep-all; overflow-wrap:anywhere; }
.map-numbers { display:flex; align-items:center; gap:4px; font-size:12px; font-weight:550; line-height:16px; white-space:nowrap; }
.map-numbers span:first-child { color:var(--map-pin); }
.map-numbers span:last-child { color:#89520d; }
:global(.dark .farm-wrap .map-numbers span:last-child) { color:#ffcd72; }
.marker[aria-pressed=true] .map-numbers span { color:#fff !important; }
.map-alt { font-weight:500; font-size:12px; line-height:14px; }
.map-numbers span + span { border-inline-start:1px solid color-mix(in srgb,currentColor 35%,transparent); padding-inline-start:4px; }
.marker.lane-label .map-numbers { justify-content:flex-start; }
.farm-wrap .marker { text-align:left; }
.farm-wrap .marker .marker-place { background:color-mix(in srgb,var(--haze) 84%,transparent); border-radius:5px; line-height:16px; }
.farm-wrap .marker.lane-label { justify-content:flex-start; }
@container (max-width:620px) {
  .scale-tools { padding:9px 8px 0; }
  .scale-switch button { padding:6px; }
  .map-numbers { font-size:12px; gap:4px; }
}
.trace { color:var(--pin); }
.trace line { stroke:var(--guide); stroke-width:1; stroke-linecap:round; }
.trace.lit { color:var(--ink); }
.trace.chosen { color:var(--map-ruby); }
.trace.chosen line,.trace.lit line { stroke:currentColor; stroke-width:1.5; }
.trace .pin { fill:currentColor; stroke:var(--haze); }
.trace.chosen .pin { stroke:white; }
.trace .halo { fill:currentColor; opacity:.22; pointer-events:none; }
.trace .target { fill:transparent; cursor:pointer; }
.farm-wrap .marker {
  position:absolute; display:flex; transform:translate(-50%,-50%);
  box-sizing:border-box; padding:3px 4px; background:transparent; cursor:pointer;
  color:var(--map-ink); font-size:13px; white-space:normal; line-height:17px;
}
.marker-place {
  min-width:0; max-width:100%; font-weight:650; text-wrap:balance; padding:2px 3px;
  text-shadow:0 1px 2px var(--haze),0 0 4px var(--haze),0 0 6px var(--haze);
}
.marker.lane-label .marker-place { text-align:left; }
.farm-wrap .marker.lit .marker-place { text-decoration:underline; text-underline-offset:3px; }
.farm-wrap .marker[aria-pressed=true] .marker-place {
  background:var(--map-ruby); color:#fff; text-shadow:none; border-radius:6px; font-weight:700;
  box-shadow:0 2px 0 #701a35,0 3px 7px #59233525;
}
.farm-wrap .marker:focus-visible { outline:2px solid var(--mark); outline-offset:1px; border-radius:4px; }
@media (prefers-reduced-motion:no-preference) {
  .marker,.trace { transition:color .14s ease; }
}
.farm-wrap .selection {
  padding:14px 18px; margin:12px 0 0; border-color:var(--keyline);
  scroll-margin-top:calc(var(--vp-nav-height,64px) + 106px);
}
.selection:focus-visible { outline:2px solid var(--mark); outline-offset:2px; }
.farm-wrap .team-picker { padding:0 12px; min-height:36px; border-radius:6px; font-weight:650; background:var(--soft); font-size:13px; }
.team-picker:hover { box-shadow:inset 0 0 0 1px var(--keyline); }
.team-grid .inline-rate { display:none; }
.setup { display:flex; flex-wrap:wrap; align-items:baseline; gap:3px 12px; margin:5px 0 10px; color:var(--muted); font-size:13px; }
.sample { margin-left:auto; }
.instructions { display:flex; flex-wrap:wrap; gap:2px 8px; margin-top:8px; color:var(--ink); }
.instructions:empty { display:none; }
.farm-wrap .version-note { margin:6px 0 12px; font-size:13px; line-height:1.5; color:var(--muted); }
.farm-wrap .choice { align-items:center; }
.choice strong { font-size:19px; }
.map-picker { min-height:38px; color:var(--mark); }
.lineup { gap:4px 16px; margin-top:6px; }
.lineup span { gap:4px; }
.farm-wrap .measures { display:flex; flex-wrap:wrap; gap:8px 32px; margin:8px 0; }
.farm-wrap :is(dt,dd) { margin:0; padding:0; }
.region-pay select { max-width:100%; padding:4px 8px; color:inherit; background:var(--paper); border:1px solid var(--vp-c-divider); border-radius:6px; }
.regional-grid { display:grid; grid-template-columns:5em repeat(3,minmax(0,1fr)); gap:6px 14px; padding:10px 0; border-bottom:1px solid var(--vp-c-divider); font-size:13px; }
.regional-grid small { display:block; color:var(--vp-c-text-2); }
.regional-grid > small { grid-column:2/-1; }
.regional-grid b { white-space:nowrap; }
@media(max-width:760px){ .regional-grid { grid-template-columns:1fr; } .regional-grid > small { grid-column:1; } .regional-grid span small { display:inline-block; min-width:7em; } }
.farm-wrap dd { font-size:18px; font-weight:650; }
.measures dd { white-space:nowrap; }
.farm-wrap .measures div:first-child dd { color:var(--mark); }
.farm-wrap .selection .tradeoff { margin:6px 0; color:var(--mark); }
.farm-wrap .pc-details { padding:0; margin:0; background:transparent; border:0; border-top:1px solid var(--line); border-radius:0; }
.farm-wrap .pc-details summary { padding:12px 0; margin:0; color:var(--ink); }
.farm-wrap .pc-details summary:hover { color:var(--mark); }
.farm-wrap .selection .pc-details { margin-top:8px; }
.farm-wrap .selection .pc-details summary { padding:8px 0 0; color:var(--mark); }
.farm-wrap .pc-details p { margin:6px 0; line-height:1.6; }
.farm-wrap .condition,.farm-wrap .tradeoff { font-size:14px; color:var(--muted); margin:6px 0 10px; line-height:1.5; }
.team-grid { display:grid; grid-template-columns:minmax(165px,2fr) repeat(2,minmax(75px,1fr)) minmax(115px,1.35fr) minmax(76px,1fr); margin:10px 0 8px; }
.team-grid.money { grid-template-columns:2fr 1.4fr 1fr; }
.team-grid.resource { grid-template-columns:2fr 1fr 1fr 1fr; }
.team-grid.both.no-rate { grid-template-columns:2fr 1fr 1fr 1.35fr; }
.team-grid.money.no-rate { grid-template-columns:2fr 1.4fr; }
.team-grid.resource.no-rate { grid-template-columns:2fr 1fr 1fr; }
.team-grid > * { display:grid; grid-column:1/-1; grid-template-columns:subgrid; text-align:right; align-items:center; padding:6px 10px; gap:4px; border-bottom:1px solid var(--line); }
.team-head { color:var(--muted); font-size:13px; }
.team-grid > * > :first-child { text-align:left; }
.team-grid button:is(:hover,[aria-pressed=true]) { background:var(--soft); }
.team-grid button[aria-pressed=true] { box-shadow:inset 3px 0 var(--mark); }
.team-grid button[aria-pressed=true] .best { color:var(--mark); font-weight:700; }
.team-name { display:flex; align-items:center; gap:4px; }
.team-name img { width:32px; height:32px; }
.team-name img+img { margin-left:-9px; }
.team-name small { display:block; color:var(--muted); font-size:13px; }
.notes { border-top:1px solid var(--line); }
.clear-rate { font-variant-numeric:tabular-nums; }
.team-grid button .clear-rate { color:color-mix(in srgb,var(--ink) 55%,#0a9287); font-weight:650; }
.team-grid .team-head { background:color-mix(in srgb,var(--vp-c-bg-soft) 65%,transparent); border-radius:6px 6px 0 0; }
.team-grid button[aria-pressed=true] { background:linear-gradient(90deg,var(--soft),color-mix(in srgb,var(--soft) 52%,transparent)); }
.ranking { margin-bottom:12px; }
.ranking button { width:100%; display:grid; align-items:center; grid-template-columns:minmax(124px,26%) 1fr minmax(88px,auto); gap:12px; text-align:left; padding:8px; border-block-end:1px solid var(--line); }
.ranking button:is(:hover,[aria-pressed=true]) { background: var(--soft); }
.row-name small { display:block; color:var(--muted); }
.ranking b { text-align:right; }
.track,.track i { display:block; height:9px; border-radius:5px; background:var(--line); }
.track i { background:var(--muted); }
.ranking [aria-pressed=true] .track i { background:var(--mark); }
@container (max-width:620px) {
  .switch { flex-basis:100%; flex-wrap:nowrap; margin:0; }
  .switch button { flex:1 1 auto; padding:5px 4px; min-height:39px; font-size:13px; }
  .farm-controls select { font-size:13px; min-height:40px; }
  .axis-label { font-size:13px; }
  .farm-wrap .marker { letter-spacing:-.2px; padding:1px 2px; }
  .marker-place { padding:2px 3px; }
  .yield-map .axis-label { padding:10px 8px 0; }
  .yield-map .axis-label b { font-size:13px; }
  .yield-map .axis-label.bottom { padding:0 7px 8px; }
  .yield-map::before { height:10%; background-size:190% 290%; background-position:55% bottom; }
  .map-picker strong { font-size:16px; }
  .farm-wrap .selection { padding:10px; }
  .setup { gap:2px 10px; margin-top:8px; }
  .sample { margin:0; }
  .farm-wrap .measures { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
  .farm-wrap dt, .instructions { font-size:13px; }
  .farm-wrap .lineup { gap:2px 10px; }
  .map-picker { min-height:32px; }
  .team-grid.both,.team-grid.both.no-rate { grid-template-columns:minmax(65px,1.3fr) repeat(3,minmax(0,1fr)); }
  .team-grid.resource,.team-grid.resource.no-rate { grid-template-columns:minmax(92px,1.4fr) 1fr 1fr; }
  .team-grid.money,.team-grid.money.no-rate { grid-template-columns:minmax(96px,1.5fr) 1fr; }
  .team-grid > * { padding:7px 4px; font-size:13px; gap:3px; }
  .team-grid > * > .clear-rate { grid-column:1/-1; color:var(--muted); font-size:13px; line-height:1.2; }
  .team-grid .team-head > .clear-rate { display:none; }
  .team-name img { display:none; }
  .team-grid button .team-name { font-size:13px; }
  .team-grid button .team-name span { line-height:1.36; }
  .team-grid button .team-name small { margin:2px 0; }
  .team-name small { font-size:13px; }
  .team-grid > button > .clear-rate::before { content:attr(data-caption); }
  .team-grid > button > span:not(.team-name) { white-space:normal; }
  .filter-row label { max-width:100%; }
  .axis-label.bottom { margin-bottom:5px; }
  .farm-wrap .measures { gap:8px 12px; }
  .farm-wrap dd { font-size:16px; }
  .ranking button { grid-template-columns:minmax(102px,36%) 1fr minmax(70px,auto); gap:8px; padding-inline:3px; }
}
@container (max-width:480px) {
  .team-grid.both,.team-grid.both.no-rate { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .team-grid.resource,.team-grid.resource.no-rate { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .team-grid.money,.team-grid.money.no-rate { grid-template-columns:minmax(0,1fr); }
  .team-grid .team-head > :first-child,.team-grid > button > .clear-rate { display:none; }
  .team-grid > * { padding:7px; gap:4px 6px; text-align:center; line-height:1.3; }
  .team-grid .team-name { grid-column:1/-1; flex-wrap:wrap; gap:0 6px; font-weight:650; }
  .team-grid button .team-name small { display:inline-block; font-size:12px; font-weight:500; margin:0 0 0 6px; }
  .team-grid button .team-name .inline-rate { margin:0 0 0 auto; }
  .team-grid > button > span:not(.team-name) { white-space:nowrap; }
  .team-grid button .best { font-weight:700; }
}
@supports not (grid-template-columns:subgrid) {
  .team-grid { display:block; }
  .team-grid > * { width:100%; grid-template-columns:inherit; }
}
</style>
