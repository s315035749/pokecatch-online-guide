import classes from '../../data/elite-classes.json' with {type:'json'};
import {cardsFor} from './eliteCards.mjs';
import {qualified,stageId} from './eliteCore.mjs';
import {trainingList} from './eliteTraining.mjs';
import {dexRows,dexTeam} from './eliteDex.mjs';
import {candidates,details,matchesStudy} from './eliteTargetCost.mjs';
import {extraOwned,trainingKey,withGrid} from './eliteGrid.mjs';

const regular=new Set(classes.regular);
const legends=new Set(classes.legend);
export function teamClass(team) {
  if(team.some(m=>legends.has(m.id)))return 'legend';
  return team.every(m=>regular.has(m.id))?'regular':'unknown';
}

const compareRate=(a,b)=>a.wins*b.n-b.wins*a.n;
function compareCost(a,b) {
  if(!a.cost||!b.cost)return 0;
  for(const [i,n] of a.cost.entries()){
    const d=n-b.cost[i];
    if(d)return d;
  }
  return 0;
}
const ratio=b=>Number((100*b.wins/b.n).toFixed(2))+'%';
const loan=team=>team.find(m=>m.eliteGuest);
const form=m=>m.shiny?m.id:-m.id;
// Only the card ignores order. Repeated forms must retain their multiplicity.
export const rosterKey=(stage,night,team)=>JSON.stringify([stage,!!night,team.map(form).sort((a,b)=>a-b)]);
const identity=b=>JSON.stringify([b.measured,!!b.night,b.request.team.map(m=>[form(m),!!m.eliteGuest])]);
const training=b=>trainingKey(b.request.team);

// Denominators include 200, 1000 and 1500. Compare fractions before formatting.
// Multiple samples of an identical build do not create more tabs or a pooled score.
export function winTiers(rows) {
  const tiers=[];
  for(const b of [...rows].sort((a,b)=>compareRate(a,b)||compareCost(a,b))){
    let tier=tiers.at(-1);
    if(!tier||compareRate(tier,b)!==0){
      tier={label:ratio(b),wins:b.wins,n:b.n,options:[]};
      tiers.push(tier);
    }
    if(!tier.options.some(t=>training(t)===training(b)))tier.options.push(b);
  }
  return tiers;
}

// Include the full set via the additional measured-rate selector. The short row
// keeps real samples, including ties with different training costs.
function featured(tiers,actual){
  if(tiers.length<=8)return tiers;
  if(!actual){
    const regular=tiers.filter(t=>t.options.some(b=>!String(b.id).startsWith('dex-')));
    return tiers.filter(t=>regular.includes(t)||t===tiers[0]||t===tiers.at(-1));
  }
  const picked=new Set([tiers.at(-1),...tiers.filter(t=>t.options.length>1)]);
  for(const goal of [2,50,75]){
    const pass=tiers.filter(t=>t.wins*100>=t.n*goal);
    if(pass.length)picked.add(pass.sort((a,b)=>compareCost(a.options[0],b.options[0]))[0]);
  }
  const starterLoan=tiers.find(t=>t.wins*2>=t.n && t.options.some(b=>loan(b.request.team)?.shinyBonus===8));
  if(starterLoan)picked.add(starterLoan);
  return tiers.filter(t=>picked.has(t));
}

function measuredPilot(study,target) {
  return [...candidates(study),study.alternative].filter(r=>qualified(target,r)).map(r=>({
    id:'trial-'+(r.id??r.index),n:r.n,wins:r.wins,turns:r.turns,night:study.night,
    lead:r.lead,cost:r.cost,training:true,measured:study.version,request:{team:details(study,r).team}
  }));
}
function withDex(data,target,primary,stage) {
  const study=data.dexComparisons?.[primary[0].id];
  if(!study||!primary[0].training||study.stage!==stage)return primary;
  const anchor=primary[study.anchor];
  const extra=study.lines.flatMap((line,i)=>dexRows(line,target).filter(p=>p.passes).map(p=>({
    id:'dex-'+i+'-'+p.dex,measured:anchor.measured,n:p.n,wins:p.wins,turns:p.turns,
    requirements:anchor.requirements,planningOnly:anchor.planningOnly,
    night:anchor.night,training:true,request:{team:dexTeam(anchor.request.team,data.regions,line,p.dex)}
  })));
  return [...primary,...extra];
}

