import {seedRules,matchesSeedVersion} from './ugSeedExport.mjs';

// The export owns the active contract. A table refresh must not silently
// make a previous ticket (or another build of the same game) usable.
export function hasFaces(rules){
  return rules.game==='0.6.40' && rules.build==='4e68b45bee';
}
const legacy=rules=>rules.game==='0.6.354' && rules.build==='94ea9c5723';
export function matchesSeed(seed){
  return matchesSeedVersion(seed) &&
    (legacy(seedRules)||hasFaces(seedRules));
}

export function matchesBattle(rules,db){
  if(legacy(rules))return db.version==='0.6.342' && db.build==='89eb0ac82c' &&
    db.sha256==='9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b';
  return hasFaces(rules) && db.version===rules.game && db.build===rules.build &&
    db.sha256==='279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b';
}

export const arceus=m=>m.id===493 || (m.id>=49301 && m.id<=49317);

// The used list records physical individuals only. Same-colour rest
// survives collection without manufacturing extra dispatched UIDs.
export function restingColours(mons,used,rules=seedRules){
  if(!hasFaces(rules))return null;
  const busy=new Set(used),colours=new Set();
  mons.forEach((m,i)=>{
    if(arceus(m) && (busy.has(i)||m.source==='under'))colours.add(m.shiny);
  });
  return colours;
}

export function claimColour(colours,m){
  if(!colours || !arceus(m))return true;
  if(colours.has(m.shiny))return false;
  colours.add(m.shiny);
  return true;
}
