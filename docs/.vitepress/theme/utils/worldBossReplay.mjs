import { worldKey, worldRequest } from './worldBossBox.mjs';
import { budgets, captureVerificationSeed } from './worldBossCapture.mjs';
import { inventory } from './boxTeam/request.mjs';
import { partyIssue } from './boxTeam/party.mjs';
import { worldEligible } from './worldBossRules.mjs';
import { raidPower,shieldPower } from './worldBossShield.mjs';

// Build a single WinRate worker request from the matched World Box report.
// There is no Elite card proof here. Shield forecasts have no verification
// seed, so a caller must specify a separate damage goal and sample.
export function worldReplay(input, savedKey, report, sample = {}) {
  const q = worldRequest(input);
  if (worldKey(q) !== savedKey || report.status !== 'complete' || report.phase !== q.phase ||
      report.bossId !== q.bossId || report.revision !== q.revision) return null;
  const shield = q.phase === 'shield';
  const mode = shield ? 'worldboss' : 'worldCatch';
  const stock = inventory(q.revision, q.box);
  let fields, order;
  if (shield) {
    const { index, targetDmg, seed, runs } = sample;
    const day = report.teams.flatMap(t=>t.order);
    if (report.teams.length > 3 || new Set(day).size !== day.length ||
        day.some(key=>!stock.byKey.has(key)||!worldEligible(stock.byKey.get(key),'shield'))) return null;
    if (!Number.isInteger(index) || index < 0 || index >= report.teams.length ||
        !Number.isInteger(targetDmg) || targetDmg < 1 || targetDmg > 1e9 ||
        !Number.isInteger(seed) || seed < 0 || seed > 2147483647 || ![100,1000,10000].includes(runs)) return null;
    order = report.teams[index].order;
    fields = { boost: q.boost, targetDmg, seed, runs };
  } else {
    if (report.runs !== budgets[q.quality].runs) return null;
    order = report.order;
    fields = { seed: captureVerificationSeed, runs: report.runs };
  }
  const selected = order.map(key => stock.byKey.get(key));
  if (!selected.length || selected.length > 6 || selected.some(m => !m ||
      !worldEligible(m,q.phase,stock.linkTo)||(shield&&raidPower(m)!==shieldPower(m))) || partyIssue(mode,selected)) return null;
  // The standalone simulator rejects two colours of one ID. Never swap a member to fit.
  if (new Set(selected.map(m => m.id)).size !== selected.length) return null;
  const team = selected.map(({ id, level, rank, shiny, shinyBonus, up, h }) => ({
    id, level, rank, shiny, taste: '', ban: [], shinyBonus: shield ? 10 : shinyBonus,
    ...!shield && up && { up, h }
  }));
  return { mode, target: q.bossId, night: false, autoSwitch: stock.autoSwitch, team, ...fields };
}
