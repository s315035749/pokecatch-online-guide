import data from '../../data/underground-public.json' with {type:'json'};
import {extraLane,loadPlans,indexedReport} from './undergroundPublicResponse.mjs';
import {createPublicRangeService} from './undergroundPublicRange.mjs';
import {selection,maskFor} from './undergroundPublic.mjs';

const ranges=createPublicRangeService(data);
const openings=new WeakMap();
function openingRanges(day){
  const query=selection(data,day.id);
  const mask=query&&maskFor(query.goal);
  const dual=query?.minute===0&&(mask===24||mask===56&&query.side===1);
  if(!dual){
    if(!openings.has(day))openings.set(day,new Map());
    return openings.get(day);
  }
  // Only a single elected finish() shares its packed tree by reference.
  // The range service still checks bay order and excludes observed visits.
  const tree=v=>(v==='income'?day:day.easy).branches;
  const slot=v=>query.arm+'/'+v;
  return {
    get(v){
      const saved=openings.get(tree(v))?.get(slot(v));
      if(!saved||saved.mask===mask)return saved;
      // The stone selection and exchange are identical. Candy is already
      // part of every range; only its presence in the target list differs.
      const {key,range}=saved;
      function targets(report){
        const list=report.targets.filter(t=>t.tier!=='candy');
        if(query.goal.candy)list.push({tier:'candy',n:report.candy,credit:{mean:0,p10:0,p50:0,p90:0}});
        return {...report,targets:list};
      }
      const total={...range.total,full:targets(range.total.full),paid:targets(range.total.paid)};
      return {key,range:{...range,total,remaining:total}};
    },
    set(v,item){
      const branches=tree(v);
      if(!openings.has(branches))openings.set(branches,new Map());
      openings.get(branches).set(slot(v),{...item,mask});
    }
  };
}
let pool,latest,selected,ticket;
// The route reader indexes all 32 held clocks for each dispatch. A short
// panel must not turn into NaN estimates or an invented zero award.
function bindSelected(){
  const complete=plan=>plan?.runs>0&&plan.timeSamples===32;
  if(!complete(selected)||!complete(selected.easy)||
      data.panels.some(([,times])=>times?.length!==32||!times.every(Number.isFinite)))throw Error('missing-samples');
  return ranges.bind({...indexedReport(selected),easy:indexedReport(selected.easy)},openingRanges(selected));
}
async function summarize({requestId,variant,planId,bays,refreshes,done,restore,compare}){
  const reply={type:'range',revision:data.revision,requestId,planId,variant};
  try{
    // Coming back from another tab can start a range-only Worker.
    if(restore){selected=restore;ticket=undefined;}
    if(!selected||selected.id!==planId)throw Error('stale-plan');
    ticket??=bindSelected();
    const query={ticket,requestId,variant,bays,refreshes,done};
    const answer=await ranges.request(query);
    // Both cards are visible at the opening. Reuse the same two frozen
    // reports on a card switch. Never apply a dispatch to its alternative.
    if(compare&&answer.total&&!refreshes?.length&&!done){
      const peer=variant==='income'?'easy':'income';
      const other=await ranges.request({...query,variant:peer});
      answer.depths={[variant]:answer.total.depth,[peer]:other.total?.depth??null};
    }
    self.postMessage({...reply,answer});
  }catch(error){
    self.postMessage({...reply,answer:{status:'unavailable',reason:error.message}});
  }
}
self.onmessage=async ({data:job,ports})=>{
  // This task can only run after the previous synchronous work returns.
  // Closing the scope also discards queued helper-port requests. Do not
  // wait for promises that depend on a peer which is itself retiring.
  if(job.type==='retire'){
    latest=pool=selected=ticket=undefined;
    ranges.clear();
    self.postMessage({type:'retired'});
    self.close();
    return;
  }
  if(job.type==='range')return summarize(job);
  if(job.type==='pin'){pool=latest=undefined;return;}
  try{
    if(job.lane){
      extraLane(data,job.screen,job.lane,ports[0]);
      return;
    }
    ranges.clear();
    selected=ticket=undefined;
    latest=job;
    pool??=loadPlans(data,job,ports);
    const read=await pool;
    if(latest!==job)return;
    const choices=await read(job);
    if(latest===job){
      selected=choices[job.arm+job.side];
      self.postMessage({id:job.id,revision:data.revision,choices});
    }
  }catch(error){
    self.postMessage({id:job.lane?undefined:job.id,error:error.message});
  }
};
