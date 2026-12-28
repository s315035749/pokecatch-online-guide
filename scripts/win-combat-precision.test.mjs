import assert from 'node:assert/strict';
import test from 'node:test';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {version} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {worldKey} from '../docs/.vitepress/theme/utils/worldBossBox.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};

function replay(ids,settings,seed){
  const team=ids.map((id,i)=>{
    const special=[609,55501,462,70062].includes(id);
    const taste=special?'spa':'atk',h=special?'atk':'spa';
    return {id,level:100,rank:5,shiny:true,shinyBonus:20,taste,h,up:{[taste]:25},ban:[],
      ...!i&&{source:'loan',eliteGuest:true}};
  });
  const model=prepare({mode:'elite',night:false,autoSwitch:true,seed,runs:100,team,...settings});
  const moves=[];
  model.trace=(from,to,m)=>moves.push([from.mon.id,to.mon.id,m.key]);
  return {model,moves,result:fight(model,randomStream(seed))};
}

test('a tied Cobalion burst keeps the first learned move before the accuracy roll',()=>{
  const {moves,result}=replay([609,55501,445,376,409,462],{target:638,encounter:'chroma',tier:0},556015001);
  assert.deepEqual(moves[92],[638,609,'aura-sphere']);
  assert.deepEqual([result.win,result.turns,result.steps],[true,17,88]);
});

test('an exact damage boundary keeps Tyranitar in front against Vespiquen',()=>{
  const {model,moves,result}=replay([70062,376,445,55501,248,289],{target:'sinnoh',encounter:'league',tier:5},723029001);
  const foe=model.groups[0].monsters.find(m=>m.id===416);
  const {out}=foe.options[4];
  assert.equal(out.main.move.key,'stone-edge');
  assert.equal(out.turns,Math.max(1,foe.max/(888*out.main.move.accuracy)));
  assert.deepEqual(moves[6],[248,416,'stone-edge']);
  assert.deepEqual([result.win,result.turns],[true,116]);
});

test('Box reports and world capture cannot reuse the previous combat revision',()=>{
  const old='box-team-7-open/'+db.sha256+'/'+db.version+'/'+db.build;
  assert.notEqual(version,old);
  assert.ok(version.endsWith('/'+db.sha256+'/'+db.version+'/'+db.build));
  const key=JSON.parse(worldKey({phase:'capture',revision:1,bossId:493,quality:'quick'}));
  assert.equal(key[0],version);
});
