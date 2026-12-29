import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import * as vue from 'vue';
import * as renderer from 'vue/server-renderer';
import {parse,compileScript} from 'vue/compiler-sfc';
import * as helpers from '../docs/.vitepress/theme/utils/eliteDex.mjs';
import * as core from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import * as training from '../docs/.vitepress/theme/utils/eliteTraining.mjs';
import {importDex} from './import-elite-dex.mjs';
import {source} from './import-elite-training.mjs';
import {dexRows,dexTeam,guestSteps,syncLine} from '../docs/.vitepress/theme/utils/eliteDex.mjs';
const capture={encounter:'chroma'};
const eq=assert.deepEqual;

// Synthetic evidence only. Two owned members share the guest's region.
function example(){
  const stage='chroma/150/0',regions={1:'kanto',4:'kanto',7:'kanto',152:'johto',252:'hoenn',255:'hoenn'};
  const members=[1,4,7,152,252,255].map((id,i)=>({id,level:100,rank:5,ban:[],shiny:i!==5,
    ...i===0&&{eliteGuest:true,source:'loan'},shinyBonus:i===5?0:20,up:{spa:25},h:'atk'}));
  const anchor={team:[0,1,2,3,4,5],night:false};
  const table={members,regions,plans:{small:{[stage]:[[0]]}},training:{...source,groups:{0:{stage,builds:[anchor]}}}};
  function point(dex,wins,sb=8){
    const team=members.map((m,i)=>({id:m.id,region:regions[m.id],level:m.level,rank:m.rank,ban:[],shiny:m.shiny,
      taste:{up:{spa:25},h:'atk',n:16},guest:!i,uid:'slot-'+i,bonus:!i?sb:m.shiny?dex:0}));
    const {id,shiny,level,rank,uid,taste}=team[0];
    const raw=Buffer.alloc(2000);
    for(let i=0;i<1000;i++)raw.writeUInt16LE(33+(i<wins?2:0),i*2);
    return {seed:200,n:1000,notEntered:0,exits:0,wins,losses:1000-wins,turns:wins,balls:wins,stored:0,dex,
      raw:raw.toString('base64'),rawSha256:createHash('sha256').update(raw).digest('hex'),
      conditions:{at:'2027-01-05T12:00:00.000Z',autoSwitch:true,night:false,weather:'clear'},
      meta:{uids:team.map(m=>m.uid),team,card:{id,shiny,level,rank,taste,sb},guest:uid,gate:null,
        dex:Object.fromEntries(['kanto','johto','hoenn'].map(r=>[r,[dex*5,100,dex/2]]))}};
  }
  const points=[point(4,800),point(6,0),point(10,499),point(12,500),point(14,480)];
  const lines=[{axis:'all',points},{axis:'all',points:[point(6,510,20)]}];
  const packet={game:{...source},studies:[{stage,group:0,anchor:0,lines}]};
  return {table,packet,points,lines};
}

test('gaps, actual zero, research only and first qualifying measurement stay distinct',()=>{
  const {table,packet}=example(),data=importDex(table,packet),study=data.dexComparisons[0];
  eq(data.training,table.training);eq(table.dexComparisons,undefined);eq(data.dexComparisons[1],undefined);
  assert.doesNotMatch(JSON.stringify(study),/uid|slot-|raw|seed|meta|conditions/);
  eq(guestSteps,[8,10,12,14,16,18,20]);
  const line=syncLine(study.lines,8),rows=dexRows(line,capture);
  eq(rows.map(r=>r.dex),[6,8,10,12,14,16,18,20]);eq(rows[0].rate,0);eq(rows[0].delta,null);
  eq(rows[1],{dex:8});eq(rows[2].delta,null);eq(rows[2].passes,false);
  eq(rows.find(r=>r.passes).dex,12);eq(rows[3].delta,0.1);eq(rows[4].delta,-2);
  eq(dexRows(line,capture,true)[2].passes,false);
  eq(dexRows(syncLine(study.lines,20),capture).find(r=>r.passes).dex,6);
  assert(dexRows(syncLine(study.lines,12),capture).every(r=>!('wins' in r)));
});

test('neither threshold promotes a rounded near miss',()=>{
  for(const [target,min] of [[capture,50000],[{},2000]]){
    const points=[min-1,min].map((wins,i)=>({dex:6+i*2,n:100000,wins}));
    eq(dexRows({points},target).slice(0,2).map(r=>r.passes),[false,true]);
  }
});

