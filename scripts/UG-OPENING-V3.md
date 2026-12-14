# 地下通道：0.6.232 单日十趟复算（V3）

仅适用于本地缓存构建 5c4243f096。不读取个人存档、不提交、不发布。本目录的数据由离线游戏引擎和静态样本产生。需要 Python 3、NumPy、SciPy 和 Node；原生复测还需项目里的 sim 与 cache。下列命令在预览工作树根目录执行。

## 复核已有结果

```powershell
python -B scripts/ug-opening-certify.py
python -B scripts/ug-opening-overday.py
python -B scripts/ug-opening-unrestricted.py
node scripts/verify-ug-openings.mjs --holdout --spot
node scripts/evaluate-ug-openings.mjs --save --check-site
```

末两条在 ug232-holdout-501-532.json 到位后运行。--spot 每个样本来源各重放一场，所有行均按原生权重检查封顶及未封顶的层数、时长和期望价值；若需重放所有战斗，把 --spot 换成 --all。后者用时显著更长。随机掉落实收三列另做波动诊断，不把它们当成优化目标。所有输入输出在 scripts/ug-daily-fixtures 目录，下文省略 ug232- 前缀。

- openings-v3-frozen.json 是留出前封存的 45 个不重复副本/有序三人组、17 档 × 15 种首屏行动表。cell 是完整 278 格训练矩阵的索引，不是本文件 entries 内位置。missing 表示**没有显示的两个洞**，batches 内的值是 cell。
- opening-v3-certificate.json 核原生身份映射、696 个独立配额、5,445 个可达首屏/配额组合、255 条冻结路径、3,167 个终末分支。另用两次不分配额的混合整数模型检验各通用方案的最优与次优。
- overday-v3-certificate.json 记录巴黎重置保留主题时的转移。opening-unrestricted-v3.json 另给完全不设主题限制的选十队上界，并用非负整数价格剪枝，枚举所有可能改变跨日最坏值的高分组合。
- opening-v3-report.json 保存 17 档逐首屏固定行动、单日收益与工时、独立配对差和原始种子汇总。opening-v3-projection.json 只投影固定短/长两档供页面核对。--save 不触碰 docs；--check-site 只对照页面数据。
- 固定两档各需 30 人，跨日随意切换两档要 33 人。可以按首屏换阵的 31/32 人表每天仍只用 30 人。首屏分流触发是同时看到结晶与普通。现存这两种完整收回批序当天结束后不会再同时显示这两洞。切勿把 15 个首屏等权单日平均直接当作长期均值。

## 从原始训练表重建

```powershell
node scripts/ug-opening-eligibility.mjs
python -B scripts/ug-opening-grid.py --round 0
foreach ($n in 1,2,3) { python -B scripts/ug-opening-grid.py --round $n --zones }
python -B scripts/ug-opening-grid.py --round 3 --zones --sensitivity verified
python -B scripts/ug-opening-grid.py --round 3 --zones --sensitivity all
python -B scripts/ug-opening-prep.py 3-zones --cap31
python -B scripts/ug-opening-rigid.py 3-zones 120
python -B scripts/ug-opening-freeze.py 3 --freeze
python -B scripts/ug-opening-certify.py
node scripts/ug-opening-floor-control.mjs
```

如复算使用的求解库给出不同同分解，不能替换冻结样本。--freeze 遇到不同内容会拒绝覆盖。先以原 frozen 文件评估；要开展新实验应另设候选及新留出文件。

训练轮为 0…7。修正 64903 无已证异色渠道的 9 格 × 8 次后，旧基线 165 格；分轮增加 33、44、36 个满 8 样本格，最后 278 格。R3 的 screen.pilotOnly 是另 36 格两次探测，不参与求解。普通 Mega 默认与本体共用 1 个体；另检验经证明可双持的形态和每种精确 ID 至多一个的宽松情形。独立可捕获的传说形态可分别计。等级 100、阶级 5、UG 固定口味、六区全开、shinyDex 10、终局石板权重保留但不重复计石板价值；150 层开始，倍率 1.2 × 1.3。100 层对照仅在冻结后验证 17 格 × 8 次，不参与重选队伍。

## 可证明的边界

1. 六洞中四个显示，初始有 15 种无序首屏。等一整批全部领回才再发，不猜隐藏槽。设 U 为当前可能缺失主题的并集，P 为本批出发的不同主题；P 与 U 必须不交。单发后 U 变成两者并集，多发后 U 变成 P。每首屏可达 363 种十趟配额，全集 696，通用 201，至多四波 21。
2. 每趟必须在出发后 142 分钟内完成或手动召回，即十趟纯运行时间至多 1,420 分钟。并行墙钟按各波最长时间逐分钟向上取整后求和；不含玩家操作、离线等待或跨日拖延。每天需预留足够时间在巴黎重置前全部领回；重置不清空占用槽与下个主题。
3. 每个可行配额的精确优化限于冻结 278 格、训练平均、三人顺序不变、选十队、体互斥。完全放开主题和波次后，有限库上界为 91,889.541736；固定通用十队为 91,665.00055675。全收批模型下按原生可能支持集取最坏情况，跨日上界为 n × 91,665.00055675 加首屏一次性势（同时见晶普才有 200.645364125）。不是实际掉落保底，不是所有可能阵容的全球最优，不适用于交错领回的跨日动态上界。
4. 501…532 是封存后验证；同一轮内 15 种首屏共享随机种子，按每轮先平均再做 32 组配对 t 区间，不能当作 480 个独立样本。页面中的收益是根据打到的层数折算的期望，不是直接到账数量。

## 最终交付与校验

默认 allRobust（223102，水、火、晶、幽、远古、普通），备选 fourWaves（222112）。32 组配对留出期望分别为 89,340.54 和 88,197.47，差 +1,143.07，95% 配对区间 [+509.73, +1,776.41]。31 人和 32 人方案较主档差值区间均跨零，未晋级。独立交错领回验证的 123103 与原有冻结单日高分流 10 队相同：留出均值 89,290.51，差 −50.03，95% 配对区间 [−557.43, +457.37]；不改变完整收回批序的主推方案。

- 冻结清单 Windows SHA256：55d117dc6269a2635c278337a3e513cc129997c8983442f6c54c6e233aee0af4。
- 独立留出文件 SHA256：c467d45542b7e8d8b20167a6bc0d9e392bef48c1ddb6a5ee491fd9c5528e5480。
- 最终站点数据与离线投影的 SHA256：784f7e90a8fc128d5ed782d11c94c19a0ddadbfa2432ec22df6aebb2a6547b9c。
- 如明确需要把旧 v2 数据替换为 v3，可执行 node scripts/evaluate-ug-openings.mjs --write-site --check-site。只写本地 docs/.vitepress/data/underground-daily-batches.json，不提交、不部署。旧版 export-ug-batches.mjs 属于 v2，不应用于 v3。
