import { WIN_RATE_TARGETS, compareRecommendation } from '../shared/challenge-recommendations.mjs';

export const FINAL_EVAL_RUNS = 100;
export const NORMAL_MIN_WIN_RATE = 80;
export const NORMAL_RULE = '普通难度：Lv.100，仅推荐单场击败率 ≥80% 的配置；击败率不等于捕获率。';
// v7 retains additional verified recommendations. Earlier checkpoints lack these points.
export const CHALLENGE_SCHEMA = 7;
export const SQUAD_QUOTA = 10;
export const MAX_SQUADS_PER_BUCKET = Infinity;
export const MAX_VARIANTS_PER_SQUAD = 10;
export const ELITE_RULE = `精英 I–V 阶：全 6 区通池（#1–#721 含 Mega）。普通本体（含传说和幻兽）视为已解锁，不计获取成本。每队最多 1 只传说或幻兽、最多 1 只 Mega，传说与幻兽仅限非闪光形态。非传说异色按所属地区异色图鉴完成度提供 10%–100% 共 10 档 +2%–+20% 全属性加成（Mega 按基础种所属地区计算），配置按最低所需图鉴档位精确标注。口味按图鉴推荐方向分 17 档，另有无口味档。每阶按全队 0 异色、0 进阶、0 口味及任意两项组合分别推荐，每组最多 ${SQUAD_QUOTA} 套不同阵容。组合条件须由同一套配置满足。精英 IV 阶起不再专搜 0 进阶配置，其他搜索找到的 0 进阶配置仍可入选。另可筛选纯非传说与 ≥80% 稳过解。每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局，至少 2 胜入围。`;

// The worker has already checked legality and the difficulty-specific minimum.
// Serialized variants have a win rate but no private trial counter.
export function qualifiesForRecommendation(entry, normal = false) {
  const minWins = normal ? NORMAL_MIN_WIN_RATE * FINAL_EVAL_RUNS / 100 : 2;
  return Number.isFinite(entry.winRate) && entry.winRate >= minWins * 100 / FINAL_EVAL_RUNS &&
    entry.winRate <= 100 && (entry._wins === undefined || entry._wins >= minWins);
}

// Keep the original references: the caller resolves position conflicts before
// stripping trial counters. One result can serve several targets.
export function selectRecommendationPoints(qualified, { normal = false } = {}) {
  const sorted = qualified.filter(entry => qualifiesForRecommendation(entry, normal))
    .sort((a, b) => compareRecommendation(a, b, 'cost'));
  if (!sorted.length) return [];
  const best = mode => sorted.reduce((a, b) => compareRecommendation(a, b, mode) <= 0 ? a : b);
  const points = new Set([sorted[0], best('stable')]);
  if (normal) points.add(best('fast'));
  for (const target of WIN_RATE_TARGETS) {
    const match = sorted.find(entry => entry.winRate >= target);
    if (match) points.add(match);
  }
  return [...points];
}

// Only replay the same difficulty and form. Old files may have only the primary form.
export function eliteHistory(boss, elite, foeId = boss?.foeId) {
  const tier = boss?.elites?.[elite];
  const previousBucket = tier?.forms?.[foeId] ?? (foeId === boss?.foeId ? tier : undefined);
  return { existingTop10: previousBucket?.top10 ?? [], previousBucket };
}

// Keep trial metadata and the other forms when an incremental pass replaces the primary result.
export function updateEliteBucket(bucket, update, foeId) {
  const next = { ...bucket, ...update };
  if (!next.forms?.[foeId]) return next;
  const { forms, ...primary } = next;
  return { ...primary, forms: { ...forms, [foeId]: primary } };
}

export function tasteSteps(tastes) {
  const steps = [{ k: -1, n: 0, pct: 0 }];
  let taste = { h: 'spa', up: { atk: +tastes.finv(0.1).toFixed(6) }, sw: {}, n: 0 };
  for (let cubes = 0; ; cubes++) {
    steps.push({ k: cubes, n: taste.up.atk, pct: +(100 * tastes.eff(taste.up.atk)).toFixed(1) });
    const next = tastes.feed(taste, 'atk');
    if (next.no) return steps;
    taste = next.t;
  }
}
