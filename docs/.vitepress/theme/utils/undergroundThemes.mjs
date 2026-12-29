import targets from '../../data/win-targets.json' with {type:'json'};

// Historical leaderboards retain the enemy types used for their scores.
// Live cave labels follow the same theme definitions as the battle simulator.
export {caveNames,caveNamesEn} from './undergroundNames.mjs';
export const caveTypes = Object.fromEntries(targets.underground.themes.map(({key,types})=>[key,types]));
