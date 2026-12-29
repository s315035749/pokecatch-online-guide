// Offline conversion. Research details remain in coverage.json outside the web root.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,win32} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isCapture,qualified} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {isDeoxys} from '../docs/.vitepress/theme/utils/challengeForms.mjs';
import {partyIssue} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {validMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {tasteBoost} from '../docs/.vitepress/theme/utils/winStats.mjs';

export const source={version:'0.6.35',build:'4683d5b759',sha256:'443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682'};
const baseHash='7fb3d41b8e14006cec89da2bea928ccfa568e60bee08533b6ca7be63167025f0';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const forbidden=new Set([71501,71502,73801,73811,73821,73831,73841,77191,73761]);
const rankStones=new Set([72821,73731,74451]);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const close=(a,b)=>Math.abs(a-b)<1e-8;

export function stageTarget(stage){
  const [mode,id,tier]=stage.split('/');
  const target={id:mode==='league'?id:Number(id),tier:Number(tier)};
  if(mode!=='elite')target.encounter=mode;
  if(mode==='chapterRaid')Object.assign(target,{tier:0,shinyFoe:tier==='1'});
  if(isDeoxys(target.id))Object.assign(target,{id:386,forme:target.id});
  return target;
}

// TASTES.draw starts at 9.0377 points. Use the actual feed, never a rounded display value.
function member(m,old,direction){
  const {id,level,rank,shiny,shinyBonus,taste,ban,up,h}=m;
  assert(id===old.id && shiny===true && !forbidden.has(id) && validMember(m) && Number.isInteger(shinyBonus),'member');
  assert(!rankStones.has(id)||rank===5,'rank stone');
  assert.deepEqual(ban,old.ban,'moves');
  const loan=old.eliteGuest===true;
  assert((m.eliteGuest??false)===loan && (loan?m.source==='loan':!m.source||m.source==='owned'),'loan');
  const out={id,level,rank,shiny,shinyBonus,taste,ban,...loan&&{eliteGuest:true,source:'loan'}};
  if(!taste){
    assert(!h && (!up||!Object.keys(up).length) && !m.tastePct && !m.penaltyPct && (m.feed??-1)===-1,'taste off');
    return {...out,tastePct:0,penaltyPct:0};
  }
  assert(direction.taste===taste && direction.h===h && (!m.penalty||m.penalty===h),'direction');
  assert(object(up)&&Object.keys(up).length===1 && Number.isFinite(up[taste]),'points');
  const points=up[taste],feeds=points===25?16:Math.round(points-9.0377);
  assert(feeds>=0&&feeds<=16&&close(points,Math.min(25,9.0377+feeds))&&
    (m.feed??m.feeds??feeds)===feeds,'feed amount');
  const tastePct=tasteBoost(points)*100;
  assert(close(m.tastePct??tastePct,tastePct)&&close(m.penaltyPct??20,20),'taste percentage');
  return {...out,up,h,penalty:h,tastePct,penaltyPct:20};
}

function conditions(req,team){
  if(!req)return;
  const out={};
  for(const key of ['early','train','extra'])if(req[key]?.length){
    assert(Array.isArray(req[key])&&req[key].every(id=>team.some(m=>!m.eliteGuest&&m.id===id)),'requirements');
    out[key]=req[key];
  }
  if(Object.keys(out).length)return out;
}

// Borderline regular builds extend the same 200 seeds to 1,000. Only the common
// prefix is paired. Preserve both full denominators for the displayed rates.
function verifyGain(a,b,pair){
  assert(b.wins*a.n>a.wins*b.n,'no gain');
  const n=Math.min(a.n,b.n);
  if(pair){
    const gain=pair.gain??pair.plus,lost=pair.lost??pair.minus;
    assert((pair.reliable??pair.clear)===true && (pair.n??n)===n &&
      Number.isInteger(gain)&&Number.isInteger(lost)&&gain>=0&&lost>=0&&gain+lost<=n&&
      (a.n!==b.n||gain-lost===b.wins-a.wins)&&gain-lost-1>=1.96*Math.sqrt(gain+lost),'paired evidence');
  }else{
    // Without a discordance count only accept an improvement clear even at its upper bound.
    const maxChanged=Math.min(a.wins+b.wins,2*n-a.wins-b.wins);
    assert(a.n===b.n&&b.wins-a.wins-1>=1.96*Math.sqrt(maxChanged),'missing paired evidence');
  }
}

export function convert(base,rows){
  assert.equal(base.schema,'elite-cards-v4');
  assert(!base.training,'use the original table');
  const members=[...base.members],index=new Map(members.map((m,i)=>[JSON.stringify(m),i]));
  const fixed=new Map(members.filter(m=>m.taste).map(m=>[m.id,m]));
  const groups={},ledger=new Map(),seen=new Map();
  for(const [stage,teams] of Object.entries(base.plans.small))for(const [group] of teams){
    assert(!ledger.has(group),'ambiguous group');
    ledger.set(group,{stage,group,status:'missing'});
  }
  function intern(m){
    const key=JSON.stringify(m);
    if(!index.has(key))index.set(key,members.push(m)-1);
    return index.get(key);
  }
  for(const row of rows){
    const {stage,group,status,reason,builds}=row;
    const entry=ledger.get(group);
    assert(entry&&entry.stage===stage,'stage/group');
    const signature=sha(JSON.stringify(row));
    if(seen.has(group)){
      assert.equal(seen.get(group),signature,'conflicting shards for '+stage+' #'+group);
      continue;
    }
    seen.set(group,signature);
    assert(['partial','blocked','verified'].includes(status)&&Array.isArray(builds),'status');
    assert(status==='verified'&&builds.length>1||typeof reason==='string'&&reason.trim(),'missing reason');
    Object.assign(entry,{status,reason,signature});
    if(status!=='verified')continue;
    assert(builds.length,'empty verified group');
    const target=stageTarget(stage),original=base.builds[group],low=builds[0];
    const old=original[0].map(i=>base.members[i]);
    const expectedLoans=stage.endsWith('/repeat')||target.encounter==='roam'?0:1;
    const uploaded=[],configurations=new Set();
    if(row.pairs)assert.equal(row.pairs.length,builds.length-1,'pair count');
    let previous;
    for(const b of builds){
      const {n,wins,turns,night,seed}=b;
      assert(b.measured===source.version&&b.build===source.build&&b.sha256===source.sha256,'source version');
      assert(typeof b.source==='string'&&b.source.trim()&&!win32.isAbsolute(b.source)&&!b.source.includes('://'),'relative evidence');
      assert(object(b.cost)&&Object.keys(b.cost).length,'missing cost');
      assert(Number.isSafeInteger(seed)&&seed>0&&seed===low.seed,'paired trials');
      assert(Number.isSafeInteger(n)&&n>=(isCapture(target)?1000:200)&&Number.isSafeInteger(wins)&&wins<=n&&
        Number.isSafeInteger(turns)&&turns>=wins&&qualified(target,b),'threshold or denominator');
      assert(night===!!original[4] && (b.autoSwitch??true)===true && !!b.zoneApproach===(original[8]===1),'conditions');
      assert(Array.isArray(b.team)&&b.team.length===6,'team length');
      const team=b.team.map((m,i)=>member(m,old[i],fixed.get(m.id)));
      assert.equal(team.filter(m=>m.eliteGuest).length,expectedLoans,'loan count');
      assert.equal(partyIssue('elite',team,target.encounter),null,'team eligibility');
      const regions=new Map();
      for(const m of team)if(!m.eliteGuest){
        const region=base.regions[m.id];
        assert(region&&(!regions.has(region)||regions.get(region)===m.shinyBonus),'regional Dex');
        regions.set(region,m.shinyBonus);
      }
      const costs=b.cost.regions??b.cost.regional;
      if(costs){
        assert.deepEqual(Object.fromEntries(regions),Object.fromEntries(
          Object.entries(costs).map(([region,r])=>[region,r.bonus])),'cost regions');
      }
      if('loan' in b.cost || 'friend' in b.cost){
        const card=b.cost.loan??b.cost.friend;
        const loan=team.find(m=>m.eliteGuest);
        assert(loan?card?.id===loan.id&&(card.bonus??card.sb)===loan.shinyBonus:!card,'cost loan');
      }
      // Ranking up resets the level. Compare it only within the same rank.
      const input=team.flatMap(m=>[m.rank*100+m.level,m.shinyBonus,m.up?.[m.taste]??0]);
      assert(!configurations.has(input.join(',')),'reused settings');
      configurations.add(input.join(','));
      if(previous){
        assert(input.every((v,i)=>v>=previous.input[i]),'no gain');
        verifyGain(previous,b,row.pairs?.[uploaded.length-1]??b.delta);
      }
      previous={n,wins,input};
      const requirements=conditions(b.requirements??base.requirements?.[group],team);
      uploaded.push({team:team.map(intern),n,wins,turns,night,...requirements&&{requirements},
        ...b.planningOnly&&{planningOnly:true}});
    }
    groups[group]={stage,builds:uploaded};
    entry.builds=builds.map(({source,seed,n,wins,turns})=>({source,seed,n,wins,turns}));
  }
  const entries=[...ledger.values()];
  const counts=Object.fromEntries(['verified','partial','blocked','missing'].map(s=>[s,entries.filter(e=>e.status===s).length]));
  return {table:{...base,members,training:{...source,groups}},report:{counts,entries}};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [out,...files]=process.argv.slice(2);
  assert(out&&files.length,'node scripts/import-elite-training.mjs NEW_OUTPUT_DIRECTORY SHARD.json [...]');
  const base=readFileSync(new URL('../docs/.vitepress/data/elite-cards.json',import.meta.url));
  assert.equal(sha(base),baseHash,'original elite table');
  const inputs=[];
  const {table,report}=convert(JSON.parse(base),files.flatMap(path=>{
    const bytes=readFileSync(path),rows=JSON.parse(bytes);
    assert(Array.isArray(rows)&&rows.length,'empty shard '+path);
    inputs.push({path,sha256:sha(bytes)});
    return rows;
  }));
  mkdirSync(out);
  const payload=JSON.stringify(table);
  writeFileSync(resolve(out,'elite-cards.json'),payload,{flag:'wx'});
  writeFileSync(resolve(out,'coverage.json'),JSON.stringify({baseHash,inputs,sha256:sha(payload),...report}),{flag:'wx'});
  console.log(report.counts);
}
