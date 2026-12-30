// Synthetic UI and message fixtures. No battle runner or browser worker.
import {screenKey,nextScreens} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {fromOriginal} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';
import {playRequest} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import {boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {tierBonus} from '../docs/.vitepress/theme/utils/undergroundBoxBorrow.mjs';
import {goalModel} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {lootModel,withFriendBonus} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';

export function fixture(tier=1,owned=false){
  const mons=[376,445,248,462,598,407,9,65,130].map((id,i)=>({id,source:'box',shiny:i%2===0,rank:5,
    level:100,up:{atk:12},h:'spa',away:false,ban:[]}));
  mons[0].ban=moveOptions(mons[0]).slice(0,2);
  mons[3].ban=moveOptions(mons[3]).slice(0,1);
  const opening=['volcanic','dark','flooded','ancient'];
  const box={format:'pc-box-1',mons,shinyDex:[376,248,598,289],linkTo:null,autoSwitch:true,underground:{slots:4,extra:3,best:180}};
  const goal={stones:[3,4],candy:true};
  const base={box,mode:'underground',revision:12,quality:'quick',night:false,undergroundFocus:'stones',
    context:{simulation:true,snapshot:'new-day',goal,borrowTier:tier},
    target:{themes:opening,slots:4,maxTrips:10,starts:[1,25,50,75,100,150]}};
  if(owned)delete base.context.borrowTier;
  const initial=playRequest(base,null),seeds={screen:111,verify:12345},profile={};
  const guests=owned?[]:loanPool(),fb=owned?0:tierBonus[tier];
  const make=(slot,theme,i)=>{
    const template=guests.find(m=>m.id===289&&m.shiny);
    const owner='assumed_'+(i+1),key='guest_'+(i+1);
    const loan={...template,owner,key,regionOk:true,usedToday:false,away:false};
    const [guest]=owned?[]:boxMembers({mons:[loan],shinyDex:box.shinyDex});
    const order=['12:'+i*2,owned?'12:'+(6+i):'loan:12:'+owner+':'+key,'12:'+(i*2+1)];
    const bans=[mons[i*2].ban,[],[]],floor=165+i*4,minutes=35+i*5;
    const counts={[floor]:100},raw=withFriendBonus(lootModel(profile)(150,{counts,n:100}),fb);
    return {slot,theme,fromFloor:150,...!owned&&{loan,loanShinyBonus:guest.shinyBonus,borrowTier:tier},order,bans,fb,...raw,
      minutes,trials:100,terminal:counts,meanFloor:floor,clock:Array(100).fill(minutes*60000*1024+floor)};
  };
  const first=[make(1,opening[1],1),make(0,opening[0],0)];
  const nodes={'':{trips:first}};
  for(const screen of nextScreens(opening,first.map(t=>t.theme))){
    const theme=screen.find(k=>!opening.includes(k));
    nodes[screenKey(screen)]={trips:[make(0,theme,2)]};
  }
  const {goalTotals}=goalModel(goal,profile).price({trips:first.concat(make(0,'lush',2))});
  const today={scheduled:{...goalTotals,count:3},borrowed:owned?0:3};
  const easy={count:3,minutes:85,sizes:[2,1],trips:first,today,branches:{opening,nodes,paths:28}};
  const report={revision:12,quality:'quick',seeds,profile,goal,focus:'stones',easy,income:easy,
    dynamic:{trips:first,count:3,minutes:85,today,hist:{21:1},expectedLoans:owned?0:3,paths:{21:28},branches:fromOriginal(easy)}};
  return {base,initial,report,first};
}

export function messages({requests=[],wait=fn=>queueMicrotask(fn),closed=()=>{}}={}){
  return ()=>({
    postMessage({jobId,revision,block,input}){
      requests.push(input);
      const {runs:n,seed,team,fromFloor}=input;
      const guest=team.find(m=>m.source==='loan');
      const stage=fromFloor+6+(guest?.id??0)%65;
      const minutes=22+(guest?.id??0)%58;
      const counts={[stage]:n/2,[stage+10]:n/2};
      const clock=Array.from({length:n},(_,i)=>(minutes+(i%2?4:-4))*60000*1024+stage+i%2*10);
      const result={seed,n,counts,clock,totalDurationMs:n*minutes*60000,wins:0,turns:0,damage:0,exits:0};
      wait(()=>this.onmessage({data:{jobId,revision,block,result}}));
    },
    terminate:closed
  });
}
