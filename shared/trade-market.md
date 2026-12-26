# 交易市场计算接口

当前快照适用 **0.6.332 / e2057e16bb / c66a5bfb29**。保留[同构建初版](./trade-market-0332-before.json)、[0.6.331](./trade-market-0331.json)、 [0.6.33](../scripts/reference-trade-033.json)、[0.6.32](./trade-market-032.json)、[0.6.313](./trade-market-0313.json) 和 [0.6.311](./trade-market-0311.json) 快照供历史复核。首页和交易市场共用同一模块，不联网，不读存档或随机数。复现时显式传入挂单时间。

```js
// 从 docs/.vitepress/theme/components 或 utils 导入
import {
  TRADE_MARKET_VERSION, TRADE_MARKET_BUILD, TRADE_MARKET_TIERS, TRADE_SPECIES,
  getTradeMarket, getTradeDemand, getTradeOfferStages
} from '../../../../shared/trade-market.mjs';

const nowMs = Date.parse('2026-12-19T14:59:00Z');
const market = getTradeMarket(nowMs);
const pair = { giveId: 6, wantId: 1 };
const demand = getTradeDemand({ ...pair, postedAtMs: nowMs });
const plan = getTradeOfferStages({ ...pair, postedAtMs: nowMs });
```

## 首页行情

`getTradeMarket(nowMs)` 接受非负整数 Unix 毫秒，须小于 8640000000000000。每次刷新传入当前时间；倒计时可用 `Math.ceil(remainingMs / 1000)`。整点重查，即使连续两小时同档也要刷新时间。

| 返回字段 | 含义 |
| --- | --- |
| `key`、`index` | `quiet / normal / busy / rush`，依次为市场冷清、平稳、活跃、火爆，索引 0–3 |
| `startsAtMs`、`endsAtMs`、`remainingMs` | UTC 小时起点（含）、终点（不含）、剩余毫秒 |
| `weight` | 配置权重 0–1。强制火爆仍返回 0.05 |
| `acceptMultiplier` | 系统生成可接受异色报价时的判定倍率，不能乘到玩家挂单阈值上 |
| `speedMultiplier` | 玩家异色挂单的分段计速倍率 |
| `isGolden` | 仅 2026-12-19 15:00–16:00 UTC 强制火爆时为真 |
| `version`、`build` | 同模块版本常量，均为字符串 |

`TRADE_MARKET_TIERS` 是前四行中的档位配置（不含时间）。原版用 `mood:Unix小时序号` 生成共享行情，返回索引和倍率。键名、时间字段、限时标志和版本字段由本模块补充。日额度按巴黎日期结算，与小时种子无关。

## 指定目标的需求

`getTradeDemand({ giveId, wantId, shiny = true, level = 1, ivs = null, postedAtMs = Date.now() })` 查询玩家送出和指定获得的宝可梦。`shiny: false` 查询普通交换。`level` 为 1–100 的整数。送出方可传 6 个 0–31 的整数作为 `ivs`；原版无个体值时系数为 1。目标与送出方同等级，按无个体值计分。

- `TRADE_SPECIES` 为只读候选列表。用原始数字 `id` 关联本地图鉴和名称。`baseId` 仅用于估值；不要按编号截取本体。
- 双方 `tier` 必须相同（0/1/2）。异色双方需 `shinyAllowed`，目标还需 `canRequest`。`quest` 表示另有任务条件。
- 返回 `giveId`、`wantId`、`shiny`、`level`、`tier`、`giveScore`、`wantScore`、`delayMin`、`rank`、`key`、`version`、`build`。分数含等级和个体值系数。`delayMin` 是基础等待分钟数。无人需要时返回 `null`。
- `rank` 0–3 依次为 `none` 没人想要、`low` 需求低、`medium` 有需求、`high` 需求高。普通交换按基础等待分档，大于 60 分钟无人需要，大于 20 至 60 分钟为低，大于 5 至 20 分钟为中，不超过 5 分钟为高。
- 异色按送出与目标的价值比分档。低、中、高需求分别从 0.45、0.8、2.5 起算。基础等待为 `max(1, 8 × (1.5 / 1.2 / 价值比)^2.5)` 分钟，不套用普通单的 60 分钟上限。
- `shinyScores` 保存独立异色基础价。对 `lastRegionIds` 内的形态，按 `postedAtMs` 距 `lastRegionSince`（卡洛斯 2026-12-07 UTC）的完整天数计算，负天数按零计。倍率为 `1 + 2 × 0.5^(天数 / 18)`。挂单后锁定双方估值。

