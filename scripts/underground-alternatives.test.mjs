import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { availableChoices, choiceId, groupLineups, lineup, restoreChoices } from '../docs/.vitepress/theme/utils/undergroundAlternatives.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../docs/.vitepress/data/${name}.json`,import.meta.url)));
const data=read('underground-daily-alternatives');
const base=read('underground-daily-batches').profiles.allRobust;
const study=read('underground-reserves');
const members=read('pokemon-index');
const forms=new Map(read('pokedex-full').list.map(r=>[r.id,r]));
const mega=code=>{ const form=forms.get(Math.abs(code));return form.cat==='mega'||Boolean(form.megaTag); };
const cells=Object.entries(data.teams);
function checkDay(selections) {
  const units = cells.flatMap(([id,t]) => lineup(t,t.choices.find(c=>choiceId(c)===selections[id])).map(code=>data.members[code].unit));
  assert.equal(units.length,30);
  assert.equal(new Set(units).size,30);
}

test('each dispatch alternative matches the exact cave and slot, same-day roster and Mega limit',()=>{
  assert.equal(study.build,data.build);
  assert.equal(study.rosterHash,data.rosterHash);
  const slots=new Set();
  let n=0;
  for (const [id,team] of cells) {
    const original=base.teams.find(t=>t.id===id);
    assert.deepEqual(team.ids,original.ids);
    assert.equal(team.cave,original.key);
    assert.deepEqual(team.ids.map(c=>data.members[c].unit),original.bodyIds);
    assert.equal(new Set(team.choices.map(choiceId)).size,team.choices.length);
    let last=Infinity;
    for(const c of team.choices){
      assert(c.min>0 && c.floor>=149 && c.eq>=0 && c.eq<=last);
      last=c.eq;
      const codes=lineup(team,c);
      assert.equal(new Set(codes.map(Math.abs)).size,3);
      assert(codes.filter(mega).length<=1);
      assert(members[Math.abs(c.code)] && data.members[c.code].flavor);
      assert.equal(data.members[c.code].pool,c.code<0?'ordinary':study.pools[c.code]);
      assert.notEqual(data.members[c.code].pool,'1A');
      checkDay({[id]:choiceId(c)});
      slots.add(team.ids[c.pos]);
      n++;
    }
  }
  assert.deepEqual(slots,new Set(study.slots.map(s=>s.target)));
  assert.equal(n,data.runs===60?2103:81);
});

test('reversible Mega and base exclude each other, regular and Shiny remain independent',()=>{
  const megaChoice=data.teams.C.choices.find(c=>c.code===71421);
  const baseChoice=data.teams.H.choices.find(c=>c.code===142);
  const saved={C:choiceId(megaChoice),H:choiceId(baseChoice)};
  assert(!availableChoices(data,'H',{C:saved.C}).some(c=>c.code===142));
  assert(!availableChoices(data,'C',{H:saved.H}).some(c=>c.code===71421));
  assert(availableChoices(data,'H',{}).some(c=>c.code===142));
  assert(availableChoices(data,'G',{}).some(c=>c.code===-73821));
  assert.deepEqual(restoreChoices(data,saved,[['H'],['C']]),{H:saved.H});
  assert.deepEqual(restoreChoices(data,{...saved,A:'1:9999'},[['C'],['A','H']]),{C:saved.C});
});

test('all 15 openings keep 30 separate individuals on reload, undo and reselection',()=>{
  for(const {waves} of base.routes){
    let saved={};
    for (const id of waves.flat()) {
      const first=availableChoices(data,id,saved)[0];
      if(first) saved[id]=choiceId(first);
      checkDay(saved);
      assert.deepEqual(restoreChoices(data,saved,waves),saved);
    }
    for(const id of waves.flat().reverse()) {
      delete saved[id];
      checkDay(saved);
      const last=availableChoices(data,id,saved).at(-1);
      if(last) saved[id]=choiceId(last);
      checkDay(saved);
    }
  }
});

