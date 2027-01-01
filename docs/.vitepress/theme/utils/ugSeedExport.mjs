// The bookmark serializes these functions. Keep their dependencies explicit.
export function expandBoxSave(s){
  if(s?.fmt===undefined&&!s?.mz)return s;
  const z=s.mz;
  const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const need=ok=>{if(!ok)throw new RangeError('SAVE_WIRE');};
  need(!s.format&&s.fmt===2&&!('mons' in s)&&Array.isArray(z?.m)&&Array.isArray(z.r)&&Array.isArray(z.w));
  s.mons=z.m.map(row=>{
    if(record(row))return row;
    need(Array.isArray(row)&&row.length<=8);
    const [uid,id,level,,r,,,extra]=row;
    need(r==null||Number.isInteger(r)&&typeof z.r[r]==='string');
    need(extra==null||record(extra)&&!['uid','id','level','reg','__proto__'].some(k=>Object.hasOwn(extra,k)));
    return {uid,id,level,reg:r==null?undefined:z.r[r],shiny:false,...extra};
  });
  if(z.dx===1){
    need(record(s.dex));
    for(const [id,row] of Object.entries(s.dex)){
      if(record(row))continue;
      need(Array.isArray(row)&&row.length<=5);
      s.dex[id]={shiny:row[3]};
    }
  }
  if(z.s!==undefined){
    need(Array.isArray(z.s)&&!s.seen);
    s.seen=Object.fromEntries([...Object.keys(s.dex??{}),...z.s].map(id=>[id,true]));
  }
  return s;
}

// Ticket provenance is distinct from the pinned 0.6.40 battle model.
// Both newer bundles retain the same Underground schedules and draw layout.
const modelSource={game:'0.6.40',build:'4e68b45bee',script:'/bundle/app.279cf4dacc.js'};
// Long-lived records are tied to this exact game, not every finite input.
export const deviceSource={game:'0.6.41',build:'8d943327fc',script:'/bundle/app.b24eef4629.js'};
export const seedSources=[
  deviceSource,
  {game:'0.6.401',build:'facbf5cb7b',script:'/bundle/app.95b6422fe0.js'},
  modelSource
];
export const seedRules={
  ...modelSource,
  themes:['flooded','volcanic','crystal','dark','ancient','galleries','lush','industrial','frozen','ossuary','hideout','meteor'],
  plates:['fire','water','grass','electric','ice','fighting','poison','ground','flying','psychic','bug','rock','ghost','dragon','dark','steel','fairy']
};
// The same layout can carry inputs for incompatible rules or a different
// bundle of the same build. All three source fields must travel with it.
export function matchesSeedVersion(value){
  return value?.version===1&&seedSources.some(source=>value.game===source.game&&
    value.build===source.build&&value.script===source.script);
}
export function parisDay(ms){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(ms);
}

// Independent arithmetic for the public, non-cryptographic Underground draws.
// Keep only finite per-trip inputs. Never export the source context.
export function dayMaterial(tr,n){
  const prefix=tr.since+':'+tr.id+'|';
  function draw(key,i){
    let a=1779033703^(24348*65536+41597),b=3144134277^(15337*65536+49222);
    const text=prefix+key+'|'+i;
    for(let j=0;j<text.length;j++){
      const code=text.charCodeAt(j);
      a=Math.imul(a^code,2654435761);
      b=Math.imul(b^code,1597334677);
    }
    const mix=(x,y)=>Math.imul(x^(x>>>16),2246822507)^Math.imul(y^(y>>>13),3266489909);
    a=mix(a,b);
    b=mix(b,a);
    return (b&2097151)*4294967296+(a>>>0);
  }
  const state=kind=>[0,1,2,3].map(i=>Math.floor(draw('away|under|'+n+'|'+kind,i)/2097152));
  let binary='';
  for(let f=1;f<=1000;f++)for(let j=0;j<(f%10?19:38);j++){
    const v=draw('under|'+n+':'+f,j);
    binary+=String.fromCharCode(Math.floor(v/2**48),Math.floor(v/2**40)&255,Math.floor(v/2**32)&255,v>>>24,v>>>16&255,v>>>8&255,v&255);
  }
  return {n,plan:state('plan'),fight:state('fight'),loot53:btoa(binary)};
}

