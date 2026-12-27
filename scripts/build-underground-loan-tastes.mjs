// Project QuickDexModal's per-form recommendation without shipping the full
// Pokédex to the recommendation worker. Run after refreshing pokedex-full.
import {writeFileSync,readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import dex from '../docs/.vitepress/data/pokedex-full.json' with {type:'json'};

const stats=new Map([['辣','atk'],['涩','spa'],['酸','def'],['苦','spd'],['甜','spe']]);
const groups=new Map();
for(const {id,tasteRec} of dex.list){
  const up=stats.get(tasteRec?.main.split('（')[0]);
  const h=stats.get(tasteRec?.hate.split('（')[0]);
  assert(up&&h&&up!==h,'Missing or invalid dex taste for '+id);
  const key=up+'/'+h;
  if(!groups.has(key))groups.set(key,{up,h,ids:[]});
  groups.get(key).ids.push(id);
}
const rows=[...groups.values()];
for(const {ids} of rows)ids.sort((a,b)=>a-b);
const text=JSON.stringify(rows)+'\n';
const path=new URL('../docs/.vitepress/theme/utils/undergroundLoanTastes.json',import.meta.url);
if(process.argv.includes('--check'))assert.equal(readFileSync(path,'utf8').trimEnd(),text.trimEnd());
else writeFileSync(path,text);
console.log(dex.list.length,'forms,',Buffer.byteLength(text),'bytes');
