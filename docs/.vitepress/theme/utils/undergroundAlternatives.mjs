// Store the slot and signed species ID, never a rank: ordering changes across samples.
export function choiceId(choice) {
  return `${choice.pos}:${choice.code}`;
}

export function lineup(team, choice) {
  return team.ids.map((code,i) => choice?.pos === i ? choice.code : code);
}

// All ten original teams are disjoint. No reserve ever borrows a Pool 1A body.
// Thus releasing a choice is always safe, including when undoing a wave.
export function availableChoices(data, id, selections) {
  const used = new Set();
  for (const [other,team] of Object.entries(data.teams)) {
    if (other === id) continue;
    const selected = team.choices.find(c => choiceId(c) === selections[other]);
    for (const code of lineup(team,selected)) used.add(data.members[code].unit);
  }
  return data.teams[id].choices.filter(c => !used.has(data.members[c.code].unit));
}

export function restoreChoices(data, saved, waves) {
  const result = {};
  if (!saved || typeof saved !== 'object') return result;
  // Earlier trips take precedence if a saved record is stale or inconsistent.
  for (const id of waves.flat()) {
    if (typeof saved[id] === 'string' && availableChoices(data,id,result).some(c => choiceId(c) === saved[id])) {
      result[id] = saved[id];
    }
  }
  return result;
}

// A card is an ordered trio of forms. Keep signed codes for actual dispatch and stats.
export function groupLineups(team, choices) {
  const groups = new Map();
  for (const choice of [undefined, ...choices]) {
    const ids = lineup(team, choice);
    const key = ids.map(Math.abs).join(',');
    if (!groups.has(key)) groups.set(key, { key, variants: [] });
    groups.get(key).variants.push({ choice, ids, token: choice ? choiceId(choice) : '' });
  }
  return [...groups.values()];
}

// Each saved token identifies the complete party. A one-slot token is also a legacy save.
export function createPartyPlanner(data, rules) {
  const {members, reserve, slots, blocked} = rules;
  const known = new Set(reserve);
  const metrics = new Map();
  const compatible = data.build === rules.build && data.rosterHash === rules.rosterHash;
  for (const [id,team] of Object.entries(data.teams)) {
    const rows = new Map([[team.ids.join(),team]]);
    for (const choice of team.choices) rows.set(lineup(team,choice).join(),choice);
    if (compatible && rules.runs === data.runs) {
      for (const [key,row] of Object.entries(rules.extra[id] || {})) rows.set(key,row);
    }
    metrics.set(id,rows);
  }
  const stats = (id,ids) => metrics.get(id)?.get(ids.join());
  function encode(id,ids) {
    return ids.flatMap((code,pos) => code === data.teams[id].ids[pos] ? [] : [choiceId({pos,code})]).join('|');
  }
  function decode(id,token) {
    const ids = [...data.teams[id].ids];
    if (!token) return ids;
    if (typeof token !== 'string' || token.length>50) return null;
    for (const item of token.split('|')) {
      if (!/^[0-2]:-?[1-9][0-9]*$/.test(item)) return null;
      const [i,c] = item.split(':').map(Number);
      ids[i]=c;
    }
    return encode(id,ids) === token ? ids : null;
  }
  const current = (id,saved) => decode(id,saved[id]) || [...data.teams[id].ids];
  function usedByOthers(id,saved) {
    const used = new Set();
    for (const other of Object.keys(data.teams)) {
      if (id===other) continue;
      for(const c of current(other,saved)) used.add(members[c]?.unit);
    }
    return used;
  }
  function legal(id,ids,used) {
    if (!compatible || !ids || ids.length!==3) return false;
    const original=data.teams[id].ids;
    if (!ids.every((c,i)=>members[c] && (original[i]===c || (slots[id].includes(i) && known.has(c))) && !used.has(members[c].unit))) return false;
    const abs=ids.map(Math.abs);
    return new Set(abs).size===3 && new Set(ids.map(c=>members[c].unit)).size===3 &&
      ids.filter(c=>members[c].mega).length<=1 && !blocked.some(([a,b])=>abs.includes(a)&&abs.includes(b)) &&
      new Set(ids.map(c=>members[c].single || 'u'+c)).size===3;
  }
  function accepts(id,token,saved) {
    return typeof token==='string' && legal(id,decode(id,token),usedByOthers(id,saved));
  }
  function restore(saved,waves) {
    const result={};
    if (saved && typeof saved==='object') for (const id of waves.flat()) {
      if (saved[id] && accepts(id,saved[id],result)) result[id]=saved[id];
    }
    return result;
  }
  function alternatives(id,pos,saved) {
    if (!slots[id]?.includes(pos)) return [];
    const original=data.teams[id].ids[pos];
    const party=current(id,saved), used=usedByOthers(id,saved);
    const result=[];
    for (const code of reserve) {
      // The original's other color lives on the member, never in the replacement list.
      if (Math.abs(code)===original || code===party[pos]) continue;
      const ids=party.slice(); ids[pos]=code;
      if (!legal(id,ids,used)) continue;
      result.push({code,token:encode(id,ids),stats:stats(id,ids)});
    }
    return result.sort((a,b)=>(b.stats?.eq ?? -1)-(a.stats?.eq ?? -1) || Math.abs(a.code)-Math.abs(b.code));
  }
  return {compatible,encode,accepts,restore,current,stats,alternatives};
}
