import db from '../../../data/win-rules.json' with {type:'json'};
import {prepare} from '../winRate.mjs';
import {floorLimit} from '../winFloors.mjs';
import {moveOptions,editMoves} from './party.mjs';

export const locked=m=>m.source==='loan'||!!(m.lent||m.owner||m.loanKey);
const byScore=(a,b)=>b.score-a.score;

// The timed boss picks one attack throughout a run, even if all are immune.
function timedOptions(m,target){
  const {types,base}=db.stats[m.id];
  const attacks=moveOptions(m).map(k=>{
    const move=db.moves[k];
    const raw=move.power*move.accuracy*(types.includes(move.type)?1.5:1)*base[move.cat==='spec'?'spa':'atk'];
    const score=db.stats[target].types.reduce((s,t)=>s*(db.chart[move.type]?.[t]??1),raw);
    return {k,raw,score};
  }).filter(x=>x.raw>0);
  return drop=>{
    const remaining=attacks.filter(x=>x.k!==drop);
    if(!remaining.length)return [];
    const immune=remaining.every(x=>!x.score);
    const [first]=remaining.sort(immune?(a,b)=>b.raw-a.raw:byScore);
    return [{key:first.k,score:9}];
  };
}

// Profile a short climb only for prioritization. Settlement always uses full runs.
function matchups(row){
  const {condition:q,team}=row;
  const climb=q.mode==='candy'||q.mode==='underground';
  const end=climb?Math.min(q.toFloor??floorLimit(q.mode),q.fromFloor+59):null;
  const {foes}=prepare({...q,team,seed:431001,runs:1,...climb&&{toFloor:end}});
  return foes.filter((_,i)=>!climb||i===foes.length-1||i%Math.ceil(foes.length/18)===0);
}

// Use the simulator's already filtered target matchups. Revisit the next
// effect, best attack and accurate finishers with the first move removed.
function profile(foes,i,drop){
  const scores=new Map();
  function note(key,role,score){
    const atom=scores.get(key)??{key,score:0};
    atom[role]=true;
    atom.score=Math.max(score,atom.score);
    scores.set(key,atom);
  }
  for(const foe of foes){
    const {effects,damage}=foe.options[i].out;
    const usable=effects.filter(m=>m.key!==drop);
    for(const busy of [true,false])for(const confused of [true,false])for(const lock of [true,false]){
      const move=usable.findLast(m=>m.effect==='confusion'?!confused:!busy&&(!lock||!['sleep','freeze'].includes(m.effect)));
      if(move)note(move.key,'status',(lock?10:12)+Math.min(usable.length,4));
    }
    const attacks=damage.filter(x=>!x.move.typeless&&x.move.key!==drop);
    const accurate=attacks.toSorted((a,b)=>b.move.accuracy-a.move.accuracy||b.move.power-a.move.power);
    // Burn/poison and sleeping/frozen defenders affect opposite categories.
    for(const attacker of [null,true,false])for(const defender of [null,true,false]){
      const score=x=>{
        const factor=(x.physical===attacker ? .75 : 1)/(x.physical===defender ? .75 : 1);
        return (x.slope*x.move.power*factor+2)*x.boost*x.move.accuracy;
      };
      const top=Math.max(...attacks.map(score));
      for(const x of attacks)if(score(x)===top)note(x.move.key,'main',attacker===null&&defender===null?9:6);
    }
    let covered=0;
    for(const {move,slope,mult,stab} of accurate){
      const power=move.hits==='2-5'?2*move.perHit:move.power;
      const floor=Math.max(1,Math.floor((slope*power+2)*mult*.85));
      if(floor>covered)note(move.key,'finish',3+move.accuracy+(stab?1:0));
      covered=Math.max(covered,floor);
      if(covered>=foe.max)break;
    }
  }
  return [...scores.values()];
}

export function candidates(row,limits){
  const {team,condition}=row;
  const timed=condition.mode==='bloc',foes=timed?[]:matchups(row);
  const profiles=team.map((m,i)=>{
    if(locked(m))return ()=>[];
    const options=timed?timedOptions(m,condition.target):drop=>profile(foes,i,drop);
    const keys=moveOptions(m);
    return drop=>options(drop).filter(x=>keys.includes(x.key)&&editMoves(m,{disable:drop?[drop,x.key]:[x.key]}))
      .map(x=>({...x,i})).sort(byScore);
  });
  const make=(kind,atoms)=>{
    const bans=team.map(m=>[...m.ban]);
    for(const {i,key} of atoms)bans[i].push(key);
    for(const {i} of atoms)bans[i].sort();
    return {kind,bans};
  };
  const singles=profiles.flatMap(p=>p()).sort(byScore);
  const pairs=[],cross=[];
  for(const a of singles.slice(0,limits.single)){
    for(const b of profiles[a.i](a.key)){
      const promoted=!singles.some(x=>x.i===b.i&&x.key===b.key&&(!b.status||x.status)&&(!b.main||x.main));
      // The lock-state fallback can already appear in the open profile.
      // It still takes over after disabling the primary status move.
      const statusChain=a.status&&b.status;
      pairs.push({a,b,score:a.score+b.score+(promoted?10:statusChain?5:0)});
    }
    for(const b of singles)if(a.i!==b.i){
      cross.push({a,b,score:a.score+b.score+(a.status&&b.status?8:0)});
    }
  }
  const out=[make('open',[]),...singles.slice(0,limits.single).map(a=>make('single',[a]))];
  function add(kind,list,limit){
    const seen=new Set();
    for(const {a,b} of list){
      const trial=make(kind,[a,b]),id=JSON.stringify(trial.bans);
      if(seen.has(id))continue;
      seen.add(id);out.push(trial);
      if(seen.size===limit)break;
    }
  }
  add('same',pairs.sort(byScore),limits.same);
  // A climbing team can change its finisher without changing its main hit.
  // Give that interaction one probe alongside the top cross-slot conflict.
  cross.sort(byScore);
  if(condition.mode==='underground'||condition.mode==='candy'){
    const finishers=cross.filter(x=>x.a.status&&x.b.finish&&!x.b.main);
    // Prefer an uncovered teammate over spending both probes on one pair.
    const finish=finishers.find(x=>x.b.i!==cross[0].a.i&&x.b.i!==cross[0].b.i)??finishers[0];
    if(finish)cross.splice(1,0,finish);
  }
  add('cross',cross,limits.cross);
  return out;
}
