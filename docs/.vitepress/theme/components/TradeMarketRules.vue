<script setup>
import { useLocale } from '../utils/i18n';
import market from '../../../../shared/trade-market-data.json';
defineProps({ fees: { type: Array, required: true } });
const { t } = useLocale();
</script>

<template>
  <section>
    <h2>{{ t('交换规则', 'Trade rules') }}</h2>
    <p>{{ t('普通和异色共用 3 个挂单位置。各档额度足够时可同时挂 3 笔异色。普通单有效 60 分钟，异色单有效 180 分钟。到期未成交，退回宝可梦和手续费。提前撤回只退宝可梦。', 'Regular and Shiny listings share three slots. All three can be Shiny if you have enough quota in each tier. Regular listings last 60 minutes and Shiny listings last 180. Expired, unmatched listings return both the Pokémon and the fee. Early withdrawal returns only the Pokémon.') }}</p>
    <details>
      <summary>{{ t('普通交换与指定异色怎样判定？', 'How do regular and named Shiny listings work?') }}</summary>
      <p>{{ t('普通交换按本体的种族值、稀有程度、进化阶段和家族热度估值。异色另有本体价格。双方按同等级比较，送出方个体值也会影响需求。', 'Regular trades use base stats, scarcity, evolution and family popularity. Shinies have a separate price per base species. Both sides use the same level. The offered Pokémon’s IVs also affect demand.') }}</p>
      <p>{{ t('普通单只对基础等待做一次随机浮动，范围从减少 20% 到增加不足 20%。等待必须短于 60 分钟才有接单时间，行情不影响普通单。', 'Regular listings vary the base wait once, from 20% shorter to just under 20% longer. The wait must be under 60 minutes to schedule a match. Market speed has no effect.') }}</p>
      <p>{{ t('异色单看送出价值除以目标价值。比值低于 0.45 时没人想要，达到 0.45、0.8、2.5 时依次为需求低、有需求、需求高。卡洛斯异色从 2026 年 12 月 7 日 UTC 起按 3 倍计价，额外加成每 18 个整天减半。挂单后锁定需求。', 'Divide the offered Shiny value by the requested value. Below 0.45 there is no demand. Low, moderate and high demand start at 0.45, 0.8 and 2.5. Kalos Shinies started at triple value on 7 December 2026 UTC. The bonus halves every 18 full days. Demand locks in when you post.') }}</p>
      <p>{{ t('异色基础等待为 8 × (1.25 ÷ 价值比)^2.5 分钟，最低 1 分钟。低、中、高需求首次等待分别乘 3、3、12，最低分别为 3、3、12 分钟。首次浮动 −20% 至不足 +20%。后续间隔分别为 20、8、12 分钟。每段都除以起点行情速度，跨整点不重算。第 175 分钟仍可判定，最后 5 分钟不新增判定。', 'Base wait in minutes is 8 × (1.25 ÷ value ratio)^2.5, with a minimum of 1. For low, moderate and high demand, multiply by 3, 3 or 12, with minimum waits of 3, 3 or 12 minutes. Only the first wait varies from −20% to just under +20%. Repeat waits are 20, 8 or 12 minutes. Divide each wait by market speed at its start. Crossing the hour does not reset it. Checks can occur at minute 175, but not in the last 5 minutes.') }}</p>
      <p>{{ t('需求低、有需求、需求高的首次判定阈值分别是 6%、13%、80%。后续每次乘以 82%，下限分别是 0.9%、0.9%、12%。这些数值只适用于单次判定，不能当作整单成交率。', 'The first check uses 6%, 13% or 80% for low, moderate or high demand. Each later check multiplies the threshold by 82%, down to 0.9%, 0.9% or 12%, respectively. These thresholds apply to one check, not the entire listing.') }}</p>
      <p>{{ t('有需求档超过 90 分钟后，先取下限再乘以四分之一，最低为 0.225%。需求高的挂单最迟在第 120 分钟通过判定，仍须满足收货和额度条件。没人想要的挂单没有判定。', 'After minute 90, moderate demand applies a quarter multiplier after the floor, for a minimum of 0.225%. High demand passes the check by minute 120, subject to delivery and quota checks. No demand means no checks.') }}</p>
      <p>{{ t('异色图鉴完成度和系统报价倍率不直接改变主动挂单的阈值。一次未命中仍可继续判定。', 'Shiny Dex progress and the system offer multiplier do not change listing thresholds. A missed check does not end a listing.') }}</p>
    </details>
    <details>
      <summary>{{ t('手续费、每日额度与巴黎午夜结算', 'Fees, daily limits and midnight in Paris') }}</summary>
      <p>{{ t('发布或接受时，按送出方交易费的一半四舍五入收取。地区经济倍率为 1 时，各档费用和异色日限如下。', 'Posting or accepting costs half the outgoing Pokémon’s trade fee, rounded to the nearest whole unit. These fees assume a regional economy multiplier of 1.') }}</p>
      <table class="fees pc-table">
        <thead><tr>
          <th scope="col">{{ t('稀有度', 'Rarity') }}</th>
          <th scope="col">{{ t('普通费用', 'Regular fee') }}</th>
          <th scope="col">{{ t('异色费用', 'Shiny fee') }}</th>
          <th scope="col">{{ t('异色日限', 'Shiny/day') }}</th>
        </tr></thead>
        <tbody>
          <tr v-for="tier in fees" :key="tier.label">
            <th scope="row">{{ tier.label }}</th>
            <td>{{ tier.regular.toLocaleString('en-US') }} ₽</td>
            <td>{{ tier.shiny.toLocaleString('en-US') }} ₽</td>
            <td>{{ tier.limit }}</td>
          </tr>
        </tbody>
      </table>
      <p>{{ t('城都、神奥、卡洛斯的联盟冠军徽章各给普通稀有度增加 1 次异色额度。当天每张异色挂单预留同档 1 次，哪怕没有判定机会。接受系统异色报价也要有剩余额度。', 'The Johto, Sinnoh and Kalos League Champion badges each add one Common Shiny trade. Each Shiny listing reserves one trade in its tier that day, even with no checks. System Shiny offers also require spare quota.') }}</p>
      <p>{{ t('同日成交只计 1 次。到期未成交或撤回不计次数。按巴黎当地午夜换日，随夏令时调整。昨天的挂单仍占位置，但不占今天的额度；跨日成交也不扣今天的次数。', 'A same-day match counts once. Expiry without a match and withdrawal count zero. Limits reset at Paris midnight, including daylight saving changes. Yesterday’s listing still occupies a slot but neither reserves nor spends today’s quota, even if it matches today.') }}</p>
      <p>{{ t('延迟查看时先补判，已到成交时间的挂单转入结算。主动挂单目标失效、同日结算时额度不足或收货失败，退回原个体和手续费，不计次数。退款回到原地区钱包。', 'Late checks are resolved before expiry. A listing already due to match goes to settlement. If the target is invalid, the same-day quota runs out or delivery fails, you get the original Pokémon back and a refund to the original region’s wallet. No trade is counted.') }}</p>
      <p>{{ t('接受系统报价后若无法收货，原宝可梦会保留，手续费退回，异色额度不扣。重复个体转为家族经验仍算成交。若与玩家交换时显示待结算，请回到交换界面重试。', 'If delivery fails after you accept a system offer, you keep your Pokémon and get the fee back without spending a Shiny trade. A duplicate converted to family XP still counts as a trade. If a player trade is pending, retry it on the trade screen.') }}</p>
    </details>
    <details>
      <summary>{{ t('指定异色、地区联通与重复持有', 'Named Shinies, linked regions and duplicates') }}</summary>
      <p>{{ t('指定交换要同色、同稀有度，并满足图鉴地区、任务和形态限制。地区尚未联通时，送出个体要属于当前一侧，双方物种也要符合这一侧的野外条件。收藏中的宝可梦和最后一名队员可能无法送出。', 'A named trade needs matching Shiny status and rarity, an open Dex region and eligible quests and forms. Where regions are split, the offered Pokémon must belong to the current side and both species must qualify there in the wild. Favorites and the last party member may be blocked.') }}</p>
      <p>{{ t('指定异色、添加异色愿望和接受系统异色报价都无需先登记普通色，包括未知图腾的各个字形。任务宝可梦另查任务资格，单人模式下部分系统报价仍要求该任务形态的普通登记。传说、幻之、独有、超级形态和异色百变怪不能交换。', 'You can request a Shiny, add it to your wishes or accept a board offer without registering its regular form first. This includes every Unown letter. Quest rules still apply. Some solo board offers require the exact quest form’s regular entry. Legendary, Mythical, unique and Mega Pokémon and Shiny Ditto are excluded.') }}</p>
      <p>{{ t('换入时先处理交换进化，再按进化后的形态、颜色、地区和家族容量判定能否保留。可以重复持有异色，超出容量可能转为家族经验，没有统一的重复上限。', 'Trade evolution happens first. The resulting form, Shiny status, region and family capacity determine whether you keep the Pokémon. Multiple Shinies are possible. Excess copies may become family XP; there is no universal limit.') }}</p>
    </details>
  </section>
  <section>
    <h2>{{ t('系统报价与愿望单', 'System offers and wishlists') }}</h2>
    <p>{{ t('同一小时共享行情，报价列表因人而异。系统按已开放地区、当前一侧、图鉴登记和可送出的宝可梦生成报价。系统异色报价成交后，按收到方的代表物种扣同档 1 次额度。', 'Everyone shares the hourly market, but offers vary by open regions, current side, Dex and available Pokémon. A completed system Shiny trade uses one trade in the incoming representative species’ tier.') }}</p>
    <details>
      <summary>{{ t('愿望单能指定形态吗？', 'Can a wish specify a form?') }}</summary>
      <p>{{ t('普通和异色各有 5 个愿望位置。本体愿望可匹配其他形态，指定形态只匹配该形态。彩粉蝶可选 18 种常规花纹，幻彩和球球花纹不能指定。', 'There are five wishes each for regular and Shiny Pokémon. A base wish can match other forms. A specific wish only matches that form. Vivillon has 18 eligible patterns, excluding Fancy and Poké Ball.') }}</p>
      <p>{{ t('每分钟每项愿望先按普通 3.2%、异色 0.64% 尝试生成，后续还要筛选候选。多形态物种有 50% 的机会尝试同种换形态。这些都是生成尝试，不保证出现可接受的报价。', 'Each minute, a regular wish has a 3.2% generation attempt and a Shiny wish 0.64%. Further filters apply. Multi-form species have a 50% chance to try a same-species form swap. These attempts do not guarantee an offer you can take.') }}</p>
    </details>
    <details>
      <summary>{{ t('报价数量、存续时间与价值匹配', 'Offer volume, lifetime and value matching') }}</summary>
      <p>{{ t('系统报价最长保留 240 分钟。物种基础权重为 5，常规上限为 10。价值前 10% 的热门物种另按排名分配 14 至 7 的权重。', 'System offers last up to 240 minutes. Species have a base weight of 5 and a usual cap of 10. The top 10% by value have weights from 14 to 7 by rank.') }}</p>
      <p>{{ t('普通非换形态报价和部分指定异色请求优先匹配价值相差不超过 1.8 倍的候选。卡洛斯以外的异色找不到合适项时可选价值最接近的候选。卡洛斯异色会改找同档未登记的卡洛斯异色，没有候选时跳过该报价。任意异色还可能设最低价值。', 'Regular non-form swaps and some specific Shiny requests favor values within a factor of 1.8. Outside this band, a non-Kalos Shiny can use the closest match. A Kalos Shiny seeks an unregistered Kalos Shiny in its tier instead and drops the offer if none qualify. Any-Shiny requests can set a minimum value.') }}</p>
    </details>
    <details>
      <summary>{{ t('系统报价倍率影响什么？', 'What does the system multiplier affect?') }}</summary>
      <p>{{ t('常规非愿望报价有 20% 的机会选择异色，另有额外的异色报价，不增加玩家的挂单位。系统按当前一侧同档候选本体统计异色登记比例，任一形态已登记即可。生成可接受请求的主分支以 10% 为基准，乘以登记比例（最低按 15%）和生成时的行情倍率。', 'Standard non-wish offers have a 20% Shiny roll. Extra Shiny offers do not add player listing slots. Coverage counts Shiny registrations of eligible base species in the tier on your side. Any form counts. The primary check for a request you can fill uses 10% × coverage (at least 15%) × the market multiplier when generated.') }}</p>
      <p>{{ t('主分支未命中，且不是愿望或换形态时，同档至少有两个本体登记过异色，才会按 8% 和同一倍率另试重复分支。两次阈值不能相加。新获得异色后，已有的求购单不会仅因刷新页面而消失。', 'After a miss, two or more Shiny registrations in that tier allow a separate duplicate check at 8% × the same multiplier, excluding wishes and form swaps. Do not add the thresholds. Registering a new Shiny and refreshing no longer removes existing requests for it.') }}</p>
    </details>
    <details>
      <summary>{{ t('为什么系统会改给已登记的异色？', 'Why might the system offer an already registered Shiny?') }}</summary>
      <p>{{ t('常规系统报价生成可满足的异色请求时，未登记的本体或神秘异色有 15% 的机会保留原奖励，与登记率无关。未保留时取消神秘状态，改给同档已登记异色的其他本体。额外的异色报价在这一步直接尝试替换。没有合适替代时，跳过该报价。', 'For a standard Shiny request you can fill, a new or mystery reward has a 15% chance to stay regardless of coverage. Otherwise the system removes mystery status and substitutes a different Shiny already registered in that tier. Extra Shiny offers go straight to substitution at this step. With no substitute, the offer is skipped.') }}</p>
      <p>{{ t('愿望、同种换形态和已走重复分支的报价跳过这次判定。系统没有每日必出新异色的保证。', 'Wishes, form swaps and offers already on the duplicate branch skip this roll. There is no daily guarantee of a new Shiny.') }}</p>
    </details>
    <details>
      <summary>{{ t('任意异色与神秘交换有什么区别？', 'Any Shiny or a mystery trade?') }}</summary>
      <p>{{ t('“任意异色”指系统接受你送出的多种异色，仍检查档位、地区和最低价值。非换形态的系统异色报价有 30% 的机会尝试这一选项。“神秘异色”指收到的物种未指定。系统报价必须有符合资格的同侧候选才能接受。', '“Any Shiny” lets you offer different species, subject to tier, region and minimum value. System Shiny offers other than form swaps try this option 30% of the time. A mystery reward hides the species you receive. A system mystery offer needs an eligible candidate on the correct side.') }}</p>
      <p>{{ t('神秘异色报价按各自的代表物种筛选稀有度和地区。挑选神秘奖励时，持有任一异色彩粉蝶花纹会让彩粉蝶、粉蝶蛹和粉蝶虫一起退出优先池。仅有异色历史登记不会排除该家族。主动挂单时，正在送出的异色也计入持有。', 'Rarity and region filters use each Mystery Shiny offer’s representative species. If you own any Shiny Vivillon pattern, the preferred mystery pool skips Vivillon, Spewpa and Scatterbug. A past Shiny registration alone does not exclude a family. Your outgoing Shiny still counts when you post a listing.') }}</p>
      <p>{{ t('主动挂单从已开放地区的同档合资格本体中选取，排除送出编号，优先避开已持有的异色及相关进化阶段。优先池为空时放宽选择，可能收到重复异色。收货时若原目标已落入避开名单，系统再选一次，沿用原挂单的需求和计时。', 'Your mystery listing draws from eligible same-tier base species in open regions, excluding the offered ID. It prefers to avoid owned Shinies and related evolutions. If necessary, the pool expands to include duplicates. If the target is on the avoid list at delivery, the game picks again once without changing demand or timing.') }}</p>
    </details>
    <details>
      <summary>{{ t('神秘异色挂单如何看需求？', 'How does demand work for mystery listings?') }}</summary>
      <p v-if="market.rules.SHINY_MYST.POP === 2 / 3">{{ t('看同档候选中价值严格低于送出方的比例。达到 2/3 为需求高，低于 2/3 都是有需求，即使比例为零。发布时锁定需求，挑选奖励时才优先避开已持有的异色。', 'Count the share of eligible same-tier targets worth strictly less than your offer. At least 2/3 means high demand. Anything lower, even zero, means moderate demand. Posting locks demand. Owned Shinies are avoided later when choosing a reward.') }}</p>
      <p v-else>{{ t('看送出方比多少候选更值钱。按同档候选中价值严格较低的比例分档，低于 1/3 为需求低，达到 1/3 为有需求，达到 2/3 为需求高。需求在发布时确定，挑选奖励时才优先避开已持有的异色。', 'Demand uses the share of eligible same-tier targets worth strictly less than your offer. Below 1/3 is low, at least 1/3 is moderate and at least 2/3 is high. Posting locks demand. Owned Shinies are avoided later when choosing a reward.') }}</p>
      <p>{{ t('首次等待 2–8 分钟，随后按挂单的三个小时分别间隔 7.5、15、10 分钟，每段除以起点行情速度。单次判定为 2% 加上上述比例乘 10.8%。需求高且仍有候选时，第 175 分钟兜底，指定目标的 120 分钟规则不适用。', 'Wait 2–8 minutes initially, then 7.5, 15 or 10 minutes in the first, second or third hour. Divide each wait by market speed when it starts. Each check uses 2% plus 10.8% times that share. High demand with an eligible candidate gets a final fallback at minute 175, instead of minute 120 for a named target.') }}</p>
    </details>
  </section>
</template>

<style scoped>
.fees { display: table; width: 100%; margin: 12px 0; font-size: var(--pc-fs-sm); }
.fees :is(th,td) { border: 0; border-bottom: 1px solid var(--pc-border); padding: 7px; text-align: end; line-height: 1.45; }
.fees th:first-child { text-align: start; }
.fees th { background: var(--trade-tint); }
@container (max-width: 440px) {
  .fees.pc-table { table-layout: fixed; font-variant-numeric: tabular-nums; }
  .fees.pc-table :is(th,td) { padding: 6px 3px; white-space: normal; overflow-wrap: anywhere; }
  .fees.pc-table thead th:nth-child(1) { width: 28%; }
  .fees.pc-table thead th:nth-child(2) { width: 24%; }
  .fees.pc-table thead th:nth-child(3) { width: 29%; }
}
</style>
