import {pathToFileURL} from 'node:url';
import {example,nodeSolver} from './box-underground-example.mjs';

// Synthetic. Pass only selected offers as input.loans. Omit for own teams.
export function friendsInput(size=28,slots=4,points=80){
  const q=example(size,slots);
  const loan=(owner,key,id,points)=>({owner,key,id,level:99,rank:0,shiny:false,up:{},h:'',ban:[],
    points,regionOk:true,usedToday:false,away:false});
  return {...q,loans:[loan('A','A1',149,points),loan('A','A2',130,points),
    {...loan('B','B1',149,15),usedToday:true},{...loan('C','C1',248,40),regionOk:false}],
    night:false,windowMinutes:1440,context:{simulation:true,snapshot:'new-day',returnedBeforeStart:true,
      loanDay:'today',roadKeys:['12:0','12:1']}};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const solver=nodeSolver();
  try{
    const q=friendsInput(...process.argv.slice(2).map(Number));
    const result=await solver.start(q).result;
    console.log(JSON.stringify(result,null,2));
  }finally{await solver.close();}
}
