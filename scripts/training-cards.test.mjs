// Real Vue rendering with in-memory display records. No browser storage,
// recommendation engine, simulated battles, server or worker is needed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import test from 'node:test';
import * as vue from 'vue';
import { renderToString } from 'vue/server-renderer';
import { compileModule, source } from './training-components.mjs';
import { fixture } from './candy-guide-fixture.mjs';
import { trainingChanges } from '../docs/.vitepress/theme/utils/eliteTraining.mjs';
import { dispatchMembers } from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';
import { boxTripRequest } from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import { blocPublicRequest } from '../docs/.vitepress/theme/utils/blocPublicSimulation.mjs';
import blocs from '../docs/.vitepress/data/bloc-boss.json' with { type: 'json' };

const require = createRequire(new URL('../docs/.vitepress/theme/components/TrainingCard.vue', import.meta.url));
const components = ['TrainingCard', 'TrainingDetails', 'TrainingRank', 'TrainingShiny', 'TrainingFlavors',
  'TrainingLevel', 'TrainingGuest', 'TrainingRow', 'TrainingUnit', 'GrowthTraining', 'PokemonSlot', 'PokedexSprite',
  'BoxSwitchState', 'BoxMoveSettings', 'BoxDayCareNotice', 'EliteLineup', 'EliteBattleReport'];
const pages = ['BlocBossView', 'BlocBoxResult', 'CandyBoxResult', 'CandyFactoryView', 'BoxTieNotice',
  'ChapterProgressionExplorer', 'CoreLineups', 'EliteBoxResult', 'GrowthRouteView', 'MyBoxView',
  'LegendBossLookup', 'UndergroundDailyAlternatives', 'UndergroundTraining', 'UndergroundMemberStrip',
  'UndergroundTripStats', 'UndergroundFloorChart', 'UndergroundBoxResults',
  'WinRateView', 'WorldBossBox'];
const members = () => [
  { key:'8:0', id:376, source:'under', level:73, rank:2, shiny:true, shinyBonus:6,
    up:{atk:8.244602,spa:8}, h:'spe', ban:['meteor-mash'] },
  { key:'8:1', id:376, source:'daycare', level:49, rank:0, shiny:true, shinyBonus:0, up:{}, h:'', ban:[] },
  { key:'8:2', id:55501, source:'box', level:100, rank:5, shiny:false, shinyBonus:18, up:{def:3}, h:'spd', ban:[] }
];
const plain = html => html.replace(/<[^>]+>/g, ' ');
const cards = html => html.split('role="listitem"').slice(1);
function page(en, {ssr=true, team=members(), settings={}, saved, opened=[]}={}) {
  const t = (zh,english) => en ? english : zh;
  const locale = {t, isEn:vue.ref(en), isJa:vue.ref(false), pokeName:id=>'Mon'+id, regionName:String, typeName:String, localePath:String,
    tf:(zh,english,args)=>t(zh,english).replace(/\{(\w+)\}/g,(_,k)=>args[k])};
  const box = {mons:team,autoSwitch:true,shinyDex:[]};
  // The host data, unrelated page widgets and all storage/worker hooks are isolated.
  const deps = {
    vue, vitepress:{withBase:p=>'/guide'+p}, '../utils/i18n':{useLocale:()=>locale,isMegaPokemon:id=>id>=70000},
    '../utils/domainI18n':{useDomainI18n:()=>({trFlavor:String,trTerm:String,trCat:String,trMove:String,
      trUgTheme:String,trProgressionRestriction:String})},
    '../utils/pageContext':{progressionRegion:vue.ref('kanto'),REGIONS:['kanto','johto','hoenn','sinnoh','unova','kalos']},
    '../utils/quickDex':{openQuickDex:id=>opened.push(id)}, '../utils/typeColor':{getTypeTextColor:()=>'black'},
    '../utils/sprite':{pokemonSpriteId:id=>id, pokemonSpriteUrl:id=>'normal/'+id,shinySpriteUrl:id=>'shiny/'+id},
    '../utils/shinySprites.data':{data:['376.png']},
    '../utils/useBox':{useBox:()=>({box:vue.ref(box),members:vue.ref(team),revision:vue.ref(8),error:vue.ref('')})},
    '../utils/boxTeam/simulation.mjs':{useBoxClock:()=>({date:vue.ref('2026-12-21')}),sideForSimulation:()=>undefined},
    '../utils/boxTeam/session':{rememberFields:(_,fields)=>{
      for(const [key,value] of Object.entries(settings)) fields[key].value=value;
    }, storageWarning:()=>false,findReport:()=>saved,readSetting:()=>null},
    '../utils/worldBossBox.mjs':{worldRequest:q=>q,worldKey:q=>q.phase},
    '../utils/worldBossReplay.mjs':{worldReplay:()=>null},
    '../../data/candy-guide-f43.json':fixture(),
    '../utils/pokedexSprites.data':{data:['376.png','55501.png','493.png']},
    './TeamSimulationLink.vue':()=>vue.h('a',{class:'team-sim-link'})
  };
  function resolve(id) {
    if(Object.hasOwn(deps,id)) return deps[id];
    if(!id.endsWith('.vue')) return require(id);
    const name=id.slice(2,-4);
    if(!components.includes(name) && !pages.includes(name) && name!=='WorldBossView') return ()=>null;
    return deps[id]=compileModule(name,ssr)(resolve);
  }
  const load = name => resolve('./'+name+'.vue').default;
  const render = async (name,props={}) => {
    const app=vue.createSSRApp(load(name),props);
    app.component('FeatureVersion',()=>null);
    const html=(await renderToString(app)).replace(/<!--.*?-->/gs,'');
    // The bookmark's read-only textarea contains JavaScript, not a member label.
    assert.doesNotMatch(plain(html.replace(/<textarea\b[^>]*>.*?<\/textarea>/gs,'')),/NaN|undefined|Infinity/);
    assert.doesNotMatch(html,/(?:src|aria-label|title)="[^"]*undefined/);
    return html;
  };
  return {render,load,t,locale,box};
}

