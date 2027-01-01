// Static contracts and fixed fixtures only. No scoring, combat or player input.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {parse,compileScript} from 'vue/compiler-sfc';
import guide from '../docs/.vitepress/data/elite-core.json' with {type:'json'};
import manifest from '../docs/.vitepress/data/elite-full.json' with {type:'json'};
import {guideTarget} from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import {eliteSource} from '../docs/.vitepress/theme/utils/eliteBoxStages.mjs';
import {matchesElitePlan} from '../docs/.vitepress/theme/utils/eliteBoxCompat.mjs';
import {dexRequirements,stageId} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {auditedBuild} from '../docs/.vitepress/theme/utils/captureClock.mjs';
import {readStage} from '../docs/.vitepress/theme/utils/eliteFull.mjs';

// Keep the historical clock and mixed-source fixtures pinned after stage migrations.
const release={version:'0.6.401',build:'facbf5cb7b',sha256:'95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'};
const eq=assert.deepEqual, mega=eliteSource.groups.flat();
const json=name=>JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+name+'.json',import.meta.url)));
const menu=[];
for(const [mode,entries,extra] of [['boss',guide.catalog.bosses,['0','chroma']],['mega-raid',guide.catalog.raids,['capture','chroma']],['league',guide.catalog.leagues,[]]]){
  for(const entry of entries)for(const d of [...extra,'1','2','3','4','5']){
    const t=guideTarget(mode,entry,d);
    if(!t)continue;
    menu.push(t);
    if(mode==='boss'&&d==='5')menu.push({...t,repeat:true});
  }
}
for(const row of guide.catalog.chapters)for(const d of row.shinyOnly?['shiny']:['normal','shiny']){
  menu.push(guideTarget('chapter-mega-raid',row,d));
}

test('all 617 menu selections map to their own card key, tier, form and phase',()=>{
  eq(menu.length,617);
  eq(menu.map(t=>stageId(t)+(t.repeat?'/repeat':'')).sort(),Object.keys(manifest.files).sort());
  eq(mega.toSorted(),guide.catalog.raids.map(x=>x.foeId).sort());
  eq(mega.length,8);
  eq(guide.catalog.bosses.filter(b=>!b.hasElite).length,4);
  eq(guide.catalog.leagues.map(x=>x.region).sort(),Object.keys(eliteSource.leagues).sort());
  eq(menu.filter(t=>!t.repeat&&t.encounter!=='league').map(stageId).sort(),Object.keys(eliteSource.knobs).sort());
  eq(eliteSource.approach.length,19);
});

test('each non-league plan rejects wrong HP, damage, opponent, colour, rank and capture odds',()=>{
  for(const t of menu.filter(t=>t.encounter!=='league')){
    const [hpPower,power]=eliteSource.knobs[stageId(t)],cx=t.encounter==='chroma';
    const foe={id:t.forme??t.id,shiny:cx||!!t.shinyFoe,level:100,rank:cx?5:t.encounter==='mega'?1:t.tier,
      hpPower,...cx&&{shinyBonus:15}};
    const catchRate=({zone:3/255,mega:.01,chroma:.01,roam:.04})[t.encounter]??0;
    const plan=(enemy={},factor=power,rate=catchRate)=>({catchRate:rate,groups:[{team:[{...foe,...enemy}],power:factor}]});
    assert(matchesElitePlan(t,plan()),stageId(t));
    for(const delta of [{id:0},{hpPower:hpPower+.001},{shiny:!foe.shiny},{rank:foe.rank+1},{level:99},...cx?[{shinyBonus:10}]:[]]){
      assert(!matchesElitePlan(t,plan(delta)),stageId(t));
    }
    assert(!matchesElitePlan(t,plan({},power+.001)));
    assert(!matchesElitePlan(t,plan({},power,catchRate+.001)));
  }
  eq(eliteSource.knobs['elite/145/1'],[4.6413,.867]);
  eq(eliteSource.knobs['elite/38601/1'],[21.0681,.829]);
  eq(eliteSource.knobs['zone/145/0'],[6.156,.352]);
});

test('30 league stages preserve daytime and nighttime rosters, heal and all legs',()=>{
  for(const target of menu.filter(t=>t.encounter==='league'))for(const night of [true,false]){
    const groups=eliteSource.leagues[target.id].map(([power,day,late])=>({power,heal:true,
      team:(night&&late?late:day).map(id=>({id,level:100,rank:target.tier}))}));
    const plan={groups,condition:{night}};
    assert(matchesElitePlan(target,plan));
    if(target.id==='unova')eq(groups[4].team.at(-1).id,night?644:643);
    groups[0].heal=false;
    assert(!matchesElitePlan(target,plan));
    groups.shift();
    assert(!matchesElitePlan(target,plan));
  }
});

test('historical rates remain signed 0.6.354, with no replay seeds or fabricated missing teams',()=>{
  eq(manifest.app,'a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f');
  let cards=0,empty=0,builds=0;
  for(const name of new Set(Object.values(manifest.files))){
    const pack=json('elite-full/'+name);
    for(const stage of Object.keys(pack.stages)){
      const view=readStage(pack,stage);
      eq(view.version,'0.6.354');
      eq(view.source,stage.startsWith('elite/')?'regular':'special');
      cards+=view.cards.length;empty+=view.missing;
      for(const card of view.cards)for(const variant of card.variants){
        if(stage.endsWith('/repeat')||stage.startsWith('roam/'))eq(variant.slot,-1);
        for(const band of variant.bands)for(const point of band.points)for(const opt of point.tier.options){
          eq(opt.n,1000);eq(opt.measured,view.version);
          eq(Object.keys(opt.request),['team']);
          assert(opt.request.team.every(m=>m.level===100));
          eq(opt.request.team.findIndex(m=>m.eliteGuest),variant.slot);
          builds++;
        }
      }
    }
  }
  eq([cards,empty,builds],[12350,207,58594]);
});