export function seedForBox(s,box,day,readVisible,rules,material){
  const need=(ok,code)=>{if(!ok)throw new RangeError(code);};
  const u=s.under,adv=s.adv,access=box.eliteProgress?.access;
  need(!u?.slots?.length,'BUSY');
  need(u?.extra===3&&access?.underground,'LOCKED');
  need(s.v===2&&Array.isArray(u.slots),'UNAVAILABLE');
  need(u.day===day,'DATE');
  const {sent,n}=u;
  need(sent!==10,'DONE');
  need(Number.isInteger(sent)&&sent>=0&&sent<=10&&Number.isSafeInteger(n)&&n>=sent&&
    n<=Number.MAX_SAFE_INTEGER-10&&u.used&&typeof u.used==='object'&&!Array.isArray(u.used)&&
    Object.keys(u.used).length===3*sent&&Object.values(u.used).every(Boolean),'COUNTER');
  need(u.rec===1&&Number.isInteger(u.top)&&Number.isInteger(u.best)&&s.mega?.r0===1&&
    access?.underground&&access.regions.length===6&&!s.link&&Number.isInteger(adv.chapter)&&adv.chapter>=0&&adv.chapter<=101&&
    (adv.unlocked===102||adv.unlocked===101&&(adv.badges.includes('Maître Kalos')||adv.paidLeaders?.['101:Dianthéa']))&&
    ['johto','hoenn','sinnoh','unova','kalos'].every(key=>s.travel?.to?.includes(key))&&
    (s.seen?.[493]||s.dex?.[493])&&[[564,565],[566,567],[696,697],[698,699]].every(pair=>pair.some(id=>s.dex?.[id])),'POOL');
  need(typeof s.trainer?.id==='string'&&s.trainer.id&&Number.isSafeInteger(s.trainer.since)&&s.trainer.since>=0,'COUNTER');
  // Never infer visible themes from a save alone. Without four rendered
  // idle bays, skip the saved slots altogether and keep the ordinal inputs.
  const screen=readVisible();
  const shown=screen?.length===4&&screen.every(key=>rules.themes.includes(key))?screen:[];
  if(shown.length)need(new Set(shown).size===4&&shown.every((v,i)=>u.next?.[i]===v),'UNAVAILABLE');
  const used=[],ids=new Set();
  for(const m of [...s.mons,...(s.pension?.mons??[]).map(item=>item.mon)]){
    if(m.lent)continue;
    need(typeof m.uid==='string'&&m.uid&&!ids.has(m.uid),'COUNTER');
    if(Object.hasOwn(u.used,m.uid))used.push(ids.size);
    ids.add(m.uid);
  }
  const plates=rules.plates.filter((key,i)=>u.plates?.[key]||box.mons.some(m=>!m.shiny&&m.id===49301+i));
  return {version:1,game:rules.game,build:rules.build,script:rules.script,day,n,sent,shown,used,plates,
    rows:Array.from({length:10-sent},(_,i)=>material(s.trainer,n+i))};
}

const requireSeed=ok=>{if(!ok)throw new RangeError('INVALID_UNDERGROUND_SEED');};
const fields=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
export function validatedHeader(seed,box){
  const need=requireSeed;
  const list=(a,max,valid)=>Array.isArray(a)&&a.length<=max&&new Set(a).size===a.length&&a.every(valid);
  need(fields(seed,['version','game','build','script','day','n','sent','shown','used','plates']));
  const {day,n,sent,shown,used,plates}=seed;
  need(matchesSeedVersion(seed)&&typeof day==='string'&&
    /^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day);
  const access=box.eliteProgress?.access;
  need(box.ownedOnly&&box.underground?.extra===3&&box.linkTo===null&&access?.underground&&access.regions.length===6&&
    !box.mons.some(m=>m.source==='under'));
  need(Number.isInteger(sent)&&sent>=0&&sent<10&&Number.isSafeInteger(n)&&n>=sent&&n<=Number.MAX_SAFE_INTEGER-10);
  need(list(shown,4,v=>seedRules.themes.includes(v))&&(shown.length===4||shown.length===0)&&
    list(plates,17,v=>seedRules.plates.includes(v))&&list(used,3*sent,i=>Number.isInteger(i)&&i>=0&&i<box.mons.length));
}

export function validatedSeed(seed,box){
  const need=requireSeed;
  need(seed&&typeof seed==='object'&&Object.hasOwn(seed,'rows'));
  const {rows,...header}=seed;
  validatedHeader(header,box);
  const {sent,n}=header;
  const words=v=>Array.isArray(v)&&v.length===4&&v.every(x=>Number.isInteger(x)&&x>=0&&x<=4294967295);
  need(Array.isArray(rows)&&rows.length===10-sent);
  for(const [i,row] of rows.entries()){
    need(fields(row,['n','plan','fight','loot53'])&&row.n===n+i&&words(row.plan)&&words(row.fight));
    const text=row.loot53;
    need(typeof text==='string'&&text.length===195068&&/^[A-Za-z0-9+/]+=$/.test(text));
    const raw=atob(text);
    need(raw.length===146300&&btoa(raw)===text);
    for(let j=0;j<raw.length;j+=7)need(raw.charCodeAt(j)<32);
  }
  return seed;
}

// Parse the optional envelope after the ordinary projection is validated.
// Unknown codes and inconsistent combinations cannot grant manual entry.
export function restoreSeed(input,box){
  const issue=input.undergroundSeedIssue;
  if(!Object.hasOwn(input,'undergroundSeed')){
    if(issue===undefined){
      Object.defineProperty(box,'undergroundSeedIssue',{value:'LEGACY',enumerable:false});
    }else{
      const reasons=['DEVICE','PAIR','BUSY','LOCKED','POOL','DATE','DONE','COUNTER','VERSION','UNAVAILABLE','EXPIRED','CAPACITY','LEGACY'];
      box.undergroundSeedIssue=reasons.includes(issue)?issue:'INVALID';
    }
    return;
  }
  const candidate=input.undergroundSeed;
  if(candidate?.version===1&&!matchesSeedVersion(candidate)){
    box.undergroundSeedIssue='VERSION';
    return;
  }
  try{
    const seed=validatedSeed(input.undergroundSeed,box);
    if(issue!==(seed.shown.length?undefined:'SCREEN')){
      box.undergroundSeedIssue='INVALID';
      return;
    }
    box.undergroundSeed=seed;
    if(issue)box.undergroundSeedIssue=issue;
  }catch(error){
    if(error.message!=='INVALID_UNDERGROUND_SEED')throw error;
    box.undergroundSeedIssue='INVALID';
  }
}
