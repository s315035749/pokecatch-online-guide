// Fixed synthetic menu for the real daily solver and the switcher. No
// alternate count is supplied to the daily search. Never runs combat.
import {fixture,messages} from './underground-loan-fixture.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {playRequest} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';

export function menu(){
  const ids=[1,4,7,10,13,16,19,21,23,25,27,29,32,35,37,39,41,43,46,48,289,389];
  return loanPool().filter(m=>ids.includes(m.id)&&!m.shiny);
}

export async function dayFixture(){
  const {base}=fixture();
  base.seeds={screen:111,verify:12345};
  for(const id of [6,68,143,149,59,94,130,3,25,4,7]){
    base.box.mons.push({...base.box.mons[4],id});
  }
  const initial=playRequest(base,null),requests=[];
  const workerFactory=Object.assign(messages({requests}),{device:{hardwareConcurrency:1},limit:1});
  const solver=createUndergroundSolver({workerFactory,loanPool:menu});
  try{
    const report=await solver.start(initial).result;
    if(report.status!=='complete')throw Error(report.reason??report.status);
    return {base,initial,report,blocks:requests.length};
  }finally{solver.dispose();}
}
