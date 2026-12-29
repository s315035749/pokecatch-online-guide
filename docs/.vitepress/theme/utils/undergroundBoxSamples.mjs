import {batchQueue,createBlockPool} from './boxTeam/blockPool.mjs';
import {summarize} from './boxTeam/statistics.mjs';
import {loanClock} from './boxTeam/request.mjs';

// Each side has one input object shared by all of its seed ranges. Give
// each worker a formation at a time. When the remaining formations are
// already running, idle workers help with the longest remaining queue.
function assignBlocks(tasks){
  const phases=new Map(),formations=new Map();
  for(const task of tasks.values()){
    if(task.batch)continue;
    if(!phases.has(task.phase))phases.set(task.phase,new Map());
    const groups=phases.get(task.phase);
    const input=task.input;
    if(!formations.has(input)){
      // Locality only. Keep the actual order, floor and seed on every block.
      formations.set(input,input.boxClock?JSON.stringify([input.target,input.team.map(m=>JSON.stringify(m)).sort()]):input);
    }
    const key=formations.get(input);
    if(!groups.has(key))groups.set(key,{rows:[],next:0,key});
    groups.get(key).rows.push(task);
  }
  const bySlot=new WeakMap();
  return (slot,phase)=>{
    const groups=phases.get(phase);
    let group=bySlot.get(slot);
    if(!group||group.next===group.rows.length){
      for(const other of groups.values()){
        if(!other.next){group=other;break;}
        if(!group||other.rows.length-other.next>group.rows.length-group.next)group=other;
      }
      bySlot.set(slot,group);
    }
    const task=group.rows[group.next++];
    if(group.next===group.rows.length)groups.delete(group.key);
    return task;
  };
}

// One solver, one import/rules snapshot. A panel is a contiguous prefix of
// ranges() for one resolved formation. Retain whole teams instead of evicting
// the first seeds while scanning the next loan. Screen prefixes end at 10, 30 and 100.
// Only the solver's already-admitted teams may share a combat panel.
// The worker still receives the actual team. Do not change the keys in the
// roster, selection, final move checks, reservations or loan accounting.
function combatMember({key,source,away,owner,loanKey,points,regionOk,usedToday,...state}){
  return state;
}

