// Regenerate after updating pokedex-full. The ranking Worker only needs the
// two permanent flavor choices, not the full Pokédex and its encounter data.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import dex from '../docs/.vitepress/data/pokedex-full.json' with {type:'json'};

export function towerPreferences(){
  const flavor={辣:'atk',涩:'spa',甜:'spe',酸:'def',苦:'spd'};
  return Object.fromEntries(dex.list.map(({id,tasteRec})=>{
    const main=flavor[tasteRec.main[0]],hate=flavor[tasteRec.hate[0]];
    if(!main||!hate||main===hate)throw Error('Check Pokédex taste for '+id);
    return [id,[main,hate]];
  }));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const file=new URL('../docs/.vitepress/theme/utils/towerPriorityTaste.json',import.meta.url);
  writeFileSync(file,JSON.stringify(towerPreferences())+'\n');
}
