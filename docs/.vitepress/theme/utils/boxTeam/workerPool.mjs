import {requestContext,orderedTeam,version} from './request.mjs';
import {ranges,summarize} from './statistics.mjs';
import {createBlockPool,batchQueue} from './blockPool.mjs';
import {openRequest,withBans,policyInput} from './openMoves.mjs';
export {poolLimit} from './blockPool.mjs';
export {openRequest,policyInput};

export const poolVersion=version+'/all-open-pool-3';
const defaults={screen:13001,verify:23001};
const pilotStart={elite:3001,underground:3001,candy:43001,bloc:41001};
const lengths={pilot:1000,screen:100,verify:10000};

export function openScope(request){return requestContext(openRequest(request));}

function blocks({mode,phase,quality='quick',seeds,pilotRuns,pilotCap}){
  const starts={...defaults,pilot:pilotStart[mode],...seeds};
  if(pilotCap!==undefined&&(phase!=='pilot'||mode!=='candy'||pilotCap!==120))return null;
  const keys=Object.keys(lengths);
  for(const [i,k] of keys.entries()){
    const first=starts[k],end=first+lengths[k];
    if(!Number.isInteger(first)||first<1||end>2147483648||
      keys.slice(0,i).some(j=>starts[j]<end&&first<starts[j]+lengths[j]))return null;
  }
  if(phase==='pilot'){
    if(!Number.isInteger(pilotRuns)||pilotRuns<1||pilotRuns>lengths.pilot)return null;
    const size=pilotCap?4:mode==='bloc'?10:100;
    return Array.from({length:Math.ceil(pilotRuns/size)},(_,i)=>({seed:starts.pilot+i*size,runs:Math.min(size,pilotRuns-i*size)}));
  }
  if(!['screen','verify'].includes(phase)||!['quick','standard','deep'].includes(quality))return null;
  return ranges(quality,phase,starts);
}

const invalid=(reason,index,status='invalid',missing)=>({cancel(){},result:Promise.resolve({
  status,reason,index,missing,total:0,computed:0,reused:0,peak:0
})});

// Fixed-team strategy adapter. Formation admission belongs to openScope +
// orderedTeam. evaluate() only varies complete moves on that exact team.
export function createWorkerPool(options){
  const pool=createBlockPool(options);
  function start(request,progress){
    const {revision,phase,candidates}=request;
    pool.cancel();
    if(!Object.hasOwn(pilotStart,request.mode))return invalid('INVALID_MODE');
    const parts=blocks(request);
    if(!parts)return invalid('INVALID_BUDGET');
    if(!request.box){pool.clear();return invalid('NO_BOX');}
    if(!Array.isArray(candidates)||!candidates.length)return invalid('INVALID_CANDIDATES');
    let scope;
    try{scope=openScope(request);}
    catch(e){
      if(e instanceof RangeError||e instanceof SyntaxError)return invalid('INVALID_BOX');
      if(e.message==='RULE_MISMATCH')return invalid(e.message);
      throw e;
    }
    if(scope.status!=='ready')return invalid(scope.reason,undefined,scope.status,scope.missing);
    const queue=batchQueue(),rows=[];
    for(const [index,c] of candidates.entries()){
      const row=orderedTeam(scope,c??{});
      if(row.status!=='ready')return invalid(row.reason,index);
      const {condition,order,team}=row;
      if(request.pilotCap)condition.toFloor=request.pilotCap;
      const input={...condition,team,...request.perSeed===true&&{perSeed:true}};
      const prefix=JSON.stringify([poolVersion,revision,phase,input]);
      const tasks=parts.map(part=>queue.add(prefix+'/'+part.seed+'/'+part.runs,input,part,phase));
      rows.push({condition,order,team,tasks});
    }
    const job=pool.run({revision,tasks:queue.tasks,initial:true},progress);
    return {...job,result:job.result.then(result=>{
      if(result.status!=='complete')return result;
      return {...result,phase,rows:rows.map(({order,condition,team,tasks})=>({order,condition,
        ...(request.perSeed?{trials:tasks.flatMap(t=>t.batch.trials.map(row=>({...row})))}:{}),
        bans:team.map(m=>m.ban),stats:summarize(condition,tasks.map(t=>t.batch)),
        ...(condition.toFloor?{capped:tasks.reduce((sum,t)=>sum+t.batch.wins,0)}:{})}))};
    })};
  }
  // The caller owns the phase split and the objective. Return only absolute
  // seed observations for this interface, including non-aligned panel tails.
  function evaluate(row,{revision,phase,seed,runs,candidates},progress){
    pool.cancel();
    const {condition,team}=policyInput(row);
    if(!Object.hasOwn(pilotStart,condition.mode))return invalid('INVALID_MODE');
    if(!['pilot','decision','screen','verify'].includes(phase)||!Number.isInteger(seed)||seed<1||
       !Number.isInteger(runs)||runs<1||runs>10000||seed+runs>2147483648)return invalid('INVALID_BUDGET');
    if(!Array.isArray(candidates)||!candidates.length)return invalid('INVALID_CANDIDATES');
    const queue=batchQueue(),rows=[],end=seed+runs;
    for(const [index,c] of candidates.entries()){
      let members;
      try{members=withBans(team,c.bans);}
      catch(e){if(e instanceof RangeError)return invalid(e.message,index);throw e;}
      const input={...condition,team:members,perSeed:true};
      const prefix=JSON.stringify([poolVersion,revision,phase,input]);
      const prior=pool.observations(revision,prefix,seed,end),tasks=[];
      for(let next=seed;next<end;){
        const first=next,hit=prior.has(first);
        while(next<end&&next-first<100&&prior.has(next)===hit)next++;
        const part={seed:first,runs:next-first};
        const task=queue.add(prefix+'/'+first+'/'+part.runs,input,part,phase);
        if(hit)task.batch={n:part.runs,trials:Array.from({length:part.runs},(_,i)=>prior.get(first+i))};
        tasks.push(task);
      }
      rows.push({bans:members.map(m=>m.ban),tasks});
    }
    const job=pool.run({revision,tasks:queue.tasks,initial:true},progress);
    return {...job,result:job.result.then(result=>result.status!=='complete'?result:{...result,phase,
      rows:rows.map(({bans,tasks})=>({bans,trials:tasks.flatMap(t=>t.batch.trials.map(x=>({...x})))}))})};
  }
  const {cancel,release,clear,dispose}=pool;
  return {start,evaluate,cancel,release,clear,dispose};
}
