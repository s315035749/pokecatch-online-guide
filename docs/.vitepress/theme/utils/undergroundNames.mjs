// Keep locale lookups independent of the large battle tables.
const caves = {
  flooded:['淹没洞窟','Flooded Cavern','水没洞窟'], volcanic:['熔岩洞窟','Volcanic Cavern','火山洞窟'],
  crystal:['结晶洞窟','Crystal Cavern','水晶洞窟'], dark:['幽暗洞窟','Dark Cavern','暗闇の洞窟'],
  ancient:['远古洞窟','Ancient Cavern','古代の洞窟'], galleries:['普通坑道','Standard Galleries','通常の坑道'],
  lush:['繁茂洞窟','Overgrown Cavern','密林の洞窟'], industrial:['工业洞窟','Industrial Cavern','工場の洞窟'],
  frozen:['冰封洞窟','Frozen Cavern','氷結洞窟'], ossuary:['骸骨洞窟','Boneyard Cavern','墓場の洞窟'],
  hideout:['巢穴洞窟','Hideout Cavern','アジトの洞窟'], meteor:['陨石洞窟','Meteorite Cavern','隕石の洞窟']
};
export const caveNames=Object.fromEntries(Object.entries(caves).map(([key,[zh]])=>[key,zh]));
export const caveNamesEn=Object.fromEntries(Object.entries(caves).map(([key,[,en]])=>[key,en]));
export const caveNamesJa=Object.fromEntries(Object.entries(caves).map(([key,[,,ja]])=>[key,ja]));
export const caveTranslations=Object.fromEntries(Object.values(caves));
