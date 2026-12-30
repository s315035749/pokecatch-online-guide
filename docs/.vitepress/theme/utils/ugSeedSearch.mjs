import { undergroundStarts } from './box.mjs';
import { partyIssue } from './boxTeam/party.mjs';
import { availability } from './boxTeam/request.mjs';
import { loanIssue } from './boxTeam/loans.mjs';
import { dispatchMembers, overQuota } from './undergroundBoxLoans.mjs';
import { themeKeys } from './undergroundBranches.mjs';
import { normalizeGoal } from './undergroundBoxGoals.mjs';
import { friendBonus, geodeValue } from './undergroundBoxLoot.mjs';
import { evaluate } from './undergroundGoals.mjs';

const tiers = [0, 1, 15, 40, 80];
const dayMs = 86400000;
const distinct = a => new Set(a).size === a.length;
const requireState = (ok, reason) => { if (!ok) throw new RangeError(reason); };

// The guest cycle prices a fixed wave with the same locks, scoring and
// dispatch snapshots as the main search, without running its permutations.
export {stateRows,initialTeams,credited,aggregate,select,materialize};

// A seed input represents the next *successful* launch. Never consume rows, infer a
// subsequent screen, or treat a collected copy as available again.
function stateRows(seed, shown, used, plates, sent, count) {
  requireState(seed.version === 1 && seed.game === '0.6.354' && seed.build === '94ea9c5723', 'SEED_VERSION');
  requireState(shown.length === 4 && distinct(shown) && shown.every(t => themeKeys.includes(t)), 'INVALID_SCREEN');
  const offset = sent - seed.sent;
  requireState(Number.isSafeInteger(sent) && offset >= 0 && sent + count <= 10 &&
    seed.used.every(i => used.includes(i)) && distinct(used) && distinct(plates) &&
    seed.plates.every(k => plates.includes(k)), 'INVALID_PREFIX');
  if (!offset) requireState(shown.every((t,i) => seed.shown[i] === t), 'INVALID_SCREEN');
  const rows = seed.rows.slice(offset, offset + count);
  requireState(rows.length === count && rows.every((r,i) => r.n === seed.n + offset + i), 'SEED_ROW_MISSING');
  return rows;
}

// Resolve the original party once, including the actual dex, loan snapshot and final bans.
// Exchanges only move the complete member objects, never an isolated species or attack list.
function initialTeams(box, revision, trips, shown, used, friendship, priorLoans) {
  const locked = new Set(used.map(i => revision + ':' + i));
  const levels = undergroundStarts(box.underground);
  const reserved = priorLoans.map(loan => ({loan}));
  for (const loan of priorLoans) locked.add('loan:' + revision + ':' + loan.owner + ':' + loan.key);
  requireState(!overQuota({}, [...reserved, ...trips]), 'LOAN_QUOTA');
  requireState(distinct(trips.map(t => t.slot)), 'INVALID_SCREEN');
  return trips.map((t,index) => {
    requireState(!t.protected && t.order.length === 3 && shown[t.slot] === t.theme && levels.includes(t.fromFloor),
      'INVALID_TRIP');
    if (t.loan) {
      const matches = t.borrowTier === undefined ? friendBonus(t.loan.points) === friendBonus(friendship)
        : tiers[t.borrowTier] === friendship;
      requireState(matches, 'INVALID_FRIENDSHIP');
    }
    const team = dispatchMembers(box, t);
    const issue = partyIssue('underground', team);
    requireState(!issue, issue);
    for (const m of team) {
      const guest = m.source === 'loan';
      const key = guest ? 'loan:' + revision + ':' + m.owner + ':' + m.loanKey : revision + ':' + m.index;
      requireState(m.key === key, 'STALE_REVISION');
      requireState(!locked.has(key), 'REUSED_TODAY');
      locked.add(key);
      const reason = guest ? loanIssue(m, {loanDay:'today'}, box.linkTo)
        : availability(m, 'underground', {}, {simulation:true}, box.linkTo);
      requireState(!reason, reason);
    }
    return {index, trip:t, team};
  });
}

function exchanges(original, baseline) {
  // The two lowest arrivals on the best intact allocation nominate the pair.
  // Floors only select where to spend the local search; rewards pick the winner.
  const [a,b] = baseline.legs.slice().sort((l,r) => l.result.floor - r.result.floor ||
    l.group.index - r.group.index).map(l => l.group);
  if (!b) return [];
  const groups = [];
  for (const [i,left] of a.team.entries()) for (const [j,right] of b.team.entries()) {
    if (left.source === 'loan' || right.source === 'loan') continue;
    const x = a.team.slice(), y = b.team.slice();
    x[i] = right;
    y[j] = left;
    if (partyIssue('underground', x) || partyIssue('underground', y)) continue;
    const variant = original.slice();
    variant[a.index] = {...a, team:x};
    variant[b.index] = {...b, team:y};
    groups.push(variant);
  }
  return groups;
}

