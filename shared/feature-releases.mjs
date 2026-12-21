// Keys identify a feature across locales. Each history is newest first.
// A baseline records existing behaviour, without claiming a release date.
const entry=(version,date,zh,en)=>({version,date,zh,en});
const baseline=(zh,en)=>[{
  ...entry('1.0.0','2026-12-21',zh,en),baseline:true
}];
export const releases={
  'sim/tower':[
    entry('1.0.1','2026-12-21','修正开局抽取、异常状态选招和冰冻回合。僵局退出仍推进楼层，单独统计胜场与退出。本周首次通关的 BP 计入每 10 层奖励。','Corrected opening draws, move selection under status effects and freeze timing. Stalemate exits advance the floor and are counted separately from wins. Weekly first-clear BP includes ten-floor milestones.'),
    entry('1.0.0','2026-12-21','可导入我的 Box，用整盒宝可梦模拟连续爬塔，查看通过层数分布和奖励。','Simulate a continuous climb using your full Box and review the distribution of floors cleared and rewards.')
  ],
  'sim/elite':baseline('按首领和难度估算队伍胜率。','Estimate win rates for a specific boss and tier.'),
  'sim/mega':baseline('分别查看超级团体战的击败和捕捉概率。','Compare victory and capture chances in a Mega Raid.'),
  'sim/chapterRaid':baseline('选择章节超级团体战对手，模拟队伍表现。','Test a team against a Chapter Mega Raid opponent.'),
  'sim/bloc':baseline('模拟整场计时战斗，查看奖励档位和普通、虹色方块收益。','Run the full timed battle and check reward tiers, regular blocks and rainbow blocks.'),
  'sim/worldboss':baseline('模拟世界首领护盾战，查看伤害与达标率。','Estimate damage and the chance of reaching the World Boss shield target.'),
  'sim/worldCatch':baseline('估算世界首领捕捉战的表现。','Estimate the outcome of World Boss capture battles.'),
  'sim/chapter':baseline('模拟地区开荒，查看队伍在哪一战止步。','Find which battle stops a regional run.'),
  'sim/league':baseline('模拟联盟连战，逐场检查队伍表现。','Review individual battles in a League run.'),
  'sim/candy':baseline('查看连续挑战的通过层数及糖果奖励。','See floors cleared and candy rewards in a continuous run.'),
  'sim/underground':baseline('模拟地下探索，回看最高与最低层数对应的战斗。','Replay the highest and lowest Underground runs.'),
  'sim/duel':baseline('选择对战双方并比较模拟结果。','Choose both sides and compare battle outcomes.'),

  'tools/box':baseline('在本机导入和管理 Box，保留个体练度和禁用招式。','Import a Box locally with individual training levels and disabled moves.'),
  'tools/win-rate':baseline('配置队伍与对战条件，比较多次模拟的结果。各玩法的更新记录在对战场景标题旁。','Configure teams and conditions and compare simulation results. Each mode has its own history beside the arena title.'),
  'guide/underground':[
    entry('1.1.0','2026-12-19','支持多个位置的替补选择与全天队伍冲突检查。','Choose replacements for multiple slots and check team conflicts across the day.'),
    entry('1.0.0','2026-12-13','按波次查看全天派遣队伍。','View daily expeditions by wave.')
  ],
  'guide/candy-factory':[
    entry('1.0.1','2026-12-15','更新工厂的糖果奖励估算。','Updated candy reward estimates.'),
    entry('1.0.0','2026-12-14','提供 R0 和 R5 两档核心队伍。','Added core teams for R0 and R5.')
  ],
  'guide/legendary-challenges':[
    entry('1.0.1','2026-12-18','按捕捉队伍展示已实测的最低异色图鉴要求。','Show the lowest tested shiny Pokédex requirement for each capture team.')
  ],
  'guide/bloc-boss':[entry('1.0.0','2026-12-14','按方块首领查看 R0 和 R5 核心阵容。','Compare R0 and R5 core teams for each Pokéblock boss.')],
  'guide/core-growth':[entry('1.0.0','2026-12-19','列出核心成员的出战形态、适用玩法与进阶要求。','Review forms, activities and rank requirements for core team members.')],
  'guide/shiny-trade':[entry('1.0.0','2026-12-19','按稀有度和地区图鉴增量选择交换目标。','Choose trades by rarity and regional Pokédex gains.')],
  'guide/core-pokemon-pools':baseline('对照两个核心池的用途和形态清单。','Compare the two core pools and their form lists.'),
  'guide/farming':baseline('按资源需求查找挂机地点。','Compare locations for idle farming.'),
  'guide/growth-route':baseline('查看养成阶段和路线建议。','Review progression stages and route recommendations.'),
  'guide/legendary-route':baseline('从起步阶段规划传说宝可梦获取顺序。','Plan the order of legendary encounters from the start.'),
  'guide/progression-teams':baseline('按地区和章节查看开荒队伍。','Look up progression teams by region and chapter.'),
  'guide/rank-priority':baseline('对比宝可梦的进阶优先级。','Compare rank-up priorities.'),
  'guide/shiny-priority':baseline('查看优先培养的异色宝可梦。','Find shiny Pokémon to train first.'),
  'guide/shiny-rank-priority':baseline('保留旧版异色与进阶优先级，供历史对照。','Archived shiny and rank-up priorities for comparison.'),
  'guide/taste-priority':baseline('对比不同宝可梦的口味培养优先级。','Compare flavor training priorities.'),
  'guide/type-tier-list':baseline('按属性比较宝可梦强度。','Compare Pokémon by type.'),
  'guide/world-boss':baseline('查看世界首领的战斗建议。','Review World Boss battle recommendations.'),
  'reference/boss-aura':baseline('查看光环适用范围，计算首领血量与伤害系数。','Check when Boss Aura applies and calculate HP and damage multipliers.'),
  'reference/casino':baseline('查看兑换项目、代币预算和游戏奖励。','Check prize lists, token costs and game rewards.'),
  'reference/evolutions':baseline('查询进化条件和特殊形态。','Look up evolution requirements and special forms.'),
  'reference/honey-tree':baseline('查看甜甜蜜树的出现时段与宝可梦。','Check Honey Tree times and encounter pools.'),
  'reference/legendary-obtaining':baseline('查询传说与幻之宝可梦的获取条件。','Look up requirements for legendary and mythical Pokémon.'),
  'reference/mega':baseline('查看超级进化条件和可用形态。','Check Mega Evolution requirements and available forms.'),
  'reference/pokedex':baseline('检索宝可梦并查看个体资料。','Search the Pokédex and inspect Pokémon details.'),
  'reference/secrets':baseline('查看谜题条件和解法。','Check puzzle requirements and solutions.'),
  'reference/trade-market':baseline('查看当前行情、异色交换需求和愿望单规则。','Check market conditions, shiny trade demand and wishlist rules.'),
  'home/daily':baseline('展示当日异色团体战和往期名单。名单每日单独更新。','Shows today’s shiny raids and archived lineups. The roster updates separately each day.'),
  'home/safari':baseline('查看朋友狩猎轮换与倒计时。','Check the Friend Safari rotation and countdown.'),
  'home/legendary':baseline('查看传说超级团体战时段与首领。','Check Legendary Mega Raid times and bosses.'),
  'home/market':baseline('展示当前市场行情与后续变化。','See the current market and upcoming changes.'),
  'home/chapter':baseline('查看章节团体战时间表与对手。','Review the Chapter Mega Raid schedule and opponents.')
};
