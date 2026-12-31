// Audited, mutually exclusive loan cards. No engine or screen results are loaded.
import assert, { deepStrictEqual as same } from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { bind } from './build-elite-full.mjs';
import { readStage } from '../docs/.vitepress/theme/utils/eliteFull.mjs';
import { winBand } from '../docs/.vitepress/theme/utils/eliteWinBands.mjs';
import { eligibleTraining } from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';
import { qualified } from '../docs/.vitepress/theme/utils/eliteCore.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const json = file => JSON.parse(readFileSync(file));
function bytes(file, expected) {
  const raw = readFileSync(file);
  same(sha(raw), expected, file);
  return raw;
}
const signed = (file, expected) => JSON.parse(bytes(file, expected));
const data = resolve(import.meta.dirname, '../docs/.vitepress/data');
const manifest = json(join(data, 'elite-full.json'));
const game = { measured: manifest.version, build: manifest.build, app: manifest.app };

function regular(base, index, entry, proof) {
  const {stage, group, binding, key} = entry;
  const {receipt} = proof;
  const shard = index.shards.find(s => s.stage === stage);
  const meta = signed(join(base, shard.file), shard.sha256);
  function table(name) {
    const rel = dirname(shard.file) + '/' + name + '.json';
    return signed(join(base, rel), meta.files[rel]);
  }
  const b = table('bindings')[binding];
  const detail = table('details').find(d => d.key === key);
  const build = bind(table('rows')[binding], b, detail, stage, binding);
  same([meta.gate.scope, meta.gate.requires, meta.replay, meta.night],
    [entry.environment, entry.requires, false, false]);
  same([b.group, b.key, b.signature, b.uids, b.card, build.source, build.extra],
    [group, key, entry.signature, receipt.uids, receipt.guest, 'original', []]);

  // The binding signs the entire decoded record, including its initial state and signed turn counts.
  const gz = name => JSON.parse(gunzipSync(bytes(join(base, name), b.files[name])));
  const run = gz(b.evidence);
  same(digest(run), b.signature);
  const {v} = gz(run.cal).rows[0];
  // F121's calibration treats an absent weather effect as clear.
  same([v.weather ?? 'clear', v.weatherDamage], [meta.gate.weather, meta.gate.weatherDamage]);
  same([v.entered, v.exit, v.legs[0].order[0], v.legs[0].ids, v.panel[0].sb, {[v.legs[0].order.join('')]:1}],
    [true, false, run.lead, [meta.gate.id], b.card.sb, b.orders]);
  same(v.panel.map(m => [m.uid,m.id,m.level,m.bonus,m.rank,m.ban,m.taste?.n ?? 0]),
    run.team.map((m,i) => [b.uids[i],m.id,100,m.shinyBonus,m.rank,m.ban,m.feeds]));
  same([run.p.key, run.stage, run.team, run.bill.cost, run.lead, run.seed, run.meta.uids],
    [key, stage, receipt.team, entry.cost, entry.lead, receipt.firstSeed, b.uids]);
  same(run.initial.eventTeams[run.meta.key], b.uids);
  assert(run.initial.autoSwitch);
  const raw = Buffer.from(run.raw, 'base64');
  same(raw.length, 2 * build.n);
  let wins = 0, turns = 0;
  for (let i = 0; i < raw.length; i += 2) {
    const count = raw.readInt16LE(i);
    assert(count !== 0);
    if (count > 0) { wins++; turns += count; }
  }
  same([wins, turns, run.n, run.team, run.meta.card], [build.wins, build.turns, 1000, build.request.team, b.card]);
  return build;
}

