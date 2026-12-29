// Keep the replayable snapshot separate. A training slot indexes the appended
// member dictionary, never a simulation key or a different difficulty.
export function measuredTable(base, supplement) {
  const {offset, members, source, conditions, groups, dexComparisons} = supplement;
  if (base.members.length !== offset) throw new Error('Elite member dictionary mismatch');
  const training = {...source, groups:{}};
  for (const [id, stage, rows] of groups) {
    const builds = rows.map(([team, n, wins, turns, night, condition, planning]) => ({
      team, n, wins, turns, night,
      ...condition !== null && {requirements:conditions[condition]},
      ...planning && {planningOnly:true}
    }));
    training.groups[id] = {stage, builds};
  }
  return {...base, members:base.members.concat(members), training, dexComparisons};
}
