export const FINAL_EVAL_RUNS = 100;
export const MAX_SQUADS_PER_BUCKET = 8;
export const MAX_VARIANTS_PER_SQUAD = 10;
export const ELITE_RULE = `精英 I–V 阶：全 6 区通池（#1–#721 含 Mega），每队最多 1 只传说或幻兽、最多 1 只 Mega，传说与幻兽仅限非闪光形态。非传说异色按所属地区异色图鉴完成度提供 10%–100% 共 10 档 +2%–+20% 全属性加成（Mega 按基础种所属地区计算），配置按最低所需图鉴档位精确标注。口味按图鉴推荐方向分 17 档，另有无口味档。每档提供多套差异化 6 人阵容（优先覆盖全队 0 异色、纯非传说与 ≥80% 稳过解），每套配置均用固定种子终验 ${FINAL_EVAL_RUNS} 局，至少 2 胜入围。`;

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
