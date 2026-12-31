import {createRecommendationSolver} from './recommendations.mjs';
import {serveRecommendations} from './recommendHost.mjs';

serveRecommendations(createRecommendationSolver,
  ()=>new Worker(new URL('./compute.worker.mjs',import.meta.url),{type:'module'}));
