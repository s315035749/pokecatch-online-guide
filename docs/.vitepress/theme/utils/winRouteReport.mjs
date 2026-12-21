// A chapter can end on different battle numbers. Only merge the finale across
// lengths. Earlier random battles at the same position are split by encounter kind.
function summary(){
  return {n:0,hp:0,short:0,blocked:0,missed:0,crit:0};
}

export function routeReport(model){
  const chapter=model.mode==='chapter';
  const full=model.allies.reduce((sum,a)=>sum+a.max,0);
  const rows=new Map();

  function register(groups){
    const stages=new Map();
    for(const [i,group] of groups.entries()){
      const {kind}=group,final=i===groups.length-1,number=i+1;
      const key=final?'final':number+'-'+kind;
      if(!rows.has(key))rows.set(key,{
        key,kind,final,first:number,last:number,
        gym:kind==='gym'?(chapter?model.condition.target:group.gymId):undefined,
        opponent:kind==='static'?group.team[0].id:undefined,
        win:summary(),loss:summary(),multi:0,lastFoe:0,endings:new Map(),examples:[]
      });
      const row=rows.get(key);
      row.first=Math.min(row.first,number);
      row.last=Math.max(row.last,number);
      const pair={};
      row.examples.push(pair);
      stages.set(group,{row,pair});
    }

    return (trial,group,result,review)=>{
      const {row,pair}=stages.get(group);
      const outcome=result.loss?'loss':'win';
      const stats=row[outcome],hp=review.entryHp/full;
      const blocked=Object.keys(review.missedActions).length;
      stats.n++;
      stats.hp+=hp;
      if(review.active<model.allies.length)stats.short++;
      if(blocked)stats.blocked++;
      if(review.misses)stats.missed++;
      if(review.foeCrits)stats.crit++;
      const finish=result.loss?review.finish:undefined;
      let remaining;
      if(result.loss){
        remaining=review.enemies.filter(m=>m.hp>0).length;
        if(review.enemies.length>1){
          row.multi++;
          if(remaining===1)row.lastFoe++;
        }
        const {cause,id}=finish;
        const key=id??cause;
        if(!row.endings.has(key))row.endings.set(key,{cause,id,n:0});
        row.endings.get(key).n++;
      }
      // Keep one example per outcome per route, never the full battle log.
      pair[outcome]??={trial:trial+1,hp,active:review.active,slots:review.slots,
        turns:result.turns,missedActions:review.missedActions,misses:review.misses,
        foeCrits:review.foeCrits,allyCrits:review.allyCrits,finish,remaining};
    };
  }

  function result(){
    const battles=[...rows.values()].map(({examples,endings,...row})=>{
      // Compare identical rosters. Never substitute a win from another route.
      const pairs=examples.filter(p=>p.loss).sort((a,b)=>a.loss.trial-b.loss.trial);
      return {...row,entered:row.win.n+row.loss.n,
        endings:[...endings.values()].sort((a,b)=>b.n-a.n),
        example:pairs.find(p=>p.win)??pairs[0]};
    }).sort((a,b)=>Number(a.final)-Number(b.final)||a.first-b.first);
    const stops=battles.filter(row=>row.loss.n);
    const byRate=(a,b)=>b.loss.n*a.entered-a.loss.n*b.entered;
    const frequent=stops.sort((a,b)=>b.loss.n-a.loss.n||byRate(a,b))[0]?.key;
    const hardest=stops.sort(byRate)[0]?.key;
    return {battles,frequent,hardest};
  }
  return {register,result};
}
