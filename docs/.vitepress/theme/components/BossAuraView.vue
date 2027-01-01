<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../utils/i18n';
import { evaluate, fixed, hasAura, modes, preset, presets, rules, type Mode } from '../utils/bossAura';
import { modeCopy, presetName } from '../utils/ja-elite';
import BossAuraCalculator from './BossAuraCalculator.vue';
import PokedexSprite from './PokedexSprite.vue';
import pokemonIndex from '../../data/pokemon-index.json';

const { isEn, isJa, t, tf, pokeName } = useLocale();
const { rankStat, levelCap, exponent, maxRank, over } = rules;
type Example = { id: number; chapter?: number };
type BattleCue = { zh: string; en: string; ja: string; examples?: Example[] };
const cues: Partial<Record<Mode, BattleCue>> = {
  legend: {
    ja: '伝説エリアに入り、エリート段階が未解放のボスに挑みます。',
    zh: '进入传说区域，挑战还没开启精英阶级的首领。',
    en: 'The regular boss fight in a Legendary zone, before the Elite stages.',
    examples: [{ id: 144 }, { id: 145 }, { id: 146 }],
  },
  chapter: {
    ja: 'カロスリーグをクリア後、対象の章で指定の天候を待ち、メガボスを倒してメガストーンを集めます。',
    zh: '通关卡洛斯联盟后，在对应章节等指定天气，挑战超级首领刷超级进化石。',
    en: 'After the Kalos League, look for the right weather in a story chapter and battle the Mega boss for its Mega Stone.',
    examples: [{ id: 70181, chapter: 1 }, { id: 70801, chapter: 5 }, { id: 71301, chapter: 21 }],
  },
  chapterShiny: {
    ja: '同じ章のレイドでも色違いボスに出会えます。第90章のコルニのメガルカリオは必ず色違いです。',
    zh: '同一场章节团体战也可能遇到异色首领。第 90 章可尔妮的超级路卡利欧固定为异色。',
    en: 'Chapter Mega Raids can also feature a Shiny boss. Korrina’s Mega Lucario in Ch. 90 is always Shiny.',
  },
  worldCapture: {
    ja: 'ワールドボスのシールドを破壊し、アルセウスの捕獲戦に入ったとき。',
    zh: '世界首领破盾后，进入阿尔宙斯捕获战。',
    en: 'The Arceus capture battle after the World Boss shield breaks.',
    examples: [{ id: 493 }],
  },
  catch: {
    ja: '火曜日のイベントで最初に挑む捕獲戦です。捕獲に成功するとエリートⅠが解放されます。',
    zh: '周二活动页里先打的捕获战。捕获成功后才开放精英Ⅰ。',
    en: 'The first capture battle in the Tuesday event. Catch the boss to unlock Elite I.',
    examples: [{ id: 73821 }, { id: 73831 }, { id: 73841 }],
  },
  worldShield: {
    ja: 'アルセウスのシールドを削っている途中で、まだ捕獲戦には入っていないとき。',
    zh: '还在削减阿尔宙斯的护盾，尚未进入捕获战。',
    en: 'You are still damaging Arceus’s shield, before the capture battle.',
  },
};
const names = pokemonIndex as Record<number, { nameZh: string; nameEn: string }>;
const scopeGroups = computed(() => [true, false].map(active => ({
  active,
  rows: modes.filter(mode => hasAura(mode) === active).map(mode => {
    const cue = cues[mode];
    return {
      mode,
      name: modeCopy(mode, isEn.value, isJa.value).name,
      hint: cue && t(cue.zh, cue.en, cue.ja),
      examples: cue?.examples?.map(({ id, chapter }) => ({
        id, chapter, name: t(names[id].nameZh, names[id].nameEn, pokeName(id)),
      })),
    };
  }),
})));