function capture(base, record, sources) {
  const {d, stage, group, team, uids, cost, lead, guest, extras} = record;
  const file = name => join(base, name);
  const prior = name => signed(file(name), sources['worktrees/elite-start-f139/research/elite-start-f139/.local/hold01/' + name]);
  const {freeze, seal} = prior('frozen.json');
  const plan = freeze.plans.find(p => p.v.group === group);
  same([freeze.game, plan.v.stage, plan.v.target.night, plan.v.target.at, plan.v.oldOrder, plan.v.cost],
    [game, stage, true, record.time, d.firstOrder, cost]);
  const setup = prior(group + '-setup.json');
  const done = signed(file(group + '-done.json'), record.doneSha);
  same([digest(freeze), done.seal, done.result, plan.v.identity, digest(setup), digest(setup.initial)],
    [seal, seal, d, d.identity, d.setupSha, d.initial]);
  same([setup.team, setup.meta.card, setup.initial.eventTeams[setup.meta.key], setup.initial.autoSwitch],
    [team, guest, uids, true]);
  same([stage, group, record.gate.requires, extras, guest.id, guest.sb],
    ['chroma/717/0', 1603, ['elite/717/5', 'normal/717'], [409], 181, 8]);
  assert(plan.first > freeze.previousEnd && new Set(uids).size === 6);
  let n = 0, wins = 0, turns = 0, catches = 0;
  for (const [name, hash] of Object.entries(d.signed)) {
    for (const line of bytes(file(name), hash).toString().trim().split('\n')) {
      const trial = JSON.parse(line);
      assert(trial.entered && !trial.exit && trial.win !== trial.loss);
      same([trial.seed, trial.legs[0].ids, trial.legs[0].order.join(''), trial.bossSb],
        [plan.first + n++, [717], d.firstOrder, 15]);
      same([trial.weather ?? 'clear', trial.weatherDamage], [plan.v.target.weather, plan.v.target.weatherDamage]);
      same(trial.panel.map(m => [m.uid, m.id, m.level, m.rank, m.bonus, m.ban, m.taste.n]),
        team.map((m,i) => [uids[i], m.id, m.level, m.rank, m.shinyBonus, m.ban, m.feeds]));
      same([trial.ball, trial.caught, trial.used, trial.kept], [trial.win, trial.stored, trial.stored, !trial.stored]);
      if (trial.win) { wins++; turns += trial.turns; }
      if (trial.stored) { catches++; same([trial.receipt.id, trial.receipt.shiny], [717, true]); }
    }
  }
  same([n, wins, turns, catches, wins, lead], [1000, d.wins, d.totalTurns, d.stored, d.balls, Number(d.firstOrder[0])]);
  same([n, d.notEntered, d.exit], [d.n, 0, 0]);
  return {id:record.key, night:true, n, wins, turns, cost, lead, request:{team}, extra:extras};
}

function generate(root) {
  const study = name => join(root, 'worktrees', name, 'research', name);
  const dir = join(study('elite-coverage-f171'), '.local/f171-export01');
  const audit = signed(join(dir,'index.json'), '51c799f7cedfb48454290ad80faf5f195064dbbd43cd32ad7e8af9bffdf575ae');
  same(audit.game, game);
  const read = name => signed(join(dir, name), audit.outputs[name]);
  const entries = read('shortlist.json').existing;
  const proofs = read('receipts.json');
  const base = study('elite-regular-f121');
  const index = signed(join(base,'.local/f121-export01/index.json'),
    'a4b21a8751e2539821733adc8be0606c0c58713739b959a5cf33b840ce86fd62');
  same(index.game, game);
  same([entries.length, entries.flatMap(e => e.covered).length], [6,9]);
  const choices = {};
  function append({stage, group}, build, source) {
    const pack = json(join(data, 'elite-full', manifest.files[stage] + '.json'));
    const card = readStage(pack, stage).cards.find(c => c.group === group);
    const team = build.request.team;
    const route = card.variants.find(v => !v.needsOwn && v.slot === 0);
    same([pack.version, pack.source, card.ids, card.night, route.extra.map(m=>m.id)],
      [game.measured, source, team.map(m=>m.id), build.night, build.extra]);
    assert(eligibleTraining(team) && qualified({encounter:stage.split('/')[0]},build));
    assert(team.every((m,i) => m.shiny && !!m.eliteGuest === (i===0) && m.shinyBonus === (i ? 6 : source==='regular' ? 20 : 8)));
    const band = route.bands.find(b => b.index === winBand(build));
    const original = band.anchor.build;
    assert(band.points.length === 1 && band.anchor.tier.options.length === 1 && !choices[card.key]);
    assert(original.request.team[0].shinyBonus !== team[0].shinyBonus);
    assert(!route.bands.some(b => b.points.some(p => p.tier.options.some(o => o.id === build.id))));
    const {id,wins,n,turns,lead,cost} = build;
    choices[card.key] = {base:original.id, slot:route.slot, night:card.night, extra:build.extra, id,wins,n,turns,lead,cost,
      team:team.map(({id,rank,shinyBonus,taste,feeds,h,up,ban})=>({id,rank,shinyBonus,taste,feeds,h,up,ban}))};
    console.log(stage, group, original.wins, '-> optional', wins, '/', n, 'lead', lead, 'cost', cost.join('/'));
  }
  for (const e of entries) {
    const proof = proofs.find(p => p.receipt.key === e.key);
    append(e, regular(base, index, e, proof), 'regular');
  }
  const hold = read('holds.json').find(v => v.group === 1603);
  append(hold, capture(join(study('elite-start-f139'), '.local/hold01'), hold, read('sources.json')), 'special');
  return {version:game.measured, choices};
}

assert(process.argv[2], 'Pass the offline project root');
const file = join(data, 'elite-loan-options.json');
const result = generate(resolve(process.argv[2]));
if (process.argv.includes('--verify')) same(json(file), JSON.parse(JSON.stringify(result)));
else writeFileSync(file, JSON.stringify(result)+'\n');
