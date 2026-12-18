// node site/scripts/publish-raid-repeat.mjs kyogre-0247-research
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createEngine } from '../../sim/core/engine.mjs';
import { summarizeHoldouts, dataPath, readData, signature, wilson } from './raid-repeat.mjs';
import { restrictedMisses } from './raid-restrictions.mjs';
import { validateMegaRaids } from './validate-mega-raid-challenges.mjs';
import { auditBoss } from './audit-raid-union.mjs';
import { readCorePool } from './elite-core-preference.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const names = { water:'水', psychic:'超能力', dragon:'龙', rock:'岩石', ground:'地面', flying:'飞行', fire:'火', fairy:'妖精', fighting:'格斗' };
export function firstReward(g, foeId) {
  const { LegendZones: zones } = g;
  assert.equal(zones.eliteReward(1, foeId), 'gem');
  const [type, tier] = zones.eliteGem(foeId, 1).split(':');
  assert.equal(tier, '4');
  assert(names[type], 'Unknown Supreme Gem type: ' + type);
  return { kind:'gem', type, zh:names[type] + '属性至尊宝石', en:type[0].toUpperCase() + type.slice(1) + ' Supreme Gem' };
}
export function raidOrder(g) {
  const ids = [...g.MegaRaid.BOSSES];
  const first = ids.indexOf(73821);
  assert(first >= 0 && new Set(ids).size === 8 && ids.length === 8);
  return ids.slice(first).concat(ids.slice(0,first));
}
export const variants = bucket => bucket.squads.flatMap(s => s.variants.map(v => ({...v, ids:v.orderIds ?? s.ids})));
export function checkStages(row, id, build) {
  assert.equal(row.foeId,id);
  assert.equal(row.build,build);
  const { capture, elite1 } = row;
  assert.equal(capture.elite,1);
  assert.equal(capture.repeat.build,build);
  assert.equal(capture.repeat.version,'0.6.247');
  assert.equal(capture.repeat.catchRate,0.01);
  assert.equal(capture.repeat.minRate,80);
  assert.equal(elite1.elite,1);
  assert(!elite1.repeat && elite1 !== capture);
  const rows=variants(capture);
  assert.equal(new Set(rows.map(signature)).size, rows.length);
  assert.equal(capture.repeat.union.combined.variants,rows.length);
  assert.equal(capture.repeat.union.combined.teams,capture.squads.length);
  for(const v of rows){
    const {wins,n,ci95}=v.evidence;
    assert(n>=10000 && Number.isInteger(wins) && v.winRate===100*wins/n);
    assert.deepEqual(ci95,wilson(wins,n));
    assert(ci95[0]>=capture.repeat.minRate);
    assert(!v.ids.includes(id));
  }
  if(rows.length)assert.equal(capture.minCostScore,Math.min(...rows.map(r=>r.costScore)));
  const first=variants(elite1);
  assert(first.length && first.every(v=>v.winRate>1 && v.winRate<=100));
  assert.equal(elite1.minCostScore,Math.min(...first.map(r=>r.costScore)));
}
export function assemble(source,results,engine) {
  const g=engine.g,build=engine.manifest.build;
  assert.equal(build,'c3fc96bd86');
  assert.equal(g.CONFIG.VERSION,'0.6.247');
  assert.equal(g.CONFIG.ELITE.OVER,0.1);
  assert.equal(g.CONFIG.ELITE.CHROMA.CATCH,0.01);
  const data=structuredClone(source), order=raidOrder(g);
  assert.deepEqual(data.bosses.map(b=>b.foeId),[...g.MegaRaid.BOSSES]);
  for(const id of order){
    const boss=data.bosses.find(b=>b.foeId===id);
    const row=results.get(id);
    assert(row,'Missing completed stage results for #'+id);
    checkStages(row,id,build);
    boss.capture=row.capture;
    boss.elites[1]=row.elite1;
    boss.eliteReward=firstReward(g,id);
    for(const tier of [2,3,4,5])assert.deepEqual(boss.elites[tier],source.bosses.find(b=>b.foeId===id).elites[tier]);
  }
  data.build=build;
  data.gameVersion=g.CONFIG.VERSION;
  data.totalBuckets=data.bosses.length*5;
  data.totalCaptureBuckets=data.bosses.length;
  data.rules.elite='普通捕获：击败率目标至少 80%，每次击败后有 1% 概率捕获，可离线重复挑战。捕获后解锁精英 I。精英 I、II、IV、V 首通奖励对应属性至尊宝石，III 解锁边框，V 后解锁异色挑战。普通捕获和精英 I 均按精英 I 参数战斗，无阶级光环，超过 R1 的阶级收益只计 10%。精英首通按培养成本排序，100 场至少 2 胜。';
  return data;
}
export function verifyBattleChecks(check,engine){
  const {g,manifest}=engine;
  assert.equal(check.build,manifest.build);
  assert.equal(check.version,g.CONFIG.VERSION);
  assert.equal(check.passed,true);
  assert.equal(check.over,0.1);
  assert.equal(check.capture.mcap,true);
  assert.equal(check.capture.elite,1);
  assert.equal(check.capture.startZone,7);
  assert.equal(check.capture.catchRate,g.CONFIG.ELITE.CHROMA.CATCH);
  assert.equal(check.elite1.startZone,1);
  assert.equal(check.elite1.reward,'gem');
  assert.equal(check.bosses.length,8);
  for(const id of raidOrder(g)){
    const b=check.bosses.find(item=>item.foeId===id);
    assert(b?.passed && b.elite===1 && b.rank===1 && b.aura===false,'Invalid battle check for #'+id);
    const knobs=g.LegendZones.eliteKnobs(id,id,1,0);
    assert.equal(b.hpPower,knobs.hp);
    assert.equal(b.power,knobs.power);
    assert(b.trials.length && b.trials.every(t=>t.bossHp===b.hp));
    for(const t of b.trials.filter(t=>t.cleared))assert.equal(t.gem,g.LegendZones.eliteGem(id,1));
  }
}
export async function publish(dir){
  const read=n=>JSON.parse(fs.readFileSync(path.join(dir,n+'.json'),'utf8'));
  const original=fs.readFileSync(dataPath);
  const source=readData();
  const shiny=new URL('../docs/.vitepress/data/legend-capture-challenges.json',import.meta.url);
  const previous=sha(fs.readFileSync(shiny));
  const engine=await createEngine({autoUpdate:false,indexStoryForSimulation:true});
  engine.g.Game.load();
  verifyBattleChecks(read('engine-check'),engine);
  const results=new Map();
  for(const id of raidOrder(engine.g)){
    const row=read(String(id));
    const evidence=read(id+'/evidence');
    assert.equal(evidence.build,engine.manifest.build);
    assert.equal(evidence.foeId,id);
    const lanes=evidence.categories;
    assert.equal(new Set(lanes.map(c=>c.lane)).size,12,'Incomplete restriction measurements');
    const summary=summarizeHoldouts({cfg:row.capture.repeat,g:engine.g},lanes,evidence.capture);
    assert.deepEqual(summary.categories,lanes,'Restriction measurements changed for #'+id);
    row.capture.repeat.misses=restrictedMisses(summary.categories);
    results.set(id,row);
  }
  const data=assemble(source,results,engine);
  const stats=validateMegaRaids(data,engine.g);
  // Verify the actual seed windows, orders and search sources before replacing the site data.
  const core=readCorePool();
  for(const boss of data.bosses) auditBoss(dir,boss,engine.g,core);
  if(JSON.stringify(data)!==JSON.stringify(source))data.generatedAt=new Date().toISOString();
  const dest=fileURLToPath(dataPath),tmp=dest+'.'+process.pid+'.part';
  assert.equal(sha(fs.readFileSync(shiny)),previous);
  assert(fs.readFileSync(dataPath).equals(original),'Stage source changed during assembly');
  if(!source.bosses.find(b=>b.foeId===73821).capture){
    const backup=path.join(dir,'before-publish.json');
    if(!fs.existsSync(backup))fs.writeFileSync(backup,original,{flag:'wx'});
    else assert(fs.readFileSync(backup).equals(original),'Earlier source snapshot differs');
  }
  fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx'});
  try {
    assert(fs.readFileSync(dataPath).equals(original),'Concurrent data change');
    fs.renameSync(tmp,dest);
  } finally {if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
  assert.equal(sha(fs.readFileSync(shiny)),previous);
  console.log(JSON.stringify({stats,shiny:previous,stages:data.bosses.map(b=>[b.foeId,b.eliteReward.type,b.capture.squads.length,variants(b.capture).length,b.capture.minCostScore,b.elites[1].minCostScore])}));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)await publish(process.argv[2]??'kyogre-0247-research');
