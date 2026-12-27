// The solver reports completed loans only at the boundaries between plans.
// Keep that outer counter separate from the scheduler's local battle counts.
export function trackBorrowProgress(input,previous,event){
  if(input.mode!=='underground'||input.context?.borrowTier===undefined)return event;
  const {phase,done,total,computed,reused}=event;
  let comparison=previous?.comparison??{done:0,total:0};
  if(phase==='borrow')comparison={done,total};
  if(phase==='plan')comparison={...comparison,atPlan:computed+reused};
  return {...event,comparison};
}

export function objectiveLabel(axis,t){
  if(!axis||axis.count<=1)return '';
  if(axis.name==='mixed')return t('追加比较 · 糖果与进阶石均衡','Extra comparison · Balanced rewards');
  const labels=t(['普通','少见','稀有','传说','至尊'],['Common','Uncommon','Rare','Legendary','Supreme']);
  const reward=axis.name==='candy'?t('神奇糖果','Rare Candy'):
    axis.name==='stone-equivalent'?t('进阶石综合','All gems'):labels[Number(axis.name.slice(6))];
  return t('目标 ','Goal ')+axis.index+' / '+axis.count+' · '+reward;
}

const count=n=>n.toLocaleString('en-US');
export function borrowView(event,t){
  if(!event?.comparison)return null;
  const {done,total,atPlan}=event.comparison;
  const finished=total>0&&done===total;
  const title=!total?t('不借方案','Plan without loans'):
    finished?t('借位比较完成','Loans compared')+' '+done+'/'+total:
      t('比较借位','Comparing loan')+' '+(done+1)+'/'+total;
  const view={title,done,total};
  if(event.phase==='borrow'){
    view.step=finished?t('汇总全天方案','Finalizing plans'):t('准备队伍','Preparing teams');
  }else if(event.phase==='plan'){
    view.step=t('编排全天计划','Planning the day');
    view.detail=t(count(event.rows)+' 组候选',count(event.rows)+(event.rows===1?' candidate':' candidates'));
  }else if(event.phase==='shortlist'){
    // After plan, the same callback covers both move trials and guest checks.
    view.step=atPlan===undefined?t('初筛队伍','Screening teams'):t('试招与复核','Move & team checks');
    const n=count(event.computed+event.reused-(atPlan??0));
    view.detail=t(n+' 场',n+' trials');
  }else if(event.phase==='screen'||event.phase==='verify'){
    // Both phases share one denominator. Do not restart the meter at verify.
    view.step=event.phase==='screen'?t('复核入围队伍','Recheck trials'):t('独立复测','Independent trials');
    const n=count(event.done)+' / '+count(event.total);
    view.detail=t(n+' 场',n);
    view.meter=t('本轮复核与复测','Checks and trials for this plan');
  }
  return view;
}
