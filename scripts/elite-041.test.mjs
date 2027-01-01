// Static admission only. No solver, random batches, sessions or live storage.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {simulatorImport} from './simulator-snapshot.mjs';
import {eliteSource} from '../docs/.vitepress/theme/utils/eliteBoxStages.mjs';
import {previousPower} from '../docs/.vitepress/theme/utils/eliteBoxPrevious.mjs';
import {guideTarget} from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import {stageId} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {matchesElitePlan} from '../docs/.vitepress/theme/utils/eliteBoxCompat.mjs';
import {auditedBuild} from '../docs/.vitepress/theme/utils/captureClock.mjs';
import guide from '../docs/.vitepress/data/elite-core.json' with {type:'json'};
import manifest from '../docs/.vitepress/data/elite-full.json' with {type:'json'};
import rules from '../docs/.vitepress/data/simulator/win-rules.json' with {type:'json'};
import core from '../docs/.vitepress/data/core-route.json' with {type:'json'};

const eq=assert.deepEqual;
const release={version:'0.6.41',build:'8d943327fc',sha256:'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9'};
const util=name=>new URL('../docs/.vitepress/theme/utils/'+name+'.mjs',import.meta.url).href;
const menu=[];
for(const [mode,entries,extra] of [['boss',guide.catalog.bosses,['0','chroma']],['mega-raid',guide.catalog.raids,['capture','chroma']],['league',guide.catalog.leagues,[]]]){
  for(const row of entries)for(const diff of [...extra,'1','2','3','4','5']){
    const t=guideTarget(mode,row,diff);
    if(!t)continue;
    menu.push(t);
    if(mode==='boss'&&diff==='5')menu.push({...t,repeat:true});
  }
}
for(const row of guide.catalog.chapters)for(const d of row.shinyOnly?['shiny']:['normal','shiny'])
  menu.push(guideTarget('chapter-mega-raid',row,d));

test('617 distinct keys, 267 changed powers, 2 buffs and no ported scores',()=>{
  eq(eliteSource.release,release);
  eq(menu.map(t=>stageId(t)+(t.repeat?'/repeat':'')).sort(),Object.keys(manifest.files).sort());
  eq(menu.length,617);
  eq(Object.keys(previousPower).length,204);
  const changed=menu.filter(t=>Object.hasOwn(previousPower,stageId(t)));
  const group=t=>t.repeat?'repeat':t.encounter??t.tier;
  eq(Object.fromEntries(Object.entries(Object.groupBy(changed,group)).map(([k,v])=>[k,v.length])),
    {3:13,4:45,5:71,repeat:63,chroma:75});
  const buffs=[];
  for(const t of changed){
    const key=stageId(t),[hpPower,power]=eliteSource.knobs[key],old=previousPower[key];
    assert.notEqual(old,power);
    if(power>old)buffs.push([key,old,power]);
    const cx=t.encounter==='chroma';
    const foe={id:t.forme??t.id,hpPower,level:100,rank:cx?5:t.tier,shiny:cx,shinyBonus:cx?15:0};
    for(const version of ['0.6.401','0.6.41'])for(const p of [old,power]){
      const plan={catchRate:cx?.01:0,groups:[{power:p,team:[foe]}]};
      eq(matchesElitePlan(t,plan,version),version==='0.6.401'?p===old:p===power,key);
    }
  }
  eq(buffs.sort(),[['chroma/38602/0',4.603599,5.152648],['chroma/38603/0',3.421476,3.77454]]);
  eq(manifest.version,'0.6.354');
  eq(core.targets.length,22);
  eq([...new Set(core.targets.flatMap(t=>[t.low,t.high].filter(Boolean).map(s=>s.version)))].sort(),['0.6.341','0.6.342']);
});

