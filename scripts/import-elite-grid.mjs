// Offline only. Import independent, signed FORMAT rows after maintenance review.
// The site retains only lineups, measured outcomes and owned comparison vectors.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import route from '../docs/.vitepress/data/core-route.json' with {type:'json'};
import {stageTarget} from './import-elite-training.mjs';
import {isCapture,qualified} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {validMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {partyIssue,editMoves} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {verifyBatch} from './elite-grid-receipts.mjs';
import {tasteBoost} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {teamClass,rosterKey} from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';

export const sources={
  '0.6.35':['4683d5b759','443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682'],
  '0.6.351':['ab134b0fa7','a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4'],
  '0.6.353':['fcec65bbe0','a8d6877e98abb0276c9a0520c0fdcd29f847709432fad74938eeda8596b06623']
};
const rosterSHA='170393db36e4928ea7e456f558020f48804092ccb231ecfe6611197a8cbb0109';
const nonnegative=x=>Number.isSafeInteger(x)&&x>=0;
const forbidden=new Set([71501,71502,73801,73811,73821,73831,73841,77191,73761]);

export function registrations(team){
  const dex=new Map();
  for(const m of team)if(!m.eliteGuest){
    const region=base.regions[m.id];
    assert(route.dex[region],'missing region');
    if(dex.has(region))assert.equal(dex.get(region),m.shinyBonus,'shared regional bonus');
    dex.set(region,m.shinyBonus);
  }
  let total=0;
  for(const [region,pct] of dex){
    const [initial,size]=route.dex[region];
    total+=Math.ceil(size*pct/20)-initial;
  }
  return total;
}

function member(m){
  const {id,shiny,level,rank,shinyBonus,ban,taste,tastePct,penaltyPct}=m;
  const guest=m.eliteGuest===true;
  assert(validMember(m)&&shiny&&!forbidden.has(id)&&shinyBonus>=(guest?8:6)&&shinyBonus%2===0,'invalid member');
  assert(guest?m.source==='loan'&&teamClass([m])==='regular':!m.source||m.source==='owned','loan source');
  assert(Array.isArray(ban)&&ban.every(k=>typeof k==='string'),'bans');
  if(ban.length)assert(editMoves({...m,ban:[]},{disable:ban}),'invalid disabled move');
  if([72821,73731,74451].includes(id))assert.equal(rank,5,'rank stone');
  const out={id,shiny,level,rank,shinyBonus,ban,taste,tastePct,penaltyPct,...guest&&{eliteGuest:true,source:'loan'}};
  if(taste){
    const {h,up,penalty}=m;
    const direction=!guest&&route.members[id]?.taste;
    if(direction)assert.deepEqual([taste,h],direction,'core taste');
    assert(h===penalty&&h&&penaltyPct===20&&Number.isFinite(tastePct)&&
      Object.values(up).every(x=>Number.isFinite(x)&&x>=0&&x<=25)&&
      Math.abs(tastePct-100*tasteBoost(up[taste]))<0.00501,'taste panel');
    Object.assign(out,{h,up,penalty});
  }else assert(taste===''&&tastePct===0&&penaltyPct===0&&!m.up&&!m.h,'taste off');
  return out;
}

export function compileGrid(roster,rows){
  assert(Array.isArray(rows),'expected a FORMAT array');
  const slots=new Map(roster.map(c=>[c.group,c]));
  const members=[],dictionary=new Map(),groups={},seen=new Map(),receipts=new Map();
  function slot(m){
    const key=JSON.stringify(m);
    if(!dictionary.has(key)){dictionary.set(key,members.length);members.push(m)}
    return dictionary.get(key);
  }
  for(const row of rows){
    const {stage,group,night,measured,build,app,lead,n,wins,turns,cost,evidence}=row;
    assert.deepEqual([build,app],sources[measured],'source version');
    const anchor=slots.get(group);
    assert(anchor&&stage===anchor.stage&&night===anchor.night,'stage/group/time');
    const team=row.team.map(member),guests=team.filter(m=>m.eliteGuest);
    assert.equal(rosterKey(stage,night,team),rosterKey(stage,night,anchor.team),'different roster');
    assert(guests.length<=1&&(!guests.length||(!stage.endsWith('/repeat')&&!stage.startsWith('roam/'))),'borrow permission');
    const t=stageTarget(stage);
    assert.equal(partyIssue('elite',team,t.encounter),null,'team eligibility');
    assert(nonnegative(lead)&&lead<6&&nonnegative(n)&&n>=(isCapture(t)?1000:200)&&nonnegative(wins)&&wins<=n&&
      qualified(t,row)&&nonnegative(turns)&&turns>=wins,'invalid score or lead');
    assert(typeof evidence==='string'&&evidence.trim()&&!/^([a-z]+:|[\\/])/i.test(evidence),'relative evidence');
    assert(Array.isArray(cost)&&cost.length===7&&cost.every(nonnegative),'cost vector');
    const owned=team.filter(m=>!m.eliteGuest),sum=f=>owned.reduce((a,m)=>a+f(m),0);
    assert.equal(cost[0],registrations(team),'owned registrations');
    assert.equal(cost[1]+cost[4],sum(m=>m.rank*(m.rank+1)/2),'gems');
    assert.equal(cost[1],sum(m=>route.members[m.id]?.gems.some(k=>k.endsWith(':4'))?m.rank*(m.rank+1)/2:0),'supreme');
    assert.equal(cost[2],sum(m=>Number(!!m.taste)),'openings');
    assert(cost[3]<=16*cost[2],'feeding without enough unlocked tastes');
    if(owned.some(m=>m.level>5||m.rank))assert(cost[5]>0,'missing training XP');
    assert.equal(cost[6],sum(m=>m.rank),'retraining');
    const ids=team.map(slot),key=JSON.stringify([group,measured,ids]);
    const entry=[measured,ids,lead,n,wins,turns,cost];
    const claim=[stage,group,night,entry];
    if(receipts.has(evidence))assert.deepEqual(claim,receipts.get(evidence),'reassigned receipt');
    else receipts.set(evidence,claim);
    if(seen.has(key)){
      assert.deepEqual(entry,seen.get(key),'conflicting receipt');
      continue;
    }
    seen.set(key,entry);
    const bucket=groups[group]??={stage,night,rows:[]};
    bucket.rows.push(entry);
  }
  return {sources:Object.fromEntries([...new Set(rows.map(r=>r.measured))].sort().map(v=>[v,sources[v]])),members,groups};
}

function signed(file,digest){
  const bytes=readFileSync(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,file);
  return JSON.parse(bytes);
}
// Manifest lists the complete, reviewed batch set, including retained batches.
export function fromManifest(file,onProof){
  const manifest=JSON.parse(readFileSync(file)),dir=dirname(file);
  const roster=signed(resolve(dir,manifest.roster),rosterSHA);
  const batches=new Set();
  const rows=manifest.batches.flatMap(b=>{
    const path=resolve(dir,b.path);
    const data=signed(path,b.sha256);
    assert(Array.isArray(data),'expected a FORMAT array');
    assert(!batches.has(b.sha256),'repeated batch');
    batches.add(b.sha256);
    verifyBatch(path,b.sha256,data,onProof);
    return data;
  });
  const grid=compileGrid(roster,rows);
  if(manifest.prices){
    const {path,sha256}=manifest.prices;
    assert.equal(sha256,'f58cfba88eefe58532438c2facd65981b8d545b2c550eba1396c403505056842','unreviewed legacy prices');
    for(const [group,id,wins,n,cost] of signed(resolve(dir,path),sha256)){
      assert(Array.isArray(cost)&&cost.length===7&&cost.every(nonnegative),'legacy price');
      const prices=grid.groups[group].prices??={};
      prices[id]=[wins,n,cost];
    }
  }
  return grid;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=fromManifest(resolve(process.argv[2]));
  writeFileSync(process.argv[3],JSON.stringify(result)+'\n',{flag:'wx'});
  console.log({members:result.members.length,groups:Object.keys(result.groups).length});
}