const sample = { hp: 100000, damage: 1000 };
const rankRows = Array.from({ length: maxRank + 1 }, (_, rank) => {
  const { hp, damage } = evaluate(preset(0, 0, rank), 'legend');
  return { rank, hp, damage };
});
const mixedRows = presets.map(team => evaluate(team, 'legend'));
const empty = evaluate([], 'legend');
const r5 = preset(0, 0, maxRank).slice(0, 1);
const tiers = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
const eliteRows = [0, ...tiers.map((_, i) => i + 1)].map(tier => {
  const result = tier === 0 ? evaluate(r5, 'catch') : evaluate(r5, 'elite', tier);
  const { effectiveRank, stat } = result.members[0];
  return { tier, effectiveRank, stat, active: result.active };
});
const overPercent = fixed(over * 100, 0) + '%';
const effectiveAtOne = 'R' + fixed(eliteRows[1].effectiveRank, 1);
const gain = (n: number) => `+${fixed((n - 1) * 100, 1)}%`;
const group = (n: number, digits = 0) => fixed(n, digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const auraLabel = (active: boolean) => active ? t('有', 'Yes', 'あり') : t('无', 'No', 'なし');

const advice = computed(() => [
  [t('普通传说捕获', 'Standard Legendary capture', '伝説のポケモンの通常捕獲'),
    t('先试用属性克制的 R0 队伍。若输出不足，逐只换入高阶主力，比较击败率和耗时。', 'Start with R0 Pokémon that have a type advantage. If damage falls short, try one higher-rank attacker at a time and compare win rate and clear time.', 'まずはタイプ相性のよいR0のチームで挑戦しましょう。火力が足りなければ、高ランクの主力を1匹ずつ入れ、勝率と所要時間を比べましょう。')],
  [t('章节超级进化石获取', 'Farming Chapter Mega Stones', '章でのメガストーン集め'),
    t('优先测试异色主力。普通队员升阶前后，比较同一首领每小时的击败次数。', 'Try Shiny attackers first. Compare wins per hour against the same boss before and after ranking up a regular Pokémon.', 'まずは色違いの主力を試しましょう。通常色のポケモンはランクアップ前後で、同じボスを1時間に何回倒せるか比べましょう。')],
  [t('周二传说超级团体战', 'Tuesday Legendary Mega Raids', '火曜日の伝説メガレイド'),
    t('独立普通捕获按精英Ⅰ配队。进入正式精英挑战后，按当前阶级重新比较队员。', 'Build for Elite I during Normal Capture. Recheck effective ranks at each subsequent Elite tier.', '通常捕獲戦にはエリートⅠ向けのチームで挑みましょう。エリートチャレンジが始まったら、各段階に合わせてメンバーを見直しましょう。')],
  [t('精英挑战', 'Elite challenges', 'エリートチャレンジ'),
    t('优先让主力达到目标阶级。继续升阶前，比较超阶收益与补强其他队员的收益。', 'Bring key attackers up to the target tier. Then compare the smaller gains above that tier with upgrades for teammates.', 'まずは主力を目標ランクまで育てましょう。その先は、さらにランクを上げる場合と、ほかのポケモンを強化する場合の効果を比べましょう。')],
  [t('糖果工厂', 'Candy Factory', 'アメ工場'),
    t('比较换人前后到达关键楼层的概率和单次糖果期望收益，优先培养能稳定推进的队员。', 'Compare the chance of reaching key floors and expected candy per run. Train the Pokémon that improve consistency.', 'メンバーを入れ替え、目標階への到達率と1回あたりのアメの期待値を比べましょう。安定して先に進めるポケモンを優先して育てましょう。')],
  [t('宝可方块首领', 'Pokéblock Boss', 'ポロックボス'),
    t('按当天首领的弱点配队。单次奖励已达到上限时，可先把资源用于其他队伍。', 'Target the current boss’s weaknesses. If you already reach the reward cap per run, invest in another team first.', 'その日のボスの弱点を突くチームを組みましょう。1回の報酬が上限に達していれば、ほかのチームの育成に回せます。')],
  [t('挂机资源', 'Idle farming', '放置で集める素材'),
    t('固定地点和挂机时长，比较升阶前后的资源收益。若已能一击击败对手，先测试其他队员。', 'Compare yields over equal periods in the same area. If one hit already wins each battle, test another Pokémon before investing further.', '場所と放置時間をそろえて、ランクアップ前後の獲得量を比べましょう。すでに一撃で倒せるなら、先にほかのポケモンを試しましょう。')],
]);

const questions = computed(() => [
  [t('为什么升阶后反而感觉首领更难打？', 'Why does a boss feel harder after a rank upgrade?', 'ランクを上げるとボスが手ごわく感じるのはなぜ？'),
    t('在启用首领光环的战斗中，普通队员升阶可能同时提高首领血量和伤害系数。伤害系数按光环倍率的平方增长，队伍可能更难承受攻击。', 'With Boss Aura active, ranking up a regular Pokémon can raise boss HP and the damage coefficient. The coefficient scales with the square of the aura, so surviving attacks can get harder.', 'ボスのオーラが発動するバトルでは、通常色のポケモンのランクを上げると、ボスのHPとダメージ係数も上がることがあります。ダメージ係数はオーラ倍率の2乗に比例するので、攻撃に耐えにくくなります。')],
  [t('异色宝可梦为什么适合挑战有光环的首领？', 'Why use Shiny Pokémon against a boss with an aura?', 'ボスのオーラがあるときに色違いが有利なのはなぜ？'),
    t('异色队员的光环贡献值始终为 1。升阶仍能按本场规则提高自身属性，不会额外增强首领光环。', 'A Shiny Pokémon always contributes 1. Its stats can still benefit from ranks under the battle rules without increasing the aura.', '色違いの寄与値は常に1です。ランクを上げるとバトルのルールに応じて自身の能力が上がり、ボスのオーラは強まりません。')],
  [t('一只普通 R5 会不会影响整支队伍？', 'Can one regular R5 affect the whole team?', '通常色のR5が1匹いるだけでチーム全体に影響する？'),
    tf('会。全员 {level} 级时，1 只普通 R5 和 5 只普通 R0 会使首领血量变为 {hp} 倍，伤害系数变为 {damage} 倍。', 'Yes. At Lv. {level}, one regular R5 and five regular R0 Pokémon give the boss ×{hp} HP and a ×{damage} damage coefficient.', { level: levelCap, hp: fixed(mixedRows[1].hp), damage: fixed(mixedRows[1].damage) }, 'はい。全員がLv.{level}で通常色のR5が1匹、通常色のR0が5匹なら、ボスのHPは{hp}倍、ダメージ係数は{damage}倍になります。')],
  [t('低等级宝可梦能否降低光环？', 'Can a low-level Pokémon lower the aura?', '低レベルのポケモンを入れるとオーラは弱まる？'),
    t('可以拉低高于 1 的平均值，但不能让光环低于 1。同样贡献 1 时，低等级队员没有额外优势，空位也不计入平均值。', 'A contribution of 1 can lower an average above 1, but never below 1. Low levels give no extra reduction, and empty slots do not count.', '平均が1を超えていれば下げられますが、1未満にはなりません。寄与値が同じ1なら、レベルを下げても変わりません。空き枠は平均に含みません。')],
  [t('宝可方块培养是否会增强首领？', 'Does Pokéblock training make the boss stronger?', 'ポロックで育てるとボスも強くなる？'),
    t('不会通过首领光环增强首领。口味不计入光环贡献值，可以按队员需要培养。', 'No. Pokéblock flavor does not enter the aura formula. Choose the flavor that benefits your Pokémon.', '味の好みは寄与値に含まれず、ボスのオーラは強まりません。ポケモンに合わせて育てましょう。')],
  [t('携带传说宝可梦或超级进化宝可梦会不会额外增强光环？', 'Do Legendary or Mega-Evolved Pokémon increase the aura more?', '伝説のポケモンやメガシンカしたポケモンでオーラがさらに強まる？'),
    t('不会。等级、阶级和异色状态相同时，光环贡献值相同，与传说或超级进化身份无关。', 'No. Pokémon with the same level, rank and Shiny status contribute equally, regardless of Legendary status or Mega Evolution.', 'いいえ。レベル、ランク、色が同じなら、伝説のポケモンでもメガシンカしていても寄与値は同じです。')],
  [t('为什么精英Ⅰ使用 R5 的提升没有想象中明显？', 'Why does R5 give only a small advantage in Elite I?', 'エリートⅠでR5の効果が小さいのはなぜ？'),
    tf('超出 R1 的 4 阶只保留 {over}，所以实际生效阶级是 {rank}。首领没有因队员升阶而获得光环。', 'Only {over} of the four ranks above R1 count, so the effective rank is {rank}. The boss gains no aura from your ranks.', { over: overPercent, rank: effectiveAtOne }, 'R1を超えた4ランク分は{over}しか反映されず、実効ランクは{rank}です。こちらのランクを上げてもボスのオーラは発動しません。')],
  [t('原始盖欧卡普通捕获是否需要刻意压低阶级？', 'Should I lower ranks for Primal Kyogre’s Normal Capture?', 'ゲンシカイオーガの通常捕獲戦ではランクを下げたほうがいい？'),
    t('不需要。独立普通捕获采用精英Ⅰ参数，降低阶级不会削弱首领，反而可能降低队员的属性。', 'No. Normal Capture uses Elite I parameters. Lowering ranks can weaken your team without weakening the boss.', '必要ありません。通常捕獲戦はエリートⅠと同じ設定です。ランクを下げてもボスは弱くならず、味方の能力が下がることがあります。')],
  [t('为什么同样是超级团体战，有的存在光环，有的没有？', 'Why do only some Mega Raids use Boss Aura?', 'メガレイドによってオーラの有無が違うのはなぜ？'),
    t('要看战斗类型和阶段。章节超级团体战启用首领光环；周二传说超级团体战的独立普通捕获、精英挑战和后续异色阶段都不启用。', 'It depends on the raid and stage. Chapter Mega Raids use Boss Aura. Tuesday Legendary Mega Raids skip it in Normal Capture, Elite battles and the later Shiny stages.', 'バトルの種類と段階で決まります。章のメガレイドでは発動します。火曜日の伝説メガレイドでは通常捕獲戦、エリートチャレンジ、その後の色違い戦のいずれでも発動しません。')],
  [t('普通宝可梦是否还值得升阶？', 'Are regular Pokémon still worth ranking up?', '通常色のポケモンもランクを上げる価値はある？'),
    t('值得优先考虑常用于无光环战斗的主力。有光环时，比较同一阵容升阶前后的模拟胜率和战斗耗时，再决定是否投入。', 'Consider frequent attackers in battles without an aura first. Where the aura applies, simulate the same lineup before and after the upgrade and compare win rates and clear times.', 'オーラのないバトルでよく使う主力がおすすめです。オーラがある場合は同じチームでランクアップ前後のシミュレーション勝率と所要時間を比べて決めましょう。')],
]);
</script>

<template>
  <div class="ba">
    <nav id="calculator" class="ba-links" :aria-label="t('光环规则', 'Aura rules', 'オーラの仕組み')">
      <a href="#scope">{{ tf('适用范围（{count} 种）', '{count} battle types', { count: modes.length }, '対象バトル（{count}種類）') }}</a>
      <a href="#formula">{{ t('计算公式', 'Formulas', '計算式') }}</a>
      <a href="#elite">{{ t('超阶衰减', 'Elite ranks', 'ランク超過分の補正') }}</a>
    </nav>
    <BossAuraCalculator :en="isEn" :ja="isJa" />

    <h2 id="scope">{{ t('哪些战斗会触发首领光环？', 'Which battles use Boss Aura?', 'ボスのオーラが発動するのはどのバトル？') }}</h2>
    <p>{{ t('不启用首领光环时，光环倍率固定为 1。等级和阶级可能另有限制。', 'Without Boss Aura, the multiplier stays at 1. Other level or rank limits may still apply.', '発動しない場合の倍率は1です。別途レベルやランクに制限がある場合があります。') }}</p>
    <div class="ba-scope">
      <section v-for="section in scopeGroups" :key="String(section.active)" class="ba-group"
               :class="{ 'ba-group-on': section.active }" :aria-labelledby="section.active ? 'aura-on' : 'aura-off'">
        <h3 :id="section.active ? 'aura-on' : 'aura-off'" class="ba-heading">
          {{ section.active ? t('触发首领光环', 'Boss Aura applies', 'ボスのオーラあり') : t('不触发首领光环', 'No Boss Aura', 'ボスのオーラなし') }}
          <span>{{ tf('{count} 种玩法', '{count} battles', { count: section.rows.length }, '{count}種類') }}</span>
        </h3>
        <ul class="ba-battles" role="list">
          <li v-for="row in section.rows" :key="row.mode" :class="{ 'ba-featured': row.examples?.length }">
            <div class="ba-battle-name">
              <strong>{{ row.name }}</strong>
              <span v-if="row.hint">{{ row.hint }}</span>
            </div>
            <div v-if="row.examples" class="ba-examples-strip" role="group" :aria-label="t('代表首领', 'Example bosses', 'ボスの例')">
              <div v-for="boss in row.examples" :key="boss.id" class="ba-boss">
                <PokedexSprite :mon-id="boss.id" alt="" width="60" height="60" loading="lazy" />
                <span v-if="boss.chapter" class="ba-chapter">{{ tf('第 {n} 章', 'Ch. {n}', { n: boss.chapter }, '第{n}章') }}</span>
                <span>{{ boss.name }}</span>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </div>

    <p class="ba-meta">{{ tf('适用版本 v{version} · Build {build}', 'Game v{version} · Build {build}', { version: rules.version, build: rules.build }, '対象バージョン v{version} · ビルド {build}') }}</p>
    <p class="ba-meta">{{ t('世界首领的破盾和捕获分开计算。活动条目只涵盖本版已核实的战斗，不代表所有限时活动。', 'Shield damage and capture are separate World Boss phases. The event entries cover only the battles verified in this build.', 'ワールドボスはシールド戦と捕獲戦を分けて計算します。イベントはこのバージョンで確認できたバトルだけを掲載しています。') }}</p>

    <h2 id="formula">{{ t('首领光环怎么算？', 'How is Boss Aura calculated?', 'ボスのオーラの計算方法') }}</h2>
    <p>{{ t('普通队员升阶可能增强光环，异色队员升阶不会。实际参战队员的平均贡献值就是首领血量倍率，取平方得到伤害系数倍率。', 'Ranking up a regular Pokémon can strengthen the aura. Shiny ranks never do. Average the contributions of the active team for the boss HP multiplier. Square that average for the damage coefficient multiplier.', '通常色はランクを上げるとオーラが強まる場合があります。色違いでは強まりません。参加するポケモンの平均寄与値がボスのHP倍率、その2乗がダメージ係数の倍率です。') }}</p>
    <details class="ba-detail">
      <summary>{{ t('查看光环公式、参数和参战规则', 'Show formulas, parameters and team rules', '計算式・パラメータ・参加条件を見る') }}</summary>
      <p>{{ tf('等级上限为 {levelCap}，每阶属性倍率为 {rankStat}，光环指数为 {exponent}。C 表示单只队员的光环贡献值，A 表示队伍光环倍率。', 'The level cap is {levelCap}, each rank multiplies stats by {rankStat}, and the aura exponent is {exponent}. C is one Pokémon’s contribution. A is the team aura multiplier.', { levelCap, rankStat, exponent }, 'レベル上限は{levelCap}、1ランクごとの能力倍率は{rankStat}、オーラの指数は{exponent}です。Cは1匹の寄与値、Aはチームのオーラ倍率です。') }}</p>
      <dl class="ba-math">
        <div><dt>{{ t('普通队员', 'Regular Pokémon', '通常色') }}</dt><dd>{{ tf('C = max(1, min(等级, {cap}) ÷ {cap} × {stat}^阶级)', 'C = max(1, min(level, {cap}) ÷ {cap} × {stat}^rank)', { cap: levelCap, stat: rankStat }, 'C = max(1, min(レベル, {cap}) ÷ {cap} × {stat}^ランク)') }}</dd></div>
        <div><dt>{{ t('异色队员', 'Shiny Pokémon', '色違い') }}</dt><dd>C = 1</dd></div>
        <div><dt>{{ t('队伍光环倍率', 'Team aura', 'チームのオーラ倍率') }}</dt><dd>{{ tf('A = (光环贡献值总和 ÷ 实际参战队员数)^{power}', 'A = (sum of contributions ÷ number of Pokémon in battle)^{power}', { power: exponent }, 'A = (寄与値の合計 ÷ 参加数)^{power}') }}</dd></div>
        <div><dt>{{ t('首领血量倍率', 'Boss HP multiplier', 'ボスのHP倍率') }}</dt><dd>A</dd></div>
        <div><dt>{{ t('首领伤害系数倍率', 'Damage coefficient multiplier', 'ボスのダメージ係数の倍率') }}</dt><dd>A²</dd></div>
      </dl>
      <ul>
        <li>{{ tf('只计算实际参战的队员。3 只参战就除以 3，不固定除以 6。空队伍的光环倍率为 {aura}。', 'Count only participating Pokémon. For a team of three, divide by three, not six. An empty team gives an aura of {aura}.', { aura: empty.aura }, '参加するポケモンだけで計算します。3匹なら6ではなく3で割ります。チームが空の場合、倍率は{aura}です。') }}</li>
        <li>{{ t('单只队员的光环贡献值最低为 1。异色队员也计入人数，仍按当前战斗规则享受自身培养收益。', 'Each contribution is at least 1. Shiny Pokémon count toward team size and keep the training benefits allowed in that battle.', '各ポケモンの寄与値は最低1です。色違いも参加数に含み、バトルのルールに応じて育成の効果を得られます。') }}</li>
        <li>{{ t('种族值、属性克制、宝可方块口味、招式威力、传说身份和超级进化身份都不直接参与计算。', 'Base stats, type matchups, Pokéblock flavor, move power, Legendary status and Mega Evolution do not enter this formula.', '種族値、タイプ相性、ポロックの味、技の威力、伝説のポケモンかどうか、メガシンカの有無は直接影響しません。') }}</li>
        <li>{{ t('首领自身的基础血量倍率、基础伤害系数、异色加成和狂暴效果分别计算，不计入 A。', 'The boss’s base HP multiplier, base damage coefficient, Shiny bonus and enrage effects are separate from A.', 'ボス固有の基礎HP倍率、基本ダメージ係数、色違いボーナス、激怒の効果は別に計算し、Aには含めません。') }}</li>
      </ul>
    </details>

    <p>{{ t('按战斗开始时的出战名单计算。仍在名单中的队员即使体力为 0，也会计入平均值。空位和找不到的队员不计入。', 'The calculation uses the roster at battle start. A listed Pokémon with zero HP still counts. Empty slots and missing Pokémon do not.', 'バトル開始時のメンバーで計算します。リストに残っていればHPが0でも平均に含みます。空き枠と見つからないポケモンは除きます。') }}</p>

    <h2 id="ranks">{{ t('全队升阶后，首领会变强多少？', 'How much does ranking up the whole team change the boss?', '全員のランクを上げるとボスはどれだけ強くなる？') }}</h2>
    <p>{{ tf('假设全员都是 {level} 级、同阶的普通宝可梦。首领在无光环时有 {hp} 点血量，基础伤害参考值为 {damage}。百分比表示相对无光环时的增长。', 'All team members are regular Lv. {level} Pokémon of the same rank. The example starts at {hp} HP and a reference damage of {damage}. Percentages show the increase over the no-aura baseline.', { level: levelCap, hp: group(sample.hp), damage: group(sample.damage) }, '全員がLv.{level}で同じランクの通常色とします。オーラなしのボスのHPは{hp}、ダメージの基準値は{damage}です。％はオーラなしと比べた増加率です。') }}</p>
    <div class="pc-table-wrap ba-numbers ba-ranks">
      <table class="pc-table" aria-labelledby="ranks">
        <thead><tr>
          <th scope="col">{{ t('阶级', 'Rank', 'ランク') }}</th>
          <th scope="col">{{ t('首领血量倍率', 'Boss HP multiplier', 'ボスのHP倍率') }}</th>
          <th scope="col">{{ t('伤害系数倍率', 'Damage coefficient multiplier', 'ダメージ係数の倍率') }}</th>
          <th scope="col">{{ t('演示血量', 'Example HP', 'HPの例') }}</th>
          <th scope="col">{{ t('演示伤害参考值', 'Reference damage', 'ダメージ基準値の例') }}</th>
        </tr></thead>
        <tbody>
          <tr v-for="row in rankRows" :key="row.rank">
            <th scope="row">R{{ row.rank }}</th>
            <td>×{{ fixed(row.hp) }} <span class="ba-gain">{{ gain(row.hp) }}</span></td>
            <td>×{{ fixed(row.damage) }} <span class="ba-gain">{{ gain(row.damage) }}</span></td>
            <td><span class="ba-label">{{ t('演示血量', 'Example HP', 'HPの例') }}</span>{{ group(sample.hp * row.hp) }}</td>
            <td><span class="ba-label">{{ t('伤害参考值', 'Reference damage', 'ダメージの基準値') }}</span>{{ group(sample.damage * row.damage, 1) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="ba-meta">{{ t('示例只演示光环倍率，不代表任何首领的实战数据。伤害参考值按未取整的倍率计算，实际受伤还取决于防御、属性克制等战斗机制。', 'These examples illustrate aura scaling only. They are not actual boss stats. Reference damage uses the unrounded multiplier. Defenses, type matchups and other effects determine damage taken.', 'オーラ倍率を示す例です。特定のボスの実戦データではありません。ダメージの基準値には丸める前の倍率を使います。実際に受けるダメージは防御やタイプ相性などでも変わります。') }}</p>

    <h2 id="mixed">{{ t('混合队伍与异色优势', 'Mixed teams and Shiny advantages', '混成チームと色違いの利点') }}</h2>
    <p>{{ tf('全员 {level} 级时，保留 1 只普通 R5，把另外 5 只普通 R0 换成异色 R5，首领的两项倍率都不变。两组队友的单只光环贡献值都是 1，异色 R5 还能获得自身升阶收益。', 'At Lv. {level}, keep one regular R5 and replace its five regular R0 teammates with five Shiny R5 Pokémon. Both boss multipliers stay the same. Each teammate contributes 1 in either case, but the Shiny R5 Pokémon keep their rank bonuses.', { level: levelCap }, '全員がLv.{level}で通常色のR5を1匹残し、通常色のR0を5匹とも色違いのR5に替えても、ボスの倍率はどちらも変わりません。両者の寄与値は1で、色違いのR5はランクアップの効果も得られます。') }}</p>
    <div class="pc-table-wrap ba-numbers ba-mixed">
      <table class="pc-table" aria-labelledby="mixed">
        <thead><tr>
          <th scope="col">{{ t('队伍配置', 'Team', 'チーム編成') }}</th>
          <th scope="col">{{ t('首领血量倍率', 'Boss HP multiplier', 'ボスのHP倍率') }}</th>
          <th scope="col">{{ t('伤害系数倍率', 'Damage coefficient multiplier', 'ダメージ係数の倍率') }}</th>
        </tr></thead>
        <tbody>
          <tr v-for="(row, i) in mixedRows" :key="i">
            <th scope="row">{{ presetName(i, isEn, isJa) }}</th>
            <td>×{{ fixed(row.hp) }}</td>
            <td>×{{ fixed(row.damage) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>{{ t('一只普通高阶队员就可能提高整队面对的首领血量和伤害系数。队员自身也会变强，胜率是否下降要结合阵容和战斗模拟判断。', 'Even one high-rank regular Pokémon can increase boss HP and damage for the entire team. The attacker also gets stronger. Compare battle simulations for your lineup to see how the win rate changes.', '通常色の高ランクが1匹いるだけで、ボスのHPやダメージ係数が上がることがあります。味方も強くなるため、勝率への影響は編成ごとにシミュレーションで確認しましょう。') }}</p>

    <h2 id="elite">{{ t('精英挑战的超阶衰减', 'Reduced rank gains in Elite challenges', 'エリートチャレンジのランク超過補正') }}</h2>
    <p>{{ tf('精英挑战不启用首领光环。超阶衰减只影响队员自身：未超过目标阶级时，按自身阶级计算；超过目标阶级的部分只保留 {over}。普通和异色队员都适用。', 'Elite battles have no Boss Aura. Regular and Shiny Pokémon get full credit up to the target tier. Only {over} of any extra ranks count toward their own stats.', { over: overPercent }, 'エリートチャレンジではボスのオーラは発動しません。目標ランクまでは味方のランクがそのまま反映され、超えた分は{over}だけ反映されます。通常色と色違いで共通です。') }}</p>
    <p>{{ tf('以 R5 为例，独立普通捕获与精英Ⅰ的实际生效阶级都是 {rank}。独立普通捕获使用精英Ⅰ战斗参数，但不属于精英Ⅰ首通奖励阶段。', 'For an R5 Pokémon, both Normal Capture and Elite I give an effective rank of {rank}. The separate capture stage uses Elite I battle settings but does not award the Elite I first-clear reward.', { rank: effectiveAtOne }, 'R5の場合、通常捕獲戦とエリートⅠの実効ランクはともに{rank}です。通常捕獲戦はエリートⅠと同じ設定ですが、エリートⅠの初回クリア報酬はもらえません。') }}</p>
    <div class="pc-table-wrap ba-numbers ba-elite">
      <table class="pc-table" aria-labelledby="elite">
        <thead><tr>
          <th scope="col">{{ t('挑战阶段', 'Stage', '挑戦段階') }}</th>
          <th scope="col">{{ t('实际生效阶级', 'Effective rank', '実効ランク') }}</th>
          <th scope="col">{{ t('自身阶级属性倍率', 'Rank stat multiplier', 'ランクによる能力倍率') }}</th>
          <th scope="col">{{ t('首领光环', 'Aura', 'ボスのオーラ') }}</th>
        </tr></thead>
        <tbody>
          <tr v-for="row in eliteRows" :key="row.tier">
            <th scope="row">{{ row.tier ? tf('精英{tier}', 'Elite {tier}', { tier: tiers[row.tier - 1] }, 'エリート{tier}') : t('独立普通捕获', 'Normal Capture', '通常捕獲戦') }}</th>
            <td>R{{ fixed(row.effectiveRank, 1) }}</td>
            <td>×{{ fixed(row.stat) }}</td>
            <td>{{ auraLabel(row.active) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>{{ tf('原始盖欧卡在独立普通捕获和精英Ⅰ的基础血量倍率为 {hp}，基础伤害系数为 {power}。降低队员阶级不会改变这两个数值。普通捕获初始成功率为 {chance}，从第 251 球起每球增加 0.1 个百分点，最高 100%。普通和异色分开累计。',
      'In Normal Capture and Elite I, Primal Kyogre has a base HP multiplier of {hp} and a damage coefficient of {power}. Lower team ranks do not change either value. Normal Capture starts at {chance}. From throw 251, each throw adds 0.1 percentage points, up to 100%. Normal and Shiny counts are separate.',
      { ...rules.primalKyogre, chance: fixed(rules.normalCaptureChance * 100, 0) + '%' },
      'ゲンシカイオーガは通常捕獲戦とエリートⅠで基礎HP倍率が{hp}、基本ダメージ係数が{power}です。味方のランクを下げても変わりません。通常の捕獲率は{chance}から始まり、251球目から1球ごとに0.1ポイントずつ上がります。上限は100%で、通常と色違いは別々に数えます。') }}</p>
    <details class="ba-detail">
      <summary>{{ t('查看实际生效阶级和属性倍率公式', 'Show effective rank and stat formulas', '実効ランクと能力倍率の計算式を見る') }}</summary>
      <p>{{ tf('超过目标阶级时，实际生效阶级 = 目标阶级 + (自身阶级 − 目标阶级) × {over}。', 'Above the target tier, effective rank = target tier + (rank − target tier) × {over}.', { over }, 'ランクが目標を超える場合、実効ランク = 目標ランク + (自身のランク − 目標ランク) × {over}。') }}</p>
      <p>{{ tf('自身阶级属性倍率 = {stat}^实际生效阶级。精英Ⅰ使用 R5 时，1 + (5 − 1) × {over} = {rank}。超过目标阶级后继续升阶仍有收益，只是增幅较小。', 'Rank stat multiplier = {stat}^(effective rank). For R5 in Elite I, 1 + (5 − 1) × {over} = {rank}. Extra ranks still improve stats, but by less.', { stat: rankStat, over, rank: fixed(eliteRows[1].effectiveRank, 1) }, 'ランクによる能力倍率 = {stat}^実効ランク。エリートⅠでR5なら 1 + (5 − 1) × {over} = {rank} です。目標を超えてもランクアップの効果はありますが、上昇幅は小さくなります。') }}</p>
    </details>

    <h2 id="training">{{ t('不同玩法的培养建议', 'Training by battle type', 'バトル別の育成のコツ') }}</h2>
    <dl class="ba-advice">
      <div v-for="[name, tip] in advice" :key="name"><dt>{{ name }}</dt><dd>{{ tip }}</dd></div>
    </dl>

    <h2 id="faq">{{ t('常见问题与误区', 'Frequently asked questions', 'よくある質問と勘違い') }}</h2>
    <details v-for="[question, answer] in questions" :key="question" class="ba-detail">
      <summary>{{ question }}</summary>
      <p>{{ answer }}</p>
    </details>
  </div>
</template>

<style scoped>
.ba {
  container: aura / inline-size;
  min-width: 0;
  font-size: var(--pc-fs-md);
  line-height: 1.65;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.ba > h2 { scroll-margin-top: 160px; }
.ba p, .ba ul { margin: 8px 0 12px; font-size: inherit; line-height: inherit; }
.ba p.ba-meta, .ba-label, .ba-gain { font-size: var(--pc-fs-sm); color: var(--pc-muted); }
.ba-links { display: flex; flex-wrap: wrap; gap: 0 18px; margin-bottom: 8px; scroll-margin-top: 160px; }
.ba .ba-links a { color: var(--accent); display: inline-flex; align-items: center; min-height: 36px; font-size: var(--pc-fs-sm); font-weight: 650; }
.ba dl { margin: 10px 0; }
.ba dt { font-weight: 700; }
.ba dd { margin: 0; }
.ba-math {
  background: var(--tint, var(--vp-c-bg-soft));
  border-left: 4px solid var(--accent, var(--vp-c-brand-1));
  padding: 0 14px;
}
.ba-advice dt { color: var(--accent, var(--vp-c-brand-1)); }
.ba-math > div, .ba-advice > div { display: grid; grid-template-columns: 26% 1fr; gap: 3px 16px; padding: 9px 0; }
.ba-math > div + div, .ba-advice > div + div, .ba-detail { border-top: 1px solid var(--pc-border); }
.ba-detail summary { margin: 0; padding: 10px 0; font-weight: 650; cursor: pointer; line-height: 1.6; }
.ba-detail[open] summary, .ba-detail summary:hover { color: var(--accent, var(--vp-c-brand-1)); }
.ba-detail p { margin-top: 0; }
.ba .pc-table { table-layout: fixed; line-height: 1.5; }
.ba .pc-table :is(th, td) { white-space: normal; padding: 9px 10px; border: 0; border-bottom: 1px solid var(--pc-border); }
.ba .pc-table tbody th { background: transparent; color: var(--vp-c-text-1); font-size: inherit; }
.ba .pc-table tbody tr:last-child > * { border-bottom: 0; }
.ba-group {
  overflow: hidden;
  border: 1px solid var(--pc-border);
  border-radius: var(--pc-r-md);
  background: var(--pc-surface);
}
.ba-group + .ba-group { margin-top: 14px; }
.ba-group .ba-heading {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0;
  padding: 9px 14px;
  background: var(--vp-c-bg-soft);
  font-size: var(--pc-fs-md);
  line-height: 1.5;
  letter-spacing: normal;
}
.ba-group-on .ba-heading {
  background: var(--tint, var(--vp-c-bg-soft));
  color: var(--accent, var(--vp-c-brand-1));
  box-shadow: inset 3px 0 var(--accent, var(--vp-c-brand-1));
}
.ba-heading span, .ba-battle-name span {
  font-size: var(--pc-fs-sm);
  font-weight: 400;
  color: var(--pc-muted);
}
.ba-group .ba-battles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  list-style: none;
  margin: 0;
  padding: 1px 0 0;
  background: var(--pc-border);
}
.ba-battles > li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px 16px;
  margin: 0;
  padding: 10px 14px;
  background: var(--pc-surface);
  line-height: 1.45;
}
.ba-group-on li, .ba-battles .ba-featured, .ba-battles li:last-child:nth-child(even) { grid-column: 1 / -1; }
.ba-battle-name { min-width: 0; }
.ba-battle-name span { display: block; margin-top: 3px; max-width: 54ch; }
.ba-examples-strip {
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
  flex: none;
  gap: 6px;
  text-align: center;
  font-size: var(--pc-fs-sm);
  line-height: 1.35;
}
.ba-boss { display: grid; justify-items: center; width: 102px; }
.ba-boss img { display: block; width: 60px; height: 60px; object-fit: contain; image-rendering: pixelated; }
.ba-chapter { color: var(--pc-muted); font-size: var(--pc-fs-xs); }
@container aura (max-width: 680px) {
  .ba-group .ba-battles { grid-template-columns: minmax(0, 1fr); }
  .ba-battles > li { padding: 10px 12px; }
  .ba-battles > li:has(.ba-boss + .ba-boss) { display: grid; grid-template-columns: minmax(0, 1fr); }
  .ba-examples-strip:has(.ba-boss + .ba-boss) { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ba-boss { width: auto; min-width: 0; }
  .ba-boss:only-child { width: 76px; }
  .ba-boss img { width: 52px; height: 52px; }
}
.ba-label { display: none; }
.ba-numbers .pc-table tr > :not(:first-child) { text-align: center; }
.ba-numbers .pc-table td { white-space: nowrap; }
.ba-gain { display: inline-block; }
.ba-ranks th:first-child { width: 11%; }
.ba-mixed th:first-child { width: 42%; }
.ba-elite th:first-child { width: 30%; }
.ba-elite th:last-child { width: 18%; }
@container aura (max-width: 560px) {
  .ba-math > div, .ba-advice > div { grid-template-columns: 1fr; }
  .ba-numbers .pc-table :is(th, td) { padding: 8px 4px; font-size: var(--pc-fs-sm); }
  .ba-numbers .pc-table tbody th { font-size: var(--pc-fs-sm); }
  .ba-ranks .pc-table, .ba-ranks thead, .ba-ranks tbody { display: block !important; }
  .ba-ranks .pc-table tr { display: grid; grid-template-columns: 17% 1fr 1fr; align-items: center; }
  .ba-ranks .pc-table tr > :first-child { width: auto; text-align: center; }
  .ba-ranks .pc-table tr > :is(th, td) { border: 0; }
  .ba-ranks thead tr { background: var(--tint, var(--vp-c-bg-soft)); }
  .ba-ranks thead th:nth-child(n+4) { display: none; }
  .ba-ranks tbody th { grid-row: span 2; }
  .ba-ranks .pc-table tr > td:nth-child(n+4) { padding-top: 0; }
  .ba-ranks .ba-label { display: block; white-space: normal; }
  .ba-elite th:first-child { width: 27%; }
  .ba-elite th:last-child { width: 16%; }
}
</style>