// The signed primary determines the original loan, not the first result after
// sorting by rate. Owning that slot is a separate condition, never a relabel.
export function groupRosters(stage,entries,rankOwned=false){
  const buckets=new Map();
  for(const {group,pilot,base,list} of entries){
    const originalKey=rosterKey(stage,base.night,base.request.team);
    for(const b of list){
      const team=b.request.team,key=rosterKey(stage,b.night,team);
      if(!buckets.has(key))buckets.set(key,{key,group,night:b.night,category:teamClass(team),
        original:loan(key===originalKey?base.request.team:team),paths:new Map()});
      const {paths}=buckets.get(key),path=identity(b);
      if(!paths.has(path))paths.set(path,{group,pilot,rows:[]});
      paths.get(path).rows.push(b);
    }
  }
  const cards=[];
  for(const {original,paths,...card} of buckets.values()){
    const variants=[];
    for(const [key,{group,pilot,rows}] of paths){
      const first=rows[0],team=first.request.team,guest=loan(team);
      const tiers=winTiers(rows);
      const bundled=b=>String(b.id).startsWith('grid-');
      const imported=rows.some(bundled);
      let visible=featured(tiers,pilot||imported);
      const initial=pilot&&!bundled(first)?visible.find(t=>t.wins*100>=50*t.n)??visible[0]:tiers.find(t=>compareRate(t,first)===0);
      if(imported&&tiers.length>8){
        // Keep existing shortcuts; longer lists remain selectable under More.
        const prior=tiers.filter(t=>t.options.some(b=>!bundled(b)&&!String(b.id).startsWith('dex-')));
        const keep=[...new Set([initial,tiers.at(-1),...prior,...visible])].slice(0,8);
        visible=tiers.filter(t=>keep.includes(t));
      }
      const more=tiers.filter(t=>!visible.includes(t));
      const extra=extraOwned(initial.options[0].request.team).map(({id,shiny})=>({id,shiny}));
      const needsOwn=!!original&&(!guest||form(guest)!==form(original))&&
        (!rankOwned||extra.some(m=>form(m)===form(original)));
      variants.push({key,group,pilot,tiers,visible,more,initial,needsOwn,
        guest:guest?.id,version:first.measured,night:first.night,extra});
    }
    variants.sort((a,b)=>Number(a.needsOwn)-Number(b.needsOwn)||(rankOwned?a.extra.length-b.extra.length:0));
    const condition=variants.some(v=>v.needsOwn)?original:null;
    cards.push({...card,condition,variants,extra:variants[0].extra.length});
  }
  // Compare equally accessible rosters by class, preserving the signed source order on ties.
  const position={regular:0,legend:1,unknown:2};
  cards.sort((a,b)=>(rankOwned?a.extra-b.extra:0)||position[a.category]-position[b.category]);
  return cards;
}

// Kept for import audits: signed parents and every measured tier, including low levels.
export function sourceTeams(data,target,repeat,study,gameVersion,grid){
  const {hasRepeat,groups,friends}=cardsFor(data,target,'small',repeat);
  const stage=stageId(target)+(hasRepeat&&repeat?'/repeat':'');
  // Display the approved study with its original signature across this model boundary.
  const historical=grid&&['0.6.353','0.6.354'].includes(gameVersion)?'0.6.351':gameVersion;
  const cards=groupRosters(stage,groups.map(primary=>{
    const base=primary[0];
    // The original study is a historical source, never a gate on other groups.
    const pilot=study&&matchesStudy(study,stage,base.id,base,historical);
    const history=pilot?measuredPilot(study,target):withDex(data,target,trainingList(primary,friends.get(base.id)),stage);
    const list=grid?withGrid(grid,stage,base,history):history;
    return {group:base.id,pilot,base,list};
  }),!!grid);
  return {stage,hasRepeat,cards};
}

