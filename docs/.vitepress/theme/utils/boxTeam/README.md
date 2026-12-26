# 我的 Box 配队共享接口 · B2

基准站点 04fdf80，游戏 0.6.292 / 34d9d7d808。这里处理候选队校验和复测。求解器决定候选、排序、适用条件及目标收益。页面后续接入时保留默认大众推荐，切到我的 Box 也须等玩家点生成。

## 匿名验收样例

从独立站点工作树执行。第一条输出四份可交给独立验收的 JSON，第二条按相同顺序复算。最后两条在带本地引擎的双仓工作树执行，环境变量只在当前 PowerShell 会话生效。

```powershell
node scripts/box-team-examples.mjs --inputs
node scripts/box-team-examples.mjs
$env:BOX_TEAM_NATIVE='1'
node --test scripts/box-team*.test.mjs scripts/win-rate*.test.mjs
```

[样例工厂](../../../../../scripts/box-team-fixtures.mjs) 以匿名个体构造四个固定队。日期和属性作为传入条件，测试没有读取账号或联网确认日历。默认白天、自动换人开、未额外禁招。

| mode | target 样例 | 种子和结果 |
| --- | --- | --- |
| underground | 3 格，10 趟，开放 1、25、50 层，首洞 flooded | 13001 起 100 趟，固定队从 1 层平均通过 98.51 层 |
| bloc | #317，all，2026-12-26 | 23001 起 100 场，普通 12，虹色 2.70 |
| candy | water，2027-02-17，从 1 层 | 29201 起 20 场，平均通过 52.6 层，神奇糖果 19.5 |
| elite | #150，I | 73001 起 100 场，57 胜 |

## 适配

- 共享输入为 `{revision,box,mode,target,order}`，另传 `night` 和 `context`。使用 `useBox()` 的 `box` 与 `revision`。旧 pc-box-1 可直接读。导入序号从 0 开始，例如第 9 只为 `7:8`。序号按导入文件中的自有库存顺序产生，重新导入即换版本。只读本机，避免记录玩家的请求、回放和身份。
- `requestContext(input)` 按一次导入返回 `stock.members`、`eligibility`、`missing` 和玩法目标。用 `orderedTeam(scope,{order,changes,theme,fromFloor})` 验多支队，单队也可直接调用 `inspectTeam(input)`。成功时 `baseline` 和 `team` 依次为原队、调整队，`condition` 可和任何一队送进 `simulateBatch`。个体身份、单体形态族、同种、互斥和传说位分别处理。独立胜率模拟的旧版单只地下诊断仍可用，Box 地下派遣与分批计算严格三只。
- `context.unlocked` 表示已核实该目标对应的解锁、可用日型与时段等前置。未知返回 pending，明确未开放返回 locked。时段可传顶层 night 或 context.night，顶层优先，省略默认白天。旧原始存档仍可导入。精简文件须保留 format，避免在途和寄养个体被重新当作盒中成员。
- `context.simulation:true` 的四玩法推荐和独立对战塔模拟按自有成员已从地下归队、从培育屋取回、工厂本趟已结束计算。原始来源和练度不变。借来的副本不入自有库存，未合流地区、队伍互斥和计划内已派位置仍受约束。规则版本 `box-team-6` 使旧的配队结果失效，保留导入、设置及已派进度。
- 新导入有 `linkTo`。旧文件在地下或精英补 `context.linkTo`，已合流填 null，缺失或 'unknown' 待确认。工厂和方块按 away 排除新地区。实际准入检查中，寄养和在途成员不可直接选。当前快照用 `snapshot:'now'`，新日用 `snapshot:'new-day'`。只有地下计划可用 `returnedBeforeStart:true` 表示开始前已收队，兼容旧字段 returned。当前快照仍排除在途个体。
- 工厂运行中的新导出仅保留自有库存下标 factoryIndices。实际准入检查可用 `context.inCandy:['7:0','7:3']` 补充占用，单个下标兼容 `factoryIndex:0`。工厂有进行中的挑战时整队禁止重开，地下只排除被占用者，方块、精英不受此限制。确认新日工厂已结束时传 `factoryRunning:false` 释放快照中的占用。旧导入省略占用信息时按未占用测算，明确未知传 `factoryRunning:null` 等待补充。确认运行但缺少人员时地下也返回 pending。
- 精英另传 `context.eliteBest`，表示该首领已完成的最高难度，未挑战填 0。只准入下一难度，缺进度返回 pending。普通目标按实际持有判断，在途或寄养的首领满足持有，能否本人出战另验。仅有图鉴登记不满足。轮换形态和 Mega 的特殊开放条件由调用方核实后再传 unlocked。
- 地下目标传 `{slots,maxTrips,starts,themes}`。新导出只带坑位、购买数与最高层，可从中推导前三项。旧导入补常规坑位数、开放起层和洞窟，默认推导 8/9/10/10 趟，不读今日用量。themes 可以包括后续洞窟条件，每个候选明确 theme 和 fromFloor，缺省取首项。`capacity(scope)` 返回人数缺口和趟数上界。
- `validateDay(scope,trips)` 对每趟校验从 0 起的 wave 和 slot、开放起层、主题、三人队及禁招，禁止同波同坑或全天复用个体。满额返回 ready，未满返回 partial。missingTrips 是尚未安排的趟数，shortfall 是全日人数缺口。两坑 24 只排 8 趟，分别返回 1 和 3。两套方案各自校验。未来主题、耗时、回访、实收与省操作排序交给地下求解器。当前地下结果仅为单趟层数，`lootVerified=false`。
- 方块传 `{id,flavor,date}`，工厂传 `{type,date,fromFloor:1}`，精英传 `{id,tier}`。已核准的接口与各项目标的原版事件覆盖范围分开验收。计时方块按出场顺序执行，普通战斗沿用导入的自动换人开关。当前形态之外的变形、培养和投入均未加入。
- 调整格式示例为 `changes:[{key:'7:8',restore:['earthquake'],disable:[]}]`。每人一条，只对当前已学、可操作的技能做差，保留伤害招式。结果同时列出 proposed、原队 baseline、调整队 adjusted、实测差 measuredGain 和实际建议 changes。明确传入玩法的 metric 和最低实质差值 minGain。必须初筛有改善且独立复测严格超过阈值，默认阈值 0，只按所选指标比较。地下尚未校准收益，暂不采纳招式建议。禁止把单指标增量解释为整体最优。