function orders(items, size) {
  if (!size) return [[]];
  return items.flatMap((x,i) => orders(items.filter((_,j) => i !== j), size-1).map(rest => [x,...rest]));
}

function credited(raw, n, friendship, held) {
  const {floor,cleared,ms,geodes,shards,candy,plates} = raw;
  requireState(Number.isInteger(cleared) && floor === Math.min(1000,cleared+1) &&
    Number.isSafeInteger(ms) && ms > 0 && geodes.length === 5 &&
    [shards,candy,...geodes].every(x => Number.isFinite(x) && x >= 0) &&
    distinct(plates) && plates.every(p => !held.includes(p)), 'INVALID_SEED_RESULT');
  const fb = friendBonus(friendship);
  // The native claim rounds stochastically. Never report these expectations as raw receipts.
  return {n,floor,cleared,ms,geodes:[...geodes],shards,candy,plates:[...plates],friendship,fb,
    adjustedShards:shards*(1+fb), adjustedCandy:candy*(1+fb), bonusEstimated:fb>0};
}

function aggregate(legs, goal) {
  const geodes = [0,0,0,0,0];
  let shards=0, candy=0, ms=0;
  for (const {result:r} of legs) {
    for (let i=0;i<5;i++) geodes[i]+=r.geodes[i];
    shards+=r.adjustedShards;
    candy+=r.adjustedCandy;
    ms=Math.max(ms,r.ms);
  }
  const scores = goal.stones.length ? evaluate({shards,geodes},goal.stones).scores : [];
  return {legs,geodes,shards,candy,ms,scores};
}

// Deterministic observations have zero sampling margin. Mirror chooseGoal's priority
// and max-min retention without building a quadratic frontier over every permutation.
function select(plans, goal, focus) {
  const mixed = goal.candy && goal.stones.length;
  let stone=0, candy=0;
  if (mixed && focus === 'balanced') for (const p of plans) {
    stone=Math.max(stone,p.scores[0]);
    candy=Math.max(candy,p.candy);
  }
  function vector(p) {
    const v = [...p.scores];
    if (goal.candy) {
      if (focus === 'candy') v.unshift(p.candy);
      else v.push(p.candy);
    }
    if (mixed && focus === 'balanced') {
      v.unshift(Math.min(stone ? p.scores[0]/stone : 1, candy ? p.candy/candy : 1));
    }
    v.push(-p.ms);
    return v;
  }
  let best, top;
  for (const p of plans) {
    const v=vector(p);
    const i=best ? v.findIndex((n,j)=>Math.abs(n-top[j])>1e-9) : -1;
    if (!best || (i>=0 && v[i]>top[i])) { best=p; top=v; }
  }
  return best;
}

function materialize(plan, start) {
  return plan.legs.map(({group,slot,theme,result},dispatchOrder) => {
    const {trip,team}=group;
    const order=team.map(m=>m.key);
    const minutes=result.ms/60000;
    const geodeEq=geodeValue(result.geodes);
    // Build a new dispatch snapshot. The old histogram, clock and experimental
    // move gains describe a different run and must not leak into the seeded result.
    return {order,slot,theme,dispatchOrder,fromFloor:trip.fromFloor,bans:team.map(m=>[...m.ban]),
      ...(trip.loan && {loan:trip.loan,loanShinyBonus:trip.loanShinyBonus,borrowTier:trip.borrowTier}),
      experienceKeys:team.filter(m=>m.source!=='loan').map(m=>m.key),
      start,end:start+minutes,claim:start+plan.ms/60000,minutes,
      meanFloor:result.cleared,cleared:result.cleared-trip.fromFloor+1,
      geodes:result.geodes,geodeEq,shards:result.adjustedShards,eq:geodeEq+result.adjustedShards,
      candy:result.adjustedCandy,fb:result.fb,seedResult:result};
  });
}

