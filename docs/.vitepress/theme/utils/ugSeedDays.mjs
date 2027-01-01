import {generatePair,installCode,isDeviceImport,prepareDevice,deviceSeed,checkDeviceSource} from './ugSeedDevice.mjs';
import {boxKey} from './box.mjs';
import {parisDay,seedRules,validatedSeed,matchesSeedVersion} from './ugSeedExport.mjs';
import {packTrip,decodeTrip,expandTrip} from './ugSeedPack.mjs';

// Legacy finite rows and paired records are mutually exclusive. Device keys
// and sealed inputs stay in IndexedDB, separate from ordinary Box backups.
export const daysKey='pokecatch-guide:ug-days-v1';
const fail=code=>{throw new RangeError(code);};
const need=(ok,code='INVALID')=>{if(!ok)fail(code);};
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const distinct=(a,keys)=>Array.isArray(a)&&new Set(a).size===a.length&&a.every(v=>keys.includes(v));
const daysBetween=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;

// A shared layout does not allow splicing a daily header, reserve or
// confirmation from a different bundle, even if both are supported.
const sameSource=(a,b)=>matchesSeedVersion(a)&&a.version===b?.version&&
  a.game===b.game&&a.build===b.build&&a.script===b.script;

export function attachReserve(input,box){
  const data=input.undergroundReserve,seed=box.undergroundSeed;
  if(!sameSource(seed,data))return;
  const {first,rows}=data;
  if(Object.keys(data).length!==6||first!==seed.n+seed.rows.length||
    !Array.isArray(rows)||rows.length<1||rows.length>70-seed.rows.length||!integer(first+rows.length))return;
  let packed;
  try{packed=rows.map(decodeTrip);}
  catch(e){if(e.message==='INVALID_RESERVE')return;throw e;}
  Object.defineProperty(box,'undergroundReserve',{value:packed});
}

export function initialRecord(seed,revision,count){
  need(matchesSeedVersion(seed),'VERSION');
  return {revision,version:seed.version,build:seed.build,game:seed.game,script:seed.script,day:seed.day,first:seed.n,count,
    n:seed.n,sent:seed.sent,confirmed:seed.sent,plates:seed.plates.slice(),pending:false,seq:0};
}

// Yesterday = total successful trips including the initial export. Across a gap,
// enter only the additional successes since the last acknowledged checkpoint.
export function countForm(record,today=parisDay(Date.now())){
  const {day,n,first,count,sent,confirmed,seq}=record;
  const paired=!!record.grant;
  if(paired){
    checkDeviceSource(record);
    need(integer(record.at)&&record.at<=Date.now(),'DATE');
  }else need(matchesSeedVersion(record),'VERSION');
  const span=daysBetween(day,today);
  need(Number.isInteger(span)&&span>=0,'DATE');
  need(integer(seq)&&integer(sent)&&integer(confirmed)&&sent<=confirmed&&confirmed<=10&&
    integer(n)&&integer(first)&&n>=first&&(paired?count===null:integer(count)&&count<=70&&n<=first+count)&&
    distinct(record.plates,seedRules.plates));
  need(!record.invalid,'STALE');
  if(!span){
    need(confirmed===sent&&!record.pending&&distinct(record.shown,seedRules.themes),'STALE');
    if(paired){
      need([0,4].includes(record.shown.length),'SCREEN');
      return {same:true,paired:true,min:0,max:0,value:0,plates:record.plates,shown:record.shown,sent,remaining:10-sent};
    }
    need(record.shown.length===4,'STALE');
    return {same:true,min:0,max:0,value:0,remaining:first+count-n};
  }
  const gap=span>1;
  const min=gap?0:confirmed;
  const max=gap?10*span-confirmed:10;
  const next=n+confirmed-sent;
  const remaining=paired?Infinity:first+count-next;
  need(remaining>=10,'EMPTY');
  return {same:false,gap,min,max,value:gap?'':confirmed>sent?confirmed:10,
    remaining,next,day,confirmed,plates:record.plates,pending:record.pending};
}

export function advance(record,today,value,shown,verified){
  const form=countForm(record,today);
  if(form.same&&!form.paired)return record;
  need(verified,'VERIFY');
  need(integer(value)&&value>=form.min&&value<=form.max,'COUNTER');
  need(distinct(shown,seedRules.themes)&&shown.length===4,'SCREEN');
  if(form.same){
    need(form.shown.every((v,i)=>v===shown[i]),'SCREEN');
    return {...record,shown:[...shown]};
  }
  const extra=form.gap?value:value-record.confirmed;
  need(form.remaining-extra>=10,'EMPTY');
  need(integer(form.next+extra+10),'COUNTER');
  return {...record,day:today,n:form.next+extra,shown:[...shown],sent:0,confirmed:0,
    seq:record.seq+1,pending:false};
}

