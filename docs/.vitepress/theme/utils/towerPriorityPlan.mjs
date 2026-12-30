import rules from '../../data/box-rules.json' with {type:'json'};
import db from '../../data/win-rules.json' with {type:'json'};
import {floorLimit} from './winFloors.mjs';
import pairs from './towerPriorityTaste.json' with {type:'json'};

// The Dex's fixed recommendation, never chosen against the weekly opponents.
export function train(m){
  const raised=Object.keys(m.up);
  let up=m.up,h=m.h,feed='';
  if(!h&&!raised.length){
    [feed,h]=pairs[m.id];
  }else if(h&&raised.length===1&&up[raised[0]]<rules.taste.max){
    feed=raised[0];
  }
  // The export has no transfer counter. Preserve both mixed boosts exactly.
  if(feed)up={[feed]:rules.taste.max};
  return {...m,level:db.cap,rank:db.maxRank,up,h};
}

const sum=a=>a.reduce((x,y)=>x+y,0);
function measure(floors,base){
  const n=floors.length,total=sum(floors),mean=total/n;
  const delta=base?total-sum(base):null;
  const values=base?floors.map((v,i)=>v-base[i]):floors;
  const center=base?delta/n:mean;
  const variance=sum(values.map(v=>(v-center)**2))/Math.max(1,n-1);
  return {n,total,mean,delta,gain:base?center:null,se:Math.sqrt(variance/n)};
}
export function paired(base,floors){
  if(!base.length||base.length!==floors.length)throw Error('Unpaired tower trials');
  return measure(floors,base);
}
const merit=r=>r.gain??r.mean;
const order=(a,b)=>merit(b)-merit(a)||a.slot-b.slot;
function distinct(rows){
  const seen=new Set();
  return rows.slice().sort(order).filter(({result})=>{
    if(seen.has(result))return false;
    seen.add(result);return true;
  });
}
export function topTen(rows){
  return distinct(rows.filter(r=>r.delta>0)).slice(0,10);
}

// Use the paired difference of the two contenders, not two independent
// errors against the original Box. Include challengers outside the cut.
export function inspectRanks(rows){
  const ranked=distinct(rows);
  const close=(a,b)=>{
    const gap=paired(b.floors,a.floors);
    return gap.gain<=2*gap.se;
  };
  const positive=ranked.filter(r=>r.delta>0);
  const head=positive.length>1&&positive.slice(1).some(b=>close(positive[0],b));
  const edge=positive.length>=10&&ranked.slice(10).some(b=>close(positive[9],b));
  const small=positive.slice(0,10).some(r=>r.gain<=2*r.se);
  return {head,edge,small};
}

// Recheck the strongest sample means and the most promising uncertain
// alternatives. An optimistic bound is for screening only, never for display.
function shortlist(rows,keep){
  const ranked=rows.slice().sort(order),chosen=new Set(ranked.slice(0,keep));
  const upper=r=>merit(r)+2*r.se;
  const rest=ranked.slice(keep).sort((a,b)=>upper(b)-upper(a)||order(a,b));
  for(const row of rest.slice(0,Math.ceil(keep/2)))chosen.add(row);
  return [...chosen].map(r=>r.group);
}

