import {screenKey,themeKeys} from './undergroundBranches.mjs';
import {goalFromMask,publicDay,scheduleId} from './undergroundPublic.mjs';
import {adaptiveExtra,fixedExtras,jointPool,planPair,prepare,pureStones,reserveExtras,usesJointPool} from './undergroundPublicPolicy.mjs';

// Four-bay paths have at most three refreshes. Each set occupies twelve
// bits. Keep the compact by-wave format for one to three bays.
function pathCode(path,labels){
  if(!path)return 0;
  let code=0;
  for(const label of path.split('/')){
    if(!labels.has(label))labels.set(label,label.split(',').reduce((n,i)=>n|(1<<Number(i)),0));
    code=code*4096+labels.get(label);
  }
  return code;
}
function packedNodes(size){
  const pathsIndex=new Float64Array(size),columns=new Uint16Array(size*4);
  let i=0;
  return {pathsIndex,columns,put(code,trips){
    pathsIndex[i]=code;
    // Zero is the unused slot. Column 0 is a real trip.
    for(let j=0;j<trips.length;j++)columns[i*4+j]=trips[j]+1;
    i++;
  }};
}
export function compactReport(row){
  const {weights,compared,branches,...rest}=row;
  if(branches.byWave||branches.pathsIndex)return {...rest,branches};
  const {nodes,...meta}=branches;
  const labels=new Map(),keys=Object.keys(nodes);
  const {pathsIndex,columns,put}=packedNodes(keys.length);
  for(const k of keys)put(pathCode(k,labels),nodes[k].trips);
  return {...rest,branches:{...meta,nodes:{'':nodes['']},pathsIndex,columns}};
}

function tripsAt(columns,at){
  const trips=[];
  for(let i=4*at;i<4*at+4&&columns[i];i++)trips.push(columns[i]-1);
  return {trips};
}

// Worker-only adapter for F66. Build a lookup only for the requested
// schedule, after the two packed dispatch maps have reached the page.
export function indexedReport(plan){
  const {pathsIndex,columns}=plan.branches;
  if(!pathsIndex)return plan;
  let offsets;
  const labels=new Map();
  const nodes=new Proxy({},{
    get(_,path){
      if(!offsets){
        offsets=new Map();
        for(let i=0;i<pathsIndex.length;i++)offsets.set(pathsIndex[i],i);
      }
      const at=offsets.get(pathCode(path,labels));
      if(at!==undefined)return tripsAt(columns,at);
    }
  });
  return {...plan,branches:{...plan.branches,nodes}};
}

// Only allocate ordinary objects for observed refreshes. The branch viewer
// still validates the actual bays, dispatch order and retained caves.
export function observedPlan(day,refreshes){
  if(!day?.branches?.pathsIndex || !refreshes?.length)return day;
  const {pathsIndex,columns}=day.branches,nodes={...day.branches.nodes},labels=new Map();
  let key='';
  for(const screen of refreshes){
    if(!Array.isArray(screen)||screen.length!==4||screen.some(t=>!themeKeys.includes(t))||new Set(screen).size!==4)break;
    key+=(key?'/':'')+screenKey(screen);
    const at=pathsIndex.indexOf(pathCode(key,labels));
    if(at<0)break;
    nodes[key]=tripsAt(columns,at);
  }
  return {...day,branches:{...day.branches,nodes}};
}

export const parallelJob=({screen,mask})=>usesJointPool(screen.split(',').length,goalFromMask(mask));
const opening=screen=>screen.split(',').map(n=>themeKeys[n]);
export function extraLane(data,screen,mode,port){
  const state=prepare(data),bays=opening(screen),rows=[];
  const send=(group,items)=>{
    const offset=rows.length;
    rows.push(...items);
    port.postMessage({group,offset,entries:items.map(({row,mode,source})=>({row,mode,source}))});
  };
  port.onmessage=({data:i})=>{
    if(i==='reserve'){
      send(i,reserveExtras(data,state,bays,mode,packedNodes));
      return;
    }
    const result=compactReport(rows[i].finish());
    // connect() requests each index once and retains the packed result.
    // Drop the helper's raw tree and builder after materializing it.
    rows[i]=undefined;
    port.postMessage({i,result},[result.branches.pathsIndex.buffer,result.branches.columns.buffer]);
  };
  send('original',[adaptiveExtra(data,state,bays,mode,0)]);
}