// Only fields read by the admission and clock functions, with a hand-built
// opponent. This fixture is deliberately not a runnable simulator snapshot.
test('0.6.41 snapshot contract rejects stale signatures, missing behaviours and stale powers',async()=>{
  const id=38602,target={id:386,forme:id,tier:0,encounter:'chroma'};
  const invalid={...release,sha256:'0'.repeat(64)};
  for(const bad of [invalid,{...release,build:'facbf5cb7b'},{...release,version:'0.6.401'}])
    assert(!auditedBuild(bad,bad));
  const battle={jointSwitch:true,activeRage:true};
  const fixtures=[{ok:true},{box:invalid},{targets:invalid},{rageTeam:false},{battle:{activeRage:true}},
    {battle:{jointSwitch:true}},{power:4.603599},{version:'0.6.401'},{sameBuild:false}];
  for(const [i,f] of fixtures.entries()){
    const entry=util('eliteBoxCompat')+'?static='+i;
    const tables={'../../data/win-rules.json':{...release,version:f.version??release.version,
      battle:f.battle??battle,rageTeam:f.rageTeam??true},'../../data/win-targets.json':f.targets??release,
      '../../data/box-rules.json':f.box??release,'../../data/elite-wild.json':{zones:{}}};
    const plan={catchRate:.01,groups:[{power:f.power??5.152648,team:[{id,hpPower:1.5008112,rank:5,level:100,shiny:true,shinyBonus:15}]}]};
    const hook=registerHooks({resolve(name,ctx,next){
      if(ctx.parentURL===entry){
        if(Object.hasOwn(tables,name))return {shortCircuit:true,url:'data:application/json,'+encodeURIComponent(JSON.stringify(tables[name]))};
        if(name==='./winModes.mjs')return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(
          'export const sameBuild='+(f.sameBuild??true)+',battlePlan=()=>('+JSON.stringify(plan)+')')};
      }
      return next(name,ctx);
    }});
    const {eliteModelReady}=await import(entry).finally(()=>hook.deregister());
    eq(eliteModelReady(target),!!f.ok,'fixture '+i);
  }
});

test('current clock fixture separates mc, cx, fixed shiny odds and failed retry time',async()=>{
  const entry=util('captureClock')+'?clock41';
  const cards=eliteSource.groups.flat().map(id=>({id}));
  const hook=registerHooks({resolve(name,ctx,next){
    if(ctx.parentURL===entry){
      if(name.endsWith('.json'))return {shortCircuit:true,url:'data:application/json,'+encodeURIComponent(JSON.stringify({...release,world:{},raid:{},catchRate:.01}))};
      if(name==='./winModes.mjs')return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(
        'export const available='+JSON.stringify({zone:[{id:383}],mega:cards,chroma:cards}))};
    }
    return next(name,ctx);
  }});
  const {pityCounter,captureClock}=await import(entry).finally(()=>hook.deregister());
  for(const {id} of cards)for(const [mode,store] of [['mega','mc'],['chroma','cx']]){
    eq(pityCounter(mode,id),store);
    const clock=captureClock({target:id,mode:'elite',encounter:mode,tier:0},
      {n:100,rate:.8,avgSteps:20,catchRate:.01,directDefeats:5},{speed:4,misses:250});
    eq(clock.status,'continuous');
    assert(Math.abs(clock.catchChance-.8*.011)<1e-12);
    assert(Math.abs(clock.expectedSeconds-1.12*(20.95*clock.expectedThrows/.8-1))<1e-8);
  }
  eq(pityCounter('chroma',716),null);
  eq(pityCounter('zone',383),'legTries');
});

test('actual pinned '+rules.version+' settings, cache, worker and transfer resolve one model, 647 static plans',async t=>{
  if(process.env.ELITE_REQUIRE_041==='1')assert(auditedBuild(release,rules),'0.6.41 simulator snapshot required');
  const hooks=registerHooks({resolve(name,ctx,next){return next(simulatorImport(name,ctx.parentURL)??name,ctx);}});
  t.after(()=>hooks.deregister());
  const load=name=>import(util(name)+'?simulator');
  const {eliteModelReady}=await load('eliteBoxCompat');
  const {guestVersion}=await load('eliteBoxGuest');
  const {winModel,bossOnly}=await load('winModes');
  const {rageGain}=await load('winCombat');
  const {pityCounter}=await load('captureClock');
  assert(bossOnly&&winModel.includes(rules.sha256)&&winModel.endsWith(':active'));
  assert(guestVersion.endsWith([rules.version,rules.build,rules.sha256].join('/')));
  eq((await import(util('eliteSimulation'))).guestVersion,guestVersion);
  eq(rageGain(rules,6,2),3);
  eq(rules.battle.jointSwitch,true);
  eq(pityCounter('mega',71501),'mc');
  for(const [entry,module] of [['EliteBoxSettings.vue','eliteBoxGate'],['eliteRecommend.worker.mjs','eliteBox'],
    ['eliteCompute.worker.mjs','computeBlock'],['eliteSimulation.mjs','simulationLink']]){
    eq(simulatorImport('./'+module+'.mjs',entry),'./'+module+'.mjs?simulator');
  }
  let n=0;
  for(const t of menu)for(const night of t.encounter==='league'?[false,true]:[false]){
    assert(eliteModelReady(t,night),stageId(t));
    n++;
  }
  eq(n,647);
});
