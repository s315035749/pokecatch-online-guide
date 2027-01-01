import test from 'node:test';
import assert from 'node:assert/strict';
import * as vue from 'vue';
import * as ssr from 'vue/server-renderer';
import { compile } from './training-components.mjs';
import { sample } from './ug-seed-play.fixture.mjs';
import { dayWorkers } from './ug-seed-day-total.fixture.mjs';
import { runSeedWave } from '../docs/.vitepress/theme/utils/ugSeedClient.mjs';
import { useSeedWave } from '../docs/.vitepress/theme/utils/ugSeedUiSession.mjs';
import * as range from '../docs/.vitepress/theme/utils/ugSeedRange.mjs';

const { createRenderer, h, nextTick, shallowReactive } = vue;
const view = createRenderer({createElement:()=>({}), insert(){}, remove(){}, parentNode(){}, nextSibling(){}});
const settle = () => new Promise(resolve=>setImmediate(resolve));
function mount(t, width, sent=0) {
  const workers = dayWorkers(), store = new Map();
  const env = {
    Worker:workers.Worker, navigator:{hardwareConcurrency:16,deviceMemory:16},
    window:{setInterval:()=>1,clearInterval(){},addEventListener(){},removeEventListener(){}},
    document:{addEventListener(){},removeEventListener(){}},
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
  };
  const restore=[];
  for(const [k,value] of Object.entries(env)){
    const old=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{configurable:true,value});
    restore.push(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k];});
  }
  const props=shallowReactive({...sample(sent),loanCount:10,friendship:15,focus:'stones',
    goal:{stones:[3,4],candy:true},runWave:args=>runSeedWave({...args,workerLimit:width,borrowTier:[0,1,15,40,80].indexOf(props.friendship)})});
  let ui;
  const app=view.createApp({setup(){ui=useSeedWave(props);return ()=>h('div');}});
  app.mount({});
  t.after(()=>{app.unmount();for(const reset of restore)reset();});
  return {...ui,props,workers,width};
}

// Independent arithmetic over raw entries. Apply the guest credit before
// adding teams, and sum the slowest times, not the team times or wave means.
function expected(waves){
  const all=waves.flat(),sum=fn=>all.reduce((a,r)=>a+fn(r),0);
  return {count:all.length,floors:sum(r=>r.floor),
    ms:waves.reduce((a,w)=>a+Math.max(...w.map(r=>r.ms)),0),
    geodes:[0,1,2,3,4].map(i=>sum(r=>r.geodes[i])),
    candy:sum(r=>r.candy*(100+r.bonus)/100),shards:sum(r=>r.shards*(100+r.bonus)/100)};
}
function check(actual,want){
  for(const k of ['geodes','count','floors','ms'])assert.deepEqual(actual[k],want[k],k);
  for(const k of ['candy','shards'])assert.ok(Math.abs(actual[k]-want[k])<1e-8,k);
}
async function verifyDay(ui,past){
  await settle();
  const {history,rows,props,workers,width}=ui;
  const final=ui.state.value.sent+rows.value.length===10;
  const batch=await workers.complete();
  await settle();
  assert.equal(batch.length,final?0:width);
  assert.ok(batch.every(w=>w.stopped));
  if(!final)assert.deepEqual(workers.finished,width===8?[7,6,5,4,3,2,1,0]:[0]);
  assert.equal(ui.error.value,'');assert.equal(ui.calculation.value,null);
  assert.equal(history.value.length,past.length);
  past.forEach((w,i)=>check(history.value[i],expected([w])));
  const wave=range.summarize(rows.value);
  const current=range.combine([...history.value,wave]);
  const known=[...past,rows.value];
  check(current,expected(known));
  const totals=range.dailyTotals(current,final,ui.range.value);
  assert.equal(totals.length,final?1:8);
  totals.forEach((total,i)=>{
    const extra=(workers.routes[i]??[]).map(w=>w.map(t=>({...t.seedResult,bonus:t.loan?(props.friendship===15?6:15):0})));
    const want=expected([...known,...extra]);
    assert.equal(want.count,10-props.seed.sent);
    check(total,want);
  });
  return totals;
}

