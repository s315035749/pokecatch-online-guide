// Keep unrelated recommendation workers on the snapshots used to select their teams.
// Share the source code, but only bind the simulator and Elite Box to the new tables.
const views = new Set([
  'WinRateView.vue','EliteBoxSettings.vue','EliteBoxResult.vue','EliteBattleReport.vue',
  'SimSearch.vue','SimMoves.vue','BlocReport.vue','ClimbReport.vue','RouteReport.vue'
]);
const entries = new Set([
  'winRate.worker.mjs','eliteSimulation.mjs','eliteCompute.worker.mjs','eliteRecommend.worker.mjs'
]);
const shared = new Set([
  'party','simulationLink','request','loans','openMoves','statistics','scheduler','workerPool',
  'tieImpact','recommendHost','computeBlock','box','captureClock','teamSimulation',
  'eliteMoveTrial','eliteWild','worldBossTransfer','tasteOptions','ja-sim'
]);
function isSimulator(id) {
  if (id.endsWith('?simulator')) return true;
  const name = id.split('?')[0].split('/').pop();
  return views.has(name) || entries.has(name);
}
const table = /\/data\/(win-rules|win-targets|win-reference|box-rules|pokemon-index|meta|elite-wild)\.json$/;

export function simulatorImport(source, importer) {
  if (!importer || !source.startsWith('.') ||
      !isSimulator(importer)) return;
  if (table.test(source)) return source.replace('/data/', '/data/simulator/');
  if (!source.endsWith('.mjs')) return;
  const name = source.split('/').pop().slice(0, -4);
  if (shared.has(name) || /^(win|eliteBox|movePolicy)/.test(name)) return source + '?simulator';
}

export function simulatorSnapshot() {
  return {
    name: 'guide-simulator-snapshot',
    enforce: 'pre',
    resolveId(source, importer) {
      const target = simulatorImport(source, importer);
      if (target) return this.resolve(target, importer, { skipSelf: true });
    }
  };
}
