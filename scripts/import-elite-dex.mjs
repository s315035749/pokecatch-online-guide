// Offline only. Keep the synthetic identities, feed history, conditions and trials out of the web table.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {source,stageTarget} from './import-elite-training.mjs';
import {isCapture} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {dexSteps} from '../docs/.vitepress/theme/utils/eliteDex.mjs';

const eq=assert.deepEqual;
function verifyResults(p,capture){
  const raw=Buffer.from(p.raw,'base64');
  eq(raw.length,p.n*2,'trial bytes');
  eq(createHash('sha256').update(raw).digest('hex'),p.rawSha256,'trial digest');
  let wins=0,turns=0,stored=0;
  for(let i=0;i<raw.length;i+=2){
    const word=raw.readUInt16LE(i);
    assert(word&1,'unplayed');
    if(word&2){wins++;turns+=word>>5;}
    if(word&4){assert(word&2,'catch without win');stored++;}
  }
  eq([p.wins,p.turns,p.stored],[wins,turns,stored],'trial results');
  eq(p.balls,capture?wins:0,'throws');
}

function compileLine({axis,points,owned:control=false},anchor,team,regions,target,signatures){
  if(control)team=team.map(m=>({...m,eliteGuest:false}));
  const loan=team.some(m=>m.eliteGuest);
  const owned=new Set(team.filter(m=>m.shiny&&!m.eliteGuest).map(m=>regions[m.id]));
  assert(owned.size>0&&(axis==='all'||owned.has(axis)),'owned region');
  const moving=axis==='all'?owned:new Set([axis]);
  const seen=new Set();let baseline;
  const samples=points.map(p=>{
    const {dex,seed,n,wins,losses,notEntered,exits,turns,balls,stored,meta,conditions}=p;
    assert(dexSteps.includes(dex)&&!seen.has(dex),'missing or repeated Dex step');seen.add(dex);
    assert([seed,n,wins,losses,turns,balls,stored].every(v=>Number.isSafeInteger(v)&&v>=0)&&n>0,'counts');
    assert(notEntered===0&&exits===0&&wins+losses===n&&stored<=balls&&balls<=wins,'incomplete sample');
    assert(n>=(isCapture(target)?1000:200),'denominator');
    verifyResults(p,isCapture(target));
    assert(conditions.autoSwitch===true&&conditions.night===anchor.night&&conditions.at&&conditions.weather,'conditions');
    eq(meta.gate,null,'entry');eq(meta.uids,meta.team.map(m=>m.uid));
    assert(meta.team.length===team.length&&meta.uids.every(Boolean)&&new Set(meta.uids).size===team.length,'roster');
    const fixed=meta.team.map((m,i)=>{
      const a=team[i];
      eq([m.id,m.region,m.guest,m.shiny,m.rank,m.level,m.ban,m.taste?.h,m.taste?.up],
        [a.id,regions[a.id],!!a.eliteGuest,a.shiny,a.rank,a.level,a.ban,a.h,a.up],'training or slot');
      if(m.taste)assert(Number.isInteger(m.taste.n),'feeding');
      if(!m.shiny)eq(m.bonus,0,'regular');
      if(m.guest){
        assert(!m.legend&&m.uid===meta.guest,'guest');
        eq([meta.card.id,meta.card.sb,meta.card.shiny,meta.card.rank,meta.card.level,meta.card.taste],
          [m.id,m.bonus,m.shiny,m.rank,m.level,m.taste],'loan card');
        assert(dexSteps.includes(m.bonus)&&m.bonus>=8,'loan bonus');
      }else if(m.shiny){
        eq(m.bonus,2*meta.dex[m.region][2],'shared region');
        if(moving.has(m.region))eq(m.bonus,dex,'wrong step');
      }
      const {bonus,...rest}=m;return rest;
    });
    if(!loan)assert(!meta.card&&!meta.guest,'unexpected loan');
    const fixedDex=Object.fromEntries(Object.entries(meta.dex).filter(([k])=>!owned.has(k)));
    const card=meta.card?{...meta.card,sb:undefined}:null;
    const signature={seed,n,conditions,meta:{...meta,card,team:fixed,dex:fixedDex}};
    // The independently tested owned team has different identities and prerequisites.
    if(!signatures.has(loan))signatures.set(loan,signature);
    eq(signature,signatures.get(loan),'different participants, seed range or environment');
    const fixedRegions=Object.fromEntries([...owned].filter(k=>!moving.has(k)).map(k=>[k,meta.dex[k][2]*2]));
    const config={guestBonus:meta.card?.sb??null,fixed:fixedRegions};
    baseline??=config;eq(config,baseline,'unrelated Dex change');
    return {dex,n,wins,turns,balls,stored};
  });
  assert(samples.length,'empty series');
  return {axis,...baseline,points:samples.sort((a,b)=>a.dex-b.dex)};
}

export function importDex(table,packet){
  eq(packet.game,source,'source version');
  const {groups,...game}=table.training;eq(game,source,'training source');
  assert(!table.dexComparisons&&packet.studies.length,'new import required');
  const dexComparisons={};
  for(const {group,stage,anchor,lines} of packet.studies){
    const match=groups[group];
    assert(Number.isInteger(group)&&!dexComparisons[group]&&match?.stage===stage&&
      table.plans.small[stage].some(ids=>ids[0]===group),'stage or group');
    const build=match.builds[anchor];assert(Number.isInteger(anchor)&&build&&lines.length,'anchor');
    const team=build.team.map(i=>table.members[i]);
    const target=stageTarget(stage),signatures=new Map();
    const loans=team.filter(m=>m.eliteGuest).length;
    assert(loans<=(stage.endsWith('/repeat')||target.encounter==='roam'?0:1),'loan count');
    const compiled=lines.map(line=>compileLine(line,build,team,table.regions,target,signatures));
    assert.equal(new Set(compiled.map(l=>l.axis+'/'+l.guestBonus)).size,lines.length,'duplicate comparison');
    for(const l of compiled)assert(compiled.some(x=>x.axis==='all'&&x.guestBonus===l.guestBonus),'missing sync baseline');
    assert(!loans||compiled.some(l=>l.guestBonus!==null),'missing loan series');
    dexComparisons[group]={stage,anchor,lines:compiled};
  }
  return {...table,dexComparisons};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [base,packet,out]=process.argv.slice(2);
  assert(out,'node scripts/import-elite-dex.mjs TABLE.json PACKET.json NEW_TABLE.json');
  const read=f=>JSON.parse(readFileSync(f,'utf8'));
  const table=importDex(read(base),read(packet));
  writeFileSync(out,JSON.stringify(table),{flag:'wx'});
  console.log('Imported',Object.keys(table.dexComparisons).length,'Dex comparisons');
}