test('rendering sparse loans, true zero and a no-loan stage in both languages',async()=>{
  const filename='EliteDexComparison.vue';
  const file=new URL('../docs/.vitepress/theme/components/'+filename,import.meta.url);
  const {descriptor}=parse(readFileSync(file,'utf8'),{filename});
  const {content}=compileScript(descriptor,{id:'comparison',inlineTemplate:true,templateOptions:{ssr:true}});
  const compile=new Function('module','require',transformSync(content,{format:'cjs'}).code);
  for(const en of [false,true]){
    const t=(a,b)=>en?b:a,tf=(a,b,args)=>t(a,b).replace(/\{(\w+)\}/g,(_,k)=>args[k]);
    const imports={vue,'vue/server-renderer':renderer,'../utils/eliteDex.mjs':helpers,'../utils/eliteCore.mjs':core,'../utils/eliteTraining.mjs':training,
      '../utils/i18n':{useLocale:()=>({t,tf,regionName:String,pokeName:String})},'./EliteLineup.vue':{render:()=>null}};
    const mod={exports:{}};compile(mod,key=>imports[key]);
    const {table,packet}=example(),study=importDex(table,packet).dexComparisons[0];
    const render=(lines,team=table.members)=>renderer.renderToString(vue.h(mod.exports.default,{
      lines,anchor:{request:{team},measured:source.version},target:capture,regions:table.regions}));
    const missing=await render(study.lines.slice(1));
    assert(missing.includes(t('缺测','No data')));assert.doesNotMatch(missing,/0\/1000|ed-first/);
    assert.doesNotMatch(missing,/投球|throws|实捕|caught/);
    const zero=await render(study.lines);
    assert(zero.includes(t('投球 0 · 实捕 0','0 throws · 0 caught')));
    assert.match(zero,/0\/1000/);assert(zero.includes(t('未达标','Below')));
    assert(zero.includes(t('已测档中首个达标','First tested pass'))&&zero.includes('+12% → 50%'));
    const owned=await render([{...study.lines[0],guestBonus:null}],table.members.map(m=>({...m,eliteGuest:false})));
    assert.doesNotMatch(owned,/ed-guests|ed-role|好友|Loan/);assert.match(owned,/0\/1000/);
  }
});

test('regional changes leave the other regions, same-region guest and ordinary colour alone',()=>{
  const {table,packet,points,lines}=example(),p=structuredClone(points[3]);p.dex=14;
  p.meta.dex.kanto=[70,100,7];for(const i of [1,2])p.meta.team[i].bonus=14;
  lines.push({axis:'kanto',points:[points[3],p]});
  const line=importDex(table,packet).dexComparisons[0].lines.at(-1);
  const bonuses=l=>dexTeam(table.members,table.regions,l,14).map(m=>m.shinyBonus);
  eq(bonuses(line),[8,14,14,12,12,0]);eq(bonuses({...line,axis:'all'}),[8,14,14,14,14,0]);
  eq(table.members[1].shinyBonus,20);
  p.meta.team[3].bonus=16;p.meta.dex.johto=[80,100,8];assert.throws(()=>importDex(table,packet),/unrelated Dex/);
});

test('a control needs independently owned slots and repeat fights cannot add a guest',()=>{
  const {table,packet,points,lines}=example(),study=packet.studies[0];
  lines.push({axis:'all',owned:true,points:[structuredClone(points[1])]});
  assert.throws(()=>importDex(table,packet),/training or slot/);
  const p=lines.at(-1).points[0];p.meta.card=null;p.meta.guest=null;
  Object.assign(p.meta.team[0],{guest:false,uid:'new-owned',bonus:6});p.meta.uids[0]='new-owned';
  const owned=syncLine(importDex(table,packet).dexComparisons[0].lines,null);
  const team=dexTeam(table.members,table.regions,owned,6);
  assert(team.every(m=>!m.eliteGuest));eq(team[0].shinyBonus,6);eq(team[0].source,'owned');
  study.stage=table.training.groups[0].stage='elite/150/5/repeat';table.plans.small[study.stage]=[[0]];
  assert.throws(()=>importDex(table,packet),/loan count/);
});

test('reject mismatched source, trials, role, time, feed, prerequisites and member slots',()=>{
  for(const edit of [
    x=>x.packet.game.version='historical',x=>x.packet.studies[0].stage='other',x=>x.table.members[2].rank=0,
    x=>x.points[1].notEntered++,x=>x.points[1].exits++,x=>x.points[1].turns++,x=>x.points[1].rawSha256='stale',
    x=>x.points[1].meta.gate='locked',x=>x.points[1].meta.card.sb=10,x=>x.points[1].meta.team[0].legend=true,
    x=>x.points[1].meta.team[1].bonus=8,x=>x.points[1].meta.team[5].bonus=6,x=>x.points[1].meta.team.reverse(),
    x=>x.points[1].meta.team[1].taste.n--,x=>x.points[1].meta.team[1].ban=['test'],x=>x.points[1].conditions.autoSwitch=false,
    x=>x.points[1].meta.uids[1]='swapped',x=>x.lines[1].points[0].conditions.at='other',x=>x.lines[1].points[0].seed++,
    x=>x.lines[1].points[0].meta.progress='new',x=>x.lines.push(x.lines[0])]){
    const x=example();edit(x);assert.throws(()=>importDex(x.table,x.packet),assert.AssertionError,String(edit));
  }
});
