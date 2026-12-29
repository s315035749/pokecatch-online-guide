// Keep locale lookups independent of the large battle tables.
const caves = {
  flooded:['淹没洞窟','Flooded Cavern'], volcanic:['熔岩洞窟','Volcanic Cavern'],
  crystal:['结晶洞窟','Crystal Cavern'], dark:['幽暗洞窟','Dark Cavern'],
  ancient:['远古洞窟','Ancient Cavern'], galleries:['普通坑道','Standard Galleries'],
  lush:['繁茂洞窟','Overgrown Cavern'], industrial:['工业洞窟','Industrial Cavern'],
  frozen:['冰封洞窟','Frozen Cavern'], ossuary:['骸骨洞窟','Boneyard Cavern'],
  hideout:['巢穴洞窟','Hideout Cavern'], meteor:['陨石洞窟','Meteorite Cavern']
};
export const caveNames=Object.fromEntries(Object.entries(caves).map(([key,[zh]])=>[key,zh]));
export const caveNamesEn=Object.fromEntries(Object.entries(caves).map(([key,[,en]])=>[key,en]));
export const caveTranslations=Object.fromEntries(Object.values(caves));