function connect(port){
  const pending=new Map();
  const wait=group=>new Promise(resolve=>pending.set(group,resolve));
  const original=wait('original');
  port.onmessage=({data:{group,offset,entries,i,result}})=>{
    const key=entries?group:i;
    const resolve=pending.get(key);
    pending.delete(key);
    if(!entries)return resolve(result);
    resolve(entries.map((row,j)=>{
      let report;
      return {...row,finish:()=>report??=new Promise(done=>{
        pending.set(offset+j,done);
        port.postMessage(offset+j);
      })};
    }));
  };
  return {original,reserve(){
    const ready=wait('reserve');
    port.postMessage('reserve');
    return ready;
  }};
}

// Surplus lanes compute independent training candidates. Restore the
// original C then A ordering before ranking. Only finalists read held data.
async function parallel(data,screen,ports,initial){
  const state=prepare(data),bays=opening(screen);
  const lanes=ports.map(connect);
  let extra;
  function reserve(mask){
    if(mask===24||mask===56)return extra??=Promise.all(lanes.map(lane=>lane.reserve())).then(rows=>rows.flat());
  }
  const dual=reserve(initial);
  // The coordinator owns the fixed rhythms. The two helpers handle the
  // dynamic trees, keeping the original order even if they finish early.
  const ranked=jointPool(data,state,bays,0,(d,s,opening,mode,minute)=>
    [...fixedExtras(d,s,opening,mode,minute),{lane:mode}]);
  if(dual&&state.fourWavesFit&&state.common.length>=10)pureStones(data,state,bays);
  const [C,A]=await Promise.all(lanes.map(lane=>lane.original)),groups={C,A};
  const pool=ranked.flatMap(entry=>entry.lane?groups[entry.lane]:entry);
  const pairs=new Map(),held=new Map();
  async function finish({finish,compared,easy,...meta},id){
    if(!held.has(finish))held.set(finish,Promise.resolve(finish()).then(row=>
      row.branches.pathsIndex?row:compactReport(row)));
    return {...await held.get(finish),...meta,id,screen};
  }
  return async (mask,arm,side)=>{
    // Only the ordered joint nominations are shared. planPair also adds
    // the pure two-stone ranks when required, before reading any reports.
    const extraRows=await reserve(mask);
    if(!pairs.has(mask))pairs.set(mask,planPair(data,state,bays,goalFromMask(mask),0,pool,extraRows));
    const id=scheduleId(mask,side,arm,screen,0);
    const row=pairs.get(mask)[arm][side];
    const [high,easy]=await Promise.all([finish(row,id),finish(row.easy,id)]);
    return {...high,easy};
  };
}
function summary({branches,paid,loans,waves,shape,shapes,id,late}){
  return {id,paid,loans,waves,shape,shapes,late,branches:{nodes:{'':branches.nodes['']}}};
}
export async function loadPlans(data,{mask:initial,screen},ports){
  const get=ports?.length?await parallel(data,screen,ports,initial):(mask,arm,side)=>{
    const day=publicDay(data,mask,arm,screen,side,0);
    if(!day)return;
    const {easy,...high}=day;
    return {...compactReport(high),easy:compactReport(easy)};
  };
  const rows=new Map();
  return async ({mask=initial,arm,side})=>{
    const keys=[[arm,side],[arm==='A'?'C':'A',side]];
    if(mask>32)for(const i of [0,1,2])if(i!==side)keys.push([arm,i]);
    const choices={};
    await Promise.all(keys.map(async ([a,i])=>{
      const key=a+i,slot=mask+'/'+key;
      if(!rows.has(slot))rows.set(slot,get(mask,a,i));
      const row=await rows.get(slot);
      choices[key]=!row||key===arm+side?row:{...summary(row),easy:summary(row.easy)};
    }));
    return choices;
  };
}
