const size=Array.from({length:16},(_,i)=>(i&1)+(i>>1&1)+(i>>2&1)+(i>>3&1));

// Give cancellation and replacement requests a turn after each policy.
// Timers clamp repeated zero-delay waits. Use a real task, not a microtask,
// and close both ports before the next policy starts.
export function yieldPolicy(){
  return new Promise(resolve=>{
    const {port1,port2}=new MessageChannel();
    port1.onmessage=()=>{
      port1.close();
      port2.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

// A mask describes at most four visible bays. Slots hold 1-based positions
// in the local list of at most ten reservations, never species or Box IDs.
// Keep one packed predecessor per mask and expand only the requested rows.
export function bayAssignments(roles,screen,available,reserve,take=0,rank){
  const n=1<<screen.length,limit=take||screen.length;
  const codes=Array(n).fill(0),scores=Array(n).fill(0),options=Array(screen.length);
  for(let r=0;r<roles.length;r++){
    const role=roles[r];
    if(!(available&(1<<role.index)))continue;
    for(let i=0;i<screen.length;i++)options[i]=role.best.get(screen[i]);
    const cost=reserve*role.mean;
    // Descend so this role cannot occupy two bays. Strict improvement and
    // ascending bay order retain the tie decisions of the array-based DP.
    for(let mask=n-2;mask>=0;mask--){
      if(mask&&!codes[mask]||size[mask]>=limit)continue;
      for(let i=0;i<screen.length;i++){
        if(mask&(1<<i)||!options[i])continue;
        const dest=mask|(1<<i),score=scores[mask]+options[i].score-cost;
        if(!codes[dest]||score>scores[dest]){
          scores[dest]=score;
          codes[dest]=codes[mask]|((r+1)<<(4*i));
        }
      }
    }
  }
  function expand(mask){
    const picks=[];
    let used=0;
    for(let i=0;i<screen.length;i++){
      const pos=(codes[mask]>>(4*i))&15;
      if(!pos)continue;
      const role=roles[pos-1];
      used|=1<<role.index;
      picks.push(role.best.get(screen[i]).trip);
    }
    return {score:scores[mask],used,picks};
  }
  // In a continuation only one mask is consumed. Rank every feasible
  // mask in the original order before unpacking its actual members.
  if(take||rank){
    let best=0,top=-Infinity;
    for(let mask=1;mask<n;mask++){
      if(!codes[mask]||take&&size[mask]!==take)continue;
      const score=rank?rank(scores[mask],size[mask]):scores[mask];
      if(score>top){best=mask;top=score;}
    }
    return best&&Number.isFinite(top)?expand(best):undefined;
  }
  const rows=[];
  for(let mask=1;mask<n;mask++)if(codes[mask])rows.push(expand(mask));
  return rows;
}
