<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { withBase } from 'vitepress';
import farmingData from '../../data/farming-0.6.29.json';
import care from '../../data/farming-day-care.json';
import { farmingTab, syncFarmingTabFromUrl } from '../utils/pageContext';
import { useLocale } from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import { routeJapanese } from '../utils/ja-route.mjs';
import { farmLabelColumn, farmingAxis, placeFarmLabels } from '../utils/farmingScatter';
import { pokemonSpriteUrl } from '../utils/sprite';
import PokemonSlot from './PokemonSlot.vue';
const { t, tf, isEn, pokeName, localePath } = useLocale();
const { jaRouteTerm } = routeJapanese(useDomainI18n().trTerm);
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
  return tf('联盟：到账 {cash}/h，单只经验 {xp}/h。','League: {cash} wallet gold/h, {xp} XP per trainee/h.', {cash:compact(m.direct.mean),xp:compact(m.xp.mean)}, 'リーグでは毎時{cash}コイン、1匹あたり経験値{xp}。') + (gap>0 ? tf(' 比本区最高到账少 {gap}/h。',' {gap}/h below the best wallet rate.',{gap:compact(gap)}, ' この地方の最高収入より毎時{gap}少なめ。') : '');
}
const firstPay = computed(() => farmingData.firstPay.filter(r => !region.value || r.region === region.value));
const spot = (v:{label:string[],daytime:string,league:boolean}) => loc(v.label) + (v.league ? '' : ' · ' + (v.daytime === 'night' ? t('夜','Night', '夜') : t('昼','Day', '昼')));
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
const loc = (names: string[]) => t(names[0], names[1], jaRouteTerm(names[0]));
const area = (k: string) => loc(regions[k as keyof typeof regions]);
const mon = (id: number) => id === 64602 ? t('焰白酋雷姆','White Kyurem', 'ホワイトキュレム') : pokeName(id);
const tier = (r: Pick<Route,'tier'>) => r.tier === 'full' ? t('Rank 5 满口味','Rank 5, max taste', 'ランク5・味の好み最大') : 'Rank 0';
const num = (v: number, digits = 0) => v.toLocaleString(t('zh-CN', 'en-US', 'ja-JP'), {maximumFractionDigits:digits});
const compact = (v: number, digits = 1) => {
  if (v >= 10000 && !isEn.value) return num(v / 10000, digits) + '万';
  if (v >= 1000000) return num(v / 1000000, digits) + 'M';
  if (v >= 1000 && isEn.value) return num(v / 1000, digits) + 'k';
  return num(v,2);
};
const slots = (r: Route) => r.trainees.length ? tf('{a}带{b}','{a} + {b} trainees',{a:r.ids.length,b:r.trainees.length}, '主力{a}匹＋育成{b}匹') : t('六人队','Full team', '6匹編成');
const supportRank = ref(0);
const targetBerry = ref<keyof typeof care.seekMinutes>('belue-berry');
const berryNames = computed(() => ({
  'berry-oran':t('橙橙果','Oran','オレン'), 'berry-pecha':t('桃桃果','Pecha','モモン'),
  'berry-sitrus':t('文柚果','Sitrus','オボン'), 'belue-berry':t('靛莓果','Belue','ベリブ'),
  'cheri-berry':t('樱子果','Cheri','クラボ'), 'pinap-berry':t('凰梨果','Pinap','パイル'),
  'golden-razz-berry':t('金色蔓莓果','Golden Razz','きんのズリ'), 'bluk-berry':t('墨莓果','Bluk','ブリー'),
  'nanab-berry':t('蕉香果','Nanab','ナナ'), 'enigma-berry':t('谜芝果','Enigma','ナゾ'),
  'lansat-berry':t('兰萨果','Lansat','サン'), 'rowap-berry':t('雾莲果','Rowap','レンブ'),
  'pomeg-berry':t('榴石果','Pomeg','ザロク'), 'starf-berry':t('星桃果','Starf','スター')
}));
function duration(minutes:number) {
  const h = Math.floor(minutes/60), m = minutes%60;
  return [h && h+t('小时','h','時間'), m && m+t('分','m','分')].filter(Boolean).join(' ');
}
const supportRows = computed(() => {
  const berryKey = targetBerry.value;
  const bonus = (mult:number) => '+' + Math.round(mult*100) + '%';
  const row = (label:string, value:(r:number)=>string) => ({
    label, base:value(supportRank.value), boosted:value(supportRank.value+1)
  });
  return [
    row(mon(531)+' · '+t('全体经验','All XP','全タイプ経験値'), r=>bonus(care.xp[r])),
    row(t('匹配属性经验','Matching type XP','一致タイプ経験値'),r=>bonus(care.typeXp[r])),
    row(mon(132)+' ★ · '+t('异色概率','Shiny odds','色違い確率'),r=>'×'+care.shiny[r]),
    row(mon(113)+' · '+t('孵化 / 双蛋','Hatch / twins','ふか / 双子'),r=>duration(care.hatch[r])+' / '+care.twins[r]+'%'),
    row(mon(241)+' · '+t('出生上限','Hatch level cap','ふか時の上限'),r=>'Lv.'+care.level[r]),
    row(mon(357)+' · '+t('加速果效果','Berry time saved','きのみの短縮効果'),r=>bonus(care.juice[r])),
    row(mon(52)+' · '+t('金币','Gold','コイン'),r=>num(care.gold[r])+' /h'),
    row(mon(108)+' · '+t('神奇糖果','Rare Candy','ふしぎなアメ'),r=>duration(care.rareHours[r]*60)),
    row(mon(684)+' · '+t('经验糖果','Exp. Candy','けいけんアメ'),r=>compact(care.candyXP[r])+' XP / '+duration(care.candyMinutes[r])),
    row(mon(50)+' · '+t('晶洞','Geode','ジオード'),r=>duration(care.geodeHours[r]*60)),
    row(mon(263)+' · '+t('随机树果','Random berry','ランダムなきのみ'),r=>duration(care.findMinutes[r])),
    row(care.seekers[berryKey].map(mon).join(' / ')+' · '+berryNames.value[berryKey],r=>duration(care.seekMinutes[berryKey][r]))
  ];
});

