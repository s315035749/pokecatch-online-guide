import {attachDevice} from './ugSeedDevice.mjs';
import {attachReserve} from './ugSeedDays.mjs';
import {createBookmark} from './ugSeedExportPanel.mjs';
import {expandBoxSave,restoreSeed,parisDay} from './ugSeedExport.mjs';
import {beingOf} from './boxTeam/party.mjs';
import {canBeShiny} from './specialForms.mjs';
import dex from '../../data/pokemon-index.json' with {type:'json'};
import rules from '../../data/box-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import db from '../../data/win-rules.json' with {type:'json'};

export const boxKey='pokecatch-guide:box:v1';
// Independent of the game build, site release and pc-box-1 storage format.
export const bookmarkVersion='1.2.2';

// Also runs inside the user's game tab as a bookmark. Keep it self-contained.
// A game save never leaves that tab when using the bookmark.
export function pickBox(s){
  const mons=[],factoryIndices=[],indices=new Map();
  const run=s.candy?.run;
  const stats=['atk','spa','def','spd','spe'];
  function add(m,source,support,lay){
    // Loan copies in an expedition never become owned when it returns.
    if(m.lent)return;
    if(source==='box'&&m.uid!=null)indices.set(m.uid,mons.length);
    if(source==='box'&&run&&m.uid!=null&&run.mons.some(entry=>entry.src===m.uid))factoryIndices.push(mons.length);
    const reg=m.reg==='kanto2'?'johto':m.reg||'kanto';
    const up={};
    for(const k of stats)if(m.taste?.up?.[k])up[k]=Number(m.taste.up[k]);
    mons.push({id:Number(m.id),level:Number(m.level),rank:Number(m.rank??0),shiny:!!m.shiny,
      source,...support&&{support},...lay&&{lay:true},away:reg===s.link?.to,up,h:stats.includes(m.taste?.h)?m.taste.h:'',
      ban:(m.ban??[]).filter(k=>/^[a-z0-9-]+$/.test(k)&&typeof k==='string')});
  }
  for(const m of s.mons)add(m,'box');
  for(const slot of s.under?.slots??[])for(const m of slot.mons??[])add(m,'under');
  // Unmarked backups have no game build. A bookmark version alone cannot
  // identify the running game or shorten a legacy helper's hold.
  const origin='https://pokecatch-online.app';
  const scripts=globalThis.window?.BUILD==='8d943327fc'&&globalThis.location?.origin===origin
    ?Array.from(document.scripts).filter(s=>s.src.startsWith(origin+'/bundle/app.')):[];
  const updated=scripts.length===1&&scripts[0].src===origin+'/bundle/app.b24eef4629.js';
  // Use only time witnessed by the save. A backup opened later cannot unlock a member.
  const tick=s.lastTick??s.pension?.tick;
  function pickup(item){
    if(!item.at)return 'ready'; // Migrated Ditto has no timer.
    const id=item.mon.id;
    if(updated){
      // Game.supportLeft uses the effect's hours, ignoring any legacy hold.
      const timed=[132,113,440,242,241,115,517,765,494].includes(id)||
        id===719&&s.adv?.badges?.includes('Forêt');
      if(!timed)return 'ready';
      if(!Number.isFinite(tick)||!Number.isFinite(item.at))return 'unknown';
      return tick>=item.at+4*3600000?'ready':'locked';
    }
    const wish=id===385,wished=s.pension.prep?.wishAt;
    if(wish&&!wished)return 'ready';
    const hold=item.hold||6*3600000;
    if(!Number.isFinite(tick)||!Number.isFinite(item.at)||!Number.isFinite(hold))return 'unknown';
    if(wish&&tick>=wished+24*3600000)return 'ready';
    return tick>=item.at+hold?'ready':'locked';
  }
  const deposits=s.pension?.mons??[];
  const seen=new Set();
  for(const item of deposits){
    const {mon:m,sup,lay}=item;
    // A returned individual takes precedence over a stale deposit. A shiny
    // Ditto acting as a helper and a separate egg layer can share a species.
    if(m.lent)continue;
    if((sup||lay)&&m.uid!=null){
      if(indices.has(m.uid)||seen.has(m.uid))continue;
      // supportLeft looks up the non-laying record by UID even during overlap.
      if(lay&&deposits.some(d=>d.sup&&!d.lay&&!d.mon.lent&&d.mon.uid===m.uid))continue;
      seen.add(m.uid);
    }
    add(m,'daycare',sup&&!lay?pickup(item):undefined,lay);
  }
  // Only definite Shiny requests. Never export an offer, a wish list or a mystery outcome.
  const pendingShiny=[...new Set([s.tradeOut,...s.worldOuts??[]]
    .filter(o=>o?.mon?.shiny&&Number.isInteger(o.want)&&o.want>0).map(o=>o.want))];
  const shinyDex=Object.keys(s.dex??{}).filter(id=>s.dex[id]?.shiny).map(Number);
  // Game.inDex also counts pending trades. They affect the picture only, never the roster.
  let dexDisplay;
  if(s.dex&&s.seen){
    const held=new Set(mons.map(m=>m.id)),shinyHeld=new Set(mons.filter(m=>m.shiny).map(m=>m.id));
    for(const entry of [s.tradeOut,s.tradeIn,...s.worldOuts??[],...s.mktOut??[]]){
      if(entry?.mon)held.add(Number(entry.mon.id));
      if(entry?.mon?.shiny)shinyHeld.add(Number(entry.mon.id));
    }
    // The 17 plate forms of Arceus also satisfy ownership of a registered #493.
    for(const ids of [held,shinyHeld])for(const id of ids)if(id>=49301&&id<=49317)ids.add(493);
    const caught=[],seen=[];
    for(const id of new Set([...Object.keys(s.dex),...Object.keys(s.seen)])){
      if(s.dex[id]&&held.has(Number(id)))caught.push(Number(id));
      else if(s.dex[id]||s.seen[id])seen.push(Number(id));
    }
    dexDisplay={caught,seen};
    // Shiny history drives the bonus. Portraits use the current shiny owners
    // (including pending trades) and the separate shiny sightings instead.
    if(s.seenShiny){
      const history=new Set([...shinyDex,...Object.keys(s.seenShiny).filter(id=>s.seenShiny[id]).map(Number)]);
      dexDisplay.shiny={caught:[...shinyHeld],seen:[...history].filter(id=>!shinyHeld.has(id))};
    }
  }
  // Project temporary assignments to owned offsets only. Never export game IDs or the send log.
  const under=s.under;
  const underground=under&&{
    extra:under.extra??0,slots:Math.max(1+(under.extra??0),under.slots?.length??0),
    best:under.best??0,...under.top!==undefined&&{top:under.top}
  };
  if(underground){
    const own=team=>Array.isArray(team)?team.filter(uid=>indices.has(uid)).map(uid=>indices.get(uid)):[];
    const road=own(s.road);
    const raid=[...new Set(Object.entries(s.eventTeams??{}).flatMap(([key,team])=>key.startsWith('raid:')?own(team):[]))];
    const drafts=Array.from({length:underground.slots},(_,i)=>own(s.eventTeams?.['under:'+i]));
    if(road.length||raid.length||drafts.some(team=>team.length))underground.assignments={road,raid,drafts};
  }
  // Keep the new ladder separate from legacy rewards. No timestamps, party
  // snapshots, game UIDs, or information about other players leave the game.
  let eliteProgress;
  if('adv' in s||s.elite||s.eliteLeague){
    const tiers=[1,2,3,4,5];
    const zones={},leagues={};
    for(const [id,row] of Object.entries(s.elite??{})){
      if(!row||!Number.isInteger(Number(id)))continue;
      const got=tiers.map(i=>['gem','item','frame','capture','shiny'].includes(row.got?.[i])?row.got[i]:'');
      zones[id]={best:row.r?row.r.t??0:row.t??0,got,captured:!!row.mc?.caught||got[0]==='capture'};
    }
    for(const [region,row] of Object.entries(s.eliteLeague??{})){
      if(!row||!['kanto','johto','hoenn','sinnoh','unova','kalos'].includes(region))continue;
      const gems=tiers.map(i=>row.gems?.[i]===null?null:row.gems?.[i]??'');
      leagues[region]={best:row.t??0,gems};
    }
    eliteProgress={zones,leagues};
    // 0.6.313 Game.regionDone uses the final league chapter index or its
    // champion badge. Project only the unlocks, never the adventure log.
    if('adv' in s){
      const badges=s.adv?.badges??[];
      const ends=[['kanto',13,'Maître'],['johto',29,'Maître Johto'],['hoenn',47,'Maître Hoenn'],
        ['sinnoh',64,'Maître Sinnoh'],['unova',82,'Maître Unys'],['kalos',100,'Maître Kalos']];
      const regions=ends.filter(([,last,badge])=>s.adv?.unlocked>last||badges.includes(badge)).map(([key])=>key);
      eliteProgress.access={underground:badges.includes('Forêt'),regions,
        forms:[386,38601,38602,38603].every(id=>!!s.dex?.[id])};
    }
  }
  return {format:'pc-box-1',ownedOnly:true,mons,shinyDex,...pendingShiny.length&&{pendingShiny},...dexDisplay&&{dexDisplay},...eliteProgress&&{eliteProgress},autoSwitch:s.autoSwitch!==false,
    linkTo:s.link?.to??null,...underground&&{underground},...run&&{factoryIndices}};
}

