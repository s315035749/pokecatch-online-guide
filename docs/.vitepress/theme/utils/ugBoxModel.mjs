// Only the Box planners opt into this bundle. Shared rules, Gym reference
// samples and the public Underground table keep their own provenance.
import profile from '../../data/ug-box-model.json' with {type:'json'};
import {matchesBattle} from './ugSeedRules.mjs';
import {seedRules} from './ugSeedExport.mjs';

export const {rules,targets,box}=profile;
export function validProfile({rules,targets,box}){
  return [rules,targets,box].every(table=>matchesBattle(seedRules,table));
}
export const sameBuild=validProfile(profile);
