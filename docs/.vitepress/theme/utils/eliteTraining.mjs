import {tastePercent,tasteText} from './teamSimulation.mjs';

const stats={atk:['物攻','Atk'],spa:['特攻','SpA'],def:['物防','Def'],spd:['特防','SpD'],spe:['速度','Spe']};
export const trainingStat=(key,t)=>t(...stats[key]);

// Match by battle form, so a change of position never reads as a change of rank.
export function trainingChanges(base,team,{t,pokeName},moveName){
  const fields=team.map(()=>[]),lines=[];
  const taste=m=>tasteText(m,k=>trainingStat(k,t))||t('未开','Off');
  const dex=m=>m.shiny?'+'+m.shinyBonus+'%':t('普通色','Regular');
  const role=m=>m.eliteGuest?t('借入','Loan'):t('自有','Owned');
  const ban=m=>m.ban?.length?m.ban.map(moveName).join(' / '):t('无','None');
  for(const [i,m] of team.entries()){
    const j=base.findIndex(v=>v.id===m.id),from=base[j];
    const member=(i+1)+' '+pokeName(m.id);
    function add(key,label,a,b){
      if(a===b)return;
      fields[i].push(key);
      const text=label+' '+a+' → '+b;
      const shared=lines.find(line=>line.text===text);
      if(shared)shared.members.push(member);
      else lines.push({text,members:[member]});
    }
    add('position',t('队序','Slot'),j+1,i+1);
    add('role',t('来源','Source'),role(from),role(m));
    add('level',t('等级','Level'),from.level,m.level);
    add('rank',t('进阶','Rank'),'R'+from.rank,'R'+m.rank);
    add('dex',t('图鉴','Dex'),dex(from),dex(m));
    add('taste',t('口味','Taste'),taste(from),taste(m));
    add('ban',t('禁用','Disabled'),ban(from),ban(m));
  }
  const groups=[];
  for(const {text,members} of lines){
    const names=members.join(t('、',', '));
    const group=groups.find(g=>g.names===names);
    if(group)group.changes.push(text);
    else groups.push({names,changes:[text]});
  }
  return {fields,groups};
}

const uniform=values=>new Set(values).size===1;
const percent=n=>'+'+n+'%';
const flavorValue=m=>m.up?Object.keys(m.up).sort().map(k=>percent(tastePercent(m,k))).join('/'):m.taste?percent(m.tastePct):null;

// Keep shared endpoints once and keep advance-only settings off the default path.
export function trainingList(primary,friends=[]){
  const known=new Set(primary.map(b=>b.id));
  const extra=friends.filter(b=>!known.has(b.id));
  // Lower settings for a previously trained member are a planning scenario only.
  const planning=extra.filter(b=>b.requirements?.early);
  return [...primary,...extra.filter(b=>!b.requirements?.early),...planning];
}

export const fullTraining=b=>b.request.team.every(m=>m.level===100 && m.rank===5 && m.shiny &&
  m.shinyBonus===20 && (m.up?Object.values(m.up).includes(25):m.taste&&m.tastePct===20));

// Use absolute settings. A cheaper owned build and an easier loan need not be consecutive upgrades.
export function trainingOptions(primary,friends=[],{t,regionName,pokeName},regions){
  const builds=trainingList(primary,friends);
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
  const separate=builds.length-builds.slice(primary.length).filter(b=>b.requirements?.early).length;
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
