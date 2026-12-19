// Preserve the certified assignments and historical actions; overlay measured outcomes only.
function requireMatch(ok, label) {
  if (!ok) throw new Error('Underground review mismatch: ' + label);
}

export function reviewedSchedule(base, review) {
  requireMatch(base.build === review.sourceBuild && base.certificate.trainingHash === review.rosterHash, 'certificate');
  const profiles = {};
  for (const [name, plan] of Object.entries(base.profiles)) {
    const result = review.profiles[name];
    const teams = plan.teams.map(team => {
      const { ids, key, ...holdout } = result.teams[team.id];
      requireMatch(team.key === key && team.ids.join() === ids.join(), name + '/' + team.id);
      return { ...team, holdout };
    });
    const routes = plan.routes.map(route => {
      const times = result.routes.find(row => row.missing.join() === route.missing.join());
      requireMatch(times, name + '/' + route.missing);
      return { ...route, ...times };
    });
    profiles[name] = { ...plan, teams, routes, holdout: result.holdout };
  }
  const { gameVersion, build, comparison } = review;
  return { ...base, gameVersion, build, profiles, comparison };
}

function kpi(stage) {
  return {
    ugDailyTripCap: stage.cap,
    ugDailyShards: Math.round(stage.resources.eq),
    ugDailyRealShards: Number(stage.resources.shards.toFixed(1))
  };
}

function reviewedTrips(trips, stage) {
  requireMatch(trips.length === stage.rows.length, 'trip count');
  return trips.map(trip => {
    const row = stage.rows.find(r => r.slot === trip.slot);
    const ids = trip.ids ?? trip.team.map(member => member.id);
    requireMatch(row && row.ids.join() === ids.join() && row.theme === trip.theme && row.startFloor === trip.startFloor, 'slot ' + trip.slot);
    return { ...trip, ...row, dispatched: stage.activeSlots.includes(trip.slot) };
  });
}

export function reviewedGrowth(base, review) {
  requireMatch(base.gameVersion === review.source && base.stageSnapshots.length === review.stages.length, 'growth route');
  const stageSnapshots = base.stageSnapshots.map((snap, i) => {
    const stage = review.stages[i];
    requireMatch(stage.col === snap.col && new Set(stage.activeSlots).size === stage.cap, 'stage ' + i);
    return { ...snap, ...kpi(stage), ugResources: stage.resources, ugDetails: reviewedTrips(snap.ugDetails, stage) };
  });
  const first = review.stages[0];
  const baseline = {
    ...base.baseline, ...kpi(first), ugTotalDailyShards: Math.round(first.resources.eq),
    ugDetails: reviewedTrips(base.baseline.ugDetails, first)
  };
  const stages = base.stages.map(stage => {
    const before = review.stages[stage.beforeSnapshotIdx];
    const after = review.stages[stage.afterSnapshotIdx];
    return {
      ...stage,
      beforeKpi: { ...stage.beforeKpi, ...kpi(before) },
      afterKpi: { ...stage.afterKpi, ...kpi(after) },
      steps: stage.steps.map(step => step.subType === 'ug_slot'
        ? { ...step, fromTrips: before.cap, toTrips: after.cap } : step)
    };
  });
  // The fourth slot changes concurrency, so it earns no extra daily income by itself.
  const ugSlotMilestone = { ...base.ugSlotMilestone, toTrips: first.cap };
  return { ...base, baseline, stages, stageSnapshots, ugSlotMilestone };
}
