# 抓捕攻略 v0.6.247 复核

游戏构建：`c3fc96bd86`。以下命令从包含 `site`、`sim` 的工作区根目录执行，使用本地游戏引擎、对应版本的求解记录和原始数据。仅构建攻略站时，无需重新计算。

## 如何复核

```powershell
node site/scripts/publish-capture-0247.mjs --audit-base
node site/scripts/solve-fixed-raids.mjs --verify
node site/scripts/publish-capture-0247.mjs --check
node site/scripts/validate-mega-raid-challenges.mjs
node site/scripts/audit-raid-union.mjs kyogre-0247-research
```

- 基础部分有普通 67 关、异色 63 关。普通游走只模拟遭遇后的战斗，排除等待和移动。另有 8 关异色团体战，共 138 关。
- 异色团体战的旧回放沿用了前置队伍的地区异色图鉴档位。先按前置队档位复现 6 只首领、72 套阵容的 7,200 场记录，核对开场血量、胜负、回合、步数和阵亡数。校准记录只用于对照。
- 正式模拟按每套配置标注的图鉴档位计算。8 关均从开战开始，不推断地图、解锁或捕获状态。每关合并常规搜索、核心偏好搜索和合法旧阵容复测。核心偏好只影响评分。相同配置的终验使用相同种子，每套 100 场至少 80 胜才推荐。
- 普通团体战捕获、精英 I 首通和异色团体战分开统计。击败率和击败后捕获率不同。精英挑战 v1.0.0 的历史战绩来自游戏 v0.6.232。

## 重新生成

计算记录保存在工作区的 `capture-union-0247` 和 `kyogre-0247-research`。缺少原始版本的计划、逐场记录或对应源码摘要时，先恢复匹配的证据。旧版主队列的部分完成快照不能当作完整结果。

在基础记录齐全、没有其他求解任务时，运行 `node site/scripts/solve-fixed-raids.mjs`。脚本使用 14 个子进程，已有相同版本的完整结果时直接核验。用 `node site/scripts/publish-capture-0247.mjs --write` 组装抓捕榜，再运行上面的复核命令。完整报告位于 `capture-union-0247/serial/capture-release-0247.json`。生成站点数据不会部署网站。
