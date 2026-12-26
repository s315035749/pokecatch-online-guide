import db from '../../data/win-rules.json' with {type:'json'};
import data from '../../data/win-targets.json' with {type:'json'};
import {unit} from './winCombat.mjs';
import {editMoves,moveOptions,partyIssue} from './boxTeam/party.mjs';

const cfg=data.bloc;
const effect=(move,types)=>types.reduce((v,t)=>v*(db.chart[move.type]?.[t]??1),1);
const descending=score=>(a,b)=>score(b)-score(a);

// A cheap estimate for proposing sets and edits only. winTimed remains the
// authority on survival, choice of move, integer damage, timing and rewards.
export function profile(member,{id,flavor}){
  const foe=db.stats[id],self=db.stats[member.id];
  const {stats,max,types}=unit(member,0,db.hpBoost);
  const defense=k=>foe.base[k]*(flavor===k?1+cfg.like:1)+5;
  const incoming=cfg.moves[id].map(k=>{
    const m=db.moves[k],special=m.cat==='spec';
    return m.power*defense(special?'spa':'atk')*effect(m,types)*
      (foe.types.includes(m.type)?1.5:1)/(special?stats.spd:stats.def);
  });
  const bulk=max/(1+incoming.reduce((a,b)=>a+b,0)/incoming.length);
  const moves=moveOptions(member).filter(k=>db.moves[k].power>0).map(k=>{
    const m=db.moves[k],special=m.cat==='spec',atk=special?'spa':'atk';
    const eff=effect(m,foe.types),power=m.power*(types.includes(m.type)?1.5:1);
    const neutral=m.power*m.accuracy*(types.includes(m.type)?1.5:1)*self.base[atk];
    return {k,priority:neutral*eff,neutral,
      power:power*Math.max(.25,eff)*stats[atk]*(2*member.level/5+2)/defense(special?'spd':'def')};
  // When all remaining attacks are immune the game falls back to the
  // strongest neutral move. Keep learn order for tied positive scores.
  }).sort((a,b)=>b.priority-a.priority||(!a.priority?b.neutral-a.neutral:0));
  const banned=k=>member.ban.includes(k);
  const current=moves.find(m=>!banned(m.k))??moves[0];
  const output=current?.power??0;
  let edit;
  // Make a target move the first enabled choice, touching only higher
  // priority competitors. Hidden or unavailable moves remain untouched.
  for(const [i,m] of moves.entries()){
    if(m===current||m.power<=output)continue;
    const disable=moves.slice(0,i).map(v=>v.k).filter(k=>!banned(k));
    const restore=banned(m.k)?[m.k]:[];
    const change={key:member.key,disable,restore};
    if(!editMoves(member,change))continue;
    const cost=disable.length+restore.length,delta=m.power-output;
    if(!edit||delta>edit.delta||delta===edit.delta&&cost<edit.cost)edit={change,delta,cost};
  }
  return {member,key:member.key,attack:current?.k,output,bulk,edit,potential:output+(edit?.delta??0)};
}

function fill(ranked,first=[]){
  const team=first.slice();
  for(const p of ranked){
    if(team.length===cfg.size)break;
    if(!partyIssue('bloc',[...team.map(v=>v.member),p.member]))team.push(p);
  }
  return team;
}

function swapped(team,i,j){
  const copy=team.slice();
  [copy[i],copy[j]]=[copy[j],copy[i]];
  return copy;
}

// Stable prefixes across qualities. Different leads, tail positions, short
// parties, substitution and forced inclusions all compete in the same pool.
export function candidates(profiles,limit){
  const rows=new Map();
  const ranked=profiles.slice().sort(descending(p=>p.output));
  const add=(team,kind)=>{
    if(!team.length||rows.size>=limit)return;
    const order=team.map(p=>p.key),key=JSON.stringify(order);
    if(rows.has(key)||partyIssue('bloc',team.map(p=>p.member)))return;
    const edits=team.map(p=>p.edit).filter(Boolean).sort(descending(e=>e.delta));
    const changes=edits.map(e=>e.change);
    rows.set(key,{order,kind,changes});
  };
  const base=fill(ranked),n=base.length;
  add(base,'output');
  if(n>=2)add(swapped(base,0,1),'lead');
  if(n>=3)add(swapped(base,0,2),'lead');
  if(n===10)add(swapped(base,3,9),'tail');
  const sorts=[p=>p.potential,p=>p.output*p.bulk**.25,p=>p.output*p.bulk**.65,
    p=>p.bulk,p=>p.potential*p.bulk**.35];
  const sets=sorts.map(score=>fill(profiles.slice().sort(descending(score))));
  for(const set of sets)add(set,'balance');
  for(let size=n-1;size>0;size--)add(base.slice(0,size),'short');
  if(profiles.length<=5){
    function walk(team){
      if(rows.size>=limit)return;
      for(const p of ranked){
        const next=[...team,p];
        if(partyIssue('bloc',next.map(v=>v.member)))continue;
        add(next,'enumerate');
        walk(next);
      }
    }
    walk([]);
    return [...rows.values()];
  }

  const reserve=ranked.filter(p=>!base.includes(p));
  const pool=[base,...sets];
  if(reserve.length<=cfg.size)for(const p of reserve)add(fill(ranked,[p]),'include');
  // Rotate through generators instead of consuming the entire budget on
  // one roster's permutations. Include a spread across the long tail.
  for(let i=0;i<Math.max(100,reserve.length*n)&&rows.size<limit;i++){
    if(i<reserve.length){
      const r=reserve[i];
      add(fill(ranked,[r]),'include');
      if(n)add([...base.slice(0,n-1-i%n),r,...base.slice(n-i%n)],'replace');
      const distant=reserve[Math.floor(((i+.5)*.61803398875%1)*reserve.length)];
      add(fill(ranked,[distant]),'spread');
    }
    if(i<reserve.length*n){
      const sub=base.slice();
      sub[n-1-i%n]=reserve[Math.floor(i/n)];
      add(sub,'replace');
    }
    if(i>=100)continue;
    const j=i%n;
    if(i<n*n)add(swapped(base,Math.floor(i/n),j),j<3?'lead':'swap');
    const set=pool[i%pool.length],offset=(1+Math.floor(i/pool.length))%set.length;
    add([...set.slice(offset),...set.slice(0,offset)],'rotate');
    if(i<n*n&&j!==Math.floor(i/n)){
      const lead=[base[j],base[Math.floor(i/n)]];
      add([...lead,...base.filter(p=>!lead.includes(p))],'lead');
    }
    if(i<reserve.length-1&&n>1)add(fill(ranked,reserve.slice(i,i+2)),'pair');
  }
  // Further legal backfills around non-output rosters, not just lead swaps.
  for(const team of sets){
    for(const p of ranked){
      if(team.includes(p))continue;
      for(let i=team.length-1;i>=0;i--){
        if(rows.size>=limit)return [...rows.values()];
        const copy=team.slice();
        copy[i]=p;
        add(copy,'backfill');
      }
    }
  }
  return [...rows.values()];
}
