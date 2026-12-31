import {createCombat} from './winCombat.mjs';
import {rules,sameBuild} from './ugBoxModel.mjs';

export const combat=createCombat(rules);
export const {unit,climbGroups,fight,undergroundMatchups}=combat;
export function checkedCombat(){
  if(!sameBuild)throw new RangeError('UNSUPPORTED_SEED_RULES');
  return combat;
}
