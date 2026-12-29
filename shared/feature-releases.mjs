// Keys identify a feature across locales. Each history is newest first.
// A baseline records existing behaviour, without claiming a release date.
const entry=(version,date,zh,en)=>({version,date,zh,en});
const baseline=(zh,en)=>[{
  ...entry('1.0.0','2026-12-21',zh,en),baseline:true
}];
export const releases={
  'tools/elite-earnings':[
    entry('1.2.3','2026-12-27','使用 Box 时可核对导出书签版本和最新版本。','When using your Box, compare the export bookmark version with the latest version.'),
    entry('1.2.2','2026-12-27','异色捕捉按调整后的超级团体战首领属性重算。旧版扫描结果不会覆盖新结果。','Shiny catch scans use the updated Mega Raid boss stats. Earlier scans no longer override new results.'),
    entry('1.2.1','2026-12-26','分开显示关卡入口、通关进度和领奖状态。只统计入口已确认且能从下一阶连续推进的目标。','Access, clears and rewards are shown separately. Progress estimates count only accessible targets with consecutive clears from the next tier.'),
    entry('1.2.0','2026-12-24','异色捕捉紧跟精英 V，多形态可展开切换。检测全部目标或单个目标时，每关可选快速 100 场、标准 1,000 场或深度 10,000 场。已完成同档或更高档的关卡会跳过。','Shiny capture now follows Tier V. Open it to switch forms. Scan all targets or one target with Quick (100 trials), Standard (1,000) or Deep (10,000) per battle. Stages already checked at this level or higher are skipped.'),
    entry('1.1.0','2026-12-24','新增异色捕捉，按图鉴登记情况筛选目标。全扫后可单独复核一关，选择快速、标准或深度计算，并设置计算线程上限。','Check Shiny catches and filter by Pokédex registration. After a scan, review one battle on Quick, Standard or Deep and set a worker limit.'),
    entry('1.0.0','2026-12-24','用我的 Box 检测 74 个精英目标的 370 个阶位，查看能连续推进到哪一阶、推荐编队和奖励记录。支持暂停和续算。','Check all 370 tiers across 74 Elite targets with My Box. See consecutive clears, suggested teams and recorded rewards. Pause and resume your scan.')
  ],
  'sim/tower':[
    entry('1.1.7','2026-12-27','Box 为空或读取失败时，可在队伍来源处直接切换到手动试队。','If your Box is missing or unreadable, switch to a manual team next to the Box status.'),
    entry('1.1.6','2026-12-27','使用 Box 时可核对导出书签版本和最新版本。','When using your Box, compare the export bookmark version with the latest version.'),
    entry('1.1.5','2026-12-26','更新对战塔选招和换人判定，修正后备队员上场后的战斗记录。','Updated move choice and switches in the Battle Tower and corrected the log when reserves enter.'),
    entry('1.1.4','2026-12-25','按 0.6.32 规则，先排除刺刺耳皮丘和三种特殊皮卡丘，再选出战成员。普通皮丘和皮卡丘仍可参战。','Tower selection now excludes Spiky-eared Pichu and the three special Pikachu forms before choosing a team, as in 0.6.32. Regular Pichu and Pikachu remain eligible.'),
    entry('1.1.3','2026-12-23','整盒爬塔按寄养成员已取回计算，仍按地区、等级和同组规则筛选出战与后备。','Full Box climbs include Pokémon after Day Care pickup. Region, level and family rules still apply to the team and reserves.'),
    entry('1.1.2','2026-12-23','按楼层和存活情况重新选出战者，修正超等级后备的补位顺序、开局名单和僵局判断。','Rebuild the lineup as floors change and members faint. Corrected overlevelled reserves, the opening roster and stalemates.'),
    entry('1.1.1','2026-12-22','手动试队时可按百分比调整带入的口味加成。整盒爬塔继续使用导入数据。','Edit imported taste bonuses as percentages in manual teams. Full Box climbs still use the imported values.'),
    entry('1.1.0','2026-12-22','手动试队可对每名队员禁用或恢复已学招式。使用我的 Box 时仍沿用导入配置。','Manual teams can disable or restore learned moves for each member. My Box continues to use its imported settings.'),
    entry('1.0.3','2026-12-22','区分通过层与战败层，列出僵局退出和首领战退出次数，说明重打时可获得的 BP。','Distinguish cleared floors from the failed floor, see stalemate and boss exits, and check which BP a repeat run awards.'),
    entry('1.0.2','2026-12-21','修正同速判定。宝可梦被换下时会取消尚未执行的行动，即使同一回合重新上场也要等到下一回合。相关层数和 BP 估算已更新。','Corrected Speed ties. Switching out cancels a pending action even if the Pokémon returns in the same round. This can change projected floors and BP.'),
    entry('1.0.1','2026-12-21','修正开局抽取、异常状态选招和冰冻回合。僵局退出仍推进楼层，单独统计胜场与退出。本周首次通关的 BP 计入每 10 层奖励。','Corrected opening draws, move selection under status effects and freeze timing. Stalemate exits advance the floor and are counted separately from wins. Weekly first-clear BP includes ten-floor milestones.'),
    entry('1.0.0','2026-12-21','可导入我的 Box，用整盒宝可梦模拟连续爬塔，查看通过层数分布和奖励。','Simulate a continuous climb using your full Box and review the distribution of floors cleared and rewards.')
  ],
  'sim/elite':[
    entry('1.5.0','2026-12-27','带入推荐阵容时保留借员。需要先打四场野战的关卡会继承剩余体力和异常状态，胜率只统计进入首领战的场次。','Guided teams retain their loaned Pokémon. On routes with four wild battles, remaining HP and status carry over. Win rates count only attempts that reach the boss.'),
    entry('1.4.2','2026-12-27','精英挑战的异色捕捉按新版首领属性估算击败率和捕获时间，普通精英各阶参数不变。','Shiny challenge estimates use updated boss stats for win rates and catch times. Regular Elite tiers are unchanged.'),
    entry('1.4.1','2026-12-26','更新精英首领倍率和招式。普通传说捕获耗时按投球失败次数计入保底。','Updated Elite boss multipliers and moves. Normal legendary capture time accounts for pity from failed throws.'),
    entry('1.4.0','2026-12-24','单列胜场平均回合，方便比较胜率相近的队伍。捕捉耗时仍按实际战斗步数估算。','Compare rounds per win for teams with similar win rates. Catch times still use battle steps.'),
    entry('1.3.2','2026-12-23','首领按开战人数累积怒气。队员倒下后，怒气增速保持不变。','Boss rage now scales with the starting party size. The rate stays the same after knockouts.'),
    entry('1.3.1','2026-12-23','适配 0.6.31 的麻痹免疫及捕获计时，电属性宝可梦免疫麻痹。','Updated capture timing and paralysis immunity for 0.6.31. Electric types are immune to paralysis.'),
    entry('1.3.0','2026-12-22','战报新增平均阵亡数。捕捉战显示基础捕捉率、4× 单次挑战时间、期望挑战次数和总挑战时间。万场胜率与平均回合保留两位小数。','Reports now show average faints. Capture battles show the base catch rate, time per attempt at 4×, expected attempts and total battle time. Win rate and average rounds use two decimals for 10,000 trials.'),
    entry('1.2.1','2026-12-22','从精英挑战带入队伍后，可按百分比修改口味加成，对照原队胜率。','Adjust imported taste bonuses as percentages and compare the win rate with the original Elite Challenge team.'),
    entry('1.2.0','2026-12-22','带入的队伍与手动编队共用编辑区。勾选异色可调图鉴加成，招式设置可禁用或恢复已学招式。','Imported and manual teams share the party editor. Select Shiny to adjust the Dex bonus, then use Move settings to disable or restore learned moves.'),
    entry('1.1.0','2026-12-22','接收攻略中的首领、难度和队伍。捕获战可切换 1× 或 4× 估时，符合连续挑战条件时显示平均捕获用时。','Import a boss, tier and lineup from the guide. Switch between 1× and 4× battle estimates and see average time to catch for repeatable encounters.'),
    entry('1.0.2','2026-12-22','在战报中核对挑战目标、难度、实际场次和队伍配置。捕获关分别显示单次挑战与胜后的捕捉率。','Check the target, difficulty, trials and lineup in the report. Catch encounters separate the chance per attempt from the chance after a win.'),
    entry('1.0.1','2026-12-21','按精英挑战规则检查队伍中的重复成员和特殊形态，修正同速出手与回合上限判定。','Checked duplicate team members and special forms against Elite Challenge rules. Corrected Speed ties and turn limits.'),
    ...baseline('按首领和难度估算队伍胜率。','Estimate win rates for a specific boss and tier.')
  ],
  'sim/mega':[
    entry('1.5.2','2026-12-27','更新八只异色传说超级团体战首领的生命值和威力，击败后每球基础捕获率仍为 1%。','Updated HP and power for eight Shiny Legendary Mega Raid bosses. The base catch chance after a win remains 1% per throw.'),
    entry('1.5.1','2026-12-26','更新超级团体战的首领倍率与场地伤害，普通捕获与精英首通分开计算。','Updated Mega Raid multipliers and field damage. Normal captures and first Elite clears are scored separately.'),
    entry('1.5.0','2026-12-24','战报分别统计全部挑战与获胜挑战的平均回合，未获胜时胜场均值留空。','Compare average rounds across all attempts with rounds per win. A dash indicates no wins.'),
    entry('1.4.1','2026-12-23','首领按开战人数累积怒气。队员倒下后，怒气增速保持不变。','Boss rage now scales with the starting party size. The rate stays the same after knockouts.'),
    entry('1.4.0','2026-12-23','可从原始固拉多七个阶段的核心池配队带入完整练度、图鉴加成及对应挑战阶段。','Load the tested builds and Shiny Dex bonuses for each of the seven Primal Groudon stages.'),
    entry('1.3.0','2026-12-22','查看队伍平均阵亡数和每名成员的伤害、存活率。可捕捉的团体战同时显示基础捕捉率及 4× 下预计需要的挑战次数和时间。','See average faints, damage and survival by party member. Catchable raids also show the base catch rate, expected attempts and estimated battle time at 4×.'),
    entry('1.2.1','2026-12-22','超级团体战队伍的口味加成与忌口减成都显示为百分比，可直接修改加成。','Mega Raid teams show taste bonuses and dislike penalties as percentages. Edit the bonus directly.'),
    entry('1.2.0','2026-12-22','保留攻略所选首领和挑战阶段，直接在队员卡片下调整练度、图鉴加成与禁用招式。','Keep the boss and challenge stage from the guide. Edit levels, ranks, Dex bonuses and disabled moves below the party cards.'),
    entry('1.1.0','2026-12-22','从精英挑战带队重测超级团体战。按战斗步数估算每场用时及连续挑战的平均捕获用时。','Replay a Mega capture team from Elite Challenge. Battle steps determine the estimated time per fight and average time to catch across repeated attempts.'),
    entry('1.0.2','2026-12-22','战报区分单次挑战捕捉率与胜后捕捉率，并列出本次使用的编队和场次。','Review the lineup and trial count alongside distinct per-attempt and post-win catch chances.'),
    entry('1.0.1','2026-12-21','修正超级团体战的同速出手与回合上限判定，击败和捕捉概率仍分开显示。','Corrected Speed ties and the turn limit in Mega Raids. Victory and capture chances remain separate.'),
    ...baseline('分别查看超级团体战的击败和捕捉概率。','Compare victory and capture chances in a Mega Raid.')
  ],
  'sim/chapterRaid':[
    entry('1.4.1','2026-12-26','章节超级团体战按实际天气和新版招式计算伤害。','Chapter Mega Raid damage uses the encounter weather and updated moves.'),
    entry('1.4.0','2026-12-24','战报新增胜场平均回合，和包含战败的全场平均回合分开显示。','See average rounds per win separately from the average across all attempts, including losses.'),
    entry('1.3.2','2026-12-23','首领按开战人数累积怒气。队员倒下后，怒气增速保持不变。','Boss rage now scales with the starting party size. The rate stays the same after knockouts.'),
    entry('1.3.1','2026-12-23','按 0.6.31 更新章节超级大比鸟的战斗参数和捕获计时。','Updated Mega Pidgeot’s Chapter Raid stats and capture timing for game 0.6.31.'),
    entry('1.3.0','2026-12-22','章节超级团体战新增平均阵亡数，可在同一战报中核对胜负、回合和队员表现。','Chapter Mega Raids now show average faints alongside wins, losses, rounds and individual performance.'),
    entry('1.2.1','2026-12-22','章节团体战带入的口味加成可逐项按百分比调整，未修改的属性保留原始精度。','Adjust each imported taste bonus by percentage in Chapter Mega Raids. Untouched stats retain full precision.'),
    entry('1.2.0','2026-12-22','带队后保留章节首领和对手颜色，可替换成员并修改图鉴加成、口味与禁用招式。','Keep the chapter boss and its shiny setting when loading a team. Swap members and edit Dex bonuses, tastes and disabled moves.'),
    entry('1.1.0','2026-12-22','从章节超级团体战带入首领、对手颜色和队伍，调整队员后与原方案对照。','Load the chapter raid boss, shiny setting and team from the guide. Compare an edited lineup with the original.'),
    entry('1.0.2','2026-12-22','战报集中展示目标、实际场次和成绩，可展开核对成员配置。','See the raid target, trial count and outcome together. Expand the lineup to check member settings.'),
    entry('1.0.1','2026-12-21','修正章节超级团体战的同速出手与回合上限判定。','Corrected Speed ties and the turn limit in Chapter Mega Raids.'),
    ...baseline('选择章节超级团体战对手，模拟队伍表现。','Test a team against a Chapter Mega Raid opponent.')
  ],
  'sim/bloc':[
    entry('1.2.5','2026-12-27','方块首领奖励显示游戏内等级与阶数，周末半阶以加号标明。','Reward labels match in-game levels and ranks. A plus sign marks weekend half ranks.'),
    entry('1.2.4','2026-12-26','修正招式免疫与最低伤害影响下的出招估算。','Corrected move estimates for immunities and minimum damage.'),
    entry('1.2.3','2026-12-23','修正可用攻击全部被免疫或没有伤害招式时的选招和伤害估算。','Corrected move choice and damage estimates when the boss is immune to every attack or no damaging move is available.'),
    entry('1.2.2','2026-12-23','按游戏 0.6.31 更新战斗判定，电属性宝可梦免疫麻痹。','Updated battle rules for game 0.6.31. Electric types are now immune to paralysis.'),
    entry('1.2.1','2026-12-22','用百分比调整队员的口味加成，首领的当日口味保持不变。','Edit party taste bonuses as percentages without changing the selected boss flavor.'),
    entry('1.2.0','2026-12-22','在完整编辑区替换队员，调整图鉴加成、口味和禁用招式，比较同一首领与口味下的平均突破。','Use the full party editor to swap members and adjust Dex bonuses, tastes and disabled moves. Compare average advances for the same boss and flavor.'),
    entry('1.1.0','2026-12-22','接收攻略所选的方块首领、口味和队员配置，保留原队供改动后对照。','Load the selected Pokéblock boss, flavor and party settings from the guide. Keep the original team for comparison.'),
    entry('1.0.2','2026-12-22','核对模拟设置和出战配置，设置对照后查看平均突破阶段的变化。','Review the setup and lineup, then compare the average number of stage advances with a baseline.'),
    entry('1.0.1','2026-12-21','按宝可方块首领规则检查队伍中不能同时上场的成员与形态。','Team checks now enforce which Pokémon and forms can fight together against a Pokéblock boss.'),
    ...baseline('模拟整场计时战斗，查看奖励档位和普通、虹色方块收益。','Run the full timed battle and check reward tiers, regular blocks and rainbow blocks.')
  ],
  'sim/worldboss':[
    entry('1.1.0','2026-12-27','可从世界首领直接带入当天任一破盾队及对应伤害目标。','Import any daily shield team from World Boss with its damage goal.'),
    entry('1.0.3','2026-12-26','护盾战采用新版招式和自动替换判定。','Shield battles use updated moves and automatic switching.'),
    entry('1.0.2','2026-12-23','按游戏 0.6.31 更新战斗判定，电属性宝可梦免疫麻痹。','Updated battle rules for game 0.6.31. Electric types are now immune to paralysis.'),
    entry('1.0.1','2026-12-22','战报列出达标和未达标场次、场均伤害及实际出战配置。','Check successful and missed shield targets, average damage and the lineup used in each simulation.'),
    ...baseline('模拟世界首领护盾战，查看伤害与达标率。','Estimate damage and the chance of reaching the World Boss shield target.')
  ],
  'sim/worldCatch':[
    entry('1.4.0','2026-12-27','可从世界首领带入捕捉阵容，调整后与原方案对照。','Import a World Boss catch team, adjust its build and compare it with the original.'),
    entry('1.3.3','2026-12-26','世界首领捕获采用新版招式与实际生效的战斗环境。','World Boss capture battles use updated moves and encounter conditions.'),
    entry('1.3.2','2026-12-23','首领按开战人数累积怒气。队员倒下后，怒气增速保持不变。','Boss rage now scales with the starting party size. The rate stays the same after knockouts.'),
    entry('1.3.1','2026-12-23','按游戏 0.6.31 更新战斗判定，电属性宝可梦免疫麻痹。','Updated battle rules for game 0.6.31. Electric types are now immune to paralysis.'),
    entry('1.3.0','2026-12-22','战报显示平均阵亡数、基础捕捉率、4× 单次挑战时间、期望挑战次数和总挑战时间。用时仅计首领战，不含等待开放的时间。','See average faints, base catch rate, time per attempt at 4×, expected attempts and total battle time. Estimates cover boss battles and exclude waiting for the event to open.'),
    entry('1.2.1','2026-12-22','切换到世界首领捕捉时，沿用队伍的口味加成与忌口减成按百分比显示。','When switching to World Boss capture, see taste bonuses and dislike penalties for the current team as percentages.'),
    entry('1.2.0','2026-12-22','世界首领捕捉可逐只禁用或恢复已学招式，卡片直接显示禁用项。','Disable or restore learned moves per party member for World capture. Party cards show disabled moves.'),
    entry('1.1.0','2026-12-22','按 1× 或 4× 估算世界首领单场战斗用时，不计等待再次出现的时间。','Estimate one World Boss battle at 1× or 4×. Time spent waiting for another encounter is excluded.'),
    entry('1.0.2','2026-12-22','区分每次挑战与胜后捕获概率，结合实际场次和队伍设置核对结果。','Compare catch chance per attempt and after a win with the trial count and team settings in view.'),
    entry('1.0.1','2026-12-21','修正世界首领捕捉战的同速出手与回合上限判定。','Corrected Speed ties and the turn limit in World Boss capture battles.'),
    ...baseline('估算世界首领捕捉战的表现。','Estimate the outcome of World Boss capture battles.')
  ],
  'sim/chapter':[
    entry('1.1.4','2026-12-26','开荒模拟按每场遭遇的昼夜、天气和新版招式计算。','Region simulations use encounter-specific time, weather and updated moves.'),
    entry('1.1.3','2026-12-23','修正烧伤和中毒时的招式选择，保留伤害公式中的固定值。','Corrected move choices under burn and poison by keeping the flat part of the damage formula.'),
    entry('1.1.2','2026-12-23','按游戏 0.6.31 更新战斗判定，电属性宝可梦免疫麻痹。','Updated battle rules for game 0.6.31. Electric types are now immune to paralysis.'),
    entry('1.1.1','2026-12-22','沿用带入的队伍开荒时，可直接填写口味加成百分比。','When using an imported team for regional progression, enter taste bonuses as percentages.'),
    entry('1.1.0','2026-12-22','地区开荒可在队员的招式设置中禁用或恢复已学招式，卡片标出禁用项。','Disable or restore learned moves for each party member in Region exploration. The party cards show disabled moves.'),
    entry('1.0.2','2026-12-22','战报保留所选章节和模拟条件，展开即可检查出战配置。','Check chapter and simulation settings in the report and expand the party to review builds.'),
    entry('1.0.1','2026-12-21','修正地区开荒中同速出手的顺序与连续战斗的回合上限判定。','Corrected Speed ties and turn limits during regional runs.'),
    ...baseline('模拟地区开荒，查看队伍在哪一战止步。','Find which battle stops a regional run.')
  ],
  'sim/league':[
    entry('1.4.1','2026-12-26','更新联盟战斗的换人判定与固定昼夜条件。','Updated Elite League switch decisions and fixed time-of-day conditions.'),
    entry('1.4.0','2026-12-24','单列成功通关的平均回合，提前战败的场次只计入全场平均回合。','See average rounds for successful clears. Early losses count only toward the overall average.'),
    entry('1.3.2','2026-12-23','修正烧伤和中毒时的招式选择，保留伤害公式中的固定值。','Corrected move choices under burn and poison by keeping the flat part of the damage formula.'),
    entry('1.3.1','2026-12-23','按游戏 0.6.31 更新战斗判定，电属性宝可梦免疫麻痹。','Updated battle rules for game 0.6.31. Electric types are now immune to paralysis.'),
    entry('1.3.0','2026-12-22','联盟战报新增平均阵亡数，按每次整轮挑战结束时的队伍状态统计。保留逐战复盘与队员存活率。','League reports now show average faints at the end of each run, alongside battle-by-battle reviews and individual survival rates.'),
    entry('1.2.1','2026-12-22','联盟队伍可按百分比微调每只宝可梦的口味加成，忌口属性同时标注减成。','Fine-tune taste bonuses for each League team member by percentage and see the penalty on the disliked stat.'),
    entry('1.2.0','2026-12-22','沿用联盟地区、难度及时段。可直接编辑队员练度、口味和禁用招式，恢复时一并还原原队与条件。','Keep the region, tier and time of day. Edit party stats, tastes and disabled moves, or restore the original lineup and settings.'),
    entry('1.1.0','2026-12-22','从联盟挑战带入地区、难度与推荐队，使用同一组随机种子比较队伍调整。','Load a region, tier and recommended team from the league guide. Compare changes using the same random seeds.'),
    entry('1.0.2','2026-12-22','查看联盟模拟的实际场次、参战配置与对照结果。','Review League trial counts, team settings and baseline comparisons in the report.'),
    entry('1.0.1','2026-12-21','修正联盟连战中的同速出手与回合上限判定。','Corrected Speed ties and turn limits in League battles.'),
    ...baseline('模拟联盟连战，逐场检查队伍表现。','Review individual battles in a League run.')
  ],
  'sim/candy':[
    entry('1.3.0','2026-12-28','可带入 18 种属性的毕业队，保留队序、口味和禁用招式。调整配置后得到新的模拟估算，原队实收仍在工厂攻略中查看。','Import endgame teams for all 18 types with their lineup order, tastes and disabled moves. Edits produce a new estimate. The Factory guide keeps the original collected rewards.'),
    entry('1.2.4','2026-12-26','糖果工厂双打按两个对手的威胁共同决定出战位置。','Candy Factory doubles now weigh both opposing Pokémon when choosing active slots.'),
    entry('1.2.3','2026-12-23','修正烧伤和中毒时的招式选择，保留伤害公式中的固定值。','Corrected move choices under burn and poison by keeping the flat part of the damage formula.'),
    entry('1.2.2','2026-12-23','按存活人数折算僵局时的剩余体力，修正停层和糖果估算。','Stalemates now account for the surviving team size when calculating the final floor and candy rewards.'),
    entry('1.2.1','2026-12-22','带入的队员可按百分比调整口味加成，再对照预计通关层数。','Adjust imported taste bonuses as percentages and compare projected floors cleared in the Candy Factory.'),
    entry('1.2.0','2026-12-22','带队后可修改异色图鉴加成、口味点数和禁用招式，按相同主题与日期比较队伍表现。','Edit Shiny Dex bonuses, taste points and disabled moves on an imported team. Compare results for the same theme and date.'),
    entry('1.1.0','2026-12-22','按攻略的属性主题与队伍复测糖果工厂，可改动等级、进阶和队序后比较。','Replay a Candy Factory team with its type theme. Compare results after changing levels, ranks or party order.'),
    entry('1.0.2','2026-12-22','分列爬层结束原因，区分战败和等级不足未开战，可核对本次队伍设置。','Check the team used and distinguish battle losses from runs stopped by level requirements.'),
    entry('1.0.1','2026-12-21','修正工厂连战中的换人、同速、僵局退出和楼层奖励模拟。换下的成员不会在同一回合回场后补行动。','Corrected switches, Speed ties, stalemate exits and reward estimates during Factory runs. Returning in the same round no longer restores a cancelled action.'),
    ...baseline('查看连续挑战的通过层数及糖果奖励。','See floors cleared and candy rewards in a continuous run.')
  ],
  'sim/underground':[
    entry('1.5.0','2026-12-28','支持 12 种洞穴。带队时保留借员位置，按每层结束时的实际存活人数计算破墙用时。','Simulate all 12 cave types. Imported teams keep the borrowed slot. Wall time uses the number of Pokémon still standing after each floor.'),
    entry('1.4.1','2026-12-27','从按奖励筛选的排程带队模拟时，沿用该趟的起层、队序和借员口味。','Simulating a trip from a reward plan carries over its starting floor, team order and guest taste.'),
    entry('1.4.0','2026-12-26','可从新版四坑排程带入每趟的洞窟、起始层、队序和练度，逐队复算到达层数。','Bring the cave, starting floor, party order and training from any trip in the new four-bay schedule into the simulator to check how far that team can go.'),
    entry('1.3.1','2026-12-26','修正地下通道的行动顺序和选招估算，按新版招式计算层数。','Corrected turn order and move estimates. Floor projections use updated moves.'),
    entry('1.3.0','2026-12-23','从地下配队带队来模拟时可带入建议借用的宝可梦和假设练度，复算这趟的通过层数。亲密度只影响排程里的奖励。','Replay an Underground trip with the suggested guest and its assumed training level to estimate floors cleared. Friendship affects rewards in the daily plan only.'),
    entry('1.2.3','2026-12-23','修正烧伤和中毒时的招式选择，保留伤害公式中的固定值。','Corrected move choices under burn and poison by keeping the flat part of the damage formula.'),
    entry('1.2.2','2026-12-23','按游戏 0.6.31 更新战斗判定，电属性宝可梦免疫麻痹。','Updated battle rules for game 0.6.31. Electric types are now immune to paralysis.'),
    entry('1.2.1','2026-12-22','单趟模拟可按百分比调整队员的口味加成，双项加成可分别修改。','Edit taste bonuses as percentages for a single dispatch. If a member has two bonuses, adjust them independently.'),
    entry('1.2.0','2026-12-22','在完整编辑区调整单趟派遣的成员、图鉴加成和禁用招式，保留原队供同条件对照。','Edit members, Dex bonuses and disabled moves for one trip in the full editor. Compare with the original team under the same conditions.'),
    entry('1.1.0','2026-12-22','接收地下通道单趟派遣的条件与队伍，在相同起始层比较两套配置。','Import one Underground trip with its team and conditions. Compare both lineups from the same starting floor.'),
    entry('1.0.2','2026-12-22','结合起层和实际模拟场次查看平均通过层数，区分不同结束原因。','Read average floors cleared with the starting floor, trial count and reasons runs ended.'),
    entry('1.0.1','2026-12-21','修正地下探索的编队检查、回合上限和僵局判定。退出战斗与击败守卫分别统计。','Corrected party checks, turn limits and stalemates in Underground runs. Exiting a battle is tracked separately from defeating a guard.'),
    ...baseline('模拟地下探索，回看最高与最低层数对应的战斗。','Replay the highest and lowest Underground runs.')
  ],
  'sim/duel':[
    entry('1.1.5','2026-12-26','自定义对战使用新版技能与多目标换人规则。达克莱伊在 28 级学会暗黑洞。','Custom battles use updated moves and multi-target switching. Darkrai learns Dark Void at level 28.'),
    entry('1.1.4','2026-12-23','修正烧伤和中毒时的招式选择，保留伤害公式中的固定值。','Corrected move choices under burn and poison by keeping the flat part of the damage formula.'),
    entry('1.1.3','2026-12-23','按游戏 0.6.31 更新战斗判定，电属性宝可梦免疫麻痹。','Updated battle rules for game 0.6.31. Electric types are now immune to paralysis.'),
    entry('1.1.2','2026-12-22','精简自定义对战战报，移除战败对手列表。仍可展开出战配置核对双方队伍。','Removed the list of opponents that defeated your team. Expand the battle setup to check both teams.'),
    entry('1.1.1','2026-12-22','自定义对战沿用带入队伍时，可按百分比调整各项口味加成。','Edit individual taste bonuses as percentages when using an imported team in a custom battle.'),
    entry('1.1.0','2026-12-22','自定义对战可在己方队伍中逐只设置禁用招式，替换队员时清除原成员的禁招。','Set disabled moves for each member of your own team. Swapping a member clears that slot’s previous move restrictions.'),
    entry('1.0.2','2026-12-22','多人对战列出对手，战报可核对双方配置与本次模拟场次。','Identify opponents in multi-Pokémon battles and review the lineups and trial count in the report.'),
    entry('1.0.1','2026-12-21','修正自定义对战中的同速出手与回合上限判定。','Corrected Speed ties and the turn limit in custom battles.'),
    ...baseline('选择对战双方并比较模拟结果。','Choose both sides and compare battle outcomes.')
  ],

  'tools/box':[
    entry('1.7.1','2026-12-27','读取本机 Box 失败时，显示原因和重新导入入口。首次使用时仍可直接导入。','If your saved Box cannot be read, see what went wrong and import it again. First-time users still see the import option.'),
    entry('1.7.0','2026-12-27','导出书签会把版本写入 Box。导入后可核对来源版本和最新版本，旧文件未记录版本时显示未知。','The export bookmark records its version in the Box file. Compare it with the latest version after import. Older files without a version show Unknown.'),
    entry('1.6.3','2026-12-27','导出和导入时保留地下通道的历史最高层。游戏可选的起层更高时，请更新书签并重新导入。','Box exports and imports now keep your Underground depth record. If the game offers a higher start, update the bookmark and import a fresh export.'),
    entry('1.6.2','2026-12-26','导入旧 Box 后，配队不再要求恢复已经学不到的招式。更新战斗规则后，旧报告不会覆盖新计算。','Old Box imports no longer prompt you to restore unavailable moves. Cached reports respect the game and solver versions.'),
    entry('1.6.1','2026-12-25','修复含圣诞皮卡丘的 Box 无法导入的问题。保留原队伍顺序，并按新版规则筛选可进塔成员。','Boxes containing Holiday Pikachu now import in their original order. The Tower filter follows the new eligibility rules.'),
    entry('1.6.0','2026-12-24','更新一次书签并重新导入，即可同步普通与异色图鉴、精英通关和奖励记录。旧 Box 仍可配队。','Update the bookmark and import a fresh export to sync both Pokédex views, Elite clears and rewards. Older Box files still work for team planning.'),
    entry('1.5.0','2026-12-24','新版书签会保存普通图鉴的头像状态。从「我的 Box」可直接打开交换异色和图鉴大全。','The updated bookmark saves Pokédex portrait states. Open Shiny Trades or the Pokédex directly from My Box.'),
    entry('1.4.0','2026-12-24','四种玩法配队时，自有成员从全部招式开启开始评选。原有禁招仅用于提示需要调整的设置，导入的 Box 保持原样。','Team recommendations in all four modes start with all moves enabled for your own Pokémon. Imported restrictions help identify changes to make. Your saved Box stays intact.'),
    entry('1.3.3','2026-12-23','正在地下通道、培育屋或糖果工厂的自有成员也能参与配队模拟。原有 Box 可以继续使用，重算时会采用新规则。','Team simulations include your own Pokémon after an expedition, Day Care pickup or a Factory run. Keep your current Box and generate a new result.'),
    entry('1.3.2','2026-12-23','新版书签可为地下配队标出出战、团战和其他坑位待命的自有成员。旧 Box 仍可导入。','The updated bookmark flags owned members in battle, raid lineups or other Underground bays. Older Box files still work.'),
    entry('1.3.1','2026-12-23','新版导出书签排除借来的宝可梦，保留寄养及地下派遣成员。导出时队伍有借用成员的旧文件需重新导出。未知图腾任一异色字母均可计入城都图鉴。','The new bookmark excludes loans and keeps your Pokémon in Day Care or on trips. Export again if an older file included borrowed teammates. Any Shiny Unown letter now counts toward Johto.'),
    entry('1.3.0','2026-12-22','手机上可复制完整的导出书签地址。若浏览器拒绝复制，可手动选取，并按安卓步骤在游戏页调用书签。','Copy the full export bookmark address on mobile or select it manually if clipboard access is blocked. Follow the Android steps to run the bookmark on the game page.'),
    entry('1.2.0','2026-12-22','配队方案保存在当前浏览器，每个玩法保留最近 3 组。重新导入或清空 Box 会同时移除旧方案。','This browser keeps the last three team plans per mode. Importing again or clearing My Box also removes your saved plans.'),
    entry('1.1.2','2026-12-22','区分待确认的文件和已导入的 Box，突出总数、异色数量、可上阵人数与自动替换设置。','Check whether an import is pending or saved, with clearer totals, shiny counts, available members and auto-switch settings.'),
    entry('1.1.1','2026-12-21','旧 Box 会标出缺失的地下进度、地区归属和工厂占用信息。需要更新导出书签时，可直接查看重新导入的方法。','Older exports now flag missing Underground progress, region links and Factory assignments. Follow the import instructions to refresh your export bookmark when needed.'),
    entry('1.1.0','2026-12-21','一次导入可用于地下通道、宝可方块首领、糖果工厂和精英挑战配队。各攻略默认展示大众推荐。切换到「我的 Box」后可选择快速、标准或深度计算，结果在本机复用。','Import once for Underground, Pokéblock bosses, Candy Factory and Elite Challenges. Guides still open with public teams. Select My Box to run a quick, standard or deep search and reuse results locally.'),
    ...baseline('在本机导入和管理 Box，保留个体练度和禁用招式。','Import a Box locally with individual training levels and disabled moves.')
  ],
  'tools/win-rate':[
    entry('1.8.0','2026-12-28','编队时可选无口味、单项加成或连续转喂，包括同时提升攻击和特攻。模拟保留未舍入的加成和忌口，战报显示两项加成。换人或切换玩法时清除不再适用的借员标记。','Select no taste, a single bonus or a feeding sequence that switches flavors, including splits between Attack and Sp. Atk. Battles use unrounded bonuses and the original dislike. Reports show both bonuses. Replacing a Pokémon or changing modes clears obsolete loan markers.'),
    entry('1.7.1','2026-12-27','编队逐只标明图鉴加成，破盾显示固定异色加成。对战塔只在队伍来源处提示 Box 状态，切换到手动试队后可照常模拟。','Party cards label each Dex bonus and distinguish the fixed shield bonus. Battle Tower shows Box status once, next to the team source. Manual teams remain available.'),
    entry('1.7.0','2026-12-27','支持从新版精英挑战及世界首领带入队伍，保留借员和出战设置。修正自动换人和群体招式同分时的选择。','Import teams from Elite Challenge and World Boss with loans and battle settings intact. Corrected auto-switch estimates and tie-breaking for group moves.'),
    entry('1.6.4','2026-12-27','修正方块首领阶数显示，对战塔的我的 Box 显示来源与最新书签版本。','Corrected Pokéblock boss rank labels. The Battle Tower now shows the source and latest bookmark versions in My Box.'),
    entry('1.6.3','2026-12-27','同步游戏 0.6.342 的战斗数据和捕获估时。更新前的战报需要重新计算，已导入的 Box 和设置保留。','Updated battle data and catch estimates for game 0.6.342. Recalculate earlier reports. Your imported Box and settings are retained.'),
    entry('1.6.2','2026-12-26','按 0.6.332 更新招式和战斗判定。模拟界面显示实际生效的昼夜与精神场地。','Updated moves and battle rules for 0.6.332. The arena shows the active time of day and Psychic Terrain.'),
    entry('1.6.1','2026-12-25','可选择圣诞皮卡丘参战。只有普通色的特殊形态不再提供异色开关。','Holiday Pikachu is available for simulations. Forms without a Shiny variant no longer offer a Shiny toggle.'),
    entry('1.6.0','2026-12-24','精英、超级团体战捕捉、章节超级团体战和精英联盟战报新增胜场平均回合，可与全场平均回合分开比较。','Reports for Elite Challenge, Mega capture, Chapter Mega and Elite League now show average rounds per win alongside average rounds per attempt.'),
    entry('1.5.0','2026-12-23','支持从地下通道带入含建议借员的队伍复算层数。对战塔整盒模拟纳入可从培育屋取回的成员。','Replay Underground teams with a suggested guest. Full Box Tower simulations now include Pokémon you can pick up from Day Care.'),
    entry('1.4.2','2026-12-23','适配 0.6.311 的首领怒气和异常状态选招。带队后增减队员会重新计算胜率和捕获耗时。','Updated boss rage and move selection for 0.6.311. Editing the party size now affects win rates and capture time estimates.'),
    entry('1.4.1','2026-12-23','适配游戏 0.6.31，更新麻痹免疫、对战塔补位、爬层僵局及捕获计时。','Updated paralysis immunity, Tower substitutions, climb stalemates and capture timing for game 0.6.31.'),
    entry('1.4.0','2026-12-22','精英战报与攻略中的「我的 Box」统一统计，新增平均阵亡数。捕捉战将基础捕捉率、4× 单次用时、期望次数和总用时集中展示，模拟器保留「设为对照」。','Elite reports now match My Box in the guide and include average faints. Capture metrics group the base catch rate, time per attempt at 4×, expected attempts and total battle time. You can still set a baseline in the simulator.'),
    entry('1.3.1','2026-12-22','带入队伍后，口味加成可直接按百分比调整。25 点物攻显示为 +20%，忌口特攻显示为 −20%。未修改的属性按原始精度计算。','Edit imported taste bonuses as percentages. For example, 25 Attack points show as +20%, and a Special Attack dislike shows as −20%. Unedited stats keep their full precision.'),
    entry('1.3.0','2026-12-22','带队后直接进入完整的出战队伍编辑区。可替换成员、调整异色图鉴加成与口味、禁用或恢复招式。同条件下可与原队对照，一键还原不会修改 Box。','Open guide teams in the full party editor. Swap members, adjust Shiny Dex bonuses and tastes, or disable and restore moves. Compare under the same conditions or restore the original without changing My Box.'),
    entry('1.2.0','2026-12-22','从攻略带入队伍和挑战条件，修改等级、进阶或顺序后用相同种子与原队对照。修改不会写回 Box。','Bring a team and challenge settings from a guide. Test levels, ranks or positions against the original team with the same seeds. My Box stays unchanged.'),
    entry('1.1.0','2026-12-22','战报列出模拟场次、实际设置与结果，可展开核对队伍配置。切换对照时显示对应指标的变化。','Reports show trial counts, active settings and results together. Expand the lineup to check each build and compare the relevant metric with a baseline.'),
    entry('1.0.1','2026-12-21','修正回合制对战的同速判定和回合上限，按玩法检查编队限制。各场景的具体调整见标题旁的更新记录。','Corrected Speed ties and turn limits in turn-based battles. Team checks now follow the rules of each mode. Open the history beside a mode title for details.'),
    ...baseline('配置队伍与对战条件，比较多次模拟的结果。各玩法的更新记录在对战场景标题旁。','Configure teams and conditions and compare simulation results. Each mode has its own history beside the arena title.')
  ],
  'guide/underground':[
    entry('2.0.0','2026-12-28','从 12 种洞穴中填入当前坑位，每次刷新后补上新洞。大众推荐和我的 Box 会按剩余趟数、可用队员与借位重新安排。可选总收益优先或省操作优先。每波按最慢一队计时，从首派起累计 24 小时。旧版大众方案暂停，记录保留。','Enter the caves in your bays and fill in new ones after each refresh. Both public and My Box plans use the 12 cave types, remaining trips, available Pokémon and loans. Choose higher yield or fewer visits. The 24-hour budget starts with the first dispatch and each wave takes as long as its slowest team. Previous public plans are paused with their records saved.'),
    entry('1.16.0','2026-12-27','大众推荐逐只标明异色图鉴加成。我的 Box 按所选奖励侧重和巴黎午夜前预计可收的奖励选队，保留各步进度，完成后展示最终排程。修复自由借位漏选自有队和未排满却显示完成的问题。','Guide teams show each Shiny Dex bonus. My Box uses your reward priority and expected rewards before midnight in Paris. See each step and the final schedules when ready. Fixed missed owned teams when borrowing is allowed and incomplete schedules shown as full.'),
    entry('1.15.0','2026-12-27','混选奖励时优先计算所选侧重，先显示暂定十趟方案，再完成全部搜索。两种配队的分布图都从起始层画起，到达层包含倒下的那一层。','Mixed rewards prioritize your selection and show a provisional ten-trip plan while the full search continues. Charts in both views start at the chosen floor and include the floor where the team fell.'),
    entry('1.14.0','2026-12-27','大众推荐与我的 Box 都可按坑位下拉选洞、先选奖励侧重，再查看预计通过层数、常见范围、实测极值和分布图。我的 Box 展开线程设置并显示书签版本。深度计算提速，增加全天配队复核，减少调整口味后漏掉高收益组合的情况。','Pick a cave for each slot and set reward priorities in either planner. View the mean, middle 80%, observed extremes and distribution of floors cleared. My Box shows worker settings and bookmark versions. Deep searches run faster and check more full-day lineups to avoid overlooking strong teams after taste changes.'),
    entry('1.13.0','2026-12-27','大众推荐和我的 Box 都能按五档进阶石和神奇糖果选队。可比较借位与全自有方案、查看借员口味和午夜前可领的奖励。快速计算遇到借位组合拥挤时会多核对一套全天排程。','Choose any of five stone tiers and Rare Candy in both planners. Compare guest and owned teams, check guest tastes and see what you can collect before midnight. Quick mode checks another daily lineup when guest options crowd the search.'),
    entry('1.12.2','2026-12-26','大众推荐中，收齐两队后点一次即可查看下一波。移除本波预计收齐时刻、「记录派出时间」和「洞名不符」按钮。保留每队预计耗时、已保存的进度和跨日提醒。','In public recommendations, collect both teams and tap once to see the next wave. Removed the wave return clock and the “Record dispatch time” and “Cave mismatch” buttons. Trip durations, saved progress, and overnight reminders are still available.'),
    entry('1.12.1','2026-12-26','大众推荐恢复洞窟属性卡和原来的队伍卡。选齐四洞后，比较「自由借位」和「全自有」，确认后再查看第一波。已记录的派遣进度可以继续使用。','Public teams use the original cave type cards and team cards again. Pick four caves, compare Loans allowed with Own only, then confirm to see the first wave. You can resume your saved dispatch progress.'),
    entry('1.12.0','2026-12-26','选出当前四个洞窟，按五波完成十趟派遣。培养和毕业回收都可比较自由借位与全自有，进度保存在本机。我的 Box 会复核借员和闲置成员的替换收益。排程已修正借员倒下后的过墙耗时。','Choose the four open caves and follow five waves of two trips. Compare optional loans with your own teams for training or recycling. Progress is saved on this device. My Box checks swaps with guests and unused teammates. Schedules now account for wall timing after a guest faints.'),
    entry('1.11.1','2026-12-26','我的 Box 按 0.6.332 的战斗和掉落规则重新估算派遣，借员沿用借入方的图鉴加成。','My Box uses 0.6.332 battle and loot rules for expeditions. Guests use the borrowing trainer’s Dex bonus.'),
    entry('1.11.0','2026-12-25','我的 Box 可在十趟中分别借用十只相同形态的宝可梦，按 30 位假设好友计算，每趟最多借一只。推荐按图标和数量汇总，仍可查看不借方案。','My Box can plan up to ten trips with one guest each, including identical forms from different friends. Plans assume 30 friends. Icons and counts summarize the guests, and you can still view your own teams.'),
    entry('1.10.1','2026-12-24','「我的 Box」与大众推荐统一队伍卡片。每队顶部显示起始层、预计到达层数、预计耗时和碎片等值。借员和招式调整标在队员旁，展开收益明细可查看真碎片和晶洞折价。','My Box now uses the same team cards as the public guide. See the start floor, estimated final floor, duration and shard value above each team. Guest and move instructions appear on the member cards. Open Yield details for shards and geode value.'),
    entry('1.10.0','2026-12-24','毕业队伍直接显示起始层、预计到达层数、耗时和碎片等值。保留两套日程，移除自选队员、缺员替补和单洞冲层筛选。按自己持有的宝可梦配队请用「我的 Box」。','See the start floor, estimated final floor, time and shard value for each endgame team. Both daily schedules remain. Use My Box for your own roster. Manual teams, substitutes and the single-cave push filter have been removed.'),
    entry('1.9.0','2026-12-24','选洞和查看队伍时可直接看属性。远古洞窟为龙、格斗、妖精。「我的 Box」计算时可以切到站内其他页面，返回后查看进度或结果。切到后台保留所选线程上限，刷新会中止未完成的计算。','Cave and team selections now show types. Ancient Cavern features Dragon, Fighting and Fairy. Leave My Box for another page on this site and return to check progress or results. Background tabs keep your worker limit. Reloading stops unfinished runs.'),
    entry('1.8.1','2026-12-24','加快「我的 Box」地下配队计算。搜索范围、复测场数和线程设置保持不变。','My Box now plans Underground teams faster with the same search scope, trial counts and worker settings.'),
    entry('1.8.0','2026-12-24','「我的 Box」可在高级设置中选择计算线程上限。初筛、试招和复测支持并行，比较借员时复用相同战斗并显示分轮进度。自有队员从全开招式起算，借位前会提示地区限制。','Choose a worker limit in Advanced settings. My Box runs screening, move trials and verification in parallel, reuses matching battles across guest comparisons and shows progress by round. Owned moves start enabled. The planner flags region restrictions before borrowing.'),
    entry('1.7.0','2026-12-23','「我的 Box」可开启「推荐好友借位」，选择亲密度后比较借一只和不借的全天收益与回访次数。请在游戏里确认好友能否借出。自有成员按已归队计算，续排保留已派队伍。','In My Box, turn on Suggest a guest and choose a friendship tier to compare daily yield and visits with and without one guest. Check availability in game. Plans assume your own Pokémon have returned and keep trips you already sent.'),
    entry('1.6.3','2026-12-23','我的 Box 续排按实际洞窟匹配坑位，保留已派成员。新版书签会提示出战和编队冲突。','Resumed My Box plans match visible caves to their bays and reserve dispatched members. The updated bookmark flags lineup conflicts.'),
    entry('1.6.2','2026-12-23','恢复 0.6.31 的我的 Box 排程，排除借用成员，保留在途占用。自有队收益和耗时按估算展示。','Restored My Box planning for 0.6.31. Borrowed Pokémon are excluded and active assignments are preserved. Rewards and durations are estimates.'),
    entry('1.6.1','2026-12-22','我的 Box 深度计算在较慢的批次内也会更新已完成场次。排程算好后立即显示，同时在本机保存。','My Box now shows completed trials during slower batches. The daily plan appears as soon as it is ready while it saves locally.'),
    entry('1.6.0','2026-12-22','我的 Box 开三坑或四坑时，选好首屏洞窟即可生成全天排程。先比较不重复用人的队伍组合，再按必定出现的洞窟分波。派齐本波，等全部结束并领完，再按洞名派下一波。保留总收益和省操作两种方案。','With three or four bays, select the opening caves in My Box to plan the day. The planner compares teams with no shared members and schedules only guaranteed caves. Send each wave together, collect all its teams, then match the next wave by cave name. Choose higher yield or fewer visits.'),
    entry('1.5.2','2026-12-22','带单趟队伍去模拟时，可分别修改两项口味加成的百分比，保留其他属性的原始精度。','Simulate a dispatch to adjust two taste bonuses independently by percentage. Untouched stats retain full precision.'),
    entry('1.5.1','2026-12-22','所选派遣直接载入完整的模拟界面。沿用洞窟和起始层，调整成员、图鉴加成或招式后再比较。','Open the selected trip in the full simulator. Keep the cavern and starting floor while comparing members, Dex bonuses or moves.'),
    entry('1.5.0','2026-12-22','从大众推荐或我的 Box 选择一趟派遣，带上洞窟、起始层和队伍去模拟，比较调整后的通过层数。','Choose a single trip from a public or My Box plan. Take its cavern, starting floor and team to the simulator to compare how far each lineup gets.'),
    entry('1.4.0','2026-12-22','刷新或重开网页后可恢复匹配的派遣方案、洞窟选择和收队进度。需要重新搜索时，点击「重新计算」。','Reload or reopen the guide to recover matching dispatch plans, cave choices and collection progress. Choose Recalculate to run a new search.'),
    entry('1.3.0','2026-12-22','每队显示预计通过层数，高起层另列平均通关至哪层。区分本轮派遣与后续预案，在站内切页后可继续查看排程和收队进度。','Each team shows expected floors cleared and, for higher starts, the average last floor cleared. Current dispatches and later plans are separate. Return from another guide to resume your schedule and collections.'),
    entry('1.2.2','2026-12-22','我的 Box 会把可从培育屋取回的成员计入可用数量和派遣方案。入选时，在对应趟次标出要取回的宝可梦及 Box 编号。','My Box now counts Pokémon in Day Care as available for expeditions. Each trip lists the names and Box numbers of any Pokémon to collect before sending the team.'),
    entry('1.2.1','2026-12-21','修正旧 Box 因神奥地区归属而无法组队的问题。通常只需选择当前洞窟，按全天上限和在途成员已归队模拟。切换收益与省操作方案时，可预览各自的首队。','Fixed a Sinnoh region mismatch that could leave older Boxes without a team. Usually you only need to select the current caves. The plan assumes a full day with expedition members back. Preview the first team for each plan.'),
    entry('1.2.0','2026-12-21','切换到「我的 Box」，按已开启的坑洞和每日最大派遣次数安排全天队伍。可比较总收益优先和省操作优先两套方案，收益和回访次数均为估算。','Switch to My Box to plan a full day using your open slots and daily dispatch limit. Compare Yield first with Fewer visits. Rewards and visit counts are estimates.'),
    entry('1.1.0','2026-12-19','支持多个位置的替补选择与全天队伍冲突检查。','Choose replacements for multiple slots and check team conflicts across the day.'),
    entry('1.0.0','2026-12-13','按波次查看全天派遣队伍。','View daily expeditions by wave.')
  ],
  'guide/candy-factory':[
    entry('2.0.0','2026-12-28','大众推荐改为 18 种属性的满练 R5 毕业队。每队按 30 个主题日、每天两趟的实收统计奖励。经验糖折算值上调 35%，不宜用新旧经验差衡量换队收益。','Public picks now cover fully trained Rank 5 teams for all 18 types. Rewards use actual collections from two runs per day over 30 matching days per type. Candy XP values rose by 35%, so the difference from older totals cannot measure the effect of changing teams.'),
    entry('1.5.3','2026-12-27','大众推荐在每只异色宝可梦下分开显示图鉴和口味加成。Box 读取失败时可直接重新导入，生成配队后才显示推荐队员。','Guide teams show each Shiny Dex bonus separately from taste. Reimport your Box if it cannot be read. The team preview appears once a recommendation is ready.'),
    entry('1.5.2','2026-12-27','两种推荐共用属性选择卡片。我的 Box 显示书签版本，计算前隐藏队员预览。','Both planners use the same type cards. My Box shows bookmark versions and hides the lineup until results are ready.'),
    entry('1.5.1','2026-12-26','我的 Box 按新版双打规则同时评估两个对手，修正首发和后续替换。','My Box now weighs both opponents when choosing leads and replacements in doubles.'),
    entry('1.5.0','2026-12-24','「我的 Box」先按全部招式开启评选队伍，显示最终禁招与需要恢复的招式。仅恢复原有禁招不计作试招收益。','My Box evaluates teams with all moves enabled and shows the final restrictions and moves to restore. Restoring a previously disabled move alone earns no extra trial credit.'),
    entry('1.4.6','2026-12-23','「我的 Box」按工厂本趟结束、地下队员已归队计算，新一轮配队不再漏掉临时占用的成员。','My Box builds the next team assuming the current Factory run has ended and Underground members have returned.'),
    entry('1.4.5','2026-12-23','修正我的 Box 队员烧伤或中毒时的选招，重新估算通过层数和收益。','My Box now accounts for corrected move choices under burn and poison when estimating floors and rewards.'),
    entry('1.4.4','2026-12-23','修正我的 Box 在僵局时的停层与领奖估算。说明模拟使用通关卡洛斯联盟后的对手池。','Corrected My Box floors and rewards after stalemates. Teams are tested against the post-Kalos League opponent pool.'),
    entry('1.4.3','2026-12-22','我的 Box 在较慢的批次内也会更新场次，额外的多人同速复核单独显示进度。结果生成后立即显示。','My Box updates trial counts within slower batches and shows separate progress for multi-way speed tie checks. Results appear as soon as they are ready.'),
    entry('1.4.2','2026-12-22','带队去模拟后，可按百分比调整队员的口味加成并对照原方案。','Choose Simulate this team to edit taste bonuses as percentages and compare with the original run.'),
    entry('1.4.1','2026-12-22','带队时沿用属性主题、日期和队员练度，进入完整编辑区后可改口味和图鉴加成再试。','Send the type theme, date and team to the full editor. Try different tastes and Dex bonuses without reentering the challenge settings.'),
    entry('1.4.0','2026-12-22','将推荐队和挑战主题带入模拟，保留队员练度和禁用招式，比较改动后的表现。','Send the team and challenge theme to the simulator. Keep member levels, ranks and disabled moves as the starting point for comparisons.'),
    entry('1.3.0','2026-12-22','重新打开网页时恢复工厂主题。Box、日期、时段和计算条件匹配时可直接查看上次方案。','Reopen the page to restore your Factory type. When the Box, date, time of day and settings match, the previous result is ready to view.'),
    entry('1.2.0','2026-12-22','按属性查看每趟三种糖果和平均通过层数。我的 Box 突出编队顺序、自动替换和最终禁招，站内返回可恢复相同条件的方案。','Compare all three candy yields per run and average floors cleared by type. My Box highlights party order, auto-switch and final move settings. Return to a matching setup to reuse the result.'),
    entry('1.1.2','2026-12-22','寄养中的宝可梦也能参加工厂配队。即使可用成员都在培育屋，也能生成推荐。入选后会提示取回。','My Box can now suggest a Factory team even when all eligible Pokémon are in Day Care. The lineup shows which Pokémon to collect.'),
    entry('1.1.1','2026-12-21','我的 Box 只需选属性，自动按游戏日期和当前昼夜从第 1 层模拟新一趟。直接预览推荐队伍和每趟收益，可展开多人同速复核。','Choose a type in My Box to simulate a fresh run from floor 1. The game date and time of day are set automatically. Preview your team and rewards per run, and expand the Speed tie comparison for details.'),
    entry('1.1.0','2026-12-21','选择工厂主题和游戏日期后，用「我的 Box」规划从第 1 层开始的新一趟，查看队伍、招式调整和糖果收益。多人同速时可对比两种出手顺序的估算。','Choose the Factory type and game date. Use My Box to plan a new run from floor 1 and review the lineup, move changes and expected candy rewards. Compare two turn orders when several Pokémon tie for Speed.'),
    entry('1.0.1','2026-12-15','更新工厂的糖果奖励估算。','Updated candy reward estimates.'),
    entry('1.0.0','2026-12-14','提供 R0 和 R5 两档核心队伍。','Added core teams for R0 and R5.')
  ],
  'guide/legendary-challenges':[
    entry('1.10.0','2026-12-28','切换同一队伍的实测练度，查看各成员的投入变化和对应胜率。异色哲尔尼亚斯的队伍 01 还可在满练时分别调整自有和好友卡的异色图鉴加成，查看首个达标档、投球和实捕结果。','Switch between tested training levels for the same team to compare each member’s investment and the resulting win rate. For Shiny Xerneas team 01 at full training, vary your Shiny Dex bonus and the loan card’s bonus separately to see the first qualifying level, throws and catches.'),
    entry('1.9.1','2026-12-27','大众推荐在每只宝可梦下显示对应的异色图鉴加成，切换练度时同步更新。我的 Box 可在捕获首领或通过前置关卡前试算借员队。精英 V 可选首通或复战。未导入和读取失败分开提示。','Guide teams show each member’s Shiny Dex bonus for the selected build. Preview a loan in My Box before catching the boss or clearing earlier stages. Choose first clear or rematch for Elite V. Missing imports and read errors have separate messages.'),
    entry('1.9.0','2026-12-27','617 关优先展示起步阵容，可切换实测练度并带队模拟。我的 Box 可在计算前选全自有或借一只，并选 1、5 或 10 队。世界首领已并入本页。','Starter teams appear first across 617 stages. Switch between tested builds or open one in the simulator. In My Box, choose your own team or one loan where allowed, then request 1, 5 or 10 teams. World Boss is now a tab here.'),
    entry('1.8.4','2026-12-27','使用 Box 时可核对导出书签版本和最新版本。','When using your Box, compare the export bookmark version with the latest version.'),
    entry('1.8.3','2026-12-27','我的 Box 和带队模拟使用调整后的异色超级团体战参数。受影响的大众推荐标明旧版实测，方便重新验证。','My Box and team simulations use the revised Shiny Mega Raid stats. A label identifies affected public teams tested before the change.'),
    entry('1.8.2','2026-12-26','更新首领倍率和官方团战推荐。我的 Box 使用新版战斗和普通捕获保底规则，历史成绩保留原版本。','Updated boss multipliers and official raid suggestions. My Box uses current combat and normal capture pity rules. Historical scores retain their original versions.'),
    entry('1.8.1','2026-12-24','更正联盟首通奖励说明。每阶均可自选传说宝石，V 阶另得边框。','Corrected League rewards. Each tier grants a choice of Legendary Gem on first clear. Tier V also grants a border.'),
    entry('1.8.0','2026-12-24','「我的 Box」从全开招式起算，先看击败率，同率时优先选择胜场平均回合更少的队伍。战报分列全场与胜场平均回合。','My Box starts with all moves enabled and ranks teams by win rate. Ties favor fewer rounds per win. The report shows separate averages for all attempts and wins.'),
    entry('1.7.4','2026-12-24','异色捕获新增 5 档低图鉴大众推荐，胡帕 3 档、原始固拉多 2 档，每只异色成员的图鉴加成均不超过 10%。「不含刷取 Mega」现在逐档检查非传说 Mega 所需颜色的进化石能否保证获得。','Shiny capture adds five low-Dex builds, three for Hoopa and two for Primal Groudon. Each Shiny member needs at most a 10% Dex bonus. No RNG Mega now checks each build for guaranteed stones of the right color for every non-Legendary Mega.'),
    entry('1.7.3','2026-12-23','所有挑战的「我的 Box」配队都纳入导出时在地下通道的自有成员。旧方案需重新生成，选中仍在派遣的成员时请先收队。','My Box now considers your own Pokémon on Underground trips for every challenge. Generate a new team and recall any selected members still away before battling.'),
    entry('1.7.2','2026-12-23','我的 Box 按开战人数计算首领怒气。补充传说超级团体战的持有条件、巴黎周二结束时间和离线补战规则。','My Box now uses starting party size for boss rage. Clarified ownership, the Tuesday cutoff in Paris and offline progress for Legendary Mega Raids.'),
    entry('1.7.1','2026-12-23','原始固拉多七个阶段的大众推荐合并为同一份可筛选列表，每个阶段有 39 至 53 队。队员下方恢复进阶、异色加成和口味，同队不同练度在养成档位里切换。','Primal Groudon now has 39–53 teams per stage in a single filterable list. Each member shows rank, Shiny bonus and taste. Switch builds on the same team card.'),
    entry('1.7.0','2026-12-23','原始固拉多的普通捕获、精英 I 至 V 和异色捕获新增核心池配队，可切换图鉴档位、复制或带队去模拟。原榜仍可查看。我的 Box 同步更新借用成员和图鉴加成判定。','Core teams now cover Normal Capture, Elite I–V and Shiny capture for Primal Groudon. Pick a tested Dex level, copy a team or simulate it. Original teams remain available. My Box also uses the new loan and Dex rules.'),
    entry('1.6.0','2026-12-22','四个栏目的「我的 Box」都可查看平均阵亡数、伤害范围和队员表现。捕捉战新增基础捕捉率、4× 单次用时、期望次数和总用时。深度计算更新更及时，旧队伍可重新计算补齐成员统计。','All four My Box categories now show average faints, damage range and individual performance. Capture reports show the base catch rate, time per attempt at 4×, expected attempts and total battle time. Deep searches update more often. Recalculate older teams to see individual stats.'),
    entry('1.5.2','2026-12-22','从「带队去模拟」进入后，可直接调整口味加成百分比，查看胜率变化。','Choose Simulate this team to adjust taste bonuses as percentages and see how the win rate changes.'),
    entry('1.5.1','2026-12-22','四个栏目带队后直接打开对应的完整模拟界面，保留首领、难度与队伍配置，可继续改图鉴加成和招式。','Teams from all four tabs now open in the full simulator with the selected boss, tier and party. You can edit Dex bonuses and moves there.'),
    entry('1.5.0','2026-12-22','四个栏目均可将配置完整的推荐队带入胜率模拟。我的 Box 捕获战还可查看每战耗时，适合连续挑战时会估算平均捕获用时。','Open the simulator with a fully specified team from any of the four tabs. My Box shows battle times for capture encounters and average time to catch when repeat attempts are possible.'),
    entry('1.4.0','2026-12-22','重开网页后可继续查看我的 Box 配队。目标、难度、时段和搜索档位相同时复用已完成的方案。','Reopen My Box recommendations without repeating a search when the target, difficulty, time of day and search depth match.'),
    entry('1.3.0','2026-12-22','我的 Box 现已覆盖普通与异色捕获、精英各阶、地区联盟及两类超级团体战。卡片按游戏编队顺序排列，标明自动替换和最终禁招，捕获与击败概率分别显示。','Use My Box for normal and shiny catches, Elite tiers, regional Leagues and both types of Mega Raid. Cards follow party order and show auto-switch and disabled moves. Catch and win chances are separate.'),
    entry('1.2.1','2026-12-22','我的 Box 会在目标地区的可用成员中考虑寄养的宝可梦。主队和备选队分别列出需要从培育屋取回的成员。','My Box now considers Pokémon in Day Care when they belong to the target region. The main and alternative teams each show which Pokémon to collect.'),
    entry('1.2.0','2026-12-21','选定首领和难度，就能用我的 Box 预演尚未解锁的挑战。自动匹配限定昼夜，预览推荐首发与胜率，可展开多人同速复核。','Choose a boss and tier to try a challenge in My Box before unlocking it in the game. Day or night restrictions are matched automatically. Preview your lead and win rate, and expand Speed tie details.'),
    entry('1.1.0','2026-12-21','选定首领和难度后，可从「我的 Box」生成推荐，查看胜率、出场顺序与招式调整。多人同速时会复核主队和备选的表现。','Pick a boss and tier to generate a My Box team. Review its win rate, lineup and suggested move changes. When several Pokémon tie for Speed, compare the main team with an alternative.'),
    entry('1.0.1','2026-12-18','按捕捉队伍展示已实测的最低异色图鉴要求。','Show the lowest tested shiny Pokédex requirement for each capture team.')
  ],
  'guide/bloc-boss':[
    entry('1.5.4','2026-12-27','大众推荐在每只异色宝可梦下分开显示图鉴和口味加成。选择首领前不再显示库存中的前三只宝可梦。读取 Box 失败时可直接重新导入。','Guide teams show each Shiny Dex bonus separately from taste. The first three Pokémon in your Box no longer appear before you pick a boss. You can reimport an unreadable Box.'),
    entry('1.5.3','2026-12-27','我的 Box 显示书签版本，方块首领奖励按游戏内的等级、罗马数字阶数及半阶显示。','My Box shows bookmark versions. Boss rewards use the game’s levels, Roman numeral ranks and half ranks.'),
    entry('1.5.2','2026-12-26','我的 Box 在初筛队员时计入招式免疫和有效伤害，更新方块收益估算。','My Box accounts for immunities and effective damage when shortlisting members and estimating block rewards.'),
    entry('1.5.1','2026-12-24','「我的 Box」队员口味按实际属性加成显示，满值为 +20%。','My Box now shows actual stat bonuses from flavors, up to +20%.'),
    entry('1.5.0','2026-12-24','「我的 Box」先开启自有成员的全部招式，再按所选首领和口味评估队伍，列出最终禁招和需要恢复的招式。','My Box enables all moves before evaluating your team for the chosen boss and flavor. The result shows which moves to disable or restore.'),
    entry('1.4.6','2026-12-23','「我的 Box」按地下队员已归队配队。导出时正在派遣的自有成员也能参与首领和口味对应的推荐。','My Box includes returning Underground members when building a team for the selected boss and flavor, even if they were on a trip at export.'),
    entry('1.4.5','2026-12-23','我的 Box 修正攻击全被免疫或缺少伤害招式时的首领伤害估算。','Corrected My Box damage estimates when the boss is immune to all available attacks or a member has no damaging move.'),
    entry('1.4.4','2026-12-23','我的 Box 配队使用新版自有成员和图鉴加成，旧规则下的成绩不会误用。','My Box uses updated ownership and Dex bonuses. Results saved under earlier rules are excluded.'),
    entry('1.4.3','2026-12-22','我的 Box 在较慢的复测批次内也会更新已完成场次。推荐队伍算好后立即显示，同时在本机保存。','My Box now updates the trial count during slower verification batches. Recommended teams appear immediately while results save locally.'),
    entry('1.4.2','2026-12-22','带队去模拟后，队员的口味加成和忌口减成均显示为百分比。','Choose Simulate this team to see taste bonuses and dislike penalties as percentages for each party member.'),
    entry('1.4.1','2026-12-22','带队后直接在完整模拟界面修改队员、图鉴加成和招式，保留所选首领及口味。','Guide teams now open in the full editor with the selected boss and flavor. Change party members, Dex bonuses and moves there.'),
    entry('1.4.0','2026-12-22','带着所选首领、口味和推荐队伍去模拟，比较调整前后的突破表现。','Bring the selected boss, flavor and recommended team into the simulator to compare how far each lineup advances.'),
    entry('1.3.0','2026-12-22','刷新或重开网页后保留手选的首领和口味。相同条件下可恢复已完成的 Box 配队。','Keep your chosen boss and flavor after reloading or reopening. Matching My Box results are restored automatically.'),
    entry('1.2.0','2026-12-22','大众推荐和我的 Box 共用首领卡片。自行选择首领和口味，支持周末全色，日期不再替你选首领。按每趟查看总数、普通和虹色方块。','Both views share the same boss cards. Pick a boss and flavor, including Weekend mix, without date-based selection. Compare total, regular and rainbow blocks per run.'),
    entry('1.1.2','2026-12-22','我的 Box 选队和复测都会纳入寄养成员。推荐队伍中如有需要从培育屋取回的宝可梦，会显示名字和 Box 编号。','My Box now includes Pokémon in Day Care when selecting and retesting teams. The recommendation lists the names and Box numbers of any Pokémon to collect.'),
    entry('1.1.1','2026-12-21','我的 Box 只需选首领，自动匹配最近一次轮换和口味。对战横幅展示推荐首发，收益和出战顺序优先显示。','Just pick a boss in My Box. The guide matches the next rotation and flavor, previews your lead against the boss and shows rewards and party order first.'),
    entry('1.1.0','2026-12-21','选择方块首领后，可用「我的 Box」按现有练度配队，查看预计方块收益、出场顺序与招式建议。大众推荐仍可使用。','Select a Pokéblock boss and use My Box to build a team at current training levels. Review expected rewards, lineup and move suggestions, or keep using public teams.'),
    entry('1.0.0','2026-12-14','按方块首领查看 R0 和 R5 核心阵容。','Compare R0 and R5 core teams for each Pokéblock boss.')
  ],
  'guide/core-growth':[
    entry('1.3.1','2026-12-27','精英捕捉和地下派遣的阵容详情逐只显示异色图鉴加成，并标出借员。','Elite catch and Underground team details show each Shiny Dex bonus and identify borrowed Pokémon.'),
    entry('1.3.0','2026-12-27','新增 8 只起步、4 只补员方案。可查看 22 个异色目标的阵容和胜率，以及 15 种地下通道开局。','Start with eight Pokémon and add four more. Explore teams and win rates for 22 Shiny targets and 15 Underground openings.'),
    entry('1.2.0','2026-12-26','从 9 只起步，按目标对比 5 只、7 只和可选补员的精英阵容，查看起步奖励、异色捕获配队和 15 种地下毕业开局。原跨玩法名单保留查询。','Start with nine Pokémon and compare five, seven or optional Elite teammates. View starter rewards, Shiny teams and all 15 Underground openings. The previous roster remains searchable.'),
    entry('1.1.0','2026-12-22','按终局出战、前置出战和仅需持有筛选成员，核对所需形态和培养条件。','Filter by endgame battles, prerequisite battles or ownership only, then check forms and training requirements.'),
    entry('1.0.0','2026-12-19','列出核心成员的出战形态、适用玩法与进阶要求。','Review forms, activities and rank requirements for core team members.')
  ],
  'guide/shiny-trade':[
    entry('1.2.4','2026-12-27','使用我的 Box 时，分别显示导入的宝可梦数量和异色图鉴登记种数。','Box mode now shows the number of imported Pokémon separately from the number of species registered in your Shiny Dex.'),
    entry('1.2.3','2026-12-27','使用 Box 时可核对导出书签版本和最新版本。','When using your Box, compare the export bookmark version with the latest version.'),
    entry('1.2.2','2026-12-27','指定同档异色无需先登记普通色。补充未知图腾的字形选择和异色百变怪限制。','Request a Shiny of the same rarity without registering its regular form first. Clarified Unown forms and the Shiny Ditto restriction.'),
    entry('1.2.1','2026-12-26','换入即进化的宝可梦按实际登记计算收益，进化时段只显示一次。手动勾选可跨标签页同步。','Trade evolutions count actual Dex registrations. Time requirements appear once, and manual selections sync across tabs.'),
    entry('1.2.0','2026-12-24','可手动勾选或使用「我的 Box」。导入更新的 Box 后，同档推荐会按已登记异色自动更新，手动记录单独保留。','Choose manual marks or My Box. Import an updated Box to refresh same-tier picks from registered Shinies. Your manual list stays separate.'),
    entry('1.1.1','2026-12-23','未知图腾和彩粉蝶按物种计入异色图鉴，可用字母或花纹搜索。','Unown and Vivillon count once per species in the Shiny Dex. Search by letter or pattern.'),
    entry('1.1.0','2026-12-22','按稀有度核对手续费和日限，预览兑换前后图鉴数量与下一档加成。','Check fees and daily limits by rarity, then preview Pokédex counts and progress toward the next bonus.'),
    entry('1.0.0','2026-12-19','按稀有度和地区图鉴增量选择交换目标。','Choose trades by rarity and regional Pokédex gains.')
  ],
  'guide/core-pokemon-pools':[
    entry('1.1.1','2026-12-27','新增 8＋4 核心养成入口，原分池表保留查询。','Open the new 8 + 4 training plan or refer to the previous pool tables.'),
    entry('1.1.0','2026-12-22','新增英文核心池名单。按用途直接定位出战形态、前置练度和仅需持有的成员。','The roster is now available in English. Jump to battle forms, prerequisite builds or ownership requirements.'),
    ...baseline('对照两个核心池的用途和形态清单。','Compare the two core pools and their form lists.')
  ],
  'guide/farming':[
    entry('1.0.1','2026-12-22','先看地点、队伍和每小时收益，直接到账金币与道具折价分开列出。手机可直接选取四种目标。','See the location, team and hourly yield first. Direct gold is separate from item value, and all four goals are visible on phones.'),
    ...baseline('按资源需求查找挂机地点。','Compare locations for idle farming.')
  ],
  'guide/growth-route':[
    entry('1.1.2','2026-12-27','世界首领链接直接打开精英挑战中的对应栏目。','World Boss links now open the matching Elite Challenge tab.'),
    entry('1.1.1','2026-12-24','地下队伍预览按当前洞窟显示属性，远古洞窟补上妖精属性。','Underground team previews now show current cave types, including Fairy in Ancient Cavern.'),
    entry('1.1.0','2026-12-22','按章节查看当前行动、首战表现和每日真碎片，折算收益保留在明细里。','See the next action, first-battle results and actual daily shards for each chapter. Converted values remain in the breakdown.'),
    ...baseline('查看养成阶段和路线建议。','Review progression stages and route recommendations.')
  ],
  'guide/legendary-route':[
    entry('1.0.1','2026-12-22','区分首通、捕获与本地进度，突出低胜率挑战的重试需求。','Track first clears, catches and local progress separately, with clearer retry guidance for low win rates.'),
    ...baseline('从起步阶段规划传说宝可梦获取顺序。','Plan the order of legendary encounters from the start.')
  ],
  'guide/progression-teams':[
    entry('1.1.0','2026-12-22','提前查看联盟锁队和背包限制。复制阵容时一并带上章节、等级、伙伴和获取条件。','Check League team locks and bag limits before choosing a lineup. Copied teams include the chapter, levels, partners and requirements.'),
    ...baseline('按地区和章节查看开荒队伍。','Look up progression teams by region and chapter.')
  ],
  'guide/rank-priority':[
    entry('1.1.0','2026-12-22','并列展示进阶顺位、宝石需求与每周资源变化，标明缺失的估算。','Compare rank-up order, gem cost and weekly resource changes. Missing estimates are marked.'),
    ...baseline('对比宝可梦的进阶优先级。','Compare rank-up priorities.')
  ],
  'guide/shiny-priority':[
    entry('1.1.1','2026-12-27','补充异色玛纳霏的任务蛋来源，可直接查看图鉴条件。','Added the quest Egg source for Shiny Manaphy and a shortcut to its Pokédex requirements.'),
    entry('1.1.0','2026-12-22','可按名称或编号查全榜，结合培养条件和每周资源变化选择异色目标。','Search all ranks by name or number and compare training requirements and weekly gains for shiny targets.'),
    ...baseline('查看优先培养的异色宝可梦。','Find shiny Pokémon to train first.')
  ],
  'guide/shiny-rank-priority':[
    entry('1.1.1','2026-12-27','补充寄养离线糖果最多累计 8 小时的规则，以及玛纳霏任务蛋与普通寄养的区别。','Clarified the eight-hour cap on offline Day Care candy and how Manaphy quest Eggs differ from regular breeding.'),
    entry('1.1.0','2026-12-22','按所选阶段核对异色进阶投入与每周收益，保留负变化和并列名次。','Compare shiny rank-up costs and weekly results for the selected stage, including ties and negative changes.'),
    ...baseline('保留旧版异色与进阶优先级，供历史对照。','Archived shiny and rank-up priorities for comparison.')
  ],
  'guide/taste-priority':[
    entry('1.1.0','2026-12-22','按名称或编号查找口味培养顺位，同时查看投入、条件和每周资源变化。','Look up taste training by name or number and compare costs, requirements and weekly resource changes.'),
    ...baseline('对比不同宝可梦的口味培养优先级。','Compare flavor training priorities.')
  ],
  'guide/type-tier-list':[
    entry('1.0.1','2026-12-22','属性排行标明练度、天气与战斗回合，手机上更容易切换属性。','Check builds, weather and rounds alongside the rankings and switch types more easily on phones.'),
    ...baseline('按属性比较宝可梦强度。','Compare Pokémon by type.')
  ],
  'guide/world-boss':[
    entry('1.1.1','2026-12-27','破盾队逐只标明固定异色加成，捕捉队显示实际图鉴加成。通关神奥联盟前也能用我的 Box 试算。页面显示导入数量和书签版本，保存提示随结果显示。','Shield teams label the fixed Shiny bonus. Capture teams show each Dex bonus. Preview both in My Box before clearing the Sinnoh League. See your imported count and bookmark versions, with storage notices next to the results.'),
    entry('1.1.0','2026-12-27','从精英挑战进入世界首领。大众推荐和我的 Box 都能查看全天三队破盾伤害与捕捉阵容，并带队模拟。','Find World Boss under Elite Challenge. View three daily shield teams, their total damage and a catch team in the guide or My Box. Open any team in the simulator.'),
    entry('1.0.1','2026-12-22','配队展示当前限制与训练条件，复制时保留所选配置。','See team constraints and training requirements, and keep the selected build when copying.'),
    ...baseline('查看世界首领的战斗建议。','Review World Boss battle recommendations.')
  ],
  'reference/boss-aura':[
    entry('1.0.5','2026-12-26','原始盖欧卡普通捕获和精英 I 的基础血量倍率更新为 3.9，伤害系数更新为 0.64。','Primal Kyogre now uses 3.9× base HP and a 0.64 damage coefficient in Normal Capture and Elite I.'),
    entry('1.0.4','2026-12-25','按 0.6.32 复核首领光环、等级与进阶倍率，计算结果不变。','Verified boss aura, level and rank multipliers against 0.6.32. Results are unchanged.'),
    entry('1.0.3','2026-12-24','按 0.6.313 复核首领光环、等级与进阶倍率，更新适用版本标记。','Checked boss aura, level and rank multipliers against 0.6.313 and updated the version shown.'),
    entry('1.0.2','2026-12-23','按 0.6.31 复核阶级光环和超阶加成，沿用原倍率。','Verified rank aura and excess-rank bonuses against 0.6.31. The multipliers are unchanged.'),
    entry('1.0.1','2026-12-22','计算器移至前方，选择队伍预设后直接查看生命与伤害倍率。','The calculator now comes first and shows HP and damage multipliers for the selected preset.'),
    ...baseline('查看光环适用范围，计算首领血量与伤害系数。','Check when Boss Aura applies and calculate HP and damage multipliers.')
  ],
  'reference/casino':[
    entry('1.1.0','2026-12-22','可按兑换或奖励目标计算预算，扣除已有代币并显示完整转数、收益和剩余金币。','Budget for a prize or reward using your existing tokens, with full spins, expected returns and gold left.'),
    ...baseline('查看兑换项目、代币预算和游戏奖励。','Check prize lists, token costs and game rewards.')
  ],
  'reference/evolutions':[
    entry('1.1.2','2026-12-26','道具进化条件补上白天或夜晚限制。','Item evolutions now show day or night requirements.'),
    entry('1.1.1','2026-12-25','特殊形态列表新增圣诞皮卡丘（#90125）。','Added Holiday Pikachu (#90125) to the list of special forms.'),
    entry('1.1.0','2026-12-22','支持按形态编号检索，窄屏逐条查看进化条件，无需横向滚动整页。','Search by form number and read evolution requirements as individual entries on narrow screens.'),
    ...baseline('查询进化条件和特殊形态。','Look up evolution requirements and special forms.')
  ],
  'reference/honey-tree':[
    entry('1.1.0','2026-12-22','今日地点自动联动遭遇率，可预览轮换日期并切回今天，另有天气限制提醒。','Encounter rates follow the current location. Preview rotation dates, return to today and check weather restrictions.'),
    ...baseline('查看甜甜蜜树的出现时段与宝可梦。','Check Honey Tree times and encounter pools.')
  ],
  'reference/legendary-obtaining':[
    entry('1.0.2','2026-12-26','按 0.6.332 更新传说宝可梦的获取条件和捕获说明。','Updated legendary encounter requirements and capture notes for 0.6.332.'),
    entry('1.0.1','2026-12-22','优先显示搜索和获取条件，调整长表在小屏上的排版，修正英文表头。','Find search and acquisition requirements first. Long tables fit small screens and the English heading is corrected.'),
    ...baseline('查询传说与幻之宝可梦的获取条件。','Look up requirements for legendary and mythical Pokémon.')
  ],
  'reference/mega':[
    entry('1.1.3','2026-12-28','修正 8 位传说超级团体战首领的异色体力。原始盖欧卡的异色体力由 30,054 修正为 24,043。','Corrected Shiny HP for all eight Legendary Mega Raid bosses. Primal Kyogre’s Shiny HP is 24,043, down from the previously listed 30,054.'),
    entry('1.1.2','2026-12-26','补上自然雨雪触发的团战时段，更新进化石掉落、场地伤害和官方队员推荐。','Added raid hours triggered by natural rain or snow. Updated Mega Stone drops, terrain damage and official team suggestions.'),
    entry('1.1.1','2026-12-25','更新超级进化资料的游戏版本标记，沿用已核对的进化石规则。','Updated the Mega Evolution reference for 0.6.32. The verified Mega Stone rules are unchanged.'),
    entry('1.1.0','2026-12-24','在超级进化资料中直接查阅地下晶洞、楼层和兑换规则，旧晶洞链接会跳到新位置。','Find Underground geodes, floor tables and exchange rules in the Mega Evolution reference. Old geode links take you to the new section.'),
    entry('1.0.3','2026-12-24','按 0.6.313 复核超级进化和进化石规则，更新机制说明的版本标记。','Verified Mega Evolution and Mega Stone rules against 0.6.313 and updated the version shown.'),
    entry('1.0.2','2026-12-23','补充章节团战的借用、颜色与进化石保底规则，说明每日团战的 Mega 和传说名额由全队共用。','Clarified Chapter Raid loans, Shiny rolls and stone guarantees. Daily raids share Mega and Legendary limits across the whole team.'),
    entry('1.0.1','2026-12-22','手机上收起次要筛选，同时显示当前条件和形态编号。','Secondary filters collapse on phones while active conditions and form numbers remain visible.'),
    ...baseline('查看超级进化条件和可用形态。','Check Mega Evolution requirements and available forms.')
  ],
  'reference/pokedex':[
    entry('1.3.7','2026-12-28','补正玛纳霏第二颗任务蛋的领取和颜色条件。代欧奇希斯四种形态和盖诺赛克特本体进入异色捕获阶段后，首次获胜就能投球。快捷图鉴也说明了转喂第一颗方块的效果。','Clarified the second Manaphy Egg and its color rules. All four Deoxys forms and base Genesect allow a throw on the first win of the Shiny capture phase. Quick Dex also explains the first Pokéblock after switching flavors.'),
    entry('1.3.6','2026-12-27','修复慢速加载时首次点击版本按钮无响应的问题。临时图鉴可直达精英挑战中的世界首领。','Version buttons now wait until they can respond. The quick Pokédex links directly to World Boss in Elite Challenge.'),
    entry('1.3.5','2026-12-27','临时图鉴改为点击后加载，查看宝可梦和攻略入口时无需下载完整精英配队表。','The Quick Pokédex loads on demand. Viewing a Pokémon and its guide links no longer requires downloading the full Elite team list.'),
    entry('1.3.4','2026-12-27','使用 Box 时可核对导出书签版本和最新版本。','When using your Box, compare the export bookmark version with the latest version.'),
    entry('1.3.3','2026-12-27','玛纳霏图鉴和快捷详情补充第二颗任务蛋的领取条件、地点和颜色。','The Manaphy entry and quick view now show where and how to get the second quest Egg and which color it hatches.'),
    entry('1.3.2','2026-12-26','更新达克莱伊等宝可梦的招式、道具进化时段和世界交换规则。','Updated Darkrai’s moves, item evolution times and World Trade rules.'),
    entry('1.3.1','2026-12-25','新增圣诞皮卡丘的属性、招式和活动领取说明。仅有普通色的形态在异色视图中也会标明。','Added stats, moves and gift details for Holiday Pikachu. The Shiny view now identifies forms available only in their regular color.'),
    entry('1.3.0','2026-12-24','可切换手动标记和我的 Box，分别查看普通与异色图鉴。Box 自动统计当前持有的基础种类、历史异色登记和地区加成。','Switch between manual marks and My Box in the normal and Shiny Pokédex. My Box tracks current species ownership, past Shiny registrations and regional bonuses.'),
    entry('1.2.0','2026-12-24','导入新版书签生成的 Box 后，头像按游戏图鉴显示彩色、灰色或剪影。手动标记和统计保持不变。','Import a Box from the new bookmark to see color, gray or silhouetted portraits as in the game. Manual marks and totals stay unchanged.'),
    entry('1.1.2','2026-12-24','按 0.6.313 复核图鉴登记规则。代欧奇希斯和盖诺赛克特本体的异色捕获仍从首次获胜起每胜投一球。','Checked Dex registration rules for 0.6.313. Shiny encounters with Deoxys and base Genesect still grant a throw on every win, including the first.'),
    entry('1.1.1','2026-12-23','说明未知图腾各字母和彩粉蝶各花纹的登记与图鉴计数方式。','Clarified how Unown letters and Vivillon patterns count toward Pokédex completion.'),
    entry('1.1.0','2026-12-22','导入后区分新增标记和累计标记，编号说明可以按需展开。','After importing, check newly marked entries separately from the total. Expand the numbering guide when needed.'),
    ...baseline('检索宝可梦并查看个体资料。','Search the Pokédex and inspect Pokémon details.')
  ],
  'reference/secrets':[
    entry('1.1.5','2026-12-27','阿尔宙斯资料现在直达精英挑战的世界首领栏目。','Arceus now links directly to World Boss in Elite Challenge.'),
    entry('1.1.4','2026-12-27','补充第二颗玛纳霏任务蛋的孵蛋进度、上阵要求和三条可前往的水路。','Added the hatch count, party requirement and three routes for the second Manaphy quest Egg.'),
    entry('1.1.3','2026-12-25','补充 12 月 25 日圣诞皮卡丘的领取方法和巴黎时间补领期限。','Added instructions for claiming Holiday Pikachu on Dec 25 and the deadline for missed gifts in Paris time.'),
    entry('1.1.2','2026-12-24','口味效果改用属性百分比说明，两项加成合计上限为 +20%。','Flavor effects now use stat percentages. The two boosts share a +20% cap.'),
    entry('1.1.1','2026-12-23','更新未知图腾和彩粉蝶的形态登记与地区异色图鉴规则。','Updated form registration and regional Shiny Dex rules for Unown and Vivillon.'),
    entry('1.1.0','2026-12-22','可组合检索谜题，优先显示直接匹配的解法。','Combine search terms and see directly matching puzzle solutions first.'),
    ...baseline('查看谜题条件和解法。','Check puzzle requirements and solutions.')
  ],
  'reference/trade-market':[
    entry('1.2.1','2026-12-28','神秘异色交易中，同档候选里价值低于送出方的比例达到三分之二时显示需求高，其余显示有需求。每次判定概率仍按实际比例计算。','Mystery Shiny listings show high demand when at least two thirds of eligible targets in the same tier are worth less than your offer. Otherwise they show moderate demand. Each check still uses the actual share.'),
    entry('1.2.0','2026-12-27','交易目标和单笔需求按同一组个体值与行情计算。补充挂单时限、撤回损失和神秘异色的选择规则。','Target rankings and individual offers use the same IVs and market conditions. Added listing durations, withdrawal costs and mystery Shiny rules.'),
    entry('1.1.2','2026-12-26','更新异色独立定价、需求和同时挂单上限。系统生成可满足的异色请求时，未登记本体或神秘异色保留原奖励的概率为 15%。','Updated Shiny pricing, demand and listing limits. For matchable Shiny requests, the system keeps a new base species or Mystery Shiny as the original reward 15% of the time.'),
    entry('1.1.1','2026-12-25','按 0.6.32 核对行情与交换规则。圣诞皮卡丘不参与交换。','Checked market and trade rules against 0.6.32. Holiday Pikachu is excluded from trades.'),
    entry('1.1.0','2026-12-24','按 0.6.313 更新异色挂单各轮成交概率和系统报价，补充神秘交换重选、收货失败退款和每日额度规则。','Updated per-check Shiny matching chances and system offers for 0.6.313. Explained mystery rerolls, refunds and daily limits when delivery fails.'),
    entry('1.0.3','2026-12-23','补充系统报价收货失败时的退款与异色额度规则，区分重复转经验和玩家待结算。','Clarified refunds and Shiny limits for failed system offers, duplicate XP and pending player trades.'),
    entry('1.0.2','2026-12-23','更新普通形态登记和神秘异色优先池说明，区分历史登记与当前持有。','Updated normal-form requirements and mystery Shiny priorities, distinguishing past registrations from current ownership.'),
    entry('1.0.1','2026-12-22','下单前可核对预付费用、额度占用、判定时间、截止时间和撤单代价。','Check upfront costs, quota use, timing, expiry and cancellation costs before placing an order.'),
    ...baseline('查看当前行情、异色交换需求和愿望单规则。','Check market conditions, shiny trade demand and wishlist rules.')
  ],
  'home/daily':[
    entry('1.0.3','2026-12-27','修复加载时按钮首次点击无响应的问题。加载过慢时可手动重试。','Buttons become available when ready to respond. Slow loads now offer a manual retry.'),
    entry('1.0.2','2026-12-27','每日首领可独立加载，无需等待精英挑战配队数据。','Daily bosses now load independently of Elite Challenge team data.'),
    entry('1.0.1','2026-12-22','显示本地换榜时间，过期名单只在历史记录中展示。','See the local reset time. Expired lineups appear only in the archive.'),
    ...baseline('展示当日异色团体战和往期名单。名单每日单独更新。','Shows today’s shiny raids and archived lineups. The roster updates separately each day.')
  ],
  'home/safari':[
    entry('1.0.3','2026-12-27','修复加载时按钮首次点击无响应的问题。加载过慢时可手动重试。','Buttons become available when ready to respond. Slow loads now offer a manual retry.'),
    entry('1.0.2','2026-12-27','打开首页时只加载狩猎栏所需资料，点击宝可梦后再打开临时图鉴。','Friend Safari loads its own data first. Quick Pokédex details load when you select a Pokémon.'),
    entry('1.0.1','2026-12-22','修正窄屏标题遮挡倒计时的问题，方便查看出没条件。','The countdown stays visible on small screens, with easier access to encounter requirements.'),
    ...baseline('查看朋友狩猎轮换与倒计时。','Check the Friend Safari rotation and countdown.')
  ],
  'home/legendary':[
    entry('1.1.2','2026-12-27','修复加载时按钮首次点击无响应的问题。加载过慢时可手动重试。','Buttons become available when ready to respond. Slow loads now offer a manual retry.'),
    entry('1.1.1','2026-12-27','优先显示团战时段与首领，进入攻略后再加载配队详情。','Raid times and bosses appear first. Team details load when you open the guide.'),
    entry('1.1.0','2026-12-22','可从首页直接进入当前传说超级团体战的配队页面。','Open the team guide for the current Legendary Mega Raid directly from the home page.'),
    ...baseline('查看传说超级团体战时段与首领。','Check Legendary Mega Raid times and bosses.')
  ],
  'home/market':[
    entry('1.1.6','2026-12-28','首页行情支持游戏 0.6.351 的交易数据，保留原有分时价格。','The homepage market supports game version 0.6.351 and retains the existing hourly prices.'),
    entry('1.1.5','2026-12-27','修复加载时按钮首次点击无响应的问题。加载过慢时可手动重试。','Buttons become available when ready to respond. Slow loads now offer a manual retry.'),
    entry('1.1.4','2026-12-27','首页行情无需等待精英挑战数据即可显示。','Market conditions can appear without waiting for Elite Challenge data.'),
    entry('1.1.3','2026-12-27','当前行情与下一小时预估已同步游戏 0.6.342 的交易数据。','Current market conditions and the next-hour forecast now use trade data from game 0.6.342.'),
    entry('1.1.2','2026-12-26','首页行情与下一小时预估同步 0.6.332 的市场数据。','The current market and next-hour forecast use the 0.6.332 snapshot.'),
    entry('1.1.1','2026-12-25','首页当前行情与下一小时预估已适配 0.6.32。','Updated the current market and next-hour forecast for 0.6.32.'),
    entry('1.1.0','2026-12-22','首页展示当前行情和下一小时预估，可直接跳转到行情区。','Check current prices and the next hour’s forecast, and jump straight to the market section.'),
    ...baseline('展示当前市场行情与后续变化。','See the current market and upcoming changes.')
  ],
  'home/chapter':[
    entry('1.1.3','2026-12-27','修复加载时按钮首次点击无响应的问题。加载过慢时可手动重试。','Buttons become available when ready to respond. Slow loads now offer a manual retry.'),
    entry('1.1.2','2026-12-27','章节团战时间表与精英配队数据分开加载，方便更快查看今日和未来七天的场次。','The chapter raid schedule loads separately from Elite teams so you can check today and the next seven days sooner.'),
    entry('1.1.1','2026-12-26','按小时列出章节团战，计入自然雨雪和连续开放时段。','Chapter raid hours now include natural rain and snow, as well as consecutive openings.'),
    entry('1.1.0','2026-12-22','优先展示进行中和后续章节团战。可展开已结束场次并直达对应配队。','See active and upcoming chapter raids first. Expand past slots or go straight to the matching team guide.'),
    ...baseline('查看章节团体战时间表与对手。','Review the Chapter Mega Raid schedule and opponents.')
  ],
};
