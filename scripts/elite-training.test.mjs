import assert from 'node:assert/strict';
import test from 'node:test';
import {trainingOptions,trainingChanges} from '../docs/.vitepress/theme/utils/eliteTraining.mjs';

const regions={435:'sinnoh',589:'unova',55501:'unova',289:'hoenn',376:'hoenn',462:'sinnoh'};
const make=(id,owned,loan,rank=5)=>({id,request:{team:[435,589,55501,289,376,462].map((id,i)=>({
  id,shiny:true,level:100,rank:i?rank:5,shinyBonus:i?owned:loan,eliteGuest:!i,ban:[],
  up:{atk:25},h:'spa'
}))}});
for(const en of [false,true]){
  const t=(zh,eng)=>en?eng:zh,locale={t,pokeName:String,regionName:String};
  const render=(list,other)=>trainingOptions(list,other,locale,regions);
  test('compare the selected build to its own baseline without changing either team '+en,()=>{
    const base=make(0,0,20).request.team;
    Object.assign(base[5],{rank:0,taste:'',up:{},h:''});
    const fed=structuredClone(base);
    Object.assign(fed[5],{taste:'spa',up:{spa:25},h:'atk'});
    const compare=team=>trainingChanges(base,team,locale,String);
    const delta=compare(fed);
    assert.deepEqual(delta.fields,[[],[],[],[],[],['taste']]);
    assert.deepEqual(delta.groups,[{names:'6 462',changes:[t('口味 未开 → 特攻 +20% / 物攻 −20%','Taste Off → SpA +20% / Atk −20%')]}]);
    const high=structuredClone(fed);
    high[5].rank=3;high[1].rank=3;
    high[1].shinyBonus=6;high[4].shinyBonus=6;high[0].shinyBonus=8;
    const changes=compare(high);
    assert.deepEqual(changes.fields,[['dex'],['rank','dex'],[],[],['dex'],['rank','taste']]);
    assert.deepEqual(changes.groups.find(g=>g.names==='6 462').changes,[t('进阶','Rank')+' R0 → R3',...delta.groups[0].changes]);
    assert.deepEqual(changes.groups.find(g=>g.names===t('2 589、5 376','2 589, 5 376')).changes,[t('图鉴','Dex')+' +0% → +6%']);
    assert.deepEqual(compare(base).groups,[]);
    assert.deepEqual(compare(fed),delta);
  });
  test('order changes do not transfer the previous occupant’s training '+en,()=>{
    const base=make(0,10,20,1).request.team;
    const current=structuredClone(base);current.reverse();current[0].ban=['test'];
    const {fields}=trainingChanges(base,current,locale,String);
    assert.deepEqual(fields[0],['position','ban']);
    assert.deepEqual(fields.slice(1),Array(5).fill(['position']));
  });
  test('the team header keeps shared training but leaves Dex on members '+en,()=>{
    const {fixed,rows}=render([make(0,20,20)]);
    assert.deepEqual(fixed,['Lv.100','R5']);
    assert.deepEqual(rows,[]);
    assert.deepEqual(render([make(1,6,8)]).fixed,fixed);
  });
  test('two paths share one endpoint, with only measured Dex pairs '+en,()=>{
    const end=make(1,6,20);
    const {fixed,rows,builds}=render([make(0,2,20),end],[make(2,6,8),make(3,6,12),end]);
    assert.deepEqual(fixed,['Lv.100','R5']);
    assert.deepEqual(builds.map(x=>x.id),[0,1,2,3]);
    assert.deepEqual(rows.map(r=>r.label),[t('好友图鉴 +20% · 本方图鉴','Friend Dex +20% · Owned Dex'),
      t('本方图鉴 +6% · 好友图鉴','Owned Dex +6% · Friend Dex')]);
    assert.deepEqual(rows.map(r=>r.options.map(b=>b.detail)),[['+2%','+6%'],['+8%','+12%']]);
  });
  test('regular members do not contribute a Dex value to their region '+en,()=>{
    const builds=[make(0,6,8),make(1,10,8)];
    for(const {request:{team}} of builds){
      // #589 and #55501 are both from Unova.
      team[1].shiny=false;
      team[1].shinyBonus=0;
    }
    const {rows}=render(builds);
    assert.equal(rows[0].label,t('本方图鉴','Owned Dex'));
    assert.deepEqual(rows[0].options.map(b=>b.detail),['+6%','+10%']);
  });
  test('a mixed rank shows the single exception and the remaining owned rank '+en,()=>{
    for(const i of [1,5]){
      const low=make(0,6,20);
      low.request.team[i].rank=4;
      const {rows}=render([make(1,20,20)],[{...low,requirements:{early:[low.request.team[i].id]}}]);
      assert.ok(rows[1].label.includes(t('提前规划','Plan ahead')));
      assert.ok(rows[1].label.includes(low.request.team[i].id+' R4 · '+t('其余','Others')+' R5'));
    }
  });
  test('member differences, shared regions, taste and zero survive compact display '+en,()=>{
    const base=make(0,0,8,3),other=make(1,0,8,4);
    for(const m of base.request.team.slice(1))delete m.up;
    other.request.team[5].shinyBonus=12;
    other.request.team[1].rank=5;
    const {rows,fixed}=render([base,other]);
    assert.ok(fixed.every(text=>!/图鉴|Dex/.test(text)));
    assert.doesNotMatch(rows[0].label,/好友图鉴|Friend Dex/);
    assert.match(rows[0].label,en?/Owned rank/:/本方进阶/);
    assert.match(rows[0].options[0].detail,en?/R3 · \+0% · Off/:/R3 · \+0% · 未开/);
    assert.match(rows[0].options[1].detail,/589 R5.*sinnoh \+12%.*\+20%/);
    assert.deepEqual(other.request.team.map(m=>m.shinyBonus),[8,0,0,0,0,12]);
  });
}
