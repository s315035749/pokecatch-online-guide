import test from 'node:test';
import assert from 'node:assert/strict';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import supplement from '../docs/.vitepress/data/elite-measured.json' with {type:'json'};
import localGame from '../docs/.vitepress/data/local-game-version.json' with {type:'json'};
import {measuredTable} from '../docs/.vitepress/theme/utils/eliteMeasured.mjs';
import {cardsFor, reviewedTable, replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {qualified} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {dexRows, dexTeam, guestSteps, syncLine} from '../docs/.vitepress/theme/utils/eliteDex.mjs';
import {source, stageTarget} from './import-elite-training.mjs';
import {pack, digest, reviewedHash} from './pack-elite-measurements.mjs';

const table = measuredTable(base, supplement);
const data = reviewedTable(table, '0.6.342');
const eq = assert.deepEqual;

test('the guide displays the reviewed training supplement without enabling cross-version replays', () => {
  const visible = reviewedTable(table, localGame.gameVersion, localGame);
  assert.ok(visible, 'the published game version must not hide every team');
  const target = stageTarget('chroma/716/0');
  const {groups,history} = cardsFor(visible,target,'small',false);
  assert.equal(groups.length,20);
  assert.equal(groups[0][0].id,1554);
  assert.equal(groups[0][0].measured,'0.6.35');
  for(const b of [...groups[0],...history.get(1554)]) {
    assert.equal(replayAvailable(visible,'0.6.351',b),false);
  }
  assert.equal(reviewedTable(base,'0.6.351'),undefined);
  assert.equal(reviewedTable({...table,training:{...table.training,sha256:'changed'}},'0.6.351'),undefined);
  assert.equal(reviewedTable(table,'0.6.352'),undefined);
});

test('public records reconstruct the signed import without a save, trial stream or cache', () => {
  assert.equal(digest(table), reviewedHash);
  eq(pack(table), supplement);
  assert.equal(base.training, undefined);
  assert.throws(() => pack({...table, training:null}), /unreviewed/);
  assert.throws(() => measuredTable(base, {...supplement, offset:0}), /dictionary/);
  assert.doesNotMatch(JSON.stringify(supplement), /"(uid|raw|sourcePath|seed|replaySeed|meta|conditionsRaw|proof)":/);
  const {groups, ...version} = data.training;
  eq(version, source);
  assert.equal(Object.keys(groups).length, 12349);
  eq(Object.keys(data.dexComparisons), ['1554']);
});

test('617 stages preserve historical selection, separate training, and keep one legacy-only roster', () => {
  const legacy = new Set(), current = new Set(), fallback = [];
  let owned = 0, teams = 0, n = 0;
  const stages = Object.keys(data.plans.small);
  assert.equal(stages.length, 617);
  for (const stage of stages) {
    const target = stageTarget(stage), repeat = stage.endsWith('/repeat');
    const {groups, history} = cardsFor(data, target, 'small', repeat);
    eq(groups.map(g=>g[0].id), data.plans.small[stage].map(g=>g[0]));
    for (const group of groups) {
      teams++;
      const id = group[0].id;
      if (!group[0].training) fallback.push([stage, id, group[0].measured]);
      for (const b of group.concat(history.get(id) ?? [])) {
        const team = b.request.team;
        const loans = team.filter(m=>m.eliteGuest);
        assert.equal(loans.length, repeat || target.encounter==='roam' ? 0 : 1);
        assert(qualified(target,b));
        assert.equal(replayAvailable(data,'0.6.342',b), !b.training);
        assert.equal(replayAvailable(data,'0.6.351',b), false);
        if (b.training) {
          current.add(b.id);
          if (!loans.length) owned++;
          n += b.n;
          const build = data.training.groups[id].builds[group.indexOf(b)];
          eq(team,build.team.map(i=>table.members[i]));
          assert.equal(b.measured, '0.6.35');
        } else {
          legacy.add(Number(String(b.id).replace(/^old-/,'')));
          assert(['0.6.341','0.6.342'].includes(b.measured));
        }
      }
    }
  }
  eq(fallback, [['chroma/649/0',1360,'0.6.341']]);
  eq([teams,current.size,owned,legacy.size,n],[12350,35562,4015,12636,14909700]);
});

test('only Xerneas 1554 max training has the complete paired grid, with a distinct owned control', () => {
  const {stage,anchor,lines} = data.dexComparisons[1554];
  eq([stage,anchor],['chroma/716/0',4]);
  const target=stageTarget(stage), {groups,history}=cardsFor(data,target,'small',false);
  const builds=groups[0], team=builds[anchor].request.team;
  eq(builds.map(b=>b.wins),[577,586,644,697,769]);
  eq(history.get(1554).map(b=>b.wins),[674,791]);
  eq(team.map(m=>m.id),[70031,376,589,289,55501,462]);
  assert(team.every(m=>m.level===100 && m.rank===5 && m.up[m.taste]===25 && !m.ban.length));
  const grid=guestSteps.map(sb=>{
    const line=syncLine(lines,sb);
    eq(dexTeam(team,data.regions,line,6).map(m=>m.shinyBonus),[sb,6,6,6,6,6]);
    return dexRows(line,target);
  });
  const points=grid.flat();
  assert(points.length===56 && points.every(p=>p.n===1000));
  eq(grid.map(col=>col.find(p=>p.passes).dex),[20,20,18,18,18,16,16]);
  eq(points.filter(p=>p.passes).length,14);
  eq(['wins','balls','stored'].map(k=>points.reduce((s,p)=>s+p[k],0)),[18121,18121,181]);
  eq([points[0].wins,points[0].balls,points[0].stored],[27,27,0]);
  eq([grid[4][5].wins,grid[4][5].passes],[498,false]);
  const line=syncLine(lines,null), control=dexRows(line,target);
  assert(dexTeam(team,data.regions,line,6).every(m=>!m.eliteGuest));
  eq(control.filter(r=>r.passes).map(p=>p.wins),[637,769]);
  eq(dexRows(line,target,true)[0].wins,0);
});