test('all changed templates and scoped styles compile for client and SSR',()=>{
  for(const name of [...components,...pages]) {
    compileModule(name,false);
    compileModule(name,true);
  }
  for(const icon of ['shiny.svg', ...['spicy','dry','sour','bitter','sweet'].map(k=>'taste-'+k+'.png')]){
    assert.ok(existsSync(new URL('../docs/public/underground/'+icon,import.meta.url)),icon);
  }
  assert.match(source('TrainingRank'),/font: italic .*system-ui/);
  assert.match(source('TrainingFlavors'),/@container training/);
  assert.match(source('TrainingCard'),/focus-visible/);
  assert.doesNotMatch(source('TrainingUnit'),/<button|<a\b/);
  assert.match(source('TrainingRank'),/var\(--vp-c-text-1\)/);
});

// Use Vue's client renderer and native event bindings without a DOM, server or browser.
function mountCard(view) {
  const node=(tag,text='')=>({tag,text,children:[],props:{}});
  function remove(el){
    if(el.parent) el.parent.children.splice(el.parent.children.indexOf(el),1);
    el.parent=null;
  }
  function insert(el,parent,before) {
    remove(el);
    el.parent=parent;
    parent.children.splice(before ? parent.children.indexOf(before) : parent.children.length,0,el);
  }
  const setText=(el,text)=>{el.text=text;};
  const renderer=vue.createRenderer({
    createElement:tag=>node(tag), createComment:()=>node('#comment'), createText:text=>node('#text',text),
    parentNode:el=>el.parent, nextSibling:el=>el.parent?.children[el.parent.children.indexOf(el)+1],
    patchProp:(el,key,old,value)=>{el.props[key]=value;}, setText,
    setElementText:(el,text)=>{el.children=[];setText(el,text);}, insert, remove,
    insertStaticContent:(html,parent,before)=>{
      const el=node('#static',html);
      insert(el,parent,before);
      return [el,el];
    }
  });
  const root=node('root');
  const app=renderer.createApp({render:view});
  app.mount(root);
  const walk=el=>[el,...el.children.flatMap(walk)];
  return {find:cls=>walk(root).find(el=>el.props.class?.split(' ').includes(cls)),
    text:()=>walk(root).map(el=>el.text).join(''),unmount:()=>app.unmount()};
}