// One ordered batch per phase. Discovery and confirmation never share samples.
// Both the serial replay and the browser pool feed this exact decision path.
function* compareBox({team,settings},record,path){
  const context=path?{selected:path.selected,initialBase:path.base}:{};
  const {seed,runs,stages,confirm}=settings;
  const {entered,groups,skip}=yield {...context,phase:'roster',total:team.length};
  let mean=null;
  function* baseline(phase,at,n){
    // No F1 lineup means no battle. Do not synthesize n zero-floor losses.
    if(!entered){
      record({phase,seed:at,entered:false,n:0,floors:null});
      return null;
    }
    // The chosen candidate is the next Box. Reuse its exact per-seed
    // discovery and (when available) confirmation samples separately.
    const cached=path?.previous?.[phase];
    const floors=cached??(yield {...context,phase:'base',seed:at,n,slots:[-1],base:mean})[0];
    if(phase==='base'||phase==='confirm')mean=sum(floors)/n;
    record({phase,seed:at,entered:true,n,floors,...cached&&{reused:true}});
    return floors;
  }
  const base=yield* baseline('base',seed,runs);
  const skipped=Object.fromEntries(Object.entries(skip).map(([k,v])=>[k,v.length]));
  record({phase:'roster',skip,options:groups.map(g=>g.options)});
  let active=groups;
  const rounds=[];
  function* evaluate(phase,at,n,reference){
    const samples=yield {...context,phase,seed:at,n,slots:active.map(g=>g.slot),base:mean};
    rounds.push({phase,n,count:active.length,seed:at});
    return active.map((group,index)=>{
      const floors=samples[index],score=measure(floors,reference);
      record({phase,seed:at,slot:group.slot,entered:true,floors,...score});
      return {...score,slot:group.slot,group,floors};
    });
  }
  for(const {phase,seed:at,n,keep} of stages){
    if(active.length<=keep+Math.ceil(keep/2))continue;
    const reference=yield* baseline(phase,at,n);
    active=shortlist(yield* evaluate(phase,at,n,reference),keep);
  }
  const expand=rows=>rows.flatMap(({group,...score})=>
    group.options.map(({slot,result})=>({...score,slot,result})));
  const format=({slot,mean,delta})=>{
    const {level,rank,up,h}=train(team[slot]);
    return {slot,mean,delta,level,rank,up,h};
  };
  const initial=expand(yield* evaluate('final',seed,runs,base));
  const common={entered,cap:floorLimit('tower'),rounds,screened:active.length<groups.length,groups:groups.length,skipped};
  if(!entered){
    const unlocks=distinct(initial).slice(0,10);
    if(path)path.previous={base:unlocks[0]?.floors};
    return {...common,base:null,runs:groups.length?runs:0,picks:[],unlocks:unlocks.map(format)};
  }

  const flags=inspectRanks(initial);
  const check=confirm&&Object.values(flags).some(Boolean);
  // Re-test all finalists on a fresh common sample, including non-positive
  // challengers. Never pool discovery seeds into the confirmation estimate.
  let final=initial;
  if(check){
    const reference=yield* baseline('confirm',confirm.seed,confirm.runs);
    final=expand(yield* evaluate('confirm',confirm.seed,confirm.runs,reference));
  }
  const issues=check?inspectRanks(final):flags;
  const before=topTen(initial),after=topTen(final);
  const firstBySlot=new Map(initial.map(r=>[r.slot,r]));
  const reliable=final.filter(r=>r.gain>2*r.se&&firstBySlot.get(r.slot).delta>0);
  const top=topTen(reliable);
  if(path&&top.length)path.previous={base:firstBySlot.get(top[0].slot).floors,
    confirm:check?top[0].floors:undefined};
  const doubtful=after.some(r=>!top.includes(r))||before.some(r=>final.find(x=>x.slot===r.slot).delta<=0);
  const head=issues.head||before[0]?.result!==after[0]?.result;
  const edge=issues.edge||before.length===10&&before.some(r=>!after.some(x=>x.result===r.result));
  const stability={head,edge,doubtful};
  record({phase:'decision',flags,stability,reviewed:!!check,positive:after.map(r=>r.slot),kept:top.map(r=>r.slot)});
  return {...common,base:mean,runs:check?confirm.runs:runs,picks:top.map(format),unlocks:[],
    stability,uncertain:head||edge||doubtful};
}

// The requested length only limits the loop. Each decision uses the same
// single-upgrade rules, including a fresh shortlist for the new roster.
export function* towerPlan(input,record=()=>{}){
  const {steps:limit}=input;
  if(!limit)return yield* compareBox(input,record);
  const path={selected:[]},steps=[];
  let entered,baseRuns,screened=false,stop='complete';
  for(let step=1;step<=limit;step++){
    const result=yield* compareBox(input,row=>record({step,...row}),path);
    if(step===1){entered=result.entered;path.base=result.base;baseRuns=result.runs;}
    if(!result.groups){stop=result.entered?'exhausted':'blocked';break;}
    screened||=result.screened;
    const pick=result.entered?result.picks[0]:result.unlocks[0];
    if(!pick){stop=result.stability.doubtful?'unstable':'no-gain';break;}
    const {base,runs}=result;
    const seed=result.rounds.at(-1).seed;
    steps.push({...pick,base,runs,seed});
    record({phase:'choose',step,slot:pick.slot,base,runs,seed,delta:pick.delta});
    path.selected=[...path.selected,pick.slot];
  }
  return {limit,entered,base:path.base,baseRuns,steps,stop,screened};
}
