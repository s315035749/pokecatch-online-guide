import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {simulatorImport} from './simulator-snapshot.mjs';
import {chapterArchive,validateReferenceInputs,checkGymTrace} from './win-battle-source.mjs';
import {usesActiveRage} from './win-battle-rules.mjs';
import previous from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import rules from '../docs/.vitepress/data/simulator/win-rules.json' with {type:'json'};
import targets from '../docs/.vitepress/data/simulator/win-targets.json' with {type:'json'};
import box from '../docs/.vitepress/data/simulator/box-rules.json' with {type:'json'};
import ref from '../docs/.vitepress/data/simulator/win-reference.json' with {type:'json'};
import wild from '../docs/.vitepress/data/simulator/elite-wild.json' with {type:'json'};
import meta from '../docs/.vitepress/data/simulator/meta.json' with {type:'json'};
import dex from '../docs/.vitepress/data/simulator/pokemon-index.json' with {type:'json'};

const current={version:'0.6.41',build:'8d943327fc',sha256:'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9'};
const hook=registerHooks({resolve(s,ctx,next){return next(simulatorImport(s,ctx.parentURL)??s,ctx);}});
const {compatibleTables,available,challengeStage,battlePlan,defaultMember,bossOnly}=
  await import('../docs/.vitepress/theme/utils/winModes.mjs?simulator');
const {prepare}=await import('../docs/.vitepress/theme/utils/winRate.mjs?simulator');
hook.deregister();
const team=[defaultMember(7)];

test('The 0.6.41 simulator loads all seven inputs and rejects a stale ability or source',()=>{
  for(const {version,build,sha256} of [targets,rules,ref,box,wild.game])assert.deepEqual({version,build,sha256},current);
  assert.deepEqual([meta.gameVersion,meta.build],[current.version,current.build]);
  assert.equal(Object.keys(dex).length,910);
  for(const [id,unit] of Object.entries(rules.stats))assert.deepEqual(unit.types,dex[id].types);
  assert.equal(Object.keys(rules.moves).length,686);
  validateReferenceInputs(current,targets,rules,box);
  assert.equal(usesActiveRage(current),true);
  const tables=[targets,rules,ref,box];
  assert.ok(compatibleTables(...tables));
  for(const i of tables.keys())assert.equal(compatibleTables(...tables.with(i,previous)),false);
  for(const key of Object.keys(current)){
    const wrong={[key]:previous[key]};
    assert.equal(usesActiveRage({...current,...wrong}),false);
    assert.equal(compatibleTables(...tables.map(t=>({...t,...wrong}))),false);
  }
  for(const key of ['activeRage','jointSwitch']){
    const stale={...rules,battle:{...rules.battle,[key]:false}};
    assert.equal(compatibleTables(targets,stale,ref,box),false);
    assert.throws(()=>validateReferenceInputs(current,targets,stale,box),/rage|party/);
  }
  assert.ok(bossOnly);
  assert.equal(Object.keys(wild.zones).length,19);
  for(const id of Object.keys(wild.zones))assert.throws(()=>prepare({mode:'elite',encounter:'zone',target:+id,tier:0,night:false,team,zoneApproach:true}),/approach/);
});

test('Only signed archived chapter samples may accompany matching new controls',()=>{
  assert.deepEqual(chapterArchive(current,previous).source,rules.chapterArchive);
  assert.throws(()=>chapterArchive(current,{...previous,chapterRoutes:{}}),/archive/);
  assert.equal(targets.chapters.length,102);
  assert.equal(targets.gyms.length,97);
  for(const ch of targets.chapters)assert.deepEqual(rules.chapterRoutes[ch.id],previous.chapterRoutes[ch.id]);
  for(const gym of targets.gyms)checkGymTrace(gym,rules,ref.hp[gym.id]);
  assert.deepEqual(ref.samples.map(s=>s.runs),[100,100,100,100,100,100]);
  assert.deepEqual(ref.samples.map(s=>s.wins),[3,0,14,0,0,92]);
});

test('Drive-specific shiny powers agree in the editor and the transferred Box request, without a drive ladder',()=>{
  for(const id of [64901,64902,64903,64904]){
    const boss=available.zone.find(z=>z.id===id);
    assert.deepEqual(challengeStage(boss,0),{mode:'zone',tier:0});
    for(let n=1;n<=5;n++)assert.equal(challengeStage(boss,n),null);
    assert.deepEqual(challengeStage(boss,6),{mode:'chroma',tier:0});
    const q={team,target:id,night:false,tier:0};
    const left=battlePlan({...q,mode:'chroma'});
    const right=battlePlan({...q,mode:'elite',encounter:'chroma'});
    assert.deepEqual(left.groups,right.groups);
    const [g]=left.groups;
    assert.equal(g.team[0].id,id);
    assert.ok(g.team[0].shiny);
    assert.equal(g.power,id===64901?0.719862:1.357502);
    assert.throws(()=>battlePlan({...q,mode:'elite',tier:5}),/encounter/);
  }
});

test('Deoxys form overrides, fixed night and psychic field survive stage selection',()=>{
  for(const [forme,power] of [[386,2.048244],[38602,5.152648],[38603,3.7745399999999996]]){
    const [g]=battlePlan({mode:'elite',encounter:'chroma',target:386,tier:0,team,forme}).groups;
    assert.equal(g.power,power);
    assert.equal(g.team[0].id,forme);
  }
  assert.equal(battlePlan({mode:'elite',target:484,tier:5,night:false,team}).night,true);
  const y=battlePlan({mode:'elite',target:71502,tier:3,team});
  assert.deepEqual(y.weatherDamage,{psychic:1.1,bug:0.75,ghost:0.75});
  assert.equal(y.groups[0].power,0.77);
});
