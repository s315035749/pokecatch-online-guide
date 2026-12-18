import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCoverage, summarize, certifyCalibration} from './publish-capture-0247.mjs';

// Synthetic IDs isolate the release gate from the large, local simulation archives.
function fixture() {
  const group = (mode,n) => Array.from({length:n}, (_,i) => ({mode,key:mode+'-'+(100+i),spec:{foeId:100+i}}));
  const jobs = [...group('normal',67), ...group('shiny',69), ...[73811,73801].map(foeId =>
    ({mode:'shiny',key:'shiny-'+foeId,spec:{foeId}}))];
  const audit = n => ({verified:n,results:jobs.slice(0,n).map(({key})=>({key})),blocked:jobs.slice(n)});
  const roam = jobs.slice(0,8), base = audit(128), duel = audit(136);
  base.results = duel.results.slice(8); base.blocked = [...roam, ...duel.blocked];
  return {jobs,base,duel,roam};
}

test('release requires disjoint results and exactly the two missing raids, even with matching counts', () => {
  const {jobs,base,duel,roam} = fixture();
  assert.equal(validateCoverage(jobs,base,duel,roam).size,136);
  const duplicate = structuredClone(duel);
  duplicate.results[1] = duplicate.results[0];
  assert.throws(() => validateCoverage(jobs,base,duplicate,roam), /Duplicate or missing/);
  const swapped = structuredClone(duel);
  [swapped.results[20],swapped.blocked[0]] = [swapped.blocked[0],swapped.results[20]];
  assert.throws(() => validateCoverage(jobs,base,swapped,roam));
  const changed = structuredClone(duel);
  changed.results[30].teams = 99;
  assert.throws(() => validateCoverage(jobs,base,changed,roam));
});

test('a partial archive cannot be certified, and an unstarted battle is not a zero-win result', () => {
  const {jobs,duel} = fixture();
  const state = {current:{jobs},index:new Set(duel.results.map(r => r.key)),h:{candidates:new Map()},rh:{candidates:new Map()}};
  const data = {version:'0.6.247',normal:{},shiny:{}};
  for (const [i,job] of jobs.entries()) {
    const count = [1762,72,11,14][[0,130,136,137].indexOf(i)] ?? 0;
    (i>=130 ? state.rh : state.h).candidates.set(job.key,new Array(count));
    data[job.mode][job.spec.foeId] = {gameVersion:data.version,foeId:job.spec.foeId,bossHp:100,
      trials:100,captureUnion:true,squads:[],union:{key:job.key,teams:0,variants:0,displayVariants:0,peak:79,
        regular:{battles:100},preferred:{battles:100},history:{tested:count,battles:100*count}}};
  }
  assert.equal(summarize(state,data).branches,276);
  const last = data.shiny[73801];
  delete data.shiny[73801];
  assert.throws(() => summarize(state,data));
  data.shiny[73801] = last;
  last.union.history.tested--;
  assert.throws(() => summarize(state,data), /incomplete history/);
  last.union.history.tested++;
  last.bossHp = 0;
  assert.throws(() => summarize(state,data), /invalid HP/);
  last.bossHp = 100;
  last.union.preferred.battles = 0;
  assert.throws(() => summarize(state,data), /preferred/);
  for (const job of jobs.slice(-8)) delete data.shiny[job.spec.foeId];
  assert.equal(summarize(state,data,true).targets,130);
  assert.throws(() => summarize(state,data));
});

test('calibration checks every raid even if aggregate counts look correct', () => {
  const {jobs} = fixture(), patch = {jobs:jobs.slice(-8)};
  const controls = patch.jobs.slice(0,6);
  const rh = {candidates:new Map(controls.map(({key}, i) => [key, Array([4,16,21,16,12,3][i])]))};
  const byKey = Object.fromEntries(controls.map(({key}) => {
    const n = rh.candidates.get(key).length;
    return [key,{matched:100*n,trials:100*n,wins:75*n}];
  }));
  const fixed = {revision:'a'.repeat(64), branches:Object.fromEntries(patch.jobs.map(j=>[j.key,{}])),
    calibration:{bosses:6,trials:7200,matched:7200,wins:5400,byKey}};
  certifyCalibration({patch,rh},fixed);
  const omitted = structuredClone(fixed);
  delete omitted.branches[controls[0].key];
  assert.throws(() => certifyCalibration({patch,rh},omitted));
  const [first,second] = Object.values(byKey);
  first.matched--; second.matched++;
  assert.throws(() => certifyCalibration({patch,rh},fixed), /replay mismatch/);
  first.matched++; second.matched--;
  fixed.calibration.wins--;
  assert.throws(() => certifyCalibration({patch,rh},fixed));
  fixed.calibration.wins++;
  fixed.revision = '';
  assert.throws(() => certifyCalibration({patch,rh},fixed));
});
