import {createUndergroundSolver} from '../undergroundBoxSolver.mjs';
import {createBlocSolver} from '../blocBox.mjs';
import {createCandyBoxSolver} from '../candyBox.mjs';
import {createEliteSolver} from '../eliteBox.mjs';
import {openRequest,recommendationReport} from './openMoves.mjs';

const create={underground:createUndergroundSolver,bloc:createBlocSolver,candy:createCandyBoxSolver,elite:createEliteSolver};

// The shared recommendation boundary is deliberately separate from manual
// simulations, the import, legacy ordered-team checks and public guides.
export function createRecommendationSolver(mode,options){
  const solver=create[mode](options);
  function start(input,progress){
    const job=solver.start(input.box?openRequest(input):input,progress);
    return {...job,result:job.result.then(result=>recommendationReport(input,result))};
  }
  return {...solver,start};
}