## 调度与缓存

```js
import {createScheduler} from './scheduler.mjs'
const scheduler = createScheduler()
const task = scheduler.start({...input, quality:'quick', candidates:[
  {order:input.order, changes:[{key:'7:8',restore:['earthquake']}]}
]}, ({phase,done,total,reused}) => updateProgress(phase,done,total,reused))
const report = await task.result
// 对应方块输入使用 sample('bloc',{disabled:true})。中途可调用 task.cancel()。
// 完成后可复用 scheduler。离页时调用 scheduler.dispose()。
```

传入有序 candidates 后返回相同顺序的有效 plans 和带原始下标的 rejected。未传 candidates 时直接复测顶层 order。progress 按已处理样本计。Vue 使用 `useBoxTeam(computedRequest)`，调用 generate 开始，cancel 取消。输入切换、组件卸载、当前页导入、跨页存储更改和 pagehide 都能使旧任务停止。每个 Worker 一次处理一个小批，主线程校验任务号、导入版本、批号及种子范围。

- quick、standard、deep 的初筛场次为 10、30、100，正式复测为 100、1000、10000。默认从 13001 与 23001 开始，可传 `seeds:{screen,verify}`，完整预算不得交叠。前后队用同段种子，不重复累计。保留整数直方图，合并后重算分位数与奖励。
- 推荐缓存按快照、规则、目标、时段、候选、策略和预算区分。单队缓存按实际战斗条件、队序、有效状态、禁招、换人、阶段和种子段区分。地下派遣没有玩家的换人开关，按原版默认开启。库存仍保留原值，战斗和两层缓存使用有效值。工厂和精英按导入的开关分别复测。调度器只在内存保留最近 16 份报告、2048 个完整样本批。切换目标或档位能复用相同计算，导入或清空时丢弃。战斗或奖励规则改动时同步更新 request.mjs 的版本标记。
- 配队页面通过 `session.js` 和 `planStore.mjs` 在 IndexedDB 为每个玩法保留最近 3 组完成的方案，包括最终只排出部分行程的报告。页面选择和地下派遣进度随变更保存到 localStorage。导入标识、规则版本、模式、档位、目标、时段及上下文必须匹配。重新导入或清空会丢弃旧方案。存储不可用时显示提示并保留内存中的结果。
- 地下通道的 `useBoxRecommendations` 在同一标签页共享一轮运行。切换站内页面或查看大众推荐后，返回相同条件可继续查看进度。离页期间完成会写入方案缓存并释放计算实例。改条件、主动取消、重新导入或清空 Box、整页离开会终止运行。线程上限只在当前标签页内保留，切到后台沿用设备允许的上限，浏览器仍可能冻结页面。其他玩法沿用离页取消和后台限流。
- `NO_LEGAL_TEAM` 只用于人数或互斥组数量已有确定缺口。预算内没有合法候选用 `BUDGET_EXHAUSTED`。缺进度为 `MISSING_CONTEXT`。未进场或中止的任务不可当作战败。

