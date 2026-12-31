import {createUndergroundSolver} from '../undergroundBoxSolver.mjs';
import {createBlocSolver} from '../blocBox.mjs';
import {createCandyBoxSolver} from '../candyBox.mjs';
import {createEliteSolver} from '../eliteBox.mjs';
import {withOpenMoves} from './openMoves.mjs';

const create={underground:createUndergroundSolver,bloc:createBlocSolver,candy:createCandyBoxSolver,elite:createEliteSolver};

// The shared recommendation boundary is deliberately separate from manual
// simulations, the import, legacy ordered-team checks and public guides.
export function createRecommendationSolver(mode,options){
  const solver=create[mode](options);
  return withOpenMoves(solver);
}
