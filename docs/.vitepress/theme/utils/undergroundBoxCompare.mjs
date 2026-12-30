import {chooseGoal,goalModel} from './undergroundBoxGoals.mjs';

// A complete policy is one observation per verification seed. A trip reused
// by 70 refreshes contributes its probability mass, not 70 independent tests.
// With a binding deadline, marginal clocks alone cannot establish a paired
// improvement on the original seed stream. Keep that incumbent.
export function comparePolicies(goal,focus,model,incumbent,challenger){
  const a=incumbent,b=challenger;
  if(!b||b.count!==a.count||a.n!==b.n||a.n<2)return {improves:false,reason:'INCOMPARABLE'};
  if(a.today.remaining!==b.today.remaining||a.today.complete<1-1e-10||b.today.complete<1-1e-10)
    return {improves:false,reason:'WINDOW'};
  if(chooseGoal(goal,[a,b],false,focus)!==b)return {improves:false,reason:'BASELINE'};
  const rows=new Map();
  function tally(graph,id,p){
    const node=graph.nodes.get(id);
    for(const t of node.trips){
      const key=t.clock;
      if(key?.length!==a.n)return false;
      if(!rows.has(key))rows.set(key,{t,weight:0});
      rows.get(key).weight+=p;
    }
    return node.children.every(k=>tally(graph,k,p/node.children.length));
  }
  if(!tally(a.branches,a.from??a.branches.root,-1)||!tally(b.branches,b.from??b.branches.root,1))
    return {improves:false,reason:'NO_PAIRS'};
  const stones=a.today.full.scores.length;
  const diff=Array.from({length:stones+Number(goal.candy)},()=>new Float64Array(a.n));
  for(const {t,weight} of rows.values()){
    if(Math.abs(weight)<1e-13)continue;
    for(let i=0;i<a.n;i++){
      const value=model.endpoint(t,t.clock[i]%1024);
      for(let k=0;k<stones;k++)diff[k][i]+=weight*value.scores[k];
      if(goal.candy)diff[stones][i]+=weight*value.candy;
    }
  }
  const paired=diff.map(xs=>{
    const delta=xs.reduce((n,x)=>n+x,0)/a.n;
    const error=Math.sqrt(xs.reduce((n,x)=>n+(x-delta)**2,0)/a.n/(a.n-1));
    return {delta,error,sign:Math.abs(delta)>Math.max(1e-10,2*error)?Math.sign(delta):0};
  });
  const stone=paired.slice(0,stones).find(x=>x.sign)?.sign??0;
  const candy=goal.candy?paired[stones].sign:0;
  // Use the same target priority as the chooser. Never sell extra sugar as
  // a stone gain. A mixed recommendation must protect both objectives.
  const improves=!stones||focus==='candy'?candy>0:
    !goal.candy||focus==='stones'?stone>0:stone>=0&&candy>=0&&(stone>0||candy>0);
  return {improves,reason:improves?'PAIRED_GAIN':'UNCERTAIN',paired};
}

// Look up only a completed, matched solve. The original suffix never gets
// replaced here; the caller can present a separate opt-in alternative.
export function compareRemainder(report,oldPlan,candidate){
  const {goal,profile,focus}=report;
  const gain=comparePolicies(goal,focus,goalModel(goal,profile),oldPlan,candidate);
  if(!gain.improves)return gain;
  // An unresolved top tier can be broken by another tier during nomination.
  // A change to a frozen dispatch needs evidence on the primary reward itself.
  const a=oldPlan.today.scheduled,b=candidate.today.scheduled;
  const primary=[];
  if(goal.stones.length&&(!goal.candy||focus!=='candy'))
    primary.push({pair:gain.paired[0],delta:b.scores[0]-a.scores[0]});
  if(goal.candy&&(!goal.stones.length||focus!=='stones'))
    primary.push({pair:gain.paired.at(-1),delta:b.candy-a.candy});
  // In balanced mode protect both displayed values, including small losses
  // inside the uncertainty band. Require at least one reliable increase.
  if(primary.every(x=>x.delta>=0)&&primary.some(x=>x.pair.sign>0&&x.delta>0))return gain;
  return {...gain,improves:false,reason:'PRIMARY_UNCERTAIN'};
}
