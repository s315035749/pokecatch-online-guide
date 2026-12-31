import {createEliteSolver} from '../eliteBox.mjs';
import {withOpenMoves} from './openMoves.mjs';
import {serveRecommendations} from './recommendHost.mjs';

serveRecommendations((mode,options)=>withOpenMoves(createEliteSolver(options)),
  ()=>new Worker(new URL('./eliteCompute.worker.mjs',import.meta.url),{type:'module'}));
