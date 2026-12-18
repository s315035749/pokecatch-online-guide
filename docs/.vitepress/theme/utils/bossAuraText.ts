import type { Mode } from './bossAura';

type Copy = { name: string; rule: string; tip: string };

const copy: Record<Mode, { zh: Copy; en: Copy }> = {
  legend: {
    zh: { name: '普通传说区域首领（非精英）', rule: '按参战队员的光环贡献值取平均。', tip: '先用克制首领的队伍试打，再比较升阶前后的胜率。' },
    en: { name: 'Legendary zone boss (non-Elite)', rule: 'The aura uses the average contribution of the Pokémon in battle.', tip: 'Start with a type advantage and compare win rates before and after ranking up.' },
  },
  chapter: {
    zh: { name: '章节超级团体战', rule: '刷超级进化石时，首领血量和伤害系数都受光环影响。', tip: '优先试用克制首领的异色主力，比较每小时获胜次数。' },
    en: { name: 'Chapter Mega Raid', rule: 'When farming Mega Stones, the aura affects both boss HP and the damage coefficient.', tip: 'Try a Shiny attacker with a type advantage and compare wins per hour.' },
  },
  chapterShiny: {
    zh: { name: '章节超级团体战（异色首领）', rule: '首领的异色加成与队伍触发的首领光环分别计算。', tip: '先检查队伍的光环贡献值，再判断能否承受异色首领的攻击。' },
    en: { name: 'Chapter Mega Raid (Shiny boss)', rule: 'The boss’s Shiny bonus is separate from the aura triggered by your team.', tip: 'Check contributions, then test whether your team can survive the Shiny boss’s attacks.' },
  },
  catch: {
    zh: { name: '周二传说超级团体战（独立普通捕获）', rule: '战斗采用精英Ⅰ参数，超出 R1 的部分衰减。普通捕获不发放精英Ⅰ首通奖励。', tip: '无需压低阶级。按精英Ⅰ的实际生效阶级选择主力。' },
    en: { name: 'Tuesday Legendary Mega Raid (Normal Capture)', rule: 'This separate stage uses Elite I parameters. Ranks above R1 have reduced effect. The Elite I first-clear reward is separate.', tip: 'No need to lower ranks. Choose attackers by their effective rank at Elite I.' },
  },
  megaElite: {
    zh: { name: '传说超级团体战精英Ⅰ～Ⅴ', rule: '超过当前精英阶级的部分按超阶衰减计算。', tip: '按目标精英阶级比较主力的属性倍率。' },
    en: { name: 'Legendary Mega Raid, Elite I–V', rule: 'Only the portion above the current Elite tier has reduced effect.', tip: 'Compare stat multipliers at the tier you plan to challenge.' },
  },
  elite: {
    zh: { name: '普通传说宝可梦精英Ⅰ～Ⅴ', rule: '普通和异色队员都受超阶衰减限制。', tip: '先把主力升至目标阶级，再评估继续升阶的收益。' },
    en: { name: 'Standard Legendary, Elite I–V', rule: 'Ranks above the tier have reduced effect for both regular and Shiny Pokémon.', tip: 'Bring key attackers up to the target tier first, then weigh further upgrades.' },
  },
  shinyChallenge: {
    zh: { name: '精英Ⅴ后的异色挑战及捕获', rule: '按精英Ⅴ计算实际生效阶级，R5 可获得完整阶级收益。', tip: '按异色对手重新测试阵容，无需为光环换下高阶主力。' },
    en: { name: 'Shiny challenge and capture after Elite V', rule: 'Effective ranks follow Elite V rules. R5 retains the full rank bonus.', tip: 'Test your team against the Shiny opponent. Keep high-rank attackers if they perform well.' },
  },
  regional: {
    zh: { name: '普通地区团体战', rule: '队员和盟友受活动等级限制，不受精英超阶衰减影响。', tip: '按对手的属性和招式选择主力。' },
    en: { name: 'Regional Raid', rule: 'The event level caps your team and allies. Elite rank reduction does not apply.', tip: 'Pick attackers that match up well against the opponent’s types and moves.' },
  },
  story: {
    zh: { name: '主线训练家及联盟挑战', rule: '等级和阶级限制由当前关卡决定。', tip: '先查看关卡限制，再补足队伍缺少的属性克制。' },
    en: { name: 'Story trainers and League challenges', rule: 'The stage determines any level or rank limits.', tip: 'Check the stage limits and cover gaps in your team’s type matchups.' },
  },
  leagueElite: {
    zh: { name: '精英联盟', rule: '超过所选联盟阶级的部分只保留 10% 的增量。', tip: '按目标阶级比较培养收益。普通联盟没有这项超阶衰减。' },
    en: { name: 'Elite League', rule: 'Only 10% of rank gains above the selected League tier apply.', tip: 'Compare gains at your target tier. This reduction does not apply in regular League battles.' },
  },
  worldShield: {
    zh: { name: '世界首领 · 破盾', rule: '破盾按队员攻击或特攻、持续时间和增益等单独结算。', tip: '比较每次破盾能造成的伤害。进入捕获阶段后再查看光环。' },
    en: { name: 'World Boss · Shield', rule: 'Shield damage uses Attack or Special Attack, duration and buffs in a separate calculation.', tip: 'Compare shield damage per attempt. Check the aura again when capture opens.' },
  },
  worldCapture: {
    zh: { name: '世界首领 · 阿尔宙斯捕获', rule: '捕获战按非精英传说区域结算。基础血量倍率为 3.9，基础伤害系数为 0.8，再叠加首领光环。', tip: '换上异色主力，比较整队输出和生存能力。' },
    en: { name: 'World Boss · Arceus capture', rule: 'This non-Elite zone battle applies Boss Aura on top of a 3.9 base HP multiplier and a 0.8 base damage coefficient.', tip: 'Try Shiny attackers and compare both damage and survival.' },
  },
  event: {
    zh: { name: '传说活动首领', rule: '本版核实的 11 个传说活动首领使用各自的战斗参数，不随队伍阶级增强。', tip: '按活动对手调整阵容。其他限时活动需单独判断。' },
    en: { name: 'Legendary event bosses', rule: 'The 11 event bosses checked in this build use event settings and do not scale with team ranks.', tip: 'Adapt to the event opponent. Other limited-time events may differ.' },
  },
  fete15: {
    zh: { name: '节庆团体战（Fête 15）', rule: '本次节庆战使用地区团体战规则，不按章节超级团体战计算。', tip: '按活动等级和对手属性配队。' },
    en: { name: 'Festival Raid (Fête 15)', rule: 'This festival uses the Regional Raid battle rules.', tip: 'Choose a team for the event level and the opposing types.' },
  },
  factory: {
    zh: { name: '糖果工厂', rule: '队员保留阶级，等级上限为 100。楼层加成作用于对手。', tip: '比较相同条件下的糖果收益，再决定培养哪只队员。' },
    en: { name: 'Candy Factory', rule: 'Your Pokémon keep their ranks and are capped at level 100. Floor bonuses affect opponents.', tip: 'Compare candy yields under the same conditions before investing in a Pokémon.' },
  },
  tower: {
    zh: { name: '对战塔', rule: '按对战塔的出战条件和当前楼层的对手结算。', tip: '针对当前楼层的对手调整抗性和招式。' },
    en: { name: 'Battle Tower', rule: 'Tower entry rules and the opponents on each floor determine the matchup.', tip: 'Adjust resistances and moves for the floor where your team struggles.' },
  },
  bloc: {
    zh: { name: '宝可方块首领', rule: '按对首领造成的伤害和单次奖励上限结算。', tip: '先看单次奖励是否达到上限，再决定是否升阶。' },
    en: { name: 'Pokéblock Boss', rule: 'Rewards depend on damage dealt and the reward cap per run.', tip: 'Check whether you already reach the cap before spending resources on ranks.' },
  },
  wild: {
    zh: { name: '普通野生挂机', rule: '普通野生战斗不按队伍阶级提高对手的血量和伤害系数。', tip: '在同一地点比较每小时资源收益。' },
    en: { name: 'Wild Pokémon farming', rule: 'Team ranks do not raise the HP or damage coefficient of ordinary wild Pokémon.', tip: 'Compare resources per hour in the same area.' },
  },
};

export function modeCopy(mode: Mode, en: boolean): Copy {
  return en ? copy[mode].en : copy[mode].zh;
}

const presetNames = [
  ['6 只普通 R0', '6 regular R0'],
  ['1 只普通 R5 + 5 只普通 R0', '1 regular R5 + 5 regular R0'],
  ['1 只普通 R5 + 5 只异色 R5', '1 regular R5 + 5 Shiny R5'],
  ['3 只普通 R5 + 3 只异色 R5', '3 regular R5 + 3 Shiny R5'],
  ['6 只普通 R5', '6 regular R5'],
  ['6 只异色 R5', '6 Shiny R5'],
];

export function presetName(index: number, en: boolean): string {
  return presetNames[index]?.[en ? 1 : 0] ?? '';
}