export const bookmark=createBookmark(pickBox,bookmarkVersion);

const check=ok=>{if(!ok)throw new RangeError('Invalid Box file');};
const stat=k=>['atk','spa','def','spd','spe'].includes(k);
const int=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
export function parseBox(text){
  const input=expandBoxSave(JSON.parse(text));
  check(input && Array.isArray(input.mons) && (input.mons.length||input.heldSupports?.length||input.under?.slots?.length||input.pension?.mons?.length));
  if(input.format===undefined){
    // Project raw saves only. A truncated export would lose its source and away flags.
    check(!('shinyDex' in input||'dexDisplay' in input||'eliteProgress' in input)&&input.mons.every(m=>m&&typeof m==='object'&&!('source' in m||'away' in m)));
  }
  const box=input.format===undefined?pickBox(input):input;
  check(box.format==='pc-box-1'&&typeof box.autoSwitch==='boolean');
  const dexIds=ids=>{
    check(Array.isArray(ids)&&ids.every(Number.isInteger));
    return [...new Set(ids.filter(id=>Object.hasOwn(db.stats,id)))];
  };
  const shinyDex=dexIds(box.shinyDex);
  const member=({id,level,rank,shiny,source,away,up,h,ban,support,lay})=>{
    check(Number.isInteger(id)&&Object.hasOwn(db.stats,id)&&int(level,100)&&level>0&&int(rank,db.maxRank)&&
      typeof shiny==='boolean'&&(!shiny||canBeShiny(id))&&typeof away==='boolean'&&['box','under','daycare'].includes(source)&&
      (h===''||stat(h))&&up&&typeof up==='object'&&!Array.isArray(up)&&
      Object.keys(up).length<=rules.taste.raised&&
      Object.entries(up).every(([k,v])=>stat(k)&&k!==h&&Number.isFinite(v)&&v>0&&v<=rules.taste.max)&&
      Array.isArray(ban)&&ban.every(k=>typeof k==='string'&&Object.hasOwn(db.moves,k)));
    if(lay!==undefined)check(lay===true&&source==='daycare'&&id===132&&support===undefined);
    if(support!==undefined){
      check(source==='daycare'&&['ready','locked','unknown'].includes(support));
      // A pre-migration save cannot establish the returned Mega's current location.
      if(beingOf({id})==='mega')support='unknown';
    }
    return {id,level,rank,shiny,source,away,up,h,ban:[...new Set(ban)],...support&&{support},...lay&&{lay}};
  };
  const mons=box.mons.map(member);
  check(mons.filter(m=>m.lay).length<=1);
  const held=m=>m.support==='locked'||m.support==='unknown';
  const result={format:box.format,autoSwitch:box.autoSwitch,shinyDex,mons};
  if(box.pendingShiny!==undefined)result.pendingShiny=dexIds(box.pendingShiny);
  if(box.heldSupports!==undefined){
    check(Array.isArray(box.heldSupports)&&box.heldSupports.length<=2);
    result.heldSupports=box.heldSupports.map(member);
    check(result.heldSupports.every(held));
  }
  check(mons.length||result.heldSupports?.length);
  check(mons.filter(m=>m.support).length+(result.heldSupports?.length??0)<=2);
  // Preserve the original source through storage and site backups. Legacy
  // exports carry no version. Never infer one from the available game fields.
  if(input.format===undefined||box.boxSource==='save')result.boxSource='save';
  else if(typeof box.bookmarkVersion==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(box.bookmarkVersion))
    result.bookmarkVersion=box.bookmarkVersion;
  if(box.dexDisplay!==undefined){
    const display=source=>{
      const caught=dexIds(source?.caught),seen=dexIds(source?.seen);
      const held=new Set(caught);
      check(!seen.some(id=>held.has(id)));
      return {caught,seen};
    };
    result.dexDisplay=display(box.dexDisplay);
    if(box.dexDisplay.shiny!==undefined)result.dexDisplay.shiny=display(box.dexDisplay.shiny);
  }
  if(box.eliteProgress!==undefined){
    const {zones,leagues}=box.eliteProgress??{};
    const table=v=>v&&typeof v==='object'&&!Array.isArray(v);
    check(table(zones)&&table(leagues));
    const progress=result.eliteProgress={zones:{},leagues:{}};
    if(box.eliteProgress.access!==undefined){
      const {underground,regions,forms}=box.eliteProgress.access??{};
      check(typeof underground==='boolean'&&typeof forms==='boolean'&&Array.isArray(regions)&&
        regions.every(key=>targets.leagues.some(l=>l.region===key)));
      progress.access={underground,regions:[...new Set(regions)],forms};
    }
    for(const [id,row] of Object.entries(zones)){
      check(/^[1-9][0-9]*$/.test(id)&&int(row?.best,5)&&typeof row.captured==='boolean'&&
        Array.isArray(row.got)&&row.got.length===5&&row.got.every(x=>['','gem','item','frame','capture','shiny'].includes(x)));
      if(Object.hasOwn(db.stats,id))progress.zones[id]={best:row.best,got:row.got,captured:row.captured};
    }
    for(const [region,row] of Object.entries(leagues)){
      check(targets.leagues.some(l=>l.region===region)&&int(row?.best,5)&&Array.isArray(row.gems)&&row.gems.length===5&&
        row.gems.every((x,i)=>x===''||(i<row.best&&(x===null||targets.types.includes(x)))));
      progress.leagues[region]={best:row.best,gems:row.gems};
    }
  }
  if(box.ownedOnly===true)result.ownedOnly=true;
  if(box.factoryIndices!==undefined){
    check(Array.isArray(box.factoryIndices)&&box.factoryIndices.every(i=>
      Number.isInteger(i)&&mons[i]?.source==='box'));
    result.factoryIndices=[...new Set(box.factoryIndices)];
  }
  if(box.linkTo!==undefined&&box.linkTo!=='unknown'){
    check(box.linkTo===null||Object.hasOwn(rules.pools,box.linkTo));
    result.linkTo=box.linkTo;
  }
  if(box.underground!==undefined){
    const {extra,slots,best,top}=box.underground??{};
    const {cap}=targets.underground;
    check(int(extra,3)&&int(slots,4)&&slots>=1+extra&&int(best,cap));
    result.underground={extra,slots,best};
    if(top!==undefined){
      check(int(top,cap));
      result.underground.top=top;
    }
    const a=box.underground.assignments;
    if(a!==undefined){
      const owned=team=>{
        check(Array.isArray(team)&&team.every(i=>Number.isInteger(i)&&mons[i]?.source==='box'));
        return [...new Set(team)];
      };
      check(a&&Array.isArray(a.drafts)&&a.drafts.length===slots);
      result.underground.assignments={road:owned(a.road),raid:owned(a.raid),drafts:a.drafts.map(owned)};
    }
  }
  const paired=Object.hasOwn(box,'undergroundDevice');
  if(!paired)restoreSeed(box,result);
  let remap;
  // Validate offsets against the file first. Keep locked helpers in the
  // collection, outside every planner's roster, including simulated pickups.
  // The bookmark appends Day Care last, after all PC-only assignments.
  if(mons.some(held)){
    check(!result.heldSupports);
    const offsets=new Map();
    result.heldSupports=mons.filter(held);
    result.mons=mons.filter((m,i)=>{
      if(held(m))return false;
      offsets.set(i,offsets.size);
      return true;
    });
    remap=ids=>ids.filter(i=>offsets.has(i)).map(i=>offsets.get(i));
    if(result.factoryIndices)result.factoryIndices=remap(result.factoryIndices);
    const a=result.underground?.assignments;
    if(a)result.underground.assignments={road:remap(a.road),raid:remap(a.raid),drafts:a.drafts.map(remap)};
    const seed=result.undergroundSeed;
    if(seed)result.undergroundSeed={...seed,used:remap(seed.used)};
  }
  if(paired)attachDevice(box,result,remap);
  else attachReserve(box,result);
  return result;
}

