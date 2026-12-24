import {planMoves,advanceMoves} from './boxTeam/movePolicy.mjs';
import {createWorkerPool} from './boxTeam/workerPool.mjs';
import {orderedTeam} from './boxTeam/request.mjs';

// Reuse the same pilot across qualities. Only cap the decision prefix.
// The final scheduler still verifies up to 10,000 battles per side.
// Do not spend that budget on every alternative of a rare-outcome team.
const budgets={quick:[1,200],standard:[2,500],deep:[2,2000]};
function seedRange(seeds){
  // Outside the order pilot, screen, verify and tie panels.
  let first=4100001;
  while([seeds.screen,seeds.verify].some(s=>s<first+10100&&first<s+10000))first+=20000;
  return {seed:first,decisionSeed:first+100};
}

export function createEliteMoveTrial(workerFactory){
  const pool=createWorkerPool({workerFactory,events:null,cacheLimit:2048});
  async function run({scope,revision,quality,seeds,finalists},progress,current){
    const [limit,cap]=budgets[quality],range=seedRange(seeds);
    const inputs=finalists.slice(0,limit).map(({order})=>{
      const row=orderedTeam(scope,{order});
      if(row.status!=='ready')throw Error('Invalid elite finalist');
      return planMoves(row,{revision,...range});
    });
    const upperBound=inputs.length*(1100+8*cap);
    const report={...range,limit,cap,upperBound,computed:0,reused:0,teams:[]};
    const cancelled={status:'cancelled'};
    try{
      // Never rerank the remaining orders using an earlier team's trials.
      for(const [i,initial] of inputs.entries()){
        let state=initial;
        const order=finalists[i].order,panels=[],ties=new Set();
        while(state.request){
          if(!current())return cancelled;
          const request=state.request;
          const response=await pool.evaluate(state.row,request,e=>{
            if(current())progress({...e,phase:'moves',step:request.phase,teamIndex:i,
              computed:report.computed+e.computed,reused:report.reused+e.reused,
              done:report.computed+report.reused+e.done,total:upperBound});
          }).result;
          if(!current())return cancelled;
          if(response.status!=='complete')return response;
          const {computed,reused,peak}=response;
          for(const row of response.rows)if(row.trials.some(t=>t.multiTie))ties.add(JSON.stringify(row.bans));
          report.computed+=computed;report.reused+=reused;
          panels.push({phase:request.phase,runs:request.runs,count:request.candidates.length,computed,reused,peak});
          state=advanceMoves(state,response);
          if(state.request)state.request.runs=Math.min(state.request.runs,cap);
        }
        const {bans,pilot,decision,comparisons}=state;
        const multiTie=ties.has(JSON.stringify(decision[0].bans))||ties.has(JSON.stringify(bans));
        report.teams.push({order,bans,panels,pilot,decision,comparisons,multiTie});
      }
      const {computed,reused}=report;
      progress({phase:'moves',step:'complete',computed,reused,done:computed+reused,total:computed+reused});
      return {status:'complete',report};
    }finally{
      // Keep observations but release the compute slots to final verification.
      if(current())pool.release();
    }
  }
  return {run,cancel:pool.release,clear:pool.clear,dispose:pool.dispose};
}
