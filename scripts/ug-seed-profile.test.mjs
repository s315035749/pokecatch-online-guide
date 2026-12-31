import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rules,targets,box,validProfile} from '../docs/.vitepress/theme/utils/ugBoxModel.mjs';
import {seedUnits} from '../docs/.vitepress/theme/utils/ugSeedEngine.mjs';
import {completeLoot640} from '../docs/.vitepress/theme/utils/undergroundLootTables.mjs';
import previous from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import oldBox from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import oldRules from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import {unit} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {sameBuild} from '../docs/.vitepress/theme/utils/winModes.mjs';

test('Box combat tables are independently signed, leaving the shared profile intact',()=>{
  const profile={rules,targets,box};
  assert.ok(validProfile(profile));
  assert.ok(sameBuild);
  for(const [key,value] of Object.entries(profile)){
    for(const field of ['version','build','sha256'])
      assert.equal(validProfile({...profile,[key]:{...value,[field]:'other'}}),false);
  }
  assert.ok(completeLoot640(targets.underground.loot));
  assert.equal(targets.underground.loot.items.filter(x=>x.g).length,11);
  const strip=({loot,...rest})=>rest;
  assert.deepEqual(strip(previous.underground),strip(targets.underground));
  for(const k of ['base','startBonus'])assert.deepEqual(previous.underground.loot[k],targets.underground.loot[k]);
  for(const k of ['types','dexMax','dexSteps','tasteCap'])assert.deepEqual(previous[k],targets[k]);
  for(const k of Object.keys(oldBox))if(!['version','build','sha256'].includes(k))assert.deepEqual(box[k],oldBox[k]);
  for(const k of ['stats','moves'])assert.deepEqual(Object.keys(rules[k]).sort(),Object.keys(oldRules[k]).sort());
  const p={id:716,level:100,rank:5,source:'box'};
  const move=m=>m.moves.find(x=>x.key==='geomancy').power;
  assert.equal(move(seedUnits([p]).allies[0]),130);
  assert.equal(move(unit(p,0,oldRules.hpBoost)),oldRules.moves.geomancy.power);
});

test('R5 starter and reserve each receive the roster bonus exactly once',()=>{
  const mon=id=>({id,level:100,rank:5,source:'box',shiny:false});
  for(const bonus of [.01,.02,.17,.20]){
    const {allies,faces}=seedUnits([mon(493)],{bonus,faces:[mon(49301)]});
    for(const m of [allies[0],faces[0]]){
      for(const [k,v] of Object.entries(rules.stats[m.id].base)){
        const raw=2*v+(k==='hp'?110:5);
        assert.equal(m.stats[k],Math.floor(raw*((1+bonus)*rules.rank**5)));
      }
    }
  }
});
