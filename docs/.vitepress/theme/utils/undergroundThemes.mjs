import targets from '../../data/win-targets.json' with {type:'json'};

// Historical leaderboards retain the enemy types used for their scores.
// Live cave labels follow the same theme definitions as the battle simulator.
export const caveNames = {
  flooded:'淹没洞窟', volcanic:'熔岩洞窟', crystal:'结晶洞窟',
  dark:'幽暗洞窟', ancient:'远古洞窟', galleries:'普通坑道'
};
export const caveTypes = Object.fromEntries(targets.underground.themes.map(({key,types})=>[key,types]));
