import {battlePlan} from './winModes.mjs';
import {unit,prepareGroups,fight} from './winCombat.mjs';
import {randomStream} from './winFloors.mjs';
import {partyIssue} from './boxTeam/party.mjs';
import {isArceus} from './worldBossRules.mjs';
import rules from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};

export const captureVerificationSeed=233200000;
export const budgets={
  quick:{orders:24,finalists:3,runs:100},
  standard:{orders:72,finalists:5,runs:1000},
  deep:{orders:180,finalists:8,runs:10000}
};

// The world picker uses Game.beingOf, allowing ordinary + shiny where
// permitted. The standalone simulator's identical-ID check is stricter.
export function captureModel({bossId,autoSwitch},team){
  if(!team.length||team.length>rules.size||team.some(m=>isArceus(m.id))||partyIssue('worldCatch',team))throw RangeError('INVALID_PARTY');
  const model=battlePlan({mode:'worldCatch',target:bossId,team,autoSwitch,night:false});
  model.allies=team.map(m=>unit(m,0,1));
  return Object.assign(model,prepareGroups(model));
}

function shortlist(request,pool,limit){
  const profiles=pool.map(m=>{
    const model=captureModel(request,[m]),pair=model.pairs[0][0];
    const attack=1/pair.out.turns,endurance=pair.incoming.turns;
    return {m,attack,endurance,value:attack*endurance,speed:model.allies[0].stats.spe};
  });
  const scores=[p=>p.value,p=>p.attack,p=>p.attack*Math.sqrt(p.endurance),
    p=>p.attack*p.speed,p=>p.endurance];
  const lists=scores.map(score=>profiles.toSorted((a,b)=>score(b)-score(a)||b.attack-a.attack));
  const offers=[],seen=new Set();
  function add(team){
    const order=team.map(m=>m.key).join(',');
    if(!seen.has(order)&&offers.length<limit){
      seen.add(order);
      offers.push(team);
    }
  }
  // Ordinary ranked allies may raise the boss aura for the entire team.
  // Try low-aura and mixed teams, different leads and smaller parties.
  for(let i=0;i<Math.min(pool.length,limit)&&offers.length<limit;i++){
    for(const list of lists){
      const team=[list[i].m];
      for(const {m} of list){
        if(!partyIssue('worldCatch',[...team,m]))team.push(m);
        if(team.length===rules.size)break;
      }
      add(team);
      if(!i){
        for(let j=1;j<team.length;j++)add([...team.slice(j),...team.slice(0,j)]);
        for(let j=1;j<team.length;j++)add(team.slice(0,j));
        const low=[];
        for(const {m} of list){
          if((m.shiny||m.level/rules.cap*rules.rank**m.rank<=1)&&!partyIssue('worldCatch',[...low,m]))low.push(m);
          if(low.length===rules.size)break;
        }
        if(low.length)add(low);
      }
    }
  }
  return offers;
}

function rank(a,b){
  return b.wins-a.wins || (a.wins?a.winTurns-b.winTurns:b.damage-a.damage);
}

export function captureSearch(request,pool,progress){
  const {orders,finalists,runs}=budgets[request.quality];
  const teams=shortlist(request,pool,orders);
  const pilot=12,total=pilot*teams.length+runs*Math.min(finalists,teams.length);
  let done=0;
  function run(team,count,seed,stage){
    const model=captureModel(request,team);
    let wins=0,winTurns=0,damage=0;
    for(let j=0;j<count;j++){
      const r=fight(model,randomStream(seed+j));
      if(r.win){wins++;winTurns+=r.turns}
      for(const n of r.damage)damage+=n;
      done++;
      if(done%100===0||done===total)progress({done,total,stage});
    }
    return {team,wins,winTurns,damage};
  }
  progress({done,total,stage:'screen'});
  const ranked=teams.map(team=>run(team,pilot,233100000,'screen')).sort(rank);
  const checked=ranked.slice(0,finalists).map(r=>run(r.team,runs,captureVerificationSeed,'verify')).sort(rank);
  const {team,wins,winTurns}=checked[0];
  return {order:team.map(m=>m.key),wins,runs,winTurns,winRate:wins/runs,
    meanWinTurns:wins?winTurns/wins:null,catchGivenWin:targets.world.catch,
    screened:teams.length,verified:checked.length};
}