const fill=['industrial','crystal','galleries','lush'];
for(const width of [1,8])test('second wave includes the confirmed first wave once, width '+width,async t=>{
  const ui=mount(t,width);
  await ui.calculate();
  const opening=await verifyDay(ui,[]);
  assert.equal(new Set(opening.map(w=>w.geodes[0])).size,1); // opposite future extrema cancel
  assert.deepEqual([...new Set(opening.map(w=>w.geodes[4]))].sort(),[5,6]);
  const first=ui.rows.value;
  assert.equal(first[0].bonus,6);
  assert.deepEqual(expected([first]).geodes,[44,28,20,17,1]);
  await ui.sendWave(4);
  ui.draws.value=fill.slice();await ui.collect();
  const totals=await verifyDay(ui,[first]);
  assert.deepEqual(ui.rows.value.map(r=>r.slot+1),[4,3,2,1]);
  assert.deepEqual(expected([ui.rows.value]).geodes,[12,16,8,11,2]);
  assert.ok(totals.every(r=>r.geodes[4]===4&&r.geodes[3]===36));
  assert.deepEqual(totals.map(r=>r.geodes[0]),[60,61,62,63,64,65,66,67]);
  assert.equal(ui.cycle.menus.value[0].length,10);
  await ui.cycle.advance(0);
  const swapped=await verifyDay(ui,[first]);
  assert.equal(swapped[0].geodes[4],5);
  assert.equal(swapped[0].ms,(40+80+56)*60000);
  ui.props.friendship=80;await nextTick();await ui.calculate();
  await verifyDay(ui,[first]);
  assert.equal(ui.rows.value[0].bonus,15);
  ui.editBays();ui.draws.value[0]='meteor';await ui.collect();
  await verifyDay(ui,[first]);
  assert.equal(ui.rows.value.at(-1).theme,'meteor');
  const second=ui.rows.value;
  await ui.sendWave(4);
  ui.draws.value=['flooded','volcanic','dark','ancient'];await ui.collect();
  const [last]=await verifyDay(ui,[first,second]);
  const tail=ui.rows.value;
  assert.equal(tail.length,2);
  assert.equal(last.ms,(40+33+56)*60000);
  await ui.sendWave(2);await ui.collect();
  check(range.combine(ui.history.value),expected([first,second,tail]));
  assert.equal(ui.state.value.elapsed,last.ms);
  assert.equal(ui.state.value.sent,10);
});

test('partial first wave after mid-day import counts only confirmed teams since import',async t=>{
  const ui=mount(t,8,2);
  await ui.calculate();await verifyDay(ui,[]);
  await ui.sendWave(2);
  await settle();await ui.workers.complete();await settle();
  const first=ui.rows.value;
  assert.equal(first.length,2);
  ui.draws.value=['volcanic','dark','industrial','crystal'];await ui.collect();
  await verifyDay(ui,[first]);
  const imported=day(await render(ui));
  assert.match(imported,/导入后资源预估/);
  assert.match(imported,/含此前已派 2 队/);
  const second=ui.rows.value;
  await ui.sendWave(4);ui.draws.value=['meteor','lush','flooded','ancient'];await ui.collect();
  const [last]=await verifyDay(ui,[first,second]);
  assert.equal(last.count,8);
  assert.match(day(await render(ui)),/共 8 队[\s\S]*含此前已派 6 队/);
});