export function eligibleTraining(team){
  return team.length===6 && team.every(m=>m.level===100 && m.shiny===true &&
    Number.isInteger(m.shinyBonus) && m.shinyBonus%2===0 &&
    m.shinyBonus>=(m.eliteGuest?8:6) && m.shinyBonus<=20);
}

// Compare within one ordered path only. Keep ties, resource trade-offs and
// different leads. A cheaper rank must not require a different guest card.
function hasCheaperRank(b,rows){
  if(!b.cost||b.lead==null)return false;
  const fixed=row=>JSON.stringify(row.request.team.map(m=>m.eliteGuest?m:{...m,rank:0}));
  return rows.some(a=>a.lead===b.lead && compareRate(a,b)>0 && a.cost &&
    compareCost(a,b)<0 && a.cost.every((n,i)=>n<=b.cost[i]) &&
    a.request.team.every((m,i)=>m.rank<=b.request.team[i].rank) &&
    a.request.team.some((m,i)=>m.rank<b.request.team[i].rank) && fixed(a)===fixed(b));
}

// Keep the signed rate floor. Check the 6% / 8% starting point directly
// before comparing itemized costs. Missing prices stay unknown.
function initialTier(tiers,floor){
  const pool=tiers.filter(t=>compareRate(t,floor)>=0).flatMap(t=>t.options);
  if(!pool.length)return;
  const starter=pool.filter(b=>b.request.team.every(m=>m.shinyBonus===(m.eliteGuest?8:6)));
  const panel=JSON.stringify(loan(pool[0].request.team));
  const choices=starter.length?starter:pool.filter(b=>JSON.stringify(loan(b.request.team))===panel);
  const best=choices[0].cost?choices.filter(b=>b.cost)
    .sort((a,b)=>compareCost(a,b)||compareRate(b,a))[0]:choices[0];
  // Two builds can share the exact win rate but require different guest cards.
  // Put the selected build first on this fresh tier only, not in the source.
  const tier=tiers.find(t=>t.options.includes(best));
  if(tier.options[0]!==best)tier.options=[best,...tier.options.filter(b=>b!==best)];
  return tier;
}

function publicVariant(path){
  const eligible=path.tiers.flatMap(t=>t.options).filter(b=>eligibleTraining(b.request.team));
  if(!eligible.length)return [];
  // The pilot folds a redundant single-build More entry. Keep the short
  // lists in other studies intact, including their full-rank benchmarks.
  const tiers=winTiers(eligible).filter(t=>!path.pilot||t.options.length>1||
    !path.more.some(prev=>compareRate(t,prev)===0)||!hasCheaperRank(t.options[0],eligible));
  const initial=initialTier(tiers,path.initial);
  if(!initial)return [];
  const visible=tiers.length<=8?tiers:tiers.filter(t=>t===initial||t===tiers.at(-1)||
    t.options.length>1||path.visible.some(prev=>compareRate(t,prev)===0));
  return [{...path,tiers,initial,visible,more:tiers.filter(t=>!visible.includes(t))}];
}

// Apply display policy after attaching all receipts to their original loan.
// Dropping the parent before grouping would silently turn the guest into an owned member.
export function recommendedCards(source){
  const cards=[];
  for(const card of source){
    const variants=card.variants.flatMap(publicVariant);
    if(!variants.length)continue;
    const condition=variants.some(v=>v.needsOwn)?card.condition:null;
    cards.push({...card,condition,variants,extra:variants[0].extra.length});
  }
  const position={regular:0,legend:1,unknown:2};
  return cards.sort((a,b)=>position[a.category]-position[b.category]||a.extra-b.extra);
}

export function publicTeams(...args){
  const source=sourceTeams(...args);
  const cards=recommendedCards(source.cards);
  return {...source,cards,missing:source.cards.length-cards.length};
}