const dayName = (r: Route) => r.daytime === 'night' ? t('夜','Night', '夜') : t('昼','Day', '昼');
const locationLabel = (r: Route) => [area(r.region),loc(r.label)].join(' ');
const mapName = (r: Route) => {
  const branch = r.chapter === 84 ? (r.daytime==='night' ? t('黑色市','Black City', 'ブラックシティ') : t('白森林','White Forest', 'ホワイトフォレスト')) : '';
  return [locationLabel(r),r.end===r.chapter ? dayName(r) : '',branch].filter(Boolean).join(' · ');
};
const name = (r: Route) => [mapName(r),r.ids.length===6 ? '' : r.ids.map(mon).join(' + '),slots(r),tier(r)].filter(Boolean).join(' · ');
const money = computed(() => t('金币（含道具）','Gold incl. items', 'コイン（売却分込み）'));
const resource = computed(() => {
  if (exp.value) return alt.value ? t('全队经验','Party XP', 'チーム経験値') : t('单只经验','XP per trainee', '1匹あたりの経験値');
  if (gold.value) return t('到账金币','Wallet gold', '直接入手コイン');
  return `${berry.value ? t('靛莓果','Belue', 'ベリブのみ') : t('灵魂','Souls', 'たましい')} · ${alt.value ? t('实掉','observed', '実測') : t('期望','expected', '期待値')}`;
});
const views = computed((): {id:View;label:string}[] => {
  const short = exp.value ? t('经验','XP', '経験値') : gold.value ? t('到账','Wallet', '直接入手') : berry.value ? t('靛莓果','Belue', 'ベリブのみ') : t('灵魂','Souls', 'たましい');
  const only = (x:string) => t(`只看${x}`,`${x} only`, `${x}だけ`);
  if (gold.value) return [
    {id:'both',label:t('金币对比','Compare gold', 'コインを比較')},
    {id:'money',label:t('含道具','With items', '売却分込み')},
    {id:'resource',label:t('只看到账','Wallet only', '直接入手のみ')},
  ];
  return [{id:'both',label:short+' + '+t('金币','gold', 'コイン')},
    {id:'resource',label:only(short)}, {id:'money',label:only(t('金币','Gold', 'コイン'))}];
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
const rateLabel = computed(() => t('通关率','Clear rate', 'クリア率'));
const compareNote=computed(()=>{
  if(!(league.value || safari.value) || view.value==='money')return '';
  const solo=selected.value?.ids.length===1?selected.value:compare.value.find(r=>r.ids.length===1);
  const pair=compare.value.find(r=>r.ids.length===2);
  if(!solo||!pair||!sameHours.value||selected.value?.ids.length===3)return '';
  const a=solo[mode.value],b=pair[mode.value];
  if(a.n!==b.n || a.seeds.join()!==b.seeds.join())return '';
  if(a.leagueClears===0)return t('这组单带样本未通关。','This solo team recorded no clears.', 'この主力1匹の編成は実測でクリアできませんでした。');
  if(!b.partyXp.mean||!a.xp.mean)return '';
  const gain=(ratio:number)=>num(Math.abs(ratio-1)*100,1)+'%';
  if(a.partyXp.mean<=0)return '';
  const total=a.partyXp.mean/b.partyXp.mean,each=b.xp.mean/a.xp.mean;
  if(total>1 && each>1)return tf('{lead} 单带时全队经验多 {total}，双带时每只多 {each}。','Solo {lead} gives {total} more party XP. Two carries give {each} more XP per trainee.',{lead:mon(solo.ids[0]),total:gain(total),each:gain(each)}, '{lead}単独ならチーム経験値が{total}多く、主力2匹なら1匹あたり{each}多くなります。');
  if(total<=1 && each>1)return tf('双带的单只经验多 {each}，全队经验多 {total}。','Two carries give {each} more XP per trainee and {total} more party XP.',{each:gain(each),total:gain(1/total)}, '主力2匹なら1匹あたり{each}、チーム全体で{total}多くなります。');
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
  if (!sameTeam.value) return exp.value ? t('联盟前','Pre-League', 'リーグ制覇前') : t('每小时收益','Hourly yields', '1時間あたりの収入');
  if (!featured.value.some(whiteSolo)) return t('按各地点实测阵容比较','Teams shown by location', '各場所で実測した編成を比較');
  if (!allMatched.value) return t('焰白酋雷姆 1 带 5，其他阵容单独标注','White Kyurem + 5 unless noted', '基本はホワイトキュレム1匹で5匹を育成。ほかの編成は個別に表示');
  return t('满配焰白酋雷姆 1 带 5','Maxed White Kyurem + 5 trainees', '育成済みホワイトキュレムで5匹を育成');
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
const sampleSize = (r:Route) => tf('{n} 组 × 1 小时','{n} × 1 h',{n:r[mode.value].n}, '{n}組 × 1時間');
function teamSummary(r:Route) {
  const m = r[mode.value];
  return [
    name(r), sampleSize(r),
    view.value==='money' ? '' : t('单只经验 /h','XP each /h', '個別経験値/時') + ' ' + num(m.xp.mean),
    view.value==='money' ? '' : t('全队经验 /h','Party XP /h', '合計経験値/時') + ' ' + num(m.partyXp.mean),
    view.value==='resource' ? '' : money.value + ' /h ' + num(x(r)),
    showRate.value ? rateLabel.value + ' ' + rateText(r) : ''
  ].filter(Boolean).join(' · ');
}
const chapterLabel = (r:Route) => tf('第 {ch} 章','Ch. {ch}',{ch:r.chapter===r.end?r.chapter:r.chapter+'–'+r.end}, '第{ch}章');
const labelFor = (r:Route) => [name(r),view.value==='resource'?'':`${money.value} ${num(x(r))}`,view.value==='money'?'':`${resource.value} ${num(y(r),drops.value?2:0)}`].filter(Boolean).join(' · ');
const extent = (v: Range) => `${num(v.min,2)}–${num(v.max,2)}`;
const clockLabel=(n:number)=>`${String(n).padStart(2,'0')}:00`;
const night=`${clockLabel(rules.phases[2])}–${clockLabel(rules.phases[0])}`;
const day=`${clockLabel(rules.phases[1])}–${clockLabel(rules.phases[2])}`;
</script>
<template>
  <div class="farm-wrap">
    <div class="farm-controls">
      <div class="switch" role="group" :aria-label="t('展示指标','Displayed metrics', '表示項目')">
        <button v-for="v in views" :key="v.id" type="button" :aria-pressed="view===v.id" @click="chooseView(v.id)">{{ v.label }}</button>
      </div>
      <select v-model="mode" :aria-label="t('结算方式','Mode', '集計方法')">
        <option value="standard">{{ t('在线模拟 · 1120 ms','Online model · 1120 ms', 'オンライン想定・1120 ms') }}</option>
        <option value="fast">{{ t('快速模拟 · 650 ms','Fast model · 650 ms', '高速想定・650 ms') }}</option>
        <option value="offline">{{ t('离线','Offline', 'オフライン') }}</option>
      </select>
      <details class="more-filters">
        <summary>{{ t('筛选','Filters', '絞り込み') }}{{ [region ? area(region) : '',pre?t('联盟前','Pre-League', 'リーグ制覇前'):'',rank ? (rank==='full'?'R5':'R0'):''].filter(Boolean).map(v=>' · '+v).join('') }}</summary>
        <div class="filter-row">
          <label v-if="!gold && view!=='money'">{{ t('指标','Metric', '指標') }}
            <select v-model="alt" :aria-label="t('统计口径','Measure', '集計基準')">
        <option :value="false">{{ exp ? t('单只经验','XP per trainee', '1匹あたりの経験値') : t('期望产量','Expected drops', '期待獲得数') }}</option>
        <option :value="true">{{ exp ? t('全队经验','Party XP', 'チーム経験値') : t('实际掉落','Observed drops', '実際のドロップ数') }}</option>
      </select>
          </label>
          <label v-if="exp">{{ t('进度','Progress', '進行状況') }}<select v-model="pre"><option :value="false">{{ t('全区通关','All Leagues cleared', '全地方クリア') }}</option><option :value="true">{{ t('本区联盟前','Pre-League', 'この地方のリーグ制覇前') }}</option></select></label>
          <label v-if="!ghosts">{{ t('地区','Region', '地方') }}<select v-model="region"><option value="">{{ t('全部','All', 'すべて') }}</option><option v-for="k in choices" :key="k" :value="k">{{ area(k) }}</option></select></label>
          <label>{{ t('培养','Investment', '育成度') }}<select v-model="rank"><option value="">{{ t('全部','All', 'すべて') }}</option><option value="r0">Rank 0</option><option v-if="!pre" value="full">{{ t('Rank 5 满口味','Rank 5, max taste', 'ランク5・味の好み最大') }}</option></select></label>
          <button type="button" class="text-link" @click="reset">{{ t('清除筛选','Reset filters', '絞り込みを解除') }}</button>
        </div>
      </details>
    </div>
    <div ref="chart" class="chart">
      <template v-if="selected && stats">
        <p class="version-note">
          {{ tf('时薪与排名来自 {version}，{current} 未复测。','Hourly rates and rankings are from {version}, untested in {current}.',{version:source.version,current:care.version}, '時給・順位は {version} の実測値です。{current} では未検証です。') }}
          <template v-if="exp"> {{ t('不含培育屋经验。重复捕获经验已调整，联盟训练家经验加成仅在首通前生效。','Day Care XP is separate. Duplicate catch XP changed. League trainer XP bonuses now end at the first clear.', '育て屋の経験値は含みません。重複捕獲時の経験値が変わり、リーグのトレーナー戦の経験値ボーナスは初制覇までです。') }}</template>
          <template v-else-if="gold"> {{ t('不含首胜奖励和培育屋收入。','Excludes first-win bonuses and Day Care earnings.', '初勝利報酬と育て屋の収入は含みません。') }}</template>
        </p>
        <section ref="selection" class="pc-panel selection" tabindex="-1" aria-live="polite"
          :aria-label="t('当前挂机方案','Selected farming route', '選択中の周回プラン')">
          <div class="choice">
            <label class="map-picker">
              <strong>{{ mapName(selected) }}</strong>
              <select :value="selected.chapter" :aria-label="t('切换地点','Choose map', '場所を変更')" @change="chooseChapter">
                <option v-for="r in leaders" :key="r.chapter" :value="r.chapter">{{ chapterLabel(r) }} · {{ locationLabel(r) }}</option>
              </select>
            </label>
            <label v-if="alternatives.length>1" class="map-picker team-picker">
              {{ t('切换方案','Change setup', 'プランを変更') }}
              <select :value="selected.id" @change="chooseAlternative">
                <option v-for="r in alternatives" :key="r.id" :value="r.id">{{ teamLabel(r) }}</option>
              </select>
            </label>
          </div>
          <div class="setup">
            <span>{{ chapterLabel(selected) }}</span>
            <span v-if="selected.chapter===selected.end">{{ selected.daytime==='night' ? night : day }}</span>
            <span>{{ pre ? t('本区联盟前','Pre-League', 'この地方のリーグ制覇前') : t('全区通关','All Leagues cleared', '全地方クリア') }}</span>
            <span>Lv.{{ selected.level }} · {{ tier(selected) }}</span>
            <span v-if="selected.trainees.length">{{ t('带练位','Trainees', '育成枠') }} Lv.5</span>
            <span v-if="safari">{{ tf('{n} 种属性平均','Average over {n} types',{n:rules.safariTypes.length}, '{n}タイプの平均') }}</span>
            <span v-if="sameHours" class="sample">{{ sampleSize(selected) }}</span>
          </div>
          <template v-if="compare.length>1">
            <div class="team-grid" :class="[view, { 'no-rate': !showRate }]">
              <div class="team-head">
                <span>{{ t('主力','Carries', '主力') }}</span>
                <span v-if="view!=='money'">{{ t('单只经验 /h','XP each /h', '個別経験値/時') }}</span>
                <span v-if="view!=='money'">{{ t('全队经验 /h','Party XP /h', '合計経験値/時') }}</span>
                <span v-if="view!=='resource'">{{ t('含道具金币 /h','Gold incl. items /h', '売却込₽/時') }}</span>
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
              <div v-if="drops && view!=='money'"><dt>{{ alt?t('期望产量','Expected drops', '期待獲得数'):t('实际掉落','Observed drops', '実際のドロップ数') }} /h</dt><dd>{{ num(berry ? (alt?stats.berryExpected.mean:stats.berry.mean) : (alt?stats.soulExpected?.mean??0:stats.souls.mean),2) }}</dd></div>
              <div v-if="view!=='resource'"><dt>{{ money }} /h</dt><dd>{{ compact(x(selected),2) }}</dd></div>
              <div v-if="view!=='resource' && !(gold && view==='both') && stats.sales"><dt>{{ t('到账金币','Wallet gold', '直接入手コイン') }} /h</dt><dd>{{ compact(stats.direct.mean,2) }}</dd></div>
              <div v-if="view!=='resource' && stats.sales"><dt>{{ t('可售道具折价','Item resale value', '売却可能な道具の換金額') }} /h</dt><dd>{{ compact(stats.sales,2) }}</dd></div>
            </dl>
            <p v-if="(league || safari) && clearRate(selected) != null" class="condition">{{ rateLabel }} {{ rateText(selected) }}</p>
          </template>
          <div class="instructions">
            <span v-if="mode==='fast'">{{ t('650 ms 仅用于模拟，游戏内没有此固定档位。','650 ms is a simulation setting only.', '650 msはシミュレーション専用です。ゲーム内にこの固定速度はありません。') }}</span>
            <span v-if="league && pre">{{ t('从联盟首章开始，只开联盟循环。仅统计已领首胜且整小时未首通的样本。','Start at the first League chapter and loop only the League. Samples cover full hours after first rewards and before a clear.', 'リーグ初章からリーグのみ周回。初勝利報酬を受け取り済みで、1時間の間に初制覇しなかった試行のみ集計。') }}</span>
            <span v-else-if="selected.end>selected.chapter">{{ t('从联盟首章开始，只开联盟循环。','Start at the first League chapter and loop only the League.', 'リーグ初章からリーグのみ周回。') }}</span>
            <span v-else-if="berry">{{ t('集齐本区 8 枚徽章后，循环本章刷城镇事件。','Collect all eight regional badges, then loop this chapter for town events.', 'この地方のバッジを8個集めてから、この章を周回して町のイベントを狙います。') }}</span>
            <span v-else-if="ghosts">{{ tf('先收服指定的 {n} 种幽灵，再击败神奥野生幽灵。','Catch the {n} required Ghost types, then defeat wild Ghosts in Sinnoh.',{n:soul.caught.length}, '指定のゴーストタイプ{n}種を捕まえてから、シンオウの野生ゴーストタイプを倒します。') }}</span>
            <span v-else-if="!safari">{{ t('只勾选本章循环。','Loop only this chapter.', 'この章だけ周回対象にします。') }}</span>
            <span v-if="compare.length>1 && view!=='resource' && stats.sales">{{ tf('每小时到账 {cash}，道具折价 {items}。','Per hour you get {cash} wallet gold and {items} in item value.',{cash:compact(stats.direct.mean,2),items:compact(stats.sales,2)}, '毎時{cash}コインを直接入手、道具の換金額は{items}。') }}</span>
            <span v-if="view!=='resource' && stats.sales">{{ t('道具出售后才到账。','Sell items to collect their value.', '道具の分は売却後に受け取れます。') }}</span>
            <span v-if="ghosts && view!=='money' && y(selected)>0">{{ tf('按此速度集齐 {n} 颗约需 {h} 小时。','At this rate, {n} souls take about {h} hours.',{n:soul.need,h:num(soul.need/y(selected),1)}, 'このペースなら{n}個集めるのに約{h}時間。') }}</span>
            <span v-if="outsideChart">{{ t('下图未列出当前方案。','The chart below excludes this selection.', '選択中のプランは下のグラフの対象外です。') }}</span>
          </div>
          <details v-if="ghosts" class="pc-details">
            <summary>{{ t('前置图鉴与夜间捕获','Required catches and the night encounter', '必要な図鑑登録と夜間の捕獲') }}</summary>
            <p>{{ tf('集齐 {n} 颗后，夜间（{time}）到灵魂之塔遇见 Lv.{lv} 花岩怪。满额或已领到花岩怪后停止掉落。','With {n} souls, visit Hallowed Tower at night ({time}) for Lv.{lv} Spiritomb. Drops stop at the cap or after claiming Spiritomb.',{n:soul.need,time:night,lv:soul.level}, '{n}個集めて夜（{time}）にみたまのとうへ行くと、Lv.{lv}のミカルゲが出現します。上限に達するか、ミカルゲを入手するとドロップは止まります。') }}</p>
            <div class="lineup"><PokemonSlot v-for="id in soul.caught" :key="id" :id="id" :name="mon(id)" variant="avatar" size="sm" /></div>
          </details>
        </section>
        <template v-if="showBoth">
          <div class="yield-map">
          <div class="scale-tools">
            <span>{{ comparisonLabel }}</span>
            <div class="scale-switch" role="group" :aria-label="t('坐标比例','Axis scale', '目盛り')">
              <button type="button" :aria-pressed="expanded" @click="expanded=true">{{ t('放大密集区','Spread points', '密集部分を拡大') }}</button>
              <button type="button" :aria-pressed="!expanded" @click="expanded=false">{{ t('等距','Linear', '等間隔') }}</button>
            </div>
          </div>
          <div class="axis-label"><b><svg class="axis-icon" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M8 1h4v4h3v3h4v4h-4v3h-3v4H8v-4H5v-3H1V8h4V5h3z"/><path fill="#fff" d="M9 5h2v4h4v2h-4v4H9v-4H5V9h4z"/></svg>{{ resource }} /h ↑</b><span class="scale-note">{{ uneven ? t('非等距刻度','Uneven scale', '不等間隔') : t('从零等距','Linear from zero', '0から等間隔') }}</span></div>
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
          <div class="axis-label"><b>{{ byMoney ? money : resource }} /h</b><span>{{ t('从高到低','Highest first', '高い順') }}</span></div>
          <button v-for="r in sorted" :key="r.id" type="button" :aria-pressed="r.id===selected.id" :aria-label="labelFor(r)" @click="selectFromChart(r)">
            <span class="row-name">{{ mapName(r) }}<small>{{ r.ids.length === 1 ? mon(r.ids[0]) : slots(r) }} · {{ r.tier==='full' ? 'R5' : 'R0' }}</small></span>
            <span class="track"><i :style="{width:(100*value(r)/(value(displayLeader)||1))+'%'}"></i></span><b>{{ displayAmount(r) }}</b>
          </button>
        </div>
        <details class="pc-details notes">
          <summary>{{ t('收益范围与计算规则','Yield ranges and calculation rules', '収入の範囲と計算方法') }}</summary>
          <p>{{ t('每小时实测范围','Observed range per hour', '1時間あたりの実測範囲') }}
            <template v-if="view!=='money'"> · {{ resource }} {{ extent(yMetric(selected)) }}</template>
            <template v-if="view!=='resource'"> · {{ money }} {{ extent(xMetric(selected)) }}</template>
          </p>
          <p v-if="exp">{{ t('单只经验取带练位平均实收，全队经验合计六只实收。自 0.6.292 起，R1 以上不能靠高等级重复捕获直接追平，低等级重复捕获的家族经验可能减少。','XP per trainee averages the trainee slots. Party XP sums all six. Since 0.6.292, Pokémon at R1 or above cannot jump to the level of a higher duplicate catch. Low-level catches may give less family XP.', '個別経験値は育成枠の実収入の平均、合計経験値は6匹の合計です。0.6.292以降、R1以上は同種の高レベル個体を捕まえてもそのレベルまで一気に上がらず、低レベル個体の重複捕獲では系統の経験値が減る場合があります。') }}</p>
          <p v-if="exp && view!=='money'">{{ t('带练位经验 /h','Trainee XP /h', '育成枠の経験値/時') }} · {{ selected.trainees.map((id,i)=>`${mon(id)} ${num(stats.slotXp[i])}`).join(' · ') }}</p>
          <p v-if="drops">{{ t('期望按有效次数乘掉率计算，实掉按背包净增统计。','Expected drops use eligible events × probability. Observed drops are net bag gains.', '期待値は有効な抽選回数×ドロップ率、実測はバッグの純増分です。') }}</p>
          <p v-if="ghosts">{{ tf('每小时有效判定 {n} 次，每次掉率 {p}%。','{n} eligible rolls per hour, {p}% chance each.',{n:num(stats.rolls??0,1),p:soul.rate*100}, '毎時{n}回抽選、1回のドロップ率は{p}%。') }}</p>
          <p v-if="berry">{{ tf('每小时 {n} 次城镇事件，单次掉率约 {p}%。','{n} town events per hour, {p}% chance each.',{n:num(stats.towns,1),p:num(stats.odds*100,2)}, '町のイベントが毎時{n}回、1回のドロップ率は約{p}%。') }}</p>
          <p v-if="showBoth">{{ t('图中先列主指标前 6 个地点，再按另一项补至 10 个。比较倍数时选等距刻度。','The chart shows up to six locations by the main metric, then fills up to ten by the other. Use Linear to compare ratios.', '主指標の上位6か所に、もう一方の指標の上位を加え、最大10か所を表示します。倍率を比べるには等間隔を選びます。') }}</p>
          <p v-if="(league || safari) && clearRate(selected) != null">{{ t('通关率按已结束的轮次计算，整轮通关次数除以通关与败退次数之和。','Clear rate counts completed runs divided by completed runs plus retreats. Unfinished runs are excluded.', 'クリア率は終了した周回が対象です。クリア回数をクリアと敗退の合計で割ります。') }}</p>
          <p v-if="stats.winRate!=null">{{ tf('战斗胜率 {p}%，仅计已结束战斗。','Battle win rate is {p}% across finished battles.',{p:num(stats.winRate*100,2)}, '勝率{p}%。終了した戦闘のみ集計。') }} <template v-if="stats.skips">{{ tf('共跳过首领 {n} 次。','Boss skips: {n}.',{n:stats.skips}, 'ボスを合計{n}回スキップ。') }}</template></p>
          <p>{{ tf('每小时击败 {n} 只。','{n} KOs per hour.',{n:num(stats.ko)}, '毎時{n}匹撃破。') }} <template v-if="stats.battleMs!=null">{{ tf('战斗占用约 {min} 分钟/小时。','About {min} min/h spent in battle.',{min:num(stats.battleMs/60000,1)}, '1時間のうち戦闘は約{min}分。') }}</template></p>
          <p class="meta">{{ t('挂机模拟版本','Farming engine', '周回シミュレーションのバージョン') }} {{ source.version }} · Build {{ source.build }}</p>
        </details>
        <details v-if="exp" class="pc-details farm-daycare">
          <summary>{{ t('培育屋怎么搭配经验辅助','Choosing Day Care supports for XP', '育て屋で経験値サポートを選ぶ') }} · {{ care.version }}</summary>
          <ul>
            <li>{{ t('每只寄放宝可梦每 5 分钟产生 1 份家族经验，异色产生 5 份。同侧、同家族且未到等级上限的成员平分份数，各按自身等级换算经验。背包不会增加糖果。','Every 5 minutes each guest generates 1 share of family XP, or 5 if shiny. Family members on the same side below their level cap split the shares. Each converts them to XP at its own level. No candies enter the bag.', '預けたポケモンは5分ごとに通常色なら1個分、色違いなら5個分のアメ相当の経験値を生みます。同じ側でレベル上限に達していない同系統のポケモンで等分し、各自のレベルで経験値に換算します。バッグにアメは入りません。') }}</li>
            <li>{{ tf('R5 {audino}给所有寄放者加 50%。R5 属性辅助匹配任一属性加 80%，例如{fairy}可帮一般、妖精或龙属性。加成相加，两项都生效时，异色寄放每轮 11.5 份，配两只 R5 {audino}则是 10 份。','R5 {audino} gives every guest +50%. An R5 type support gives +80% for any match. For example, {fairy} covers Normal, Fairy and Dragon. The bonuses add. A shiny guest matching both gets 11.5 shares per cycle, or 10 with two R5 {audino}.',{audino:mon(531),fairy:mon(36)}, 'R5の{audino}は全タイプに＋50%。R5のタイプ別サポートは1タイプでも合えば＋80%です。例えば{fairy}はノーマル・フェアリー・ドラゴンが対象。加算されるので、色違いで両方が有効なら毎回11.5個分、R5の{audino}2匹なら10個分です。') }}</li>
            <li>{{ t('寄放、蛋、辅助各从 1 位开始。培育屋升到 2、5、7 级各加 1 个寄放位，3、6、8 级各加 1 个蛋位，4 级开第 2 个辅助位。旧购位置保留。','Start with one guest, egg and support slot each. Gain a guest slot at Day Care levels 2, 5 and 7, an egg slot at 3, 6 and 8, and a second support slot at 4. Purchased slots stay open.', '預け枠、タマゴ枠、サポート枠は最初に各1枠。育て屋Lv.2・5・7で預け枠、Lv.3・6・8でタマゴ枠が1枠ずつ増え、Lv.4でサポートが2枠になります。購入済みの枠は残ります。') }}</li>
            <li>{{ tf('寄放经验离线最多结算 8 小时，再加离开前已存的时长。{celebi}辅助 12 小时可存满额外 8 小时。冒险挂机仍限 8 小时。','Offline Day Care XP covers 8 h plus time stored before leaving. With {celebi} in a support slot, 12 h fills the extra 8 h. Offline adventure rewards still stop at 8 h.',{celebi:mon(251)}, '預けたポケモンのオフライン経験値は8時間と、離れる前に蓄えた時間の分までです。{celebi}をサポートにすると12時間で追加の8時間分が貯まります。冒険は最長8時間のままです。') }}</li>
          </ul>
        </details>
        <details v-if="!ghosts" class="pc-details farm-supports">
          <summary>{{ t('培育屋辅助收益与取回限制','Day Care rewards and withdrawal limits','育て屋のサポート効果と引き取り制限') }} · {{ care.version }}</summary>
          <p>{{ tf('找道具或攒金币时可以随时换人。取回后，这只辅助未完成的进度会清零。异色{ditto}辅助、缩短孵化、提升出生等级的辅助，以及{victini}和{diancie}要留满 4 小时。','Item and money helpers can leave anytime. Removing a helper resets its unfinished work. Shiny {ditto} as a support, hatch and level supports, {victini} and {diancie} must stay 4 h.',{ditto:mon(132),victini:mon(494),diancie:mon(719)}, '道具やコインを集めるサポートはいつでも交代できますが、引き取るとその1匹の途中経過は失われます。色違いの{ditto}のサポート、ふか時間・レベルのサポート、{victini}、{diancie}は4時間交代できません。') }}</p>
          <p>{{ tf('辅助位不单独产经验，不能放超级进化宝可梦。第二个辅助位放{victini}可让表中效果提升一阶，R5 也能提升。','Supports generate no XP of their own. Mega Evolutions cannot support. Use the second support slot for {victini} to raise the listed effects by one rank, even at R5.',{victini:mon(494)}, 'サポート枠では自分で経験値を生みません。メガシンカしたポケモンは選べません。もう1枠を{victini}にすると、表の効果はR5でも1段階上がります。') }}</p>
          <div class="filter-row">
            <label>{{ t('辅助等阶','Support rank','サポートランク') }}
              <select v-model="supportRank"><option v-for="r in 6" :key="r" :value="r-1">R{{ r-1 }}</option></select>
            </label>
            <label>{{ t('定向树果','Target berry','指定のきのみ') }}
              <select v-model="targetBerry"><option v-for="(name,key) in berryNames" :key="key" :value="key">{{ name }}</option></select>
            </label>
          </div>
          <table class="pc-table care-rates">
            <thead><tr><th scope="col">{{ t('示例与效果','Example and effect','例と効果') }}</th><th scope="col">R{{ supportRank }}</th><th scope="col">+ {{ mon(494) }}</th></tr></thead>
            <tbody><tr v-for="row in supportRows" :key="row.label"><th scope="row">{{ row.label }}</th><td>{{ row.base }}</td><td>{{ row.boosted }}</td></tr></tbody>
          </table>
          <p>{{ t('道具按每件所需时间列出。金币每 15 分钟到账。出生等级受地区上限限制。晶洞需要神奥森林徽章，雾莲果需开启游走，榴石果需解锁卡洛斯。','Item times are per item. Gold pays every 15 min. Regional caps apply at hatch. Geodes require Sinnoh’s Forest Badge, Rowap needs roaming, and Pomeg needs Kalos.', '道具は1個あたりの時間、コインは15分ごとの入金です。ふか時は地方の上限が適用されます。ジオードにはシンオウのフォレストバッジ、レンブには徘徊、ザロクにはカロスの解放が必要です。') }}</p>
          <p>{{ tf('{tropius}每 20 分钟存 1 次树果强化，最多 48 次。手动喂加速果时使用，若普通效果已够产蛋就不消耗次数。','{tropius} stores one berry boost every 20 min, up to 48. Feed a time-saving berry manually to use one. If the berry alone completes the laying cycle, no boost is spent.',{tropius:mon(357)}, '{tropius}は20分ごとにきのみ強化を1回分、最大48回分まで蓄えます。時間短縮のきのみを手動で与えると使いますが、通常の効果でタマゴが見つかるなら消費しません。') }}</p>
          <p>{{ tf('{wish}不再占辅助位。','{wish} no longer uses a support slot.',{wish:mon(385)}, '{wish}はサポート枠を使わなくなりました。') }}
            <a :href="withBase(localePath('/reference/secrets#jirachi-wish'))">{{ t('查看每日心愿','Daily wish guide','毎日の願いを見る') }}</a>
          </p>
        </details>
        <details v-if="(gold || exp) && mode!=='fast'" class="pc-details region-pay">
          <summary>{{ t('各地区固定队伍的金币与带练经验','Gold and XP with fixed regional teams', '地方別の固定編成とコイン・育成経験値') }}</summary>
          <label>{{ t('比较进度','Compare progress', '進行状況を比較') }}
            <select v-model="scope">
              <option value="pre">{{ t('本区未通关 · R0','Before local clear · R0', 'この地方の制覇前・R0') }}</option>
              <option value="local">{{ t('本区已通关 · R0','After local clear · R0', 'この地方を制覇済み・R0') }}</option>
              <option value="low100">{{ t('全区通关 · R0','All cleared · R0', '全地方クリア・R0') }}</option>
              <option value="end">{{ t('全区通关 · R5 六人队','All cleared · full team R5', '全地方クリア・R5の6匹') }}</option>
            </select>
          </label>
          <p>{{ scope==='end' ? t('满级六人队没有带练位。','The max-level team has no trainee slots.', '全員が最高レベルのため育成枠はありません。') : t('本表独立比较各区固定三带三队伍。前两档主力从 Lv.83 起，全区通关档从 Lv.100 起。','This table compares fixed regional teams of three carries and three trainees. Carries start at Lv.83 locally or Lv.100 after all clears.', '各地方の主力3匹＋育成3匹の固定編成を別枠で比較します。最初の2条件では主力はLv.83、全地方クリアではLv.100から開始します。') }}</p>
          <div class="regional-grid" v-for="row in ranking" :key="row.region">
            <strong>{{ area(row.region) }}</strong>
            <span v-for="v in row.winners" :key="v.metric">
              <small>{{ v.metric==='direct' ? t('到账 /h','Wallet /h', '直接入手/時') : v.metric==='total' ? t('含道具 /h','With items /h', '売却分込み/時') : t('全队经验 /h','Team XP /h', '合計経験値/時') }}</small>
              {{ spot(v) }} · <b>{{ compact(v.value) }}</b> <small>{{ v.n }} h</small>
            </span>
            <small v-if="scope==='pre'">{{ leagueOpportunity(row.region, row.winners.find(v=>v.metric==='direct')?.value ?? 0) }}</small>
            <small>{{ row.ids.map(mon).join(t('、',', ', '、')) }}</small>
          </div>
          <p>{{ t('按本表固定队伍和进度比较，不跟随图表培养筛选。在线按每步 1120 ms，离线用游戏原版结算。从联盟首章开始，仅勾联盟循环。仅计完整一小时，首通样本不参与排名。','These comparisons use fixed teams and progress, independent of chart investment filters. Online: 1120 ms per step. Offline: original settlement. League runs start in chapter one with only League looping. Only full hours without first clears qualify.', 'この表は独自の固定編成と進行状況で比較し、グラフの育成条件には連動しません。オンラインは1ステップ1120 ms、オフラインはゲーム本来の計算です。リーグ初章からリーグのみを周回し、丸1時間の試行を集計。初制覇した試行は順位に含めません。') }}</p>
        </details>
        <details v-if="gold || exp" class="pc-details">
          <summary>{{ t('联盟首胜奖励与重复挂机','First wins and repeat League rewards', 'リーグ初勝利報酬と周回') }}</summary>
          <p>{{ t('每章按训练家位置记录首胜。未通关时首胜 1.8 倍，此后 0.5 倍；通关后也为 0.5 倍。首领按独立记录结算：基础奖励先乘 1.25，首次全额，未通关重打取 50%，通关后重打取 10%。','First wins are tracked per trainer slot in each chapter. Before clearing, trainers pay 1.8× once, then 0.5×. After clearing they pay 0.5×. Bosses have separate records: base × 1.25, then 100% on first win, 50% on pre-clear repeats, 10% after clearing.', '初勝利は章ごとにトレーナーの位置で記録されます。制覇前の初勝利は1.8倍、以降は制覇後も0.5倍。ボスは別集計で、基本報酬を1.25倍した額のうち初回は全額、制覇前の再戦は50%、制覇後は10%です。') }}</p>
          <p>{{ t('下列为各区联盟首章四位训练家合计，不含首领、增益或跨区折扣。只把首次多出的部分加到开荒预算一次。','Totals below cover the four trainers in the first League chapter, excluding bosses, buffs and regional discounts. Add only the extra amount once to a progression budget.', '各地方のリーグ初章のトレーナー4人分の合計です。ボス、ボーナス、地方間の減額を除きます。攻略予算には初回の増額分だけを一度加えます。') }}</p>
          <p v-if="firstPay.length && firstPay.every(x=>x.first===firstPay[0].first && x.repeat===firstPay[0].repeat)">{{ tf('每区首章：首次 {first}，重复 {repeat}，一次性多得 {extra}。','First chapter in each region: {first} on first wins, {repeat} on repeats, {extra} extra once.',{first:num(firstPay[0].first),repeat:num(firstPay[0].repeat),extra:num(firstPay[0].first-firstPay[0].repeat)}, '各地方の初章は初回{first}、再戦{repeat}、一度だけ{extra}増加。') }}</p>
          <template v-else>
          <p v-for="row in firstPay" :key="row.region">{{ area(row.region) }} · {{ t('首次','First', '初回') }} {{ num(row.first) }} · {{ t('重复','Repeat', '再戦') }} {{ num(row.repeat) }} · {{ t('一次性差额','One-time extra', '初回の差額') }} +{{ num(row.first-row.repeat) }}</p>
          </template>
          <p>{{ t('离线不会主动挑战首领。未通关且未开循环时，遇到首领会回当前章节；只勾联盟时，循环目标可能是联盟首章。另选普通章节会参与轮换。已通关则依次推进联盟各章。','Offline play skips boss challenges. Before clearing, meeting a boss without looping restarts the current chapter. League-only looping may target its first chapter. Adding a normal chapter enables rotation. After clearing, the League advances chapter by chapter.', 'オフラインでは自動でボスに挑みません。制覇前で周回がオフならボス到達時に同じ章へ戻ります。リーグだけを選ぶと初章に戻る場合があります。通常の章も選ぶと順番に周回します。制覇後はリーグ各章を順に進みます。') }}</p>
        </details>
        <details v-if="exp && pre && mode==='offline' && offlineExamples.length" class="pc-details">
          <summary>{{ t('从联盟中途离线，带练速度会变吗？','Does starting midway through a League change offline XP?', 'リーグの途中でオフラインにすると育成速度は変わる？') }}</summary>
          <p>{{ t('想在未通关联盟的中间章节离线带练，先关闭循环。败退仍可能回到首章。','Turn looping off to train offline midway through an uncleared League. A loss can still reset you to the first chapter.', '制覇前にリーグ途中の章でオフライン育成するには、周回をオフにします。敗退すると初章に戻る場合があります。') }}</p>
          <p>{{ tf('Lv.83 满口味焰白酋雷姆一带五，关闭循环，每版各 10 组 × 1 小时。下列为 {a} → {b}。','Lv.83 White Kyurem with max taste and five trainees, looping off. 10 × 1 h per version, {a} → {b}.',{a:source.control,b:source.version}, '味の好み最大のLv.83ホワイトキュレムで5匹を育成。周回オフで各バージョン10組×1時間。以下は{a} → {b}。') }}</p>
          <p v-for="row in offlineExamples" :key="row.region">{{ area(row.region) }} · {{ tf('第 {n} 章起步','Start in chapter {n}',{n:row.chapter}, '第{n}章から開始') }} · {{ t('单只经验 /h','XP each /h', '個別経験値/時') }} {{ compact(row.before,2) }} → {{ compact(row.after,2) }} ({{ num(row.change,2) }}%)</p>
        </details>
        <details v-if="exp && pre" class="pc-details">
          <summary>{{ t('首次挑战联盟的 15 分钟通关率','First League clears within 15 minutes', 'リーグ初挑戦で15分以内に制覇した割合') }}</summary>
          <p>{{ t('在线每步 1,120 毫秒，每组最多 15 分钟。耗时、到账金币和单只经验取首通成功样本的平均值。到账金币含首胜奖励，不计入挂机时薪。','Online at 1,120 ms per step, up to 15 minutes per run. Time, wallet gold and XP per trainee are averages of successful first clears. Gold includes one-time rewards and is excluded from hourly rankings.', 'オンラインで1ステップ1,120ミリ秒、各組最長15分。所要時間、コイン、1匹あたりの経験値は初制覇に成功した試行の平均です。コインは初勝利報酬込みで、周回時給には含めません。') }}</p>
          <p v-for="r in first" :key="r.id">{{ area(r.region) }} · {{ tier(r) }} · Lv.{{ r.level }} · {{ r.ids.map(mon).join(t('、',', ', '、')) }} · {{ r.runs ? num(100*r.success/r.runs,2)+'%' : '—' }} ({{ r.success }}/{{ r.runs }})<template v-if="r.ms != null && r.xp != null"> · {{ num(r.ms/60000,1) }} min<template v-if="r.gold != null"> · {{ tf('到账 {gold} 金币','{gold} wallet gold',{gold:num(r.gold)}, '{gold}コイン獲得') }}</template> · {{ num(r.xp) }} XP</template></p>
        </details>
        <details v-if="berry" class="pc-details farm-belue">
          <summary>{{ t('靛莓果的来源与用法','Finding and using Belue Berries', 'ベリブのみの入手方法と使い方') }} · {{ care.version }}</summary>
          <p>{{ tf('城镇事件最短刷新间隔 {s} 秒。昼夜和天气影响通关速度，掉率随道具池变化。','Town events have a {s} s cooldown. Time and weather can affect speed. Odds depend on the item pool.',{s:rules.townCooldown}, '町のイベントは最短{s}秒間隔です。昼夜と天候でクリア速度が変わり、ドロップ率は道具の抽選候補によって変わります。') }}</p>
          <p v-if="preOdds && endOdds">{{ tf('旧版 {version} 关都样本中，联盟前单次约 {a}%，全区通关后约 {b}%。','In the {version} Kanto samples, the chance per event was about {a}% before the League and {b}% after clearing all regions.',{version:source.version,a:num(preOdds*100,2),b:num(endOdds*100,2)}, '{version} のカントーのサンプルでは、イベント1回あたりリーグ制覇前が約{a}%、全地方制覇後が約{b}%でした。') }}</p>
          <p>{{ tf('对战塔通关第 75 层后，可在塔商店用 250 BP 换 1 颗。也可用 1 个辅助位放{oddish}，R5 每累计 8 小时带回 1 颗。弹珠台的随机道具池也有，权重 2.5。','Clear Battle Tower floor 75 to buy berries at the tower shop for 250 BP each. R5 {oddish} takes one support slot and brings back one every 8 h of credited time. Pinball’s random item pool also includes it at weight 2.5.',{oddish:mon(43)}, 'バトルタワーの最高記録が75階に達すると1個250 BPで買えます。R5の{oddish}をサポートにすると、計上時間8時間ごとに1個持ち帰ります。ピンボールの道具抽選でも入手できます（重み2.5）。') }}</p>
          <p>{{ tf('有{ditto}负责产蛋时可以喂靛莓果，最多存 4 颗。产蛋时每枚用 1 颗，双蛋若只剩 1 颗，仅第一枚生效。已产的蛋不变。辅助位放 R5 谢米会自动消耗背包里的靛莓果。','Feed up to 4 berries while {ditto} is enabling egg production. Each new egg uses one when laid. Twins use one each if available. Eggs already laid are unaffected. R5 Shaymin as a support can automatically feed berries from your bag.',{ditto:mon(132)}, '{ditto}がタマゴを作れる状態でベリブのみを最大4個まで与えます。タマゴが見つかるときに1個ずつ消費し、双子も別々に判定します。既にあるタマゴには効きません。サポートにR5のシェイミを置くと、バッグのベリブのみを自動で与えます。') }}</p>
          <p>{{ tf('按客户端规则，新培育蛋的异色基础概率为 1/512，选中异色亲代时为 1/16。用果再乘 2，异色{ditto}占用辅助位时另乘 1.05（R0）至 1.25（R5）。固定颜色的蛋除外，联网判色以服务端为准。','The client gives newly bred eggs 1/512 shiny odds, or 1/16 if the chosen parent is shiny. A berry doubles the odds. Shiny {ditto} in a support slot adds a multiplier from 1.05× (R0) to 1.25× (R5). Fixed-color eggs are excluded. When playing online, the server can determine the result.',{ditto:mon(132)}, '端末上の計算では、新しく見つかるタマゴの色違い確率は通常1/512、選ばれた親が色違いなら1/16。ベリブのみで2倍になり、色違いの{ditto}をサポートにするとさらに1.05倍（R0）～1.25倍（R5）になります。色が固定のタマゴは対象外です。オンラインではサーバーの判定が優先されます。') }}</p>
        </details>
        <details v-if="exp || berry" class="pc-details farm-eggs">
          <summary>{{ t('产蛋、孵化与重复蛋经验','Laying, hatching and duplicate XP', 'タマゴの発見・ふかと重複時の経験値') }} · {{ care.version }}</summary>
          <ul>
            <li>{{ tf('寄放可产蛋的亲代，把{ditto}放进专属位，不占用辅助位。想提高异色率，就把异色{ditto}放在辅助位，留满 4 小时。它也能单独让亲代产蛋，放在专属位则没有异色加成。','Deposit an eligible parent and put {ditto} in its own slot without using a support slot. For higher shiny odds, assign shiny {ditto} as a support for at least 4 h. It also enables laying on its own. The dedicated slot gives no shiny bonus.',{ditto:mon(132)}, '親を預け、{ditto}を専用枠に入れればサポート枠を使いません。色違い確率を上げるには、色違いの{ditto}をサポートにして4時間以上置きます。専用枠が空でもタマゴが見つかります。専用枠に置くだけでは色違い確率は上がりません。') }}</li>
            <li>{{ t('全屋共用 4 小时产蛋进度，离线按实际时长推进，满位最多存一轮。没有百变怪负责产蛋时暂停计时，已有进度保留。','All guests share a 4 h laying cycle. It advances by actual time away and banks at most one cycle when full. Without an active Ditto, progress pauses and is kept.', '育て屋全体で4時間に1回。オフラインも実時間で進み、満杯なら1回分まで貯まります。担当のメタモンがいなくなると進み具合を保ったまま止まります。') }}</li>
            <li>{{ tf('产下后通常再等 4 小时 30 分。辅助位放 R5 {chansey}，新蛋缩短到 3 小时 30 分，双蛋概率 20%（刺刺耳皮丘除外）。','Hatching normally takes another 4 h 30 min. Put R5 {chansey} in a support slot for 3 h 30 min and a 20% chance of twins on new eggs (no twins for Spiky-eared Pichu).',{chansey:mon(113)}, '見つかってからふかまで通常4時間30分。サポートをR5の{chansey}にすると、新しいタマゴは3時間30分になり、20%で双子になります（ギザみみピチューは双子になりません）。') }}</li>
            <li>{{ tf('想提高出生等级，可让 R5 {milk}担任辅助。新蛋从默认 Lv.5 提到最高 Lv.60，受地区上限限制。','For higher hatch levels, use R5 {milk} as a support. New eggs hatch at up to Lv.60 instead of Lv.5, subject to the regional cap.',{milk:mon(241)}, 'ふか時のレベルを上げたい場合は、サポートをR5の{milk}にします。新しいタマゴは通常のLv.5から地方の上限内で最高Lv.60になります。') }}</li>
            <li>{{ t('孵化时判为重复，通常给家族分 30 份经验，不按捕获等级差缩减。若新生等级更高，且同种同色中等级最高的 R0 未达上限，则只让它追级。全家族封顶时没有经验。','If a hatch counts as a duplicate, the family normally splits 30 XP shares without the catch level penalty. If the hatchling outlevels the highest-level R0 of the same species and color and that R0 is uncapped, only that R0 levels up instead. A fully capped family gets no XP.', 'ふか時に重複と判定されると、通常は同系統でアメ30個分の経験値を分けます。捕獲時のレベル差による減額はありません。同種・同色のR0で最高レベルの個体が上限未満で、生まれた個体より低レベルなら、その1匹だけが追いつきます。全員が上限なら経験値は入りません。') }}</li>
          </ul>
        </details>
        <details class="pc-details">
          <summary>{{ t('队伍、时段和离线结算','Teams, timing and offline rewards', '編成・時間帯とオフライン計算') }}</summary>
          <ul>
            <li>{{ tf('主力非异色，无伙伴或树果增益。满口味为 {n} 点，烈空坐和固拉多加物攻、减特攻，其余相反。','Non-shiny carries with no buddy or berry boosts. Max taste: {n}. Rayquaza and Groudon boost Atk at the cost of Sp. Atk. Others do the reverse.',{n:rules.taste}, '主力は通常色で、相棒やきのみの効果はありません。味の好みは最大{n}ポイント。レックウザとグラードンは攻撃を上げ特攻を下げ、ほかは逆です。') }}</li>
            <li>{{ tf('昼 {day}，夜 {night}，均按游戏当地时间。在线两档是固定步长模拟，实际速度受设备、页面和动画影响。','Day {day}, night {night}, in local game time. Online estimates use fixed step times. Actual speed depends on device, screen and animations.',{day,night}, '昼は{day}、夜は{night}。ゲーム内の現地時刻です。オンライン2条件は固定間隔の試算で、実際の速度は端末やページ、演出によって変わります。') }}</li>
            <li>{{ tf('冒险离线最多 {h} 小时，每步 {ms} 毫秒，每次捕捉事件多用 {s} 秒。经验和道具倍率均为 1。单次升级数不限，仍受地区和 Lv.100 上限约束。离线不会主动挑战首领。','Offline adventure lasts up to {h} h, {ms} ms per step plus {s} s per capture event. XP and items both use 1×. No separate level-gain limit; regional caps and Lv.100 still apply. Offline play skips boss challenges.',{h:rules.offlineHours,ms:rules.stepMs.offline,s:rules.captureMs/1000}, '冒険のオフライン報酬は最長{h}時間、1ステップ{ms}ミリ秒で捕獲イベントごとに{s}秒追加。経験値と道具の倍率はともに1倍です。一度に上がるレベル数に制限はありませんが、地方ごとの上限とLv.100の制限は残ります。') }}</li>
            <li>{{ tf('全区通关按卡洛斯进度。落后 1、2、3 个及以上地区的金币系数依次为 {rates}。朋友狩猎场取 {n} 种属性的等权均值。','Endgame uses Kalos progress. Gold multipliers for one, two or three or more regions behind: {rates}. Friend Safari averages all {n} types equally.',{rates:rules.behindMoney.join(' / '),n:rules.safariTypes.length}, '全地方クリアはカロス基準です。1、2、3地方以上遅れている場合のコイン倍率は順に{rates}。フレンドサファリは{n}タイプを均等に平均しています。') }}</li>
          </ul>
        </details>
      </template>
      <p v-else>{{ t('没有匹配的实测方案。','No matching samples.', '条件に合う実測プランがありません。') }} <button type="button" class="text-link" @click="reset">{{ t('清除筛选','Reset filters', '絞り込みを解除') }}</button></p>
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
.farm-wrap .farm-supports .filter-row { margin:12px 0; }
.farm-wrap .care-rates { table-layout:fixed; font-size:13px; line-height:1.4; }
.farm-wrap .care-rates :is(th,td) { padding:6px; text-align:right; white-space:normal; overflow-wrap:anywhere; }
.farm-wrap .care-rates th:first-child { width:42%; text-align:left; }
.farm-wrap .care-rates tbody th { font-weight:400; background:transparent; }
.farm-wrap .care-rates td:last-child { color:var(--mark); }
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