export function recordEvent(record,state,kind){
  if(record.grant)checkDeviceSource(record);
  else need(matchesSeedVersion(record),'VERSION');
  const {sent,plates,pending}=state;
  need(!record.invalid&&integer(sent)&&sent<=10&&sent>=record.confirmed&&distinct(plates,seedRules.plates),'STALE');
  if(kind==='send')need(!record.pending&&sent>record.confirmed&&sent-record.confirmed===pending.length,'STALE');
  if(kind==='collect')need(record.pending&&record.confirmed===sent&&!pending.length,'STALE');
  return {...record,seq:record.seq+1,confirmed:sent,plates:seedRules.plates.filter(key=>plates.includes(key)),
    pending:pending.length>0,invalid:kind==='mismatch'};
}

export function materialize(record,data,box){
  need(matchesSeedVersion(record),'VERSION');
  const {version,game,build,script,day,n,shown,plates}=record;
  need(data.length===10&&data.every(x=>x instanceof Uint8Array&&x.length===138495),'MISSING');
  return validatedSeed({version,game,build,script,day,n,shown,plates,sent:0,used:[],
    rows:data.map((raw,i)=>expandTrip(raw,n+i))},box);
}

// One ordered IDB transaction covers the revision, sequence and material slice.
// An old tab must not consume a new import, or overwrite another confirmation.
function transact(operation,{installation=false}={}){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(daysKey,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('days');
    request.onerror=()=>reject(request.error);
    let blocked=false;
    request.onblocked=()=>{blocked=true;reject(new RangeError('STORAGE'));};
    request.onsuccess=()=>{
      const db=request.result;
      if(blocked){db.close();return;}
      const tx=db.transaction('days','readwrite');
      const store=tx.objectStore('days');
      let output,reason;
      const device=installation?store.get('installation'):null;
      const read=store.get('record');
      read.onsuccess=()=>{
        try{output=operation(store,read.result,device?.result);}
        catch(e){reason=e;tx.abort();}
      };
      tx.oncomplete=()=>{db.close();resolve(output);};
      tx.onabort=()=>{db.close();reject(reason??tx.error);};
    };
  });
}

// Serialize imports/clear in this origin. IndexedDB still checks revision and
// sequence inside each commit, including delayed work from a different tab.
export async function withBoxWrite(action){
  if(!globalThis.navigator?.locks?.request)return action(false);
  let entered=false;
  try{
    return await navigator.locks.request(daysKey+':write',()=>{
      entered=true;
      return action(true);
    });
  }catch(e){
    if(!entered&&e.name==='SecurityError')return action(false);
    throw e;
  }
}
export async function installDevice(){
  if(!globalThis.crypto?.subtle||!globalThis.navigator?.locks?.request||!globalThis.indexedDB)return null;
  return withBoxWrite(async locked=>{
    if(!locked)return null;
    const saved=await transact((_,__,installation)=>installation,{installation:true});
    if(saved)return installCode(saved.pair);
    const pair=await generatePair();
    await transact(store=>{store.put({pair,watermark:-1},'installation');});
    return installCode(pair);
  });
}
export async function deviceImport(box,revision,locked){
  if(!isDeviceImport(box))return null;
  if(!locked)fail('STORAGE');
  const device=await transact((_,__,installation)=>installation,{installation:true});
  return prepareDevice(box,revision,device,Date.now());
}
function checkGrant(record){
  const input=JSON.parse(localStorage.getItem(boxKey));
  need(input?.importId===record.revision&&input.deviceGrant===record.grant,'STALE');
}

export async function replaceDays(box,revision,current,secret=null){
  const seed=box?.undergroundSeed,extra=box?.undergroundReserve;
  const ready=extra&&matchesSeedVersion(seed)&&seed.day===parisDay(Date.now());
  const data=ready?[...seed.rows.map(packTrip),...extra]:[];
  const record=secret?{...initialRecord(secret.header,revision,null),grant:secret.grant,
    shown:secret.header.shown,at:Date.now()}:ready?initialRecord(seed,revision,data.length):null;
  try{
    await transact((store,_,installation)=>{
      need(current(),'STALE');
      if(secret){
        checkGrant(record);
        need(installation&&secret.created>installation.watermark&&record.day===parisDay(Date.now()),'STALE');
        installation.watermark=secret.created;
      }
      store.clear();
      if(box&&installation)store.put(installation,'installation');
      if(secret)store.put(secret,'sealed');
      if(record){
        data.forEach((row,i)=>store.put(row,record.first+i));
        store.put(record,'record');
      }
    },{installation:true});
    return !!record;
  }catch(e){
    if(e.message==='STALE')return false;
    // A quota abort preserves the previous transaction. Discard that old
    // revision separately. An unavailable database is never used as proof.
    if(record){
      await replaceDays({},revision,current);
      throw e;
    }
    return false;
  }
}