// Render the real card with the same props as UndergroundSeedPanel. Earlier
// teams come only from collected waves, never from the imported sent cursor.
async function render(ui,lang=0){
  const t=(...values)=>values[lang];
  const tf=(zh,en,vars,ja)=>t(zh,en,ja).replace(/\{(\w+)\}/g,(_,k)=>vars[k]);
  const deps={vue,'vue/server-renderer':ssr,vitepress:{withBase:path=>path},
    '../utils/i18n':{useLocale:()=>({t,tf})},'../utils/ugSeedRange.mjs':range};
  const resolve=key=>deps[key];
  deps['./UndergroundResourceIcon.vue']=compile('UndergroundResourceIcon')(resolve);
  const card=compile('UndergroundSeedSummary')(resolve);
  return ssr.renderToString(h(card,{rows:ui.rows.value,history:ui.history.value,sent:ui.seed.value.sent,
    range:ui.range.value,duration:ms=>ms/1000+'s'}));
}

function day(html){return html.split('data-summary="day"')[1].split('</section>')[0];}
function values(html){
  return [...html.matchAll(/data-resource="(\w+)"[\s\S]*?<b[^>]*>([^<]+)<\/b>/g)].map(m=>m[2]);
}

test('rendered day identifies prior teams on the second and final waves, without double counting sent rows',async t=>{
  const ui=mount(t,8);
  await ui.calculate();await verifyDay(ui,[]);
  assert.doesNotMatch(day(await render(ui)),/此前/);
  assert.equal(values(await render(ui))[0],'5–6');
  const first=ui.rows.value;
  await ui.sendWave(4);
  assert.doesNotMatch(day(await render(ui)),/此前/);
  ui.draws.value=fill.slice();await ui.collect();await verifyDay(ui,[first]);
  const html=await render(ui);
  // Candy 26.30 + 42.54 + (27.78..42.20), shards 294.26 + 310.50 + (149.32..163.74).
  assert.deepEqual(values(html),['4','36','42','50','60–67','96.62–111.04','754.08–768.5',
    '2','11','8','16','12','42.54','310.5']);
  assert.match(day(html),/F284\.7–286\.1/);
  assert.match(day(html),/7740s–7747s/);
  assert.match(day(html),/8 条刷新样本范围/);
  assert.match(day(html),/含此前已派 4 队/);
  assert.match(day(await render(ui,1)),/Includes 4 sent earlier/);
  assert.match(day(await render(ui,2)),/前回までの4チームを含む/);
  assert.match(html,/看累计/);
  const second=ui.rows.value;
  await ui.sendWave(4);
  assert.match(day(await render(ui)),/含此前已派 4 队/);
  ui.draws.value=['flooded','volcanic','dark','ancient'];await ui.collect();await verifyDay(ui,[first,second]);
  assert.match(day(await render(ui)),/共 10 队[\s\S]*含此前已派 8 队/);
  await ui.sendWave(2);await ui.collect();
  const done=day(await render(ui));
  assert.match(done,/共 10 队/);
  assert.doesNotMatch(done,/此前|刷新样本/);
});

test('earlier teams use the guest actually confirmed, even when the new wave changes',async t=>{
  const ui=mount(t,8);
  await ui.calculate();await verifyDay(ui,[]);
  const original=ui.rows.value;
  await ui.cycle.advance(0);await verifyDay(ui,[]);
  const sent=ui.rows.value;
  assert.notEqual(sent[0].members[2].id,original[0].members[2].id);
  assert.deepEqual(expected([sent]).geodes,[44,28,20,17,3]);
  await ui.sendWave(4);
  ui.draws.value=fill.slice();await ui.collect();
  const dayTotals=await verifyDay(ui,[sent]);
  assert.equal(dayTotals[0].geodes[4],6);
  const previous=ui.history.value[0];
  assert.equal(previous.ms,80*60000);
  assert.equal(previous.floors,994);
  assert.match(day(await render(ui)),/<button[^>]+aria-pressed="false"[^>]*>\s*含此前已派 4 队/);
  await ui.cycle.advance(0);await verifyDay(ui,[sent]);
  assert.deepEqual(ui.history.value,[previous]);
});
