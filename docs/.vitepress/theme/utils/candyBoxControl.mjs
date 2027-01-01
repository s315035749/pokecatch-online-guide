import {moveOptions} from './boxTeam/party.mjs';
import {orderedTeam} from './boxTeam/request.mjs';

// openRequest intentionally clears every owned ban before search. Retain only
// enabled-form edits by import position for a post-ranking, same-order control.
export function candyMoveControl(box){
  const bans={};
  box.mons.forEach((m,index)=>{
    if(!m.ban.length||m.away)return;
    const active=moveOptions(m).filter(k=>m.ban.includes(k));
    if(active.length)bans[index]=active.sort();
  });
  return bans;
}

// Never send the control through assess(): the comparison needs its actual
// payout even if the scheduler would reject these edits as a recommendation.
export async function compareImportedMoves(scheduler,req,scope,plan,imported,progress){
  const {order,team,selected}=plan;
  const bans=order.map(key=>imported[key.split(':')[1]]??[]);
  if(!bans.some(list=>list.length))return;
  if(bans.every((list,i)=>list.length===team[i].ban.length&&list.every(k=>team[i].ban.includes(k))))return;
  const candidate={order,bans};
  if(orderedTeam(scope,candidate).status!=='ready')return {status:'invalid-original'};
  const check=await scheduler.start({...req,candidates:[candidate]},progress).result;
  if(check.status!=='complete')return check;
  const {adjusted,baseline}=check.plans[0];
  const {first,n,rare,xl,big}=adjusted??baseline;
  if(first!==selected.first||n!==selected.n)throw Error('Mismatched candy comparison samples');
  return {status:'complete',original:{first,n,rare,xl,big},computed:check.computed};
}
