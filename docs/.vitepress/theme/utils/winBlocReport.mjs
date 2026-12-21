// Stage 0 is the starting boss. Only transitions earn rewards, including
// rainbow steps. The final boss remains in play until timeout or a team KO.
export function blocReport(steps){
  const rows=steps.map(({lv,r},stage)=>({lv,r,stage,ended:0,ko:0,hp:0}));
  const moves=new Map();
  let lowest,highest,knockouts=0;
  function record(trial,result,total){
    const {stage,turns,firstKo,finish,hpLeft,alive}=result;
    const row=rows[stage];
    row.ended++;
    row.hp+=hpLeft;
    if(finish){
      row.ko++;
      knockouts++;
      moves.set(finish.move,(moves.get(finish.move)??0)+1);
    }
    if(!lowest||total<lowest.total||total>highest.total){
      const sample={trial:trial+1,total,stage,turns,firstKo,finish,hpLeft,survivors:alive.filter(Boolean).length};
      if(!lowest||total<lowest.total)lowest=sample;
      if(!highest||total>highest.total)highest=sample;
    }
  }
  function result(n){
    let cumulative=0,blocks=0,rainbow=0;
    const at=rank=>rows.find(r=>r.cumulative>=rank).stage;
    for(const row of rows){
      const step=steps[row.stage];
      blocks+=step.g*(n-cumulative);
      rainbow+=step.rb*(n-cumulative);
      cumulative+=row.ended;
      row.cumulative=cumulative;
    }
    return {knockouts,blocks:blocks/n,rainbow:rainbow/n,low:at(n/10),high:at(n*9/10),
      median:(at(n/2)+at(n/2+1))/2,
      moves:[...moves].sort((a,b)=>b[1]-a[1]),rows:rows.filter(r=>r.ended),
      lowest,highest:lowest===highest?null:highest,cap:steps.length-1};
  }
  return {record,result};
}
