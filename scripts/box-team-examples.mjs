// Anonymous fixtures only. Run from the site root. No browser state or files.
import {sample} from './box-team-fixtures.mjs';
import {inspectTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const inputs=['underground','bloc','candy','elite'].map(mode=>sample(mode));
if(process.argv.includes('--inputs')){
  console.log(JSON.stringify(inputs,null,2));
}else{
  for(const input of inputs){
    const {team,condition,order}=inspectTeam(input);
    const seed={underground:13001,bloc:23001,candy:29201,elite:73001}[input.mode];
    const runs=input.mode==='candy'?20:100;
    const result=summarize(condition,[simulateBatch({...condition,team,seed,runs})]);
    console.log(JSON.stringify({mode:input.mode,order,seed,runs,mean:result.mean,wins:result.wins,
      blocks:result.blocks,rainbow:result.rainbow,rare:result.rare,xl:result.xl,big:result.big}));
  }
}
