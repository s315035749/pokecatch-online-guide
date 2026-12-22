import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';

export const targets={
  underground:{slots:3,maxTrips:10,starts:[1,25,50],themes:['flooded','crystal','dark']},
  bloc:{id:317,flavor:'all',date:'2026-12-26'},
  candy:{type:'water',date:'2027-02-17',fromFloor:1},
  elite:{id:150,tier:1}
};
export function sample(mode,{disabled=false,autoSwitch=true}={}){
  const base=[462,130,149,395,212,460,282,248,445,448,612,184,462];
  const mons=base.map((id,i)=>({id,level:100,...disabled&&i===8&&{ban:['earthquake']}}));
  if(mode==='candy')mons.splice(0,6,...[289,462,103,74481,82,130].map((id,i)=>({
    id,level:[94,100,97,100,96,100][i],...disabled&&i===2&&{ban:['leaf-storm']}
  })));
  if(mode==='elite')mons.splice(0,6,...[589,72141,623,430,55501,376].map((id,i)=>({
    id,level:100,rank:3,shiny:true,taste:i===4?{up:{spa:25},h:'atk'}:{up:{atk:25},h:'spa'},
    ...disabled&&i===0&&{ban:['megahorn']}
  })));
  if(mode==='elite')mons.push({id:150,level:70});
  const box=pickBox({mons,autoSwitch,under:{extra:2,best:50}});
  const count={underground:3,bloc:10,candy:6,elite:6}[mode];
  return {revision:7,box,mode,target:structuredClone(targets[mode]),
    order:mons.slice(0,count).map((_,i)=>'7:'+i),night:false,context:{unlocked:true,...mode==='elite'&&{eliteBest:0}}};
}
