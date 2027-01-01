import {parisDay,deviceSource,validatedHeader} from './ugSeedExport.mjs';

// Only the public part enters the bookmark. The private key is a
// non-exportable CryptoKey in this origin's IndexedDB. Never sync it.
export const deviceVersion='1.3.0';
const rsa={name:'RSA-OAEP',hash:'SHA-256'};
const need=(ok,code)=>{if(!ok)throw new RangeError(code);};
export const generatePair=()=>crypto.subtle.generateKey({...rsa,modulusLength:2048,
  publicExponent:new Uint8Array([1,0,1])},false,['encrypt','decrypt']);
export async function installCode(pair){
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('spki',pair.publicKey))));
}

// Serialized into the bookmark. These are two private, game-specific
// continuation states, not per-trip inputs. Seal them before writing the file.
export async function sealDevice(tr,box,header,publicCode,created){
  function step(pair,str){
    let [x,y]=pair;
    for(let i=0;i<str.length;i++){
      const c=str.charCodeAt(i);
      x=Math.imul(x^c,2654435761);y=Math.imul(y^c,1597334677);
    }
    return [x,y];
  }
  const start=[1779033703^(24348*65536+41597),3144134277^(15337*65536+49222)];
  const base=tr.since+':'+tr.id+'|';
  const words=new Int32Array([...step(start,base+'away|under|'),...step(start,base+'under|')]);
  const rsa={name:'RSA-OAEP',hash:'SHA-256'};
  const pub=await crypto.subtle.importKey('spki',Uint8Array.from(atob(publicCode),c=>c.charCodeAt(0)),rsa,false,['encrypt']);
  const label=new TextEncoder().encode(JSON.stringify(['ug-device-1',box,header,created]));
  const encrypted=await crypto.subtle.encrypt({name:'RSA-OAEP',label},pub,words);
  return {header,created,sealed:btoa(String.fromCharCode(...new Uint8Array(encrypted)))};
}

// Keep the on-disk envelope outside the ordinary projection, even in preview.
const incoming=new WeakMap();
export function attachDevice(input,box,remap){
  const {undergroundDevice:cap,...raw}=input;
  if(raw.undergroundSeed||raw.undergroundReserve||raw.undergroundSeedIssue||
    raw.bookmarkVersion!==deviceVersion||typeof cap?.sealed!=='string'||cap.sealed.length!==344||
    !Number.isSafeInteger(cap.created)||!cap.header){
    box.undergroundSeedIssue='INVALID';
    return;
  }
  box.undergroundSeedIssue='DEVICE';
  incoming.set(box,{cap,raw,remap});
}
const labelFor=parts=>({name:rsa.name,label:new TextEncoder().encode(JSON.stringify(parts))});
export const isDeviceImport=box=>incoming.has(box);
function localLabel(box,revision,grant,header){
  const projection=JSON.stringify({...box,undergroundSeedIssue:'DEVICE'},(_,v)=>
    v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  return labelFor(['ug-local-1',projection,revision,grant,header]);
}
export function checkDeviceSource(base){
  need(base?.version===1&&base.game===deviceSource.game&&base.script===deviceSource.script&&base.build===deviceSource.build,'VERSION');
}
export async function prepareDevice(box,revision,installation,now){
  const {cap:{header,created,sealed},raw,remap}=incoming.get(box);
  need(installation?.pair,'PAIR');
  checkDeviceSource(header);
  const {pair,watermark}=installation;
  let data;
  try{
    data=await crypto.subtle.decrypt(labelFor(['ug-device-1',raw,header,created]),pair.privateKey,
      Uint8Array.from(atob(sealed),c=>c.charCodeAt(0)));
  }catch(e){if(e instanceof DOMException)throw new RangeError('PAIR');throw e;}
  need(data.byteLength===16,'INVALID');
  need(created>watermark,'REIMPORT');
  need(created<=now&&parisDay(created)===header.day&&parisDay(now)===header.day,'EXPIRED');
  const base={...header};
  if(remap){
    need(Array.isArray(header.used)&&header.used.every(i=>Number.isInteger(i)&&i>=0&&i<raw.mons.length),'INVALID');
    base.used=remap(header.used);
  }
  validatedHeader(base,box);
  // Rebind locally to this validated inventory and fresh revision. Neither
  // the raw input nor an identifier derived from the trainer is persisted.
  const grant=crypto.randomUUID();
  const local=await crypto.subtle.encrypt(localLabel(box,revision,grant,base),pair.publicKey,data);
  return {header:base,created,grant,local};
}

function step(pair,str){
  let [x,y]=pair;
  for(let i=0;i<str.length;i++){
    const c=str.charCodeAt(i);
    x=Math.imul(x^c,2654435761);y=Math.imul(y^c,1597334677);
  }
  return [x,y];
}
function mix(x,y){return Math.imul(x^(x>>>16),2246822507)^Math.imul(y^(y>>>13),3266489909);}
function draw(base,index){
  let [x,y]=step(base,String(index));x=mix(x,y);y=mix(y,x);
  return (y&2097151)*4294967296+(x>>>0);
}
function material([away,loot],n){
  const stream=label=>{
    const p=step(away,n+'|'+label+'|');
    return [0,1,2,3].map(i=>Math.floor(draw(p,i)/2097152));
  };
  const raw=new Uint8Array(146300),prefix=step(loot,n+':');let p=0;
  for(let floor=1;floor<=1000;floor++){
    const block=step(prefix,floor+'|');
    for(let i=0;i<(floor%10?19:38);i++){
      const x=draw(block,i);
      raw[p++]=Math.floor(x/2**48);raw[p++]=Math.floor(x/2**40);raw[p++]=Math.floor(x/2**32);
      raw[p++]=x>>>24;raw[p++]=x>>>16;raw[p++]=x>>>8;raw[p++]=x;
    }
  }
  let binary='';
  for(let i=0;i<raw.length;i+=8192)binary+=String.fromCharCode(...raw.subarray(i,i+8192));
  return {n,plan:stream('plan'),fight:stream('fight'),loot53:btoa(binary)};
}

export async function deviceSeed(pair,secret,box,record){
  const {header,grant,local}=secret;
  checkDeviceSource(header);
  const {revision,version,game,build,script,day,n,shown,plates,sent}=record;
  checkDeviceSource(record);
  need(pair&&record.grant===grant&&day>=header.day&&n>=header.n,'STALE');
  let plain;
  try{
    plain=await crypto.subtle.decrypt(localLabel(box,revision,grant,header),
      pair.privateKey,local);
  }catch(e){if(e instanceof DOMException)throw new RangeError('STALE');throw e;}
  const [a,b,c,d]=new Int32Array(plain),states=[[a,b],[c,d]];
  const seed={version,game,build,script,day,n,shown,plates,sent,used:day===header.day?header.used:[]};
  validatedHeader(seed,box);
  return {...seed,rows:Array.from({length:10-sent},(_,i)=>material(states,n+i))};
}
