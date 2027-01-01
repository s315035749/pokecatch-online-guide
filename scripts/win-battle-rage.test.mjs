import test from 'node:test';
import assert from 'node:assert/strict';
import {combatRules} from './win-battle-rules.mjs';
import {validateReferenceInputs} from './win-battle-source.mjs';
import {rageGain} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import published from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import underground from '../docs/.vitepress/data/ug-box-model.json' with {type:'json'};

const current={version:'0.6.401',build:'facbf5cb7b',sha256:'95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'};
const archived={version:'0.6.342',build:'89eb0ac82c',sha256:'9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'};
function rules(identity){
  const CONFIG={VERSION:identity.version,TEAM_SIZE:6,COINS:{},ELITE:{},UNDERGROUND:{},WEATHER:{TYPES:{}},BOSS_STATUS:{},
    LEGEND_ZONE:{RAGE:8,RAGE_TEAM:true}};
  return combatRules({CONFIG,BUILD:identity.build,Game:{DEX:{}},MOVES:{},WEATHER:{}},identity);
}

test('The verified boss rule is independent of the historical team scaling flag',()=>{
  const live=rules(current);
  assert.equal(live.rageTeam,true);
  assert.equal(live.battle.activeRage,true);
  for(const other of [archived,underground.rules,{...current,sha256:archived.sha256},
    {...current,version:archived.version},{...current,build:archived.build}]){
    const old=rules(other);
    assert.equal(old.rageTeam,true);
    assert.equal(Object.hasOwn(old.battle,'activeRage'),false);
  }
});

test('Only living active fighters count, with both caps and unscaled bosses preserved',()=>{
  const live=rules(current);
  assert.deepEqual([0,1,2,3,4,5,6,7].map(n=>rageGain(live,6,n)),[6,6,3,2,1.5,1.2,1,1]);
  assert.equal(rageGain({...live,rageTeam:false},3,1),1);
  assert.equal(rageGain({...live,battle:undefined},3,1),2);
});

test('Archive and standalone underground retain their own denominators across calls',()=>{
  const live=rules(current),old=rules(archived);
  for(const rule of [old,underground.rules]){
    assert.equal(rageGain(rule,6,2),1);
    assert.equal(rageGain(live,6,2),3);
    assert.equal(rageGain(rule,3,2),2);
  }
});

test('Losing one of three active fighters advances the next burst by one hit',()=>{
  const burstAt=db=>{
    let rage=0;
    return [2,2,2,2].findIndex(active=>(rage+=rageGain(db,3,active))>=db.rage-1e-9)+1;
  };
  assert.equal(burstAt(rules(current)),3);
  assert.equal(burstAt(rules(archived)),4);
});

test('A legacy reference cannot inherit the new flag, even with matching table signatures',()=>{
  const targets={...archived,gyms:[{id:1}],chapters:[{id:1}]};
  const old={...archived,...rules(archived),chapterRoutes:{1:Array.from({length:12},()=>[['gym']])}};
  validateReferenceInputs(archived,targets,old,archived);
  old.battle.activeRage=true;
  assert.throws(()=>validateReferenceInputs(archived,targets,old,archived),/rage/i);
});

test('The installed public rules match the ability of their signed source',()=>{
  const expected=published.sha256===current.sha256;
  assert.equal(published.battle?.activeRage??false,expected);
  assert.equal(rageGain(published,6,2),expected?3:1);
});
