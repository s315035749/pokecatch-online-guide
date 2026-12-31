// Formes can share game progress while requiring different actual opponents.
export function stageId({ id, tier, encounter = 'elite', forme, shinyFoe }) {
  return [encounter, forme ?? id, encounter === 'chapterRaid' ? Number(shinyFoe) : tier].join('/');
}

export const isCapture = target => ['zone','roam','mega','chroma'].includes(target.encounter);
export function qualified(target,{wins,n}) {
  return n >= 100 && wins*100 >= (isCapture(target) ? 50 : 2)*n;
}

export function profileId(plan, extras, options) {
  if (plan !== 'x') return plan;
  const ids = options.filter(id => extras.includes(id));
  if (!ids.length) return 'small';
  if (ids.length === 2 && ids.includes(154) && ids.includes(709)) return 'strong';
  return 'x-' + ids.join('-');
}

export const signed = m => m.shiny ? m.id : -m.id;
export const lineup = members => members.map(m=>m.id).sort((a,b)=>a-b).join('-');

// The lender's bonus is independent even when it shares a region with an owned slot.
export function dexRequirements(data, team) {
  const owned = new Map();
  let loan = null;
  for(const m of team) {
    if(!m.shiny) continue;
    const region=data.regions[m.id];
    if(m.eliteGuest) loan={region,pct:m.shinyBonus};
    else owned.set(region,Math.max(owned.get(region)??0,m.shinyBonus));
  }
  const byBonus = new Map();
  for(const [region,pct] of owned) {
    if(!byBonus.has(pct)) byBonus.set(pct,[]);
    byBonus.get(pct).push(region);
  }
  return {owned:Array.from(byBonus,([pct,regions])=>({pct,regions:regions.sort()})).sort((a,b)=>b.pct-a.pct),loan};
}

export function lookup(data, target, profile, own, replay) {
  const stage = stageId(target);
  const hasRepeat = Object.hasOwn(data.plans.small,stage+'/repeat');
  const key = replay && hasRepeat ? stage+'/repeat' : stage;
  const ids = data.plans[profile][key] ?? data.plans.small[key] ?? [];
  const teams = new Map();
  let hasLoan = false;
  for (const id of ids) {
    const members = data.teams[id].team.map(i=>data.members[i]);
    if (members.some(m=>m.eliteGuest)) {
      hasLoan = true;
      if (own) continue;
    }
    const key = lineup(members);
    if (!teams.has(key)) teams.set(key,[]);
    teams.get(key).push(id);
  }
  return {hasRepeat,hasLoan,groups:Array.from(teams,([key,builds])=>({key,builds}))};
}

// No inventory or experimental identifiers are transferred to the simulator.
export function simulation(data, target, id) {
  const { team, night, replaySeed, n, zoneApproach } = data.teams[id];
  const { id: foe, ...settings } = target;
  return { mode:'elite', target:foe, ...settings, night, autoSwitch:true, runs:replaySeed==null?1000:n, seed:replaySeed??23001,
    ...zoneApproach&&{zoneApproach},team:team.map(i=>data.members[i]) };
}
