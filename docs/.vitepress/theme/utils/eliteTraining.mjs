import {tastePercent} from './teamSimulation.mjs';

const uniform=values=>new Set(values).size===1;
const percent=n=>'+'+n+'%';
const flavorValue=m=>m.up?Object.keys(m.up).sort().map(k=>percent(tastePercent(m,k))).join('/'):m.taste?percent(m.tastePct):null;

// Use absolute settings. A cheaper owned build and an easier loan need not be consecutive upgrades.
export function trainingOptions(primary,friends=[],{t,regionName,pokeName},regions){
  const known=new Set(primary.map(b=>b.id));
  const extra=friends.filter(b=>!known.has(b.id));
  // Lower settings for a previously trained member are a planning scenario only.
  const planning=extra.filter(b=>b.requirements?.early);
  const builds=[...primary,...extra.filter(b=>!b.requirements?.early),...planning];
  const teams=builds.map(b=>b.request.team);
  const owned=teams.map(team=>team.filter(m=>!m.eliteGuest));
  const loans=teams.map(team=>team.find(m=>m.eliteGuest));
  const fixed=[],axes=[];
  const add=(name,values,showFixed=true)=>{
    if(!uniform(values)) axes.push({name,values});
    else if(showFixed) fixed.push([name,values[0]].filter(Boolean).join(' '));
  };
  const field=(list,get,describe)=>{
    const values=list.map(get);
    return uniform(values)?values[0]:[...new Set(list.map((m,i)=>describe(m)+' '+values[i]))].join(' / ');
  };
  const name=m=>pokeName(m.id);
  const flavor=m=>flavorValue(m)??t('未开','Off');
  for(const [key,prefix] of [['level','Lv.'],['rank','R']]){
    const value=m=>prefix+m[key];
    if(uniform(teams.flat().map(value))) fixed.push(value(teams[0][0]));
    else {
      const own=owned.map(ms=>{
        const odd=ms.filter(m=>value(m)!==value(ms[0]));
        if(ms.length>=3&&(odd.length===1||odd.length===ms.length-1&&uniform(odd.map(value)))){
          const [exception,rest]=odd.length===1?[odd[0],ms[0]]:[ms[0],odd[0]];
          return name(exception)+' '+value(exception)+' · '+t('其余','Others')+' '+value(rest);
        }
        return field(ms,value,name);
      });
      const ranked=key==='rank';
      const owner=loans[0]?t('本方','Owned'):'';
      const stat=ranked?t('进阶','Rank'):t('等级','Level');
      const ownLabel=loans[0]?(ranked?t('本方进阶','Owned rank'):t('本方等级','Owned level')):stat;
      add(uniform(own)?owner:ownLabel,own);
      if(loans[0]){
        const guest=loans.map(value);
        const guestLabel=ranked?t('好友进阶','Friend rank'):t('好友等级','Friend level');
        add(uniform(guest)?t('好友','Friend'):guestLabel,guest);
      }
    }
  }
  // Each member shows its own Dex bonus and taste. Keep only changes in the selector.
  const dex=m=>percent(m.shinyBonus);
  add(loans[0]?t('本方图鉴','Owned Dex'):t('异色图鉴','Shiny Dex'),
    owned.map(ms=>field(ms.filter(m=>m.shiny),dex,m=>regionName(regions[m.id]))),false);
  if(loans[0])add(t('好友图鉴','Friend Dex'),loans.map(m=>m.shiny?dex(m):''),false);
  add(t('口味','Taste'),owned.map(ms=>field(ms,flavor,name)),false);
  if(loans[0])add(t('好友口味','Friend taste'),loans.map(flavor),false);
  const rows=[];
  const separate=builds.length-planning.length;
  for(const [start,end] of [[0,primary.length],[primary.length,separate],[separate,builds.length]]){
    if(start===end||builds.length===1) continue;
    const fixedLabels=start===separate?[t('提前规划','Plan ahead')]:[],vary=[];
    for(const {name,values} of axes){
      const slice=values.slice(start,end);
      if(uniform(slice)) fixedLabels.push([name,slice[0]].filter(Boolean).join(' '));
      else vary.push({name,values:slice})
    }
    const label=[...fixedLabels,...vary.map(x=>x.name)].filter(Boolean).join(' · ');
    rows.push({label,options:builds.slice(start,end).map((build,i)=>({
      build,detail:vary.map(x=>x.values[i]).join(' · ')
    }))});
  }
  return {fixed,rows,builds};
}
