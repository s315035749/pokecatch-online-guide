// Publish only the training-matched team configuration, independently of the sealed route data.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { getTasteProfile, buildTasteObject } from '../../sim/core/taste-config.mjs';
const source = name => new URL('../docs/.vitepress/data/' + name, import.meta.url);
const read = url => JSON.parse(fs.readFileSync(url, 'utf8').replace(/^\uFEFF/, ''));
const route = read(source('underground-daily-batches.json'));
const proof = read(new URL('./ug-daily-fixtures/ug232-expansion-eligibility.json',import.meta.url));
const holdout = read(new URL('./ug-daily-fixtures/ug232-holdout-701-732.json',import.meta.url));
const dex = new Map(read(source('pokedex-full.json')).list.map(x => [x.id, x]));
const cert = route.certificate;
assert.equal(proof.build, route.build);
assert.equal(holdout.build, route.build);
const ids = [...new Set(Object.values(route.profiles).flatMap(p=>p.teams.flatMap(t=>t.ids)))].sort((a,b)=>a-b);
const members = Object.fromEntries(ids.map(id => {
  const taste = buildTasteObject(id, dex, 5, {mode:'ug'});
  const pref = getTasteProfile(id, dex, {level:5,mode:'ug'});
  if (proof.mons[id]) assert.deepEqual(proof.mons[id].taste, taste);
  return [id,{shiny:cert.shiny && !cert.nonShinyExceptions.includes(id), flavor:taste ? pref.flavorZh : null, hate:taste ? pref.hateZh : null}];
}));
for(const p of Object.values(route.profiles)) for(const t of p.teams){
  const match=holdout.entries.find(x=>x.j===t.j&&x.ids.join()===t.ids.join());
  assert.ok(match, t.id);
  assert.equal(match.rows.length, t.holdout.runs);
  assert.equal(+((match.rows.reduce((sum,r)=>sum+r[5],0))/match.rows.length).toFixed(1), t.holdout.meanFloor);
  assert.ok(match.rows.every(r=>r[5]>=t.fromFloor-1));
}
const out=JSON.stringify({build:route.build,trainingHash:cert.trainingHash,rank:cert.rank,level:cert.level,shinyDex:cert.shinyDex,members},null,2)+'\n';
const path=source('underground-daily-loadouts.json');
if(process.argv.includes('--write')) fs.writeFileSync(path,out);
else assert.equal(fs.readFileSync(path,'utf8'),out);
console.log(`${ids.length} loadouts checked against sealed model (${Object.keys(proof.mons).length} native taste proofs available)`);