test('client keeps the current form, loan and shiny source in sync across slot changes',async()=>{
  const opened=[];
  const {load}=page(true,{ssr:false,opened});
  const card=load('TrainingCard');
  const member=vue.ref({...members()[0],source:'loan'});
  const ui=mountCard(()=>vue.h(card,{member:member.value,slotNo:2,borrowed:true}));
  const click=()=>{
    const button=ui.find('ps-dex-hit');
    assert.equal(button.tag,'button');
    assert.equal(button.props.type,'button');
    assert.match(button.props['aria-label'],/View .+ quick Pokédex/);
    button.props.onClick({stopPropagation(){}});
  };
  assert.equal(ui.find('training-guest').props['aria-label'],'Borrowed');
  assert.match(ui.text(),/\(\+6%\).*Lv\.73.*\+9\.25%/);
  click();
  member.value=members()[1];
  await vue.nextTick();
  assert.ok(!ui.find('training-guest'));
  assert.match(ui.text(),/\(\+0%\).*Lv\.49.*No taste/);
  assert.doesNotMatch(ui.text(),/\+9\.25%/);
  member.value={id:55501,shiny:true};
  await vue.nextTick();
  click();
  assert.equal(ui.find('training-dex').props.title,'Shiny Dex —');
  assert.equal(ui.find('ps-sprite').props.src,'shiny/55501');
  member.value=members()[2];
  await vue.nextTick();
  assert.equal(ui.find('ps-sprite').props.src,'normal/55501');
  assert.ok(!ui.find('training-dex'));
  assert.deepEqual(opened,[376,55501]);
  ui.unmount();
  assert.equal(ui.text(),'');
});

test('same narrow card switches shield → capture → shield without leaking a Dex value or taste',async()=>{
  const {load}=page(false,{ssr:false});
  const unit=load('TrainingUnit'), member=members()[0],shield=vue.ref(true);
  const ui=mountCard(()=>vue.h(unit,{member,position:'候补',fixedBonus:shield.value?10:undefined}));
  for(const on of [true,false,true]) {
    shield.value=on;
    await vue.nextTick();
    const star=ui.find('training-dex');
    assert.equal(star.props.title,on?'异色固定 +10%':'异色图鉴 +6%');
    assert.equal(star.props['aria-label'],star.props.title);
    assert.ok(ui.text().includes(on?'(+10%)':'(+6%)'));
    assert.doesNotMatch(ui.text(),/固定|Fixed/);
    assert.equal(!!ui.find('training-flavors'),!on);
    assert.equal(!!ui.find('box-moves'),!on);
  }
  ui.unmount();
});

