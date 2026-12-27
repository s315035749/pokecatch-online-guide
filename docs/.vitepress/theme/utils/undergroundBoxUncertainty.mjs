// The best partners for one guest can be the only good match for a
// second guest. Compare both assignments together, using admitted rows
// only. A nominal sampling error is a screening allowance, not a payout.
function slot(row,owners=row.resources){
  return JSON.stringify([row.theme,row.order.find(k=>!row.resources.includes(k)),...owners.slice().sort()]);
}

function margin([a,b],[x,y],error){
  const allowance=Math.hypot(error(a),error(b),error(x),error(y));
  return x.eq+y.eq-a.eq-b.eq+allowance;
}

// The second panel must compare the same four owners as the first. A
// subsequent repacking could split these four across unrelated teams.
export function recheckPair({original,left,right},refresh,error){
  const best=list=>list.map(refresh).sort((a,b)=>b.eq-a.eq||a.minutes-b.minutes)[0];
  const swap=[best(left),best(right)];
  return margin(original.map(refresh),swap,error)>=0?swap:[];
}

export function competingPairs(rows,anchors,error){
  const loans=anchors.filter(t=>t.resources);
  if(loans.length<2)return [];
  const alternatives=Map.groupBy(rows.filter(t=>t.resources),t=>slot(t));
  for(const list of alternatives.values())list.sort((p,q)=>q.eq-p.eq||p.minutes-q.minutes);
  // Keep another start with overlapping estimates instead of spending
  // both slots on indistinguishable order variants.
  const close=([best,...rest])=>{
    const other=rest.find(t=>t.fromFloor!==best.fromFloor&&
      best.eq-t.eq<=Math.hypot(error(best),error(t)));
    return other?[best,other]:[best];
  };
  const candidates=[];
  for(const [i,a] of loans.entries())for(const b of loans.slice(i+1)){
    if(a.resources.some(k=>b.resources.includes(k)))continue;
    const x=alternatives.get(slot(a,b.resources)),y=alternatives.get(slot(b,a.resources));
    if(!x||!y||slot(a,b.resources)===slot(b))continue;
    const edge=margin([a,b],[x[0],y[0]],error);
    if(edge>=0)candidates.push({edge,original:[a,b],left:close(x),right:close(y)});
  }
  // At most two alternate assignments, even for ten borrowed teams.
  return candidates.sort((a,b)=>b.edge-a.edge).slice(0,2);
}