### 0.6.33 计算结果缓存契约

- `request.mjs` 的 `version` 依次包含共享规则标记、原版 app 完整 SHA-256、游戏版本、Build。仅共享规则发生变化时调整首段。相同版本和 Build 下不同原版仍分别计算。
- `session.js` 按玩法读取 `reports`，仅当 `scope` 为当前 `JSON.stringify(['plans-1', version, revision, reportAlgorithm(mode)])`，条目键、导入序号与完成状态也匹配时才恢复。缺少指纹的旧报告不参与计算，下一次写入仅替换对应玩法的列表。规则升级不改 Box、页面选择、地下已派行程或手动图鉴。
- 同构建下改变选队、战斗样本使用或计分时，更新 `request.mjs` 的 `algorithms` 对应项。地下、方块、工厂分别维护。精英排名同时用于劳动所得的快速、标准、深度三档。只改变劳动所得的汇总方式时，单独更新 `eliteEarningsRun.mjs` 的 `earnings-2`。只改变地下某一路借位时，单独更新 `useBoxRecommendations.js` 对应的条件标记。求解器内部批次键和持久化报告键分开维护。
- 手动和塔模拟使用原始禁招。自动推荐通过 `openRequest` 放开可重排的自有成员，保留已派快照和借员。按队序传递 `plan.bans` 的最终状态，恢复提示仅列当前形态等级已学的招式。带队去模拟使用一次性请求，接收后按现行规则重算。
- 在站点目录用 Node 22 运行 `node --test --test-concurrency=1 scripts/box-compat-0633.test.mjs scripts/box-ownership.test.mjs scripts/box-pages-core.test.mjs`。用例覆盖解放胡帕的原始禁招、已学等级、五个入口的最终禁招、塔名单、旧缓存和已派进度。

## 0.6.31 / 3414d6b575 兼容修正

- 完整存档和书签在投影前排除 `lent`，导出 `ownedOnly:true`。序号及 `factoryIndices` 对应投影后的自有库存。旧精简文件已丢失来源信息，保留原顺序。仅导出当时正在派遣借用成员的玩家需要重导。未知图腾各字母在地区异色图鉴合计一格。
- `box-team-3` 计算报告按规则、构建和导入标识隔离。手选设置与已执行派遣按导入标识保存，继续读取先前 `plans-1` 记录，重导或清空仍会失效。
- 对战塔和工厂僵局按我方存活者合计余血比例乘以存活数除以 6，必须严格高于对方全队的余血比例，否则结束挑战。地下退出仍可推进。塔每层和阵亡时重选，基准上下 10 级均可优先出战。超过范围者按等级升序、同级能力总和升序补空位。
- Chrome 159 复核水主题 29203，禁飞叶风暴时第 43 层入场 HP 为 3821，禁用和恢复均通过 53 层。新版工厂与超梦逐种子结果见 `scripts/box-team-parity.test.mjs`，浏览器与离线 VM 分列。

## 0.6.292 历史战斗证据与边界

- 工厂水主题 29203 禁飞叶风暴。首场后第 76 次抽数用于训练家姓名，双人要抽两个不同姓名。粗补一次后第 42 层出现双打替补站位差，下一层入场 HP 曾为 3884，原版 3877。保留原位后，第 44 层还需清除离场混乱。恢复组 29206 第 52 层椰蛋树先离场又在同轮回场，原版撤销了它先前的待执行行动。40 场修正后逐种子通过层数相同。29203 禁用与恢复分别通过 53 和 48 层。奖励按实际走过的领奖节点结算。关闭自动换人另核 29203、29206 两种配置共 4 场。
- 超梦精英 I 以 meter.won 为准。自动开禁用与恢复超级角击胜 24、57 场，自动关胜 26、63 场。原版 400 场中落败时伴随的 fled 均同批携带 meter，不重复归类为主动退出。此处没有主动退出操作。其他精英关尚需单独核对。
- 地下、工厂的训练家僵局退出推进节点，击败和退出分列。工厂的判定分母只含存活队。冻结 29461 的第九轮有机会解冻，长战能执行第 201 轮。边界测试为定向状态，不推断自然频率。对战塔仍用已有独立口径。
