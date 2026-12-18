// Use the best independently measured build in a restricted group, even if it missed the target.
import assert from 'node:assert/strict';
const labels = {
  all:['不限','Any team'], zeroLegend:['零传说','No Legendary'], zeroShiny:['零异色','No Shiny'],
  zeroTaste:['零口味','No flavor'], zeroRank:['零进阶','No ranks'], zeroShinyTaste:['零异色、零口味','No Shiny or flavor'],
  zeroRankTaste:['零进阶、零口味','No ranks or flavor'], zeroShinyRank:['零异色、零进阶','No Shiny or ranks'],
  zeroAll:['零进阶、零口味、零异色','No ranks, flavor or Shiny'], noMega:['无 Mega','No Mega'],
  noLegendMega:['无传说 Mega','No Legendary Mega'], noRegularMega:['无随机获取 Mega','No RNG Mega']
};
export function restrictedMisses(categories){
  return categories.filter(c=>c.minimum===null).map(c=>{
    assert(Object.hasOwn(labels,c.lane),'Unknown restriction '+c.lane);
    const [label,en]=labels[c.lane];
    const {lane,peak:rate,wins,n,start,ci95,initialWins}=c;
    return {lane,label,en,rate,wins,n,start,ci95,...(initialWins==null?{}:{initialWins})};
  });
}
export function checkMisses(misses,minRate,validateEvidence,ref){
  assert(Array.isArray(misses),ref+' repeat.misses');
  const seen=new Set();
  for(const miss of misses){
    const key=ref+' repeat.misses';
    assert(miss && Object.hasOwn(labels,miss.lane) && !seen.has(miss.lane),key);
    seen.add(miss.lane);
    assert.deepEqual([miss.label,miss.en],labels[miss.lane],key);
    assert.equal(validateEvidence({winRate:miss.rate,evidence:miss},minRate,key),false,key+' qualified');
  }
}