test('colors share one ordered trio without losing measured variants or saved dispatch identity',()=>{
  for(const [id,team] of cells){
    const groups=groupLineups(team,availableChoices(data,id,{}));
    const combos=groups.map(g=>g.variants[0].ids.map(Math.abs).join());
    assert.equal(new Set(combos).size,groups.length);
    assert.equal(combos[0],team.ids.join());
    assert.equal(groups.flatMap(g=>g.variants).length,team.choices.length+1);
    for(const [i,group] of groups.entries()) for(const v of group.variants){
      assert.equal(v.ids.map(Math.abs).join(),combos[i]);
      if (!v.choice) continue;
      const saved=restoreChoices(data,{[id]:v.token},[[id]]);
      assert.equal(saved[id],v.token);
      assert.deepEqual(lineup(team,team.choices.find(x=>choiceId(x)===saved[id])),v.ids);
    }
  }
  const original=groupLineups(data.teams.D,data.teams.D.choices)[0];
  assert(original.variants.some(v=>v.ids[0]===245));
  assert(original.variants.some(v=>v.ids[0]===-245));
  assert(original.variants.every(v=>v.ids.filter(n=>n<0).length<=1));
});

import { createPartyPlanner } from '../docs/.vitepress/theme/utils/undergroundAlternatives.mjs';
const rules = read('underground-party-options');
const planner = createPartyPlanner(data,rules);
test('all 22 regular same-form fallbacks work together, including all 18 multi-color trios',()=>{
  const saved={};let n=0,multi=0;
  for(const [id,t] of cells){
    const all=t.ids.map(c=>rules.members[c].legend?-c:c);
    for(let mask=1;mask<8;mask++){
      const party=t.ids.map((c,i)=>mask&(1<<i)?-c:c);
      if(party.some(c=>c<0&&!rules.members[-c].legend)) continue;
      const token=planner.encode(id,party);
      assert(planner.accepts(id,token,saved),token);
      if(party.filter(c=>c<0).length>1)multi++;
      if(Object.keys(rules.extra.D).length)assert(planner.stats(id,party)?.min>0);
    }
    n+=all.filter(c=>c<0).length;
    saved[id]=planner.encode(id,all);
  }
  assert.equal(n,22);assert.equal(multi,18);
  const bodies=cells.flatMap(([id])=>planner.current(id,saved).map(c=>rules.members[c].unit));
  assert.equal(new Set(bodies).size,30);
  for(const route of base.routes)assert.deepEqual(planner.restore(saved,route.waves),saved);
});
test('both regular legends plus a Mega replacement stay together across reload; no invented metrics',()=>{
  const saved={D:'0:-245|1:-382'};
  const substitute=planner.alternatives('D',2,saved).find(c=>c.code===71421);
  assert(substitute);
  saved.D=substitute.token;
  assert.deepEqual(planner.current('D',saved),[-245,-382,71421]);
  assert.equal(planner.stats('D',planner.current('D',saved)),undefined);
  assert.deepEqual(planner.restore(saved,[['D','C']]),saved);
  assert(!planner.alternatives('C',0,saved).some(c=>[142,71421,-382,-245].includes(c.code)));
  assert(!planner.accepts('D','0:-245|1:-245',{}));
  assert(!planner.accepts('D','2:-74451',{}));
  assert(!planner.accepts('D','0:71811',{}));
  assert(!planner.accepts('A','2:-644',{}));
  assert(!planner.accepts('G','0:71421',{}));
  assert.deepEqual(planner.restore({D:'0:-245',A:'9:0'},[['D','A']]),{D:'0:-245'});
});
test('five regular Mega positions allow only compatible substitutes; preserves form and color',()=>{
  let count=0,positions=0;
  for(const [id,t] of cells)for(const [pos,c] of t.ids.entries()){
    if(!rules.members[c].mega || rules.members[c].legend)continue;
    positions++;
    for(const item of planner.alternatives(id,pos,{})){
      assert(planner.accepts(id,item.token,{}));
      if(Object.keys(rules.extra.D).length)assert(item.stats?.min>0);
      count++;
    }
  }
  assert.equal(positions,5);assert.equal(count,505);
});
