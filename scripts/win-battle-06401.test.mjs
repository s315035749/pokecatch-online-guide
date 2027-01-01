import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {battlePaths,validatedConfig,validateReferenceInputs,checkGymTrace} from './win-battle-source.mjs';
import {storyTables,routesPerChapter,runsPerCase,referenceCases} from './win-battle-tables.mjs';
import {referenceFeatures} from './reference-build.mjs';

const current={version:'0.6.401',build:'facbf5cb7b',sha256:'95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'};
const previous={version:'0.6.40',build:'4e68b45bee',sha256:'279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b'};
const manifest={appUrl:'app',zhUrl:'zh',enUrl:'en'};
function fixture(identity){
  const CONFIG={VERSION:identity.version,POWER_HP:{eruption:{user:true}},ELITE:{CHROMA:{STAT:.15}}};
  const mon={id:491,stats:{hp:70},types:['dark'],learn:[[28,'dark-void']],bst:600};
  const g={CONFIG,Game:{DEX:{491:{...mon,learnAll:mon.learn}}}};
  const meta={gameVersion:identity.version,build:identity.build};
  const data=structuredClone({extracted:CONFIG,meta,rawMeta:{...meta,sources:manifest},dex:[mon],index:{491:{types:mon.types,bst:mon.bst}}});
  return {g,data,check:()=>validatedConfig(g,identity,manifest,data)};
}

test('Staging has a separate cache, extracted data, synced labels and output',()=>{
  const paths=battlePaths({LOCAL_GAME_CACHE_DIR:'in/cache',WIN_DATA_DIR:'raw-root',WIN_SITE_DATA_DIR:'sync',WIN_OUTPUT_DIR:'staged'});
  assert.deepEqual(paths,{cacheDir:resolve('in/cache'),dataDir:resolve('raw-root'),siteDir:resolve('sync'),outDir:resolve('staged')});
  assert.equal(battlePaths({}).outDir,battlePaths({}).siteDir);
});

for(const identity of [previous,current]){
  test(identity.version+' uses the signed config even when extracted.VERSION is current',()=>{
    const {g,data,check}=fixture(identity);
    assert.ok(referenceFeatures(identity).tradeMarket);
    assert.equal(check(),g.CONFIG);
    data.extracted.ELITE.CHROMA.STAT=.1;
    assert.throws(check,/Re-extract/);
    delete data.extracted.POWER_HP;
    assert.throws(check,/Re-extract/);
  });
}

test('Reject stale sources, base stats, effective moves and an outdated site index',()=>{
  for(const change of [d=>d.rawMeta.sources.zhUrl='other',d=>d.dex[0].stats.hp++,d=>d.index[491].bst--,
    d=>d.dex[0].learn[0][1]='hypnosis',d=>d.dex.push(d.dex[0]),d=>d.meta.build=previous.build]){
    const {check,data}=fixture(current);
    change(data);assert.throws(check,/Re-extract|differ/);
  }
  assert.throws(()=>referenceFeatures({...current,sha256:previous.sha256}),/Unknown reference/);
});

test('Old snapshots without HP rules retain the original serialized configuration',()=>{
  const {check,data,g}=fixture({version:'0.6.342',build:'89eb0ac82c'});
  delete g.CONFIG.POWER_HP;delete data.extracted.POWER_HP;
  assert.equal(check(),data.extracted);
  data.meta.build=current.build;
  assert.throws(check,/differ/);
});

test('Stale badge multipliers and event auras fail before sampling',()=>{
  const STORY={CHAPTERS:[{steps:[{kind:'gym',power:1.05}]}],REGIONS:[]};
  const g={STORY,Events:{LEGENDS:[{id:146,power:1}]}};
  const story=structuredClone(STORY);
  story.CHAPTERS[0].steps[0].power=.84;
  assert.throws(()=>storyTables(g,{POWER_HP:{}},{},story,g.Events.LEGENDS),/story or event/);
  assert.throws(()=>storyTables(g,{POWER_HP:{}},{},STORY,[]),/story or event/);
});

test('All three input tables and twelve populated routes are required before the reference stage',()=>{
  const targets={...current,gyms:[{id:1}],chapters:[{id:1}]};
  const routes=Array.from({length:routesPerChapter},()=>[['gym',0,1,[[74,14,159]]]]);
  const rules={...current,battle:{activeRage:true},rageTeam:true,powerHp:{},chapterRoutes:{1:routes}};
  assert.equal(routesPerChapter,12);
  assert.equal(referenceCases.length*runsPerCase,600);
  validateReferenceInputs(current,targets,rules,current);
  // A pre-fix rule file has the same upstream hashes and RAGE_TEAM setting.
  assert.throws(()=>validateReferenceInputs(current,targets,{...rules,battle:{}},current),/rage/i);
  assert.throws(()=>validateReferenceInputs(current,targets,{...rules,battle:{activeRage:false}},current),/rage/i);
  for(const which of [0,1,2]){
    const tables=[targets,rules,current];tables[which]={...tables[which],sha256:previous.sha256};
    assert.throws(()=>validateReferenceInputs(current,...tables),/mismatch/);
  }
  routes[1]=[];
  assert.throws(()=>validateReferenceInputs(current,targets,rules,current),/Missing sampled/);
  delete rules.chapterRoutes;
  assert.throws(()=>validateReferenceInputs(current,targets,rules,current),/Missing sampled/);
});

test('Opening HP must agree with the route in every slot and every sample',()=>{
  const gym={id:37,team:[[327,37],[288,37]]};
  const routes=Array.from({length:routesPerChapter},()=>[['gym',0,1.05,[[327,37,212],[288,37,247]]]]);
  const rules={chapterRoutes:{37:routes}};
  checkGymTrace(gym,rules,[212,247]);
  assert.throws(()=>checkGymTrace(gym,rules,[169,197]),/chapter 37/);
  routes.at(-1)[0][3].reverse();
  assert.throws(()=>checkGymTrace(gym,rules,[212,247]),/chapter 37/);
});