test('floor charts open by default and toggle at desktop and narrow widths in both languages',async()=>{
  // Both entry points use the same trip container. The CSS contracts below
  // cover its breakpoints; state changes use the compiled client component.
  for (const name of ['UndergroundDailyBatches','UndergroundBoxResults']) {
    assert.match(source(name),/<UndergroundTripStats\s/);
    assert.match(source(name),/container:\s*trip\s*\/\s*inline-size/);
  }
  assert.match(source('UndergroundFloorChart'),/@container trip \(max-width:420px\)[\s\S]*?\.plot \{height:112px/);
  assert.match(source('UndergroundTripStats'),/@container trip \(max-width:330px\)[\s\S]*?\.plot-toggle svg \{display:none/);
  const base={start:150,floor:150,minutes:19,value:1200};
  for(const en of [false,true]) {
    const {render,t}=page(en);
    const {load}=page(en,{ssr:false});
    const stats=load('UndergroundTripStats');
    const legacy=await render('UndergroundTripStats',base);
    assert.doesNotMatch(legacy,/plot-toggle|floor-chart/);
    assert.ok(legacy.includes(t('估算到达','Est. floor')));
    for (const [width,extra] of [[640,{distribution:{min:149,counts:[1,2,1]}}], [288,{terminal:{149:1,150:2,151:1}}]]) {
      const props={...base,...extra};
      const html=await render('UndergroundTripStats',props);
      assert.match(html,/aria-expanded="true".*class="floor-chart"/s);
      assert.ok(html.includes('F151.0') && html.includes('F150–152'));
      assert.ok(html.includes(t('到达层分布','Distribution of floors reached')));
      const ui=mountCard(()=>vue.h('article',{style:{container:'trip / inline-size',width:width+'px'}},[vue.h(stats,props)]));
      const toggle=ui.find('plot-toggle');
      assert.equal(toggle.tag,'button');
      assert.equal(toggle.props.type,'button');
      assert.ok(ui.text().includes(t('分布图','Chart')));
      const initial=ui.text();
      assert.ok(ui.find('floor-chart'));
      assert.equal(String(toggle.props['aria-expanded']),'true');
      for (const open of [false,true]) {
        toggle.props.onClick();
        await vue.nextTick();
        assert.equal(!!ui.find('floor-chart'),open);
        assert.equal(String(toggle.props['aria-expanded']),String(open));
        assert.ok(ui.text().includes('F151.0'));
        if(open)assert.equal(ui.text(),initial);
      }
      ui.unmount();
    }
  }
});

for (const en of [false,true]) {
  const lang=en?'en':'zh';
  const {render,t,locale,box}=page(en);
  test(lang+' · final underground moves follow their own member, with no assignment messages',async()=>{
    const mons=[
      {...members()[0],id:248,level:100,ban:['rock-slide','earthquake']},
      {...members()[1],level:100,ban:['iron-head','meteor-mash']}
    ];
    const input={mons,shinyDex:[],underground:{assignments:{drafts:[[],[0],[],[]],road:[0],raid:[0]}}};
    const replay={seed:3,night:false};
    const trip={theme:'volcanic',slot:0,start:0,end:20,claim:20,eq:3,minutes:20,shards:1,geodeEq:2,
      fromFloor:1,meanFloor:2,trials:1,order:['1:0','loan:1:a:b','1:1'],
      loan:{id:289,level:100,rank:5,shiny:false,owner:'a',key:'b',ban:['scratch'],up:{},h:'',
        points:20,regionOk:true,usedToday:false,away:false},
      bans:[[],['scratch'],[]]};
    const view=one=>render('UndergroundBoxResults',{report:{seeds:{verify:3},income:{trips:[one],count:1}},
      revision:1,box:input,target:{themes:[one.theme],maxTrips:10}});
    const before=structuredClone(input);
    for (const one of [trip,{...trip,protected:true,replay}]) {
      const team=dispatchMembers(input,one);
      assert.deepEqual(team.map(m=>m.ban),one.bans);
      assert.deepEqual(team[1].restore,[]);
      const request=boxTripRequest(input,one,replay);
      assert.deepEqual(request.team.map(m=>[m.id,m.ban]),[[248,[]],[289,['scratch']],[376,[]]]);
      const html=await view(one);
      const slots=html.match(/<li\b.*?<\/li>/gs);
      assert.equal(slots.length,3);
      assert.match(slots[1],/ug-guest.*training-guest.*Mon289.*data-action="disabled"/s);
      assert.ok(slots[1].includes(t('已禁用 抓','Disabled Scratch')));
      assert.doesNotMatch(slots[1],/data-action="(?:disable|restore)"/);
      assert.doesNotMatch(html,/待命|取回|若仍在出战|团战|assigned to bay|Day Care|still battling|raid lineup|daycare-pickup/i);
    }
    // Only the complete settings matter. A discarded edit is not a restore instruction.
    const mixed=await view({...trip,bans:[['rock-slide','earthquake'],[],['iron-head']],
      loan:{...trip.loan,ban:[]},changes:[{key:'1:0',restore:['earthquake']}],acceptedGain:0});
    const [first,guest,last]=mixed.match(/<li\b.*?<\/li>/gs);
    assert.equal(first.match(/data-action="disable"/g).length,2);
    assert.ok(first.includes(t('禁用 地震','Disable Earthquake')));
    assert.doesNotMatch(first,/data-action="restore"/);
    assert.doesNotMatch(guest,/box-moves|data-action/);
    assert.match(last,/training-details.*data-action="disable".*data-action="restore"/s);
    assert.ok(last.includes(t('恢复 彗星拳','Enable Meteor Mash')));
    assert.deepEqual(input,before);
  });

  test(lang+' · one label per move, special move names and no controls inside simulator buttons',async()=>{
    const ban=['judgment-fairy','techno-blast-ice','vice-grip'];
    const html=await render('BoxMoveSettings',{ban,restore:['earthquake']});
    for(const name of [t('制裁光砾','Judgment')+' · fairy',t('高科技光炮','Techno Blast')+' · ice',t('夹住','Vise Grip')]){
      assert.ok(html.includes(name),name);
    }
    assert.equal(html.match(/data-action=/g).length,4);
    assert.doesNotMatch(await render('BoxMoveSettings',{ban:[],restore:[]}),/box-move/);
    const member={...members()[0],id:289,source:'loan',ban:['scratch']};
    for(const name of ['TrainingRow','TrainingUnit']){
      const props={member,guest:name==='TrainingRow'?true:'Loan',ban:member.ban,restore:['scratch']};
      const locked=await render(name,props);
      assert.ok(locked.includes(t('已禁用 抓','Disabled Scratch')));
      assert.doesNotMatch(locked,/<button|<a\b|data-action="restore"/);
      assert.doesNotMatch(await render(name,{...props,member:{...member,eliteGuest:true}}),/box-moves/);
    }
  });
  test(lang+' · level-only, preference-only and growth route references keep their data boundaries',async()=>{
    const lookup=await render('LegendBossLookup');
    assert.equal(lookup.match(/class="training-level"/g)?.length,6);
    assert.doesNotMatch(lookup,/training-rank|training-flavors|training-dex/);
    const chapter=await render('ChapterProgressionExplorer');
    assert.match(chapter,/ps-slot-no.*ps-buddy-pill.*training-level/s);
    const alt=await render('UndergroundDailyAlternatives',{teamId:'A',fromFloor:150,selections:{}});
    assert.ok(alt.includes('+20%') && alt.includes(t('忌 ','Avoid ')));
    assert.doesNotMatch(alt,/−20%|training-rank|training-level/);
    const growth=await render('GrowthRouteView');
    assert.match(growth,/gr-mon-card.*progress-build.*training-rank/s);
    assert.doesNotMatch(growth,/−20%/);
  });

  test(lang+' · unknown, untrained, zero, preference-only and one-sided builds stay distinct',async()=>{
    const missing=await render('TrainingCard',{member:{id:55501,shiny:true}});
    assert.match(missing,/shiny\/55501/);
    assert.match(missing,/shiny\.svg[^>]*>\(—\)/);
    assert.doesNotMatch(missing,/training-rank|Lv\.|training-flavors|\+0%|No taste|无口味/);
    const legacy={id:25,taste:'atk',penalty:'spa'};
    for (const simulator of [true,false]) {
      const liked=await render('TrainingDetails',{member:legacy,simulator});
      assert.ok(plain(liked).includes(t('喜 辣','Likes Spicy')));
      assert.ok(plain(liked).includes(t('忌 涩','Avoid Dry')));
      assert.doesNotMatch(liked,/%/);
    }
    const partial=await render('TrainingCard',{member:{...legacy,tastePct:10.25}});
    assert.match(partial,/\+10\.25%/);
    assert.doesNotMatch(partial,/20%/);
    const growth=await render('GrowthTraining',{rank:2,boost:'+13.4%',pair:['def','spd']});
    assert.match(growth,/R2.*taste-sour\.png.*\+13\.4%.*taste-bitter\.png/);
    assert.doesNotMatch(growth,/−20%/);
    assert.ok(plain(growth).includes(t('忌 苦','Avoid Bitter')));
    const bare=await render('GrowthTraining',{rank:0,boost:'',pair:['def','spd']});
    assert.match(bare,/R0/);
    assert.doesNotMatch(bare,/taste-|%/);
    const loose=await render('GrowthTraining',{rank:4,boost:'+16.2%'});
    assert.ok(loose.includes('+16.2%') && !loose.includes('data-stat='));
  });

  test(lang+' · compact Elite highlights changes across slots while keeping the opener and move controls',async()=>{
    const old=[{...members()[0],id:248,eliteGuest:true},{...members()[1],rank:3,level:81,shinyBonus:10,ban:['overheat']}];
    const next=[{...members()[0],eliteGuest:true},{...old[0],eliteGuest:false,ban:[]}];
    const changes=trainingChanges(old,next,locale,String).fields;
    const html=await render('EliteLineup',{team:next,compact:true,changes,leads:[1,0,1]});
    const [a,b]=html.match(/<li\b.*?<\/li>/gs);
    const marked = [...a.matchAll(/class="([^"]*)"/g)].map(m=>m[1].split(' '))
      .filter(list=>list.includes('el-changed')||list.includes('training-changed')).flat();
    for (const key of ['el-position','training-guest','training-rank','training-dex','training-level','flavors']) {
      assert.ok(marked.includes(key),key);
    }
    assert.match(a,/el-lead[^>]*>[^<]*2</);
    assert.match(b,/el-lead[^>]*>[^<]*1·3</);
    assert.ok(b.includes(t('自有','Owned')) && b.includes(t('无禁招','No moves disabled')));
    assert.doesNotMatch(a,/box-moves/); // Elite loans always use open moves.
    const owned=await render('EliteLineup',{team:[members()[0]],compact:true,changes:[['ban']]});
    assert.match(owned,/box-moves el-changed/);
    assert.ok(owned.includes(t('彗星拳','Meteor Mash')));
  });

  test(lang+' · full Elite report keeps a borrowed copy separate from the same species and preserves meters',async()=>{
    const team=members().slice(0,2), order=['8:0','loan:1'];
    const plan={order,opening:[order[1],order[0]],openingSlots:1,loan:{...team[1],key:order[1]},
      selected:{n:10,wins:4,rate:.4,avgDamage:10,avgTurns:3,damage:[20,80],alive:[1,7]},
      changes:[{key:'8:0',restore:['iron-head']}]};
    const html=await render('EliteBoxResult',{report:{revision:8,plans:[plan,plan]},revision:8,teamIndex:1,
      simulation:{team,seed:1234,autoSwitch:false}});
    assert.ok(html.includes('1234')&&html.includes('02')&&html.includes('data-switch="off"'));
    assert.equal((html.match(/data-action="disable"/g)??[]).length,1);
    assert.equal((html.match(/data-action="restore"/g)??[]).length,1);
    const [a,b]=html.match(/<article\b.*?<\/article>/gs);
    assert.match(a,/Mon376.*\(\+6%\).*Lv\.73.*data-action="disable".*data-action="restore".*20\.0%.*10\.0%/);
    assert.doesNotMatch(a,/data-guest-icon|eb-lead/);
    assert.match(b,/data-guest-icon.*Mon376.*\(\+0%\).*Lv\.49.*eb-lead.*80\.0%.*70\.0%/);
    assert.doesNotMatch(b,/data-action|taste-/);
  });

  test(lang+' · shield value is compact and fixed, capture uses the real Dex and taste',async()=>{
    const expected=t('异色固定','Fixed shiny bonus')+' +10%';
    for (const compact of [false,true]) {
      const line=await render('EliteLineup',{shield:true,compact,team:members()});
      const stars=[...line.matchAll(/<span class="training-dex"[^>]*>.*?<\/span>/gs)].map(m=>m[0]);
      assert.equal(stars.length,2);
      for (const star of stars) {
        assert.equal(plain(star).trim(),'(+10%)');
        assert.ok(star.includes('title="'+expected+'" aria-label="'+expected+'"'));
      }
      assert.doesNotMatch(plain(line),/固定|fixed|\+6%|\+0%|\+18%/i);
    }
    const shield=await render('WorldBossView',{phase:'shield'});
    assert.match(shield,/shiny\.svg[^>]*>\(\+10%\)/);
    assert.ok(shield.includes('aria-label="'+expected+'"'));
    assert.doesNotMatch(plain(shield),/固定 \+|Fixed \+/);
    const order=['8:0','8:1','8:2'];
    const saved={status:'complete',expected:900,teams:[{expected:900,seconds:50,order}],
      order,runs:10,wins:4,winRate:.4,meanWinTurns:4,catchGivenWin:.01};
    for (const phase of ['shield','capture']) {
      const pageHtml=await page(en,{saved}).render('WorldBossBox',{phase});
      const slots=pageHtml.split('data-world-team')[1];
      assert.match(slots,/data-index="0".*Box 1.*data-index="1".*Box 2.*data-index="2".*Box 3/s);
      if(phase==='shield') {
        assert.equal(slots.match(/\(\+10%\)/g)?.length,2);
        assert.equal(slots.split('title="'+expected+'" aria-label="'+expected+'"').length,3);
        assert.doesNotMatch(plain(slots),/固定|Fixed/);
        assert.doesNotMatch(slots,/\+6%|\+18%|data-stat=|data-action=/);
      } else {
        assert.match(slots,/\(\+6%\).*\+9\.25%.*\+9\.01%.*data-action="restore".*\(\+0%\)/s);
        assert.doesNotMatch(slots,/Fixed shiny|异色固定|\+18%|data-action="disable"/);
      }
    }
  });

  test(lang+' · collection keeps location, slot identity, short builds and quick dex buttons',async()=>{
    const html=await render('MyBoxView');
    const rows=cards(html);
    assert.equal(rows.length,3);
    assert.match(rows[0],/ps-dex-hit.*\(\+6%\).*Lv\.73.*\+9\.25%.*−20%/s);
    assert.ok(rows[0].includes(t('地下通道','Underground')));
    assert.match(rows[0],/data-action="disable".*location/s);
    assert.ok(rows[0].includes(t('禁用 彗星拳','Disable Meteor Mash')));
    assert.doesNotMatch(rows[1],/box-moves/);
    assert.match(rows[1],/R0.*\(\+0%\).*Lv\.49/s);
    assert.ok(rows[1].includes(t('培育屋','Day Care')));
    assert.doesNotMatch(rows[2],/training-dex|\+18%/);
    assert.match(rows[2],/R5.*normal\/55501.*taste-sour\.png.*taste-bitter\.png/s);
    const loan={...members()[2],id:248,shiny:true,shinyBonus:14,source:'loan'};
    const tie=await render('BoxTieNotice',{box,impact:{state:'reversal',alternative:{
      order:['loan:1','8:0'],loan,changes:[]}}});
    assert.match(tie,/training-guest.*Mon248.*\(\+14%\).*Mon376.*Lv\.73.*data-action="disable"/s);
  });

  test(lang+' · personal factory and block results use member keys, independent ban and restore lists',async()=>{
    const team=members(),changes=[{key:team[0].key,restore:['iron-head']}];
    const selected={n:12,rare:0,xl:0,big:0,mean:0,claims:[],highest:0,
      blocks:0,rainbow:0,colors:{},reach:Array(30).fill(0)};
    const plan={team,selected,baseline:selected,delta:{rare:0,xl:0,big:0},changes};
    const report={target:{type:'grass',id:214,flavor:'atk'},recommended:plan,recommendation:plan,autoSwitch:true};
    const before=JSON.stringify(report);
    for (const name of ['CandyBoxResult','BlocBoxResult']) {
      const html=await render(name,{report});
      const slots=cards(html);
      assert.equal(slots.length,3);
      assert.match(slots[0],/ps-slot-no[^>]*>1<.*R2.*Lv\.73.*\+9\.25%.*data-action="disable".*data-action="restore"/s);
      assert.match(slots[1],/ps-slot-no[^>]*>2<.*R0.*Lv\.49/s);
      assert.doesNotMatch(slots[1],/data-action=/);
      if(name==='CandyBoxResult') assert.match(html,/data-switch="on"/);
    }
    assert.equal(JSON.stringify(report),before);
  });

  test(lang+' · public block and candy guides keep the same party, transfer gate and partial percent profile',async()=>{
    const boss=blocs.bosses.find(b=>b.bossId===214);
    for(const [tierKey,publicFlavor] of [['r0',''],['r5',''],['r5','atk']]){
      const html=await page(en,{settings:{selectedBossId:214,tierKey,publicFlavor}}).render('BlocBossView');
      const slots=cards(html);
      const {team}=blocPublicRequest(boss,tierKey,publicFlavor||'all');
      assert.equal(slots.length,10);
      assert.equal(html.includes('team-sim-link'),!!publicFlavor);
      for(const [i,m] of team.entries()) {
        const slot=slots[i];
        assert.ok(slot.includes('>R'+m.rank+'<')&&slot.includes('Lv.100'));
        assert.equal(slot.includes('training-dex'),m.shiny);
        assert.deepEqual([...slot.matchAll(/data-stat="(\w+)"/g)].map(x=>x[1]),m.shiny?[m.taste,m.penalty]:[]);
      }
    }
    const html=await render('CandyFactoryView');
    const rows=cards(html);
    assert.equal(rows.length,6);
    assert.match(rows[0],/R5.*\+9\.25%.*\+9\.01%.*−20%/s);
    assert.match(rows[1],/data-action="disable"/);
    assert.match(rows[3],/R4.*Lv\.99.*\+17\.125%/s);
    assert.doesNotMatch(rows[3],/training-dex/);
    assert.ok(html.includes('team-sim-link')&&html.includes(t('自动替换关','Auto-switch off')));
  });
}
