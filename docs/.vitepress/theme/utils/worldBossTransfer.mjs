import { partyIssue } from './boxTeam/party.mjs';
import { isArceus } from './worldBossRules.mjs';
import { teamSimulationKey } from './teamSimulation.mjs';
import { validMember, tastePenalty, modeLimit } from './winModes.mjs';
import rules from '../../data/box-rules.json' with { type: 'json' };
import targets from '../../data/win-targets.json' with { type: 'json' };
import db from '../../data/win-rules.json' with { type: 'json' };

// Shield scores are expectations, not a set of random battles. Use a
// separate, editable sample with the team's rounded expectation as the goal.
export const shieldSample = (expected, index) => ({
  index, targetDmg: Math.max(1, Math.round(expected)), seed: 2026, runs: 1000
});

export function guideShield(bossId, members, expected) {
  if(members.some(m=>isArceus(m.id)))return null;
  const { targetDmg, seed, runs } = shieldSample(expected);
  return { mode:'worldboss', target:bossId, night:false, autoSwitch:true, boost:1, targetDmg, seed, runs,
    team:members.map(m=>({...m, shinyBonus:10, taste:'', ban:[]})) };
}

// Public results retain their original 0.6.332 attribution. Reuse the
// original evaluation windows for fresh runs under the installed rules.
const captureSeeds = { starter2:232600000, starter:232100000, small:232101000 };
export function guideCapture(bossId, card) {
  if (!Object.hasOwn(captureSeeds,card.key)||card.team.some(m=>isArceus(m.id))) return null;
  return { mode:'worldCatch', target:bossId, night:false, autoSwitch:true, team:card.team,
    seed:captureSeeds[card.key], runs:card.n };
}

const stat = key => Object.hasOwn(tastePenalty,key);
function selectedMember(m, shield) {
  if (!validMember(m) || isArceus(m.id) || m.source === 'loan' || m.eliteGuest || !Number.isFinite(m.shinyBonus) ||
      !Array.isArray(m.ban) || m.ban.some(k=>typeof k!=='string' || !Object.hasOwn(db.moves,k))) return null;
  const { id, level, rank, shiny, shinyBonus, taste, penalty, tastePct, penaltyPct, up, h, ban } = m;
  if (shield) return { id, level, rank, shiny, shinyBonus:10, taste:'', ban:[] };
  const member = { id, level, rank, shiny, shinyBonus, taste, ban };
  if (up !== undefined) {
    if (!up || typeof up!=='object' || Array.isArray(up) || taste!=='' || !(h==='' || stat(h)) ||
        Object.keys(up).length>rules.taste.raised ||
        Object.entries(up).some(([k,n])=>!stat(k) || k===h || !Number.isFinite(n) || n<=0 || n>rules.taste.max)) return null;
    return { ...member, up, h };
  }
  if (taste) return { ...member, penalty, tastePct, penaltyPct };
  return member;
}

// World Boss is outside the four Box solvers. Leave their one-shot payloads
// untouched for receiveTeam and never forward inventory or stat overrides.
export function receiveWorldTeam(search, getStore) {
  const params = new URLSearchParams(search);
  if (params.get('from')!=='team' || params.get('mode')==='tower') return null;
  const storage = getStore();
  const raw = storage.getItem(teamSimulationKey);
  if (raw===null) return null;
  let payload;
  try { payload=JSON.parse(raw); }
  catch (e) {
    if (e instanceof SyntaxError) return null;
    throw e;
  }
  const q = payload?.request;
  if (!['worldboss','worldCatch'].includes(q?.mode)) return null;
  storage.removeItem(teamSimulationKey);
  const invalid = { error:'invalid' };
  const { mode, target, seed, runs, autoSwitch, night, targetDmg, boost } = q;
  const shield = mode==='worldboss';
  if (payload.version!==1 || target!==targets.world.id || night!==false || typeof autoSwitch!=='boolean' ||
      !Number.isInteger(seed) || seed<0 || seed>2147483647 || ![100,1000,10000].includes(runs) ||
      !Array.isArray(q.team) || !q.team.length || q.team.length>modeLimit(mode)) return invalid;
  if (shield && (!Number.isInteger(targetDmg) || targetDmg<1 || targetDmg>1e9 || ![1,1.5,2].includes(boost))) return invalid;
  const team = q.team.map(m=>selectedMember(m,shield));
  if (team.includes(null) || partyIssue(mode,team) || new Set(team.map(m=>m.id)).size!==team.length) return invalid;
  return { screen:mode, request:{mode,target,night,autoSwitch,runs,seed,team,...shield && {targetDmg,boost}} };
}
