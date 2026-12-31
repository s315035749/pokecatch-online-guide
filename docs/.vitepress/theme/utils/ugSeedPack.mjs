// Deliberately pack only final values. No hash context, trainer data, or PRNG derivation key.
export function packTrip(row){
  const output=new Uint8Array(138495);
  const words=new DataView(output.buffer);
  let j=0;
  for(const x of [...row.plan,...row.fight]){words.setUint32(j,x);j+=4;}
  const raw=atob(row.loot53);
  let bits=0,v=0;
  for(let i=0;i<raw.length;i++){
    const width=i%7?8:5;
    v=(v<<width)|raw.charCodeAt(i);
    bits+=width;
    if(bits>=8){bits-=8;output[j++]=v>>bits;v&=(1<<bits)-1;}
  }
  if(bits)output[j++]=v<<(8-bits);
  return output;
}
export function encodeTrip(bytes){
  let s='';
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
export function decodeTrip(text){
  if(typeof text!=='string'||text.length!==184660||!/^[A-Za-z0-9+/]+$/.test(text))throw new RangeError('INVALID_RESERVE');
  const binary=atob(text);
  if(binary.charCodeAt(binary.length-1)&15)throw new RangeError('INVALID_RESERVE');
  const data=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);
  return data;
}
export function expandTrip(data,n){
  const raw=data;
  if(raw.length!==138495||raw[raw.length-1]&15)throw new RangeError('INVALID_RESERVE');
  const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
  const words=Array.from({length:8},(_,i)=>view.getUint32(i*4));
  let text='',v=0,bits=0,j=32;
  for(let i=0;i<146300;i++){
    const width=i%7?8:5;
    if(bits<width){v=(v<<8)|raw[j++];bits+=8;}
    bits-=width;
    text+=String.fromCharCode(v>>bits);
    v&=(1<<bits)-1;
  }
  return {n,plan:words.slice(0,4),fight:words.slice(4),loot53:btoa(text)};
}