test('same-region owned requirement uses the maximum, ignoring normal colour and the loan',()=>{
  const data={regions:{1:'A',2:'A',3:'A',4:'A'}};
  const owned=[{id:1,shiny:true,shinyBonus:18},{id:2,shiny:true,shinyBonus:6},{id:3,shiny:false,shinyBonus:20}];
  const loan={id:4,eliteGuest:true,shiny:true,shinyBonus:20};
  eq(dexRequirements(data,[...owned,loan]),{owned:[{pct:18,regions:['A']}],loan:{region:'A',pct:20}});
  eq(dexRequirements(data,owned.slice(2)),{owned:[],loan:null});
});

test('401 digest gate, 8 Tuesday bosses, two independent counters and geometric retry costs',async()=>{
  assert(auditedBuild(release,release));
  for(const bad of [{version:'0.6.40'},{build:'4e68b45bee'},{sha256:'f'.repeat(64)}]){
    const other={...release,...bad};assert(!auditedBuild(release,other));assert(!auditedBuild(other,other));
  }
  // Minimal known clock constants, never a renamed historical model or score.
  const entry=new URL('../docs/.vitepress/theme/utils/captureClock.mjs?401-clock',import.meta.url).href;
  const cards=mega.map(id=>({id}));
  const fixtures={'../../data/win-rules.json':release,'../../data/win-targets.json':{...release,world:{},raid:{},catchRate:.01},
    './winModes.mjs':{mega:cards,chroma:[...cards,{id:716}],zone:[{id:383}]}};
  const hook=registerHooks({resolve(id,ctx,next){
    if(ctx.parentURL!==entry||!Object.hasOwn(fixtures,id))return next(id,ctx);
    const json=id.endsWith('.json');
    return {shortCircuit:true,url:'data:'+(json?'application/json':'text/javascript')+','+
      encodeURIComponent((json?'':'export const available=')+JSON.stringify(fixtures[id]))};
  }});
  const clock=await import(entry).finally(()=>hook.deregister());
  eq(clock.pityCounter('zone',383),'legTries');eq(clock.pityCounter('chroma',716),null);
  const sample={rate:.8,catchRate:.01,n:100,avgSteps:20,directDefeats:5};
  for(const target of mega)for(const encounter of ['mega','chroma']){
    eq(clock.pityCounter(encounter,target),encounter==='mega'?'mc':'cx');
    for(const misses of [0,249,250,251,1238,1239,1240,9999]){
      const out=clock.captureClock({mode:'elite',target,encounter,tier:0},sample,{speed:4,misses});
      eq(out.status,'continuous');
      let throws=0,survival=1;
      for(let i=misses;survival>0;i++){
        throws+=survival;survival*=1-Math.min(1,.01+Math.max(0,i-249)*.001);
      }
      assert(Math.abs(out.expectedThrows-throws)<1e-9);
      assert(Math.abs(out.expectedSeconds-1.12*(20.95*throws/.8-1))<1e-8);
      eq(out.catchChance,.8*Math.min(1,.01+Math.max(0,misses-249)*.001));
    }
  }
});

test('401 model admission checks the requested enemy, Box source and four-node approach',async()=>{
  // Fixed shape for one normal encounter, with no battle implementation.
  const target={encounter:'zone',id:145,tier:0};
  const good={catchRate:3/255,groups:[{power:.352,team:[{id:145,level:100,rank:0,hpPower:6.156,shiny:false}]}]};
  const stale={...release,sha256:'0'.repeat(64)};
  const wild={game:release,count:4,zones:{145:{}}};
  for(const [i,fixture] of [{ok:true},{sameBuild:false},{box:stale},{targets:stale},
    {wild:{...wild,game:stale}},{wild:{...wild,zones:{}}},{wild:{...wild,count:3}},
    {plan:{...good,catchRate:1}}].entries()){
    const entry=new URL('../docs/.vitepress/theme/utils/eliteBoxCompat.mjs?401-gate='+i,import.meta.url).href;
    const tables={'../../data/win-rules.json':release,'../../data/win-targets.json':fixture.targets??release,
      '../../data/elite-wild.json':fixture.wild??wild,'../../data/box-rules.json':fixture.box??release};
    const hook=registerHooks({resolve(id,ctx,next){
      if(ctx.parentURL===entry){
        if(Object.hasOwn(tables,id))return {shortCircuit:true,url:'data:application/json,'+encodeURIComponent(JSON.stringify(tables[id]))};
        if(id==='./winModes.mjs')return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(
          'export const sameBuild='+(fixture.sameBuild??true)+',battlePlan=()=>('+JSON.stringify(fixture.plan??good)+')')};
      }
      return next(id,ctx);
    }});
    const {eliteModelReady}=await import(entry).finally(()=>hook.deregister());
    eq(eliteModelReady(target),!!fixture.ok);
  }
});

test('compile localized guide, conditions, history and results without starting a worker',()=>{
  for(const name of ['LegendaryChallengesView','EliteMegaRules','EliteBoxSettings','EliteCoreTeams','EliteBoxRankings','EliteBoxResult','EliteBattleReport']){
    const filename=name+'.vue';
    const source=readFileSync(new URL('../docs/.vitepress/theme/components/'+filename,import.meta.url),'utf8');
    const {descriptor,errors}=parse(source,{filename});eq(errors,[]);
    compileScript(descriptor,{id:name,inlineTemplate:true});
  }
});