// Optional predict.reprice(input, firstRaw) can reuse combat for a new occupied-plate
// set. A plain predictor remains valid: call it only on distinct full price keys.
// No cached predictor input, private seed row or previous wave escapes this invocation.
export async function searchSeedWave({
  box, seed=box.undergroundSeed, revision, shown=seed.shown, used=seed.used, plates=seed.plates,
  sent=seed.sent, trips, goal={stones:[3,4],candy:true}, focus='stones', night=false, friendship=0,
  predict, onProgress, cancelled, priorLoans=[], elapsedMs, swap=true, keepSlots=false, guestOptions
}) {
  function check() {
    if (cancelled?.()) throw new DOMException('Aborted','AbortError');
  }
  check();
  requireState(trips?.length>0 && trips.length<=4,'INVALID_TRIP');
  requireState(tiers.includes(friendship),'INVALID_FRIENDSHIP');
  requireState(['stones','balanced','candy'].includes(focus),'INVALID_GOAL');
  goal=normalizeGoal(goal);
  const n=trips.length, rows=stateRows(seed,shown,used,plates,sent,n);
  const startMs=elapsedMs ?? Math.round((trips[0].start??0)*60000);
  requireState(Number.isSafeInteger(startMs) && startMs>=0 && startMs<dayMs,'DAY_LIMIT');
  const original=initialTeams(box,revision,trips,shown,used,friendship,priorLoans);
  const byOrder=original.slice().sort((a,b)=>(a.trip.dispatchOrder??a.index)-(b.trip.dispatchOrder??b.index));
  const slots=byOrder.map(g=>g.trip.slot);
  const teams=orders(byOrder.map(g=>g.index),n);
  const bays=orders(keepSlots ? slots : [...slots,...shown.map((_,i)=>i).filter(i=>!slots.includes(i))],n);
  const cache=new Map(), plans=[];
  const stats={cells:0,prices:0,reused:0,predictCalls:0,repriceCalls:0,layouts:0,overTime:0,swaps:0};
  let tick=performance.now();
  async function quote(group,i,slot,held) {
    const theme=shown[slot], row=rows[i], {team,trip}=group;
    const key=[i,theme,trip.fromFloor,...team.map(m=>m.key)].join('|');
    let cell=cache.get(key);
    if (!cell) {
      cell={prices:new Map()};
      cache.set(key,cell);
      stats.cells++;
    }
    const prefix=held.slice().sort().join(',');
    if (cell.prices.has(prefix)) {
      stats.reused++;
      return cell.prices.get(prefix);
    }
    const input={row,theme,fromFloor:trip.fromFloor,team,plates:[...held],night,friendship:trip.loan?friendship:0};
    check();
    let raw;
    if (cell.first && predict.reprice) {
      stats.repriceCalls++;
      raw=await predict.reprice(input,cell.first);
    } else {
      stats.predictCalls++;
      raw=await predict(input);
    }
    check();
    const result=credited(raw,row.n,input.friendship,held);
    cell.first??=raw;
    cell.prices.set(prefix,result);
    stats.prices++;
    return result;
  }

  // The upper bound includes illegal swaps until the baseline pair has been selected.
  // Publish progress only on this bounded search, never partial team recommendations.
  const perGroup=teams.length*bays.length;
  let total=perGroup*(swap && n>1?10:1);
  let fastest;
  async function visit(groups) {
    for (const order of teams) for (const pits of bays) {
      check();
      const legs=[],held=[...plates];
      for (const [i,g] of order.entries()) {
        const group=groups[g],slot=pits[i],result=await quote(group,i,slot,held);
        held.push(...result.plates);
        legs.push({group,slot,theme:shown[slot],result});
      }
      const plan=aggregate(legs,goal);
      stats.layouts++;
      if (startMs+plan.ms<dayMs) plans.push(plan);
      else {
        stats.overTime++;
        if (!fastest || plan.ms<fastest.ms) fastest=plan;
      }
      if (performance.now()-tick>=16) {
        onProgress?.({done:stats.layouts,total});
        await new Promise(resolve=>setTimeout(resolve,0));
        tick=performance.now();
      }
    }
  }
  onProgress?.({done:0,total});
  await visit(original);
  // If every intact plan missed the deadline the fastest one may still
  // nominate a pair for exchange. It can never win without meeting the limit.
  const baseline=select(plans,goal,focus) ?? fastest;
  if (swap && n>1) {
    const variants=exchanges(original,baseline);
    stats.swaps=variants.length;
    total=perGroup*(1+variants.length);
    for (const groups of variants) await visit(groups);
  }
  check();
  requireState(plans.length>0,'DAY_LIMIT');
  let selected=select(plans,goal,focus);
  // A loan can change the plates available to all following teams.
  // Price the complete wave for each position, retaining the winning
  // owned allocation in the comparison at every step.
  if(guestOptions)for(let i=0;i<n;i++){
    const choices=guestOptions(selected.legs[i].group);
    const candidates=[selected];
    for(const choice of choices){
      check();
      const held=[...plates],legs=[];
      for(const [j,leg] of selected.legs.entries()){
        const group=j===i?choice:leg.group;
        const result=await quote(group,j,leg.slot,held);
        held.push(...result.plates);
        legs.push({...leg,group,result});
      }
      const plan=aggregate(legs,goal);
      if(startMs+plan.ms<dayMs)candidates.push(plan);
    }
    selected=select(candidates,goal,focus);
  }
  onProgress?.({done:total,total});
  check();
  return {trips:materialize(selected,startMs/60000),ms:selected.ms,
    scores:selected.scores,geodes:selected.geodes,shards:selected.shards,candy:selected.candy,
    swapped:selected.legs.some(l=>l.group!==original[l.group.index]),stats};
}