export function createUndergroundSamples(workerFactory,{admitted=false}={}){
  const screen=new Map(),verify=new Map();
  // Later objectives can revisit a formation after the block LRU has turned
  // over. Store the longest total plus the exact standard-grade prefix.
  // Timed panels retain paired durations and floors, never moves or payouts.
  // A later objective can screen thousands of teams before reusing a
  // 10,000-run finalist. Reserve space for those without raising the cap.
  const shortTotals=new Map(),longTotals=new Map(),quickTotals=new Map();
  function prepare(input,parts){
    const samples=panel(input,parts[0]);
    const key=samples.key;
    // A quick continuation may revisit a whole opening after both block
    // LRUs have rotated. Keep only the single, complete timed observation
    // blocks in this separate bounded store. Never slice a longer panel.
    const quick=admitted&&input.boxClock&&parts.length===1;
    const summaries=quick?quickTotals:parts[0].runs===10?shortTotals:longTotals;
    const longer=parts[0].runs===10?shortTotals:longTotals;
    const saved=summaries.get(key);
    if(!saved&&quick&&longer.has(key))samples.restore(longer.get(key).prefix);
    if(saved){
      summaries.delete(key);summaries.set(key,saved);
      if(saved.length===parts.length){
        const stats=JSON.parse(saved.total);
        return {input,samples,tasks:[],stats,parts:[{seed:parts[0].seed,runs:stats.n}]};
      }
      // A total cannot be divided to estimate a shorter panel. Restore
      // original integer blocks in seed order, including 1k -> 10k upgrades.
      samples.restore(saved.prefix);
    }
    return {input,samples,tasks:[],key,parts,summaries};
  }
  function enqueue(queue,side,part,i,phase){
    const {samples,input,stats}=side;
    const key=stats?samples.key+':'+stats.n+'/total':samples.key+'/'+part.seed;
    const task=queue.add(key,input,part,phase);
    task.batch=stats??samples.get(i);
    side.tasks.push(task);
  }
  function totals({samples,input,key,stats,tasks,summaries}){
    if(stats)return stats;
    const blocks=tasks.map(t=>t.batch);
    const result=summarize(input,blocks);
    if(input.boxClock&&blocks.every(b=>b.clock)){
      result.clock=blocks.flatMap(b=>b.clock);
      result.minutes=blocks.reduce((s,b)=>s+b.totalDurationMs,0)/result.n/60000;
    }
    for(let i=samples.size();i<blocks.length;i++)samples.append(blocks[i]);
    if((blocks.length>1||summaries===quickTotals)&&!input.perSeed&&!(summaries.get(key)?.length>=blocks.length)){
      const limit=summaries===quickTotals?8192:summaries===longTotals?512:5632;
      summaries.delete(key);
      if(summaries.size>=limit)summaries.delete(summaries.keys().next().value);
      summaries.set(key,{total:JSON.stringify(result),length:blocks.length,prefix:summaries===quickTotals?[]:samples.prefix()});
    }
    return result;
  }
  const pool=createBlockPool({workerFactory,events:null,cacheLimit:0});
  function panel(input,first){
    const early=first.runs===10;
    const store=early?screen:verify,limit=early?2304:128;
    // Keep the guest position in the timed panel and version its paired
    // samples and totals together. Untimed histograms are unchanged.
    const battle=admitted&&!input.perSeed?{...input,team:input.team.map(m=>{
      const state=combatMember(m);
      if(input.boxClock&&m.source==='loan')state.source='loan';
      return state;
    })}:input;
    const guestClock=(input.boxClock||input.underTiming)&&input.team.some(m=>m.source==='loan');
    const key=(guestClock?loanClock+'/':'')+JSON.stringify([battle,first.seed,first.runs]);
    const blocks=store.get(key)??[];
    store.delete(key);
    if(store.size>=limit)store.delete(store.keys().next().value);
    store.set(key,blocks);
    // Sparse integer floor keys can allocate hundreds of empty slots per
    // histogram. Keep exact, finite simulateBatch totals as compact JSON.
    return {key,get:i=>blocks[i]&&JSON.parse(blocks[i]),
      prefix:()=>blocks.slice(0,early?(admitted?2:3):10),
      restore:prefix=>{for(let i=blocks.length;i<prefix.length;i++)blocks.push(prefix[i]);},
      append:b=>blocks.push(JSON.stringify(b)),size:()=>blocks.length};
  }
  // Preserve panel/LRU access order. Only independent blocks go to workers.
  // Duplicate requests in this stage consume the same completed blocks and
  // count as reuse, just like the sequential scan.
  async function scan(revision,inputs,parts,progress){
    const queue=batchQueue();
    const rows=inputs.map(input=>{
      const side=prepare(input,parts);
      side.parts.forEach((part,i)=>enqueue(queue,side,part,i,'shortlist'));
      return side;
    });
    const result=await pool.run({revision,tasks:queue.tasks,take:assignBlocks(queue.tasks)},progress).result;
    if(result.status!=='complete')return result;
    const stats=rows.map(totals);
    const reused=inputs.length*parts.reduce((n,p)=>n+p.runs,0)-result.computed;
    return {...result,stats,reused};
  }
  async function finalists(revision,teams,blocks,progress){
    const queue=batchQueue();
    const rows=teams.map(team=>({team,screen:{},verify:{}}));
    for(const phase of ['screen','verify']){
      const parts=blocks[phase];
      for(const row of rows){
        const c=row.team;
        const sides=c.changes.length?['baseline','adjusted']:['baseline'];
        for(const kind of sides){
          const input={...c.condition,team:kind==='baseline'?c.baseline:c.team};
          row[phase][kind]=prepare(input,parts);
        }
        // Same paired seed order and progress denominator as the scheduler.
        const pair=Object.values(row[phase]);
        for(let i=0;i<parts.length;i++)for(const side of pair){
          if(i<side.parts.length)enqueue(queue,side,side.parts[i],i,phase);
        }
      }
    }
    const job=pool.run({revision,tasks:queue.tasks,take:assignBlocks(queue.tasks)},progress);
    const result=await job.result;
    if(result.status!=='complete')return result;
    const both=sides=>Object.fromEntries(Object.entries(sides).map(([kind,side])=>[kind,totals(side)]));
    const plans=rows.map(({team,screen,verify})=>({proposed:team.changes,screen:both(screen),...both(verify)}));
    return {...result,plans};
  }
  function clear(){pool.clear();screen.clear();verify.clear();shortTotals.clear();longTotals.clear();quickTotals.clear();}
  return {panel,scan,finalists,clear,release:pool.release,dispose:pool.dispose};
}