## 主动异色挂单

`getTradeOfferStages({ ...pair, postedAtMs, jitterRoll = 0.5 })` 额外要求正整数 Unix 毫秒，须能容纳完整有效期。`jitterRoll` 取值 `[0, 1)`；默认展示无浮动情景。返回 `demand`、`postedAtMs`、`jitterRoll` 和以下字段。所有时间均为 Unix 毫秒。

- `expiresAtMs` 为发布后 180 分钟，`cutoffAtMs` 提前 5 分钟停止新增判定。`targetAtMs` 是阈值变化或保底的时间基准；没人想要时为 `null`。只有高需求的 `guaranteedByMs` 有值，为发布后 120 分钟。
- `firstWindowMs` 为首次等待在 −20% 至 +20% 浮动下的理论时间范围（上界为极限，按毫秒取整）。没人想要时为 `null`。低、中、高首次等待先将基础分钟数分别乘 3、3、12，分别以 3、3、12 分钟为下限，再浮动并除以该段起点的行情速度。后续每段以 20、8、12 分钟除以起点速度。若等待超过截止时间，可能一次都不判定。
- `stages` 假设此前各次均未成交。每项含从 0 开始的 `index`、判定时间 `atMs`、该段开始时的 `marketKey` 和 `speedMultiplier`、单次阈值 `threshold`、是否超过目标时间 `afterTarget`、是否保底 `guaranteed`。跨整点不拆分当前等待段。正好 120 分钟时可能先判定，再在同一毫秒保底。
- 需求低、有需求、需求高的首次判定阈值依次是 6%、13%、80%，每轮乘 0.82，分别以 0.9%、0.9%、12% 为下限。有需求档超过 90 分钟后再乘 0.25，最低 0.225%。
- 快照中的 `SHINY_NEW` 仅用于系统报价保留原奖励的判定，热更新后固定为 15%。玩家挂单不使用这个参数。
- 原版按挂单 ID 和序号取值，小于阈值才成交。不能把各次当作独立事件推算累计成交率。空数组表示该情景无判定，仍等到期退回。保底指原版判定，不保证账户结算条件成立。

输入类型错误抛 `TypeError`，数值越界、无效 ID、不同档、禁用形态或普通挂单请求异色阶段抛 `RangeError`。本模块不判断持有、普通形态登记、任务、地区联通、额度或手续费，不预测神秘目标、系统报价或个人交易结果。

## 数据来源与复核

[官方客户端](https://pokecatch-online.app/bundle/app.6c8ff59690.js) 的 `CONFIG.WORLD_TRADE`、`WorldTrade.score/monScore/shinyScore/shinyLast/shinyDemand/delayMin/moodLevel/mood/speed`、目标选择器和挂单判定是依据。`score` 已包含栖息地、进化链及玩家热度。快照只保留配置、评分与形态限制。

1. 在隔离目录用 `createEngine({ autoUpdate: false })` 加载匹配资源。
2. 调用 `verifyReferenceBuild` 核对原始字节、版本、构建号和清单地址。`buildTradeMarket(g)` 只能校验引擎标识与机制，不能代替原始字节核验。
3. 调用 [buildTradeMarket](../scripts/build-trade-market.mjs)，将返回值序列化，与 [独立快照](./trade-market-data.json) 比对。生成器不写文件。新构建需重新核对小时算法、分档、挂单阶段及类型声明。
4. 在隔离站点运行 `node --test --test-concurrency=1 scripts/trade-market.test.mjs scripts/trade-market-view.test.mjs scripts/home-market.test.mjs`。接口类型见 [trade-market.d.mts](./trade-market.d.mts)。
