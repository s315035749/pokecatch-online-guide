import {batchQueue,createBlockPool} from './boxTeam/blockPool.mjs';
import {summarize} from './boxTeam/statistics.mjs';

// Each side has one input object shared by all of its seed ranges. Give
// each worker a formation at a time. When the remaining formations are
// already running, idle workers help with the longest remaining queue.
function assignBlocks(tasks){
  const phases=new Map();
  for(const task of tasks.values()){
    if(task.batch)continue;
    if(!phases.has(task.phase))phases.set(task.phase,new Map());
    const groups=phases.get(task.phase);
    if(!groups.has(task.input))groups.set(task.input,{rows:[],next:0});
    groups.get(task.input).rows.push(task);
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
    if(group.next===group.rows.length)groups.delete(task.input);
    return task;
  };
}

// One solver, one import/rules snapshot. A panel is a contiguous prefix of
// ranges() for one resolved formation. Retain whole teams instead of evicting
// the first seeds while scanning the next loan. Deep uses 10 / 100 blocks.
export function createUndergroundSamples(workerFactory){
  const screen=new Map(),verify=new Map();
  const pool=createBlockPool({workerFactory,events:null,cacheLimit:0});
  function panel(input,first){
    const early=first.runs===10;
    const store=early?screen:verify,limit=early?2304:128;
    // Includes ordered member keys, form, training, dex, final bans and the
    // actual conditions. Neither the payout nor the chosen edit is cached.
    const key=JSON.stringify([input,first.seed,first.runs]);
    const blocks=store.get(key)??[];
    store.delete(key);
    if(store.size>=limit)store.delete(store.keys().next().value);
    store.set(key,blocks);
    // Sparse integer floor keys can allocate hundreds of empty slots per
    // histogram. Keep exact, finite simulateBatch totals as compact JSON.
    return {key,get:i=>blocks[i]&&JSON.parse(blocks[i]),
      append:b=>blocks.push(JSON.stringify(b)),size:()=>blocks.length};
  }
  // Preserve panel/LRU access order. Only independent blocks go to workers.
  // Duplicate requests in this stage consume the same completed blocks and
  // count as reuse, just like the sequential scan.
  async function scan(revision,inputs,parts,progress){
    const queue=batchQueue();
    const rows=inputs.map(input=>{
      const samples=panel(input,parts[0]);
      const tasks=parts.map((part,i)=>{
        const task=queue.add(samples.key+'/'+part.seed,input,part,'shortlist');
        task.batch=samples.get(i);
        return task;
      });
      return {input,samples,tasks};
    });
    const result=await pool.run({revision,tasks:queue.tasks,take:assignBlocks(queue.tasks)},progress).result;
    if(result.status!=='complete')return result;
    const stats=rows.map(({input,samples,tasks})=>{
      const batches=tasks.map(t=>t.batch);
      for(let i=samples.size();i<batches.length;i++)samples.append(batches[i]);
      return summarize(input,batches);
    });
    const reused=inputs.length*parts.length*parts[0].runs-result.computed;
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
          row[phase][kind]={input,samples:panel(input,parts[0]),tasks:[]};
        }
        // Same paired seed order and progress denominator as the scheduler.
        const pair=Object.values(row[phase]);
        for(const [i,part] of parts.entries())for(const side of pair){
          const task=queue.add(side.samples.key+'/'+part.seed,side.input,part,phase);
          task.batch=side.samples.get(i);
          side.tasks.push(task);
        }
      }
    }
    const job=pool.run({revision,tasks:queue.tasks,take:assignBlocks(queue.tasks)},progress);
    const result=await job.result;
    if(result.status!=='complete')return result;
    function totals(sides){
      return Object.fromEntries(Object.entries(sides).map(([kind,{input,samples,tasks}])=>{
        const parts=tasks.map(t=>t.batch);
        const stats=summarize(input,parts);
        for(let i=samples.size();i<parts.length;i++)samples.append(parts[i]);
        return [kind,stats];
      }));
    }
    const plans=rows.map(({team,screen,verify})=>({proposed:team.changes,screen:totals(screen),...totals(verify)}));
    return {...result,plans};
  }
  function clear(){pool.clear();screen.clear();verify.clear();}
  return {panel,scan,finalists,clear,release:pool.release,dispose:pool.dispose};
}