// Since 0.6.34 migration can reset the current record. Older exports only carry best.
/** @param {{best:number, top?:number}} progress */
export const undergroundDepth=progress=>Math.max(progress.top??0,progress.best);
export function undergroundStarts(progress){
  const depth=undergroundDepth(progress);
  return targets.underground.starts.filter(f=>f===1||f<=depth);
}

export function boxMembers(box,{collection=false}={}){
  // Game.shinyGot counts every Unown letter once for #201. Other alternate
  // forms use FORMS.LIST, not the display number shared by event costumes.
  const got=new Set(box.shinyDex.flatMap(id=>[id,dex[id]?.num===201?201:rules.forms[id]]));
  const bonuses={};
  for(const [region,pool] of Object.entries(rules.pools)){
    const n=pool.filter(id=>got.has(id)).length;
    bonuses[region]=Math.floor(n*targets.dexSteps/pool.length)*(targets.dexMax/targets.dexSteps);
  }
  const members=collection&&box.heldSupports?[...box.mons,...box.heldSupports]:box.mons;
  return members.map(m=>({...m,taste:'',shinyBonus:m.shiny?bonuses[rules.regions[m.id]]:0}));
}

export function readBox(){
  const text=localStorage.getItem(boxKey);
  if(text===null)return null;
  const box=parseBox(text);
  const {undergroundSeed:seed,undergroundSeedIssue:issue}=box;
  if(seed){
    // Only explicit Underground consumers receive the current material.
    // Copies for normal plans, backups, JSON and workers stay compact.
    Object.defineProperties(box,{
      undergroundSeed:{enumerable:false,get:()=>seed.day===parisDay(Date.now())?seed:undefined},
      undergroundSeedIssue:{enumerable:false,get:()=>seed.day===parisDay(Date.now())?issue:'EXPIRED'}
    });
  }else if(issue){
    Object.defineProperty(box,'undergroundSeedIssue',{enumerable:false});
  }
  return box;
}

// Do not evict the previous Box before setItem has succeeded. Retry a full
// store once without the optional inputs, keeping the same import revision.
export function storeBox(storage,next,importId){
  const {undergroundSeed:seed,...ordinary}=next;
  const write=box=>storage.setItem(boxKey,JSON.stringify({...box,importId}));
  if(!seed)return write(ordinary);
  if(seed.day!==parisDay(Date.now()))return write({...ordinary,undergroundSeedIssue:'EXPIRED'});
  try{
    write(next);
  }catch(error){
    if(!['QuotaExceededError','NS_ERROR_DOM_QUOTA_REACHED'].includes(error.name))throw error;
    write({...ordinary,undergroundSeedIssue:'CAPACITY'});
  }
}