export function inspectDays(revision){
  return transact((_,record)=>{
    need(record&&record.revision===revision,'MISSING');
    if(record.grant)checkGrant(record);
    return {record,form:countForm(record),today:parisDay(Date.now())};
  });
}
async function pairedDay(previous,today,value,shown,verified,box){
  const {record,pair,read}=await transact((store,latest,installation)=>{
    need(hasDays(previous.revision)&&latest?.revision===previous.revision&&latest.seq===previous.seq&&
      latest.grant===previous.grant&&installation,'STALE');
    need(sameSource(previous,latest),'VERSION');
    checkGrant(latest);
    const record=advance(latest,today,value,shown,verified);
    return {record,pair:installation.pair,read:store.get('sealed')};
  },{installation:true});
  need(read.result,'PAIR');
  const seed=await deviceSeed(pair,read.result,box,record);
  // Do not advance until the material was recovered and the same tab still
  // owns the latest checkpoint. A second reader of the same day shares seq.
  await transact((store,latest)=>{
    need(hasDays(previous.revision)&&latest?.grant===record.grant&&latest.seq===previous.seq,'STALE');
    need(sameSource(record,latest),'VERSION');
    checkGrant(record);
    need(parisDay(Date.now())===today&&Date.now()>=latest.at,'DATE');
    record.at=Date.now();
    if(!latest.shown.length&&latest.day===today)record.seq++;
    store.put(record,'record');
  });
  return {record,seed};
}
export async function beginDay(previous,value,shown,verified,box,expectedDay){
  need(matchesSeedVersion(previous),'VERSION');
  const today=parisDay(Date.now());
  if(expectedDay)need(today===expectedDay,'DATE');
  if(previous.grant)return pairedDay(previous,today,value,shown,verified,box);
  const {record,reads}=await transact((store,latest)=>{
    need(hasDays(previous.revision)&&latest&&!latest.grant&&latest.revision===previous.revision&&latest.seq===previous.seq,'STALE');
    need(sameSource(previous,latest),'VERSION');
    const record=advance(latest,today,value,shown,verified);
    const reads=Array.from({length:10},(_,i)=>store.get(record.n+i));
    if(latest!==record)store.put(record,'record');
    return {record,reads};
  });
  need(parisDay(Date.now())===today,'DATE');
  return {record,seed:materialize(record,reads.map(x=>x.result),box)};
}
// The revision is local and replaced on every import. It is never exported.
export const marker=daysKey+':ready';
export const denied=daysKey+':denied';
export function unavailableDays(revision){
  try{return localStorage.getItem(denied)===String(revision);}
  catch{return false;}
}
export function hasDays(revision){
  try{return localStorage.getItem(marker)===String(revision);}
  catch{return false;}
}
export const cursors=new WeakMap();
export function bindDay(seed,record){
  cursors.set(seed,record);
  return seed;
}
export function spentId(seed,revision){
  return cursors.get(seed)?.shown?revision+'/'+seed.day:String(revision);
}
export async function confirmDay(seed,revision,state,kind){
  need(matchesSeedVersion(seed),'VERSION');
  const prior=cursors.get(seed);
  const next=await transact((store,latest)=>{
    need(hasDays(revision)&&latest&&latest.revision===revision&&latest.day===seed.day&&
      latest.day===parisDay(Date.now())&&latest.n===seed.n&&latest.seq===(prior?.seq??0),'STALE');
    need(sameSource(seed,latest)&&(!prior||sameSource(seed,prior)),'VERSION');
    need(prior?.grant===latest.grant,'STALE');
    if(latest.grant){
      checkGrant(latest);
      need(Date.now()>=latest.at,'STALE');
    }
    const saved=recordEvent(latest,state,kind);
    if(latest.grant)saved.at=Date.now();
    store.put(saved,'record');
    return saved;
  });
  cursors.set(seed,next);
}
