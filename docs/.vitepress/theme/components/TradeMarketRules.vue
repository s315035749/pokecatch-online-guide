<script setup>
import { useLocale } from '../utils/i18n';
import market from '../../../../shared/trade-market-data.json';
defineProps({ fees: { type: Array, required: true } });
const { t } = useLocale();
</script>

<template>
  <section>
    <h2>{{ t('交换规则', 'Trade rules', '交換のルール') }}</h2>
    <p>{{ t('普通和异色共用 3 个挂单位置。各档额度足够时可同时挂 3 笔异色。普通单有效 60 分钟，异色单有效 180 分钟。到期未成交，退回宝可梦和手续费。提前撤回只退宝可梦。', 'Regular and Shiny listings share three slots. All three can be Shiny if you have enough quota in each tier. Regular listings last 60 minutes and Shiny listings last 180. Expired, unmatched listings return both the Pokémon and the fee. Early withdrawal returns only the Pokémon.', '出品枠は通常色と色違いで共通の3枠です。各レア度の残り回数が足りていれば、色違いを同時に3件出品できます。有効期限は通常色が60分、色違いが180分です。成立せずに期限を迎えるとポケモンと手数料が戻ります。途中で取り下げると、戻るのはポケモンだけです。') }}</p>
    <details>
      <summary>{{ t('普通交换与指定异色怎样判定？', 'How do regular and named Shiny listings work?', '通常の交換と、色違いを指定した交換の判定方法は？') }}</summary>
      <p>{{ t('普通交换按本体的种族值、稀有程度、进化阶段和家族热度估值。异色另有本体价格。双方按同等级比较，送出方个体值也会影响需求。', 'Regular trades use base stats, scarcity, evolution and family popularity. Shinies have a separate price per base species. Both sides use the same level. The offered Pokémon’s IVs also affect demand.', '通常の交換では、基本種の種族値、希少性、進化段階、進化系統の人気から価値を算出します。色違いには基本種ごとに別の価格があります。両者を同じレベルで比較し、出すポケモンの個体値も需要に影響します。') }}</p>
      <p>{{ t('普通单只对基础等待做一次随机浮动，范围从减少 20% 到增加不足 20%。等待必须短于 60 分钟才有接单时间，行情不影响普通单。', 'Regular listings vary the base wait once, from 20% shorter to just under 20% longer. The wait must be under 60 minutes to schedule a match. Market speed has no effect.', '通常の出品では、基本待ち時間に一度だけランダムな変動が加わります。変動幅は−20%以上、＋20%未満です。待ち時間が60分未満の場合だけ、交換の成立時刻が設定されます。マーケットの速度は影響しません。') }}</p>
      <p>{{ t('异色单看送出价值除以目标价值。比值低于 0.45 时没人想要，达到 0.45、0.8、2.5 时依次为需求低、有需求、需求高。卡洛斯异色从 2026 年 12 月 7 日 UTC 起按 3 倍计价，额外加成每 18 个整天减半。挂单后锁定需求。', 'Divide the offered Shiny value by the requested value. Below 0.45 there is no demand. Low, moderate and high demand start at 0.45, 0.8 and 2.5. Kalos Shinies started at triple value on 7 December 2026 UTC. The bonus halves every 18 full days. Demand locks in when you post.', '色違いでは、出すポケモンの価値をほしいポケモンの価値で割ります。この比率が0.45未満なら「誰も欲しがらない」、0.45以上で「需要が少ない」、0.8以上で「需要あり」、2.5以上で「需要が高い」になります。カロスの色違いは2026年12月7日（UTC）から価値が3倍になり、上乗せ分が満18日ごとに半減します。需要は出品時に確定します。') }}</p>
      <p>{{ t('异色基础等待为 8 × (1.25 ÷ 价值比)^2.5 分钟，最低 1 分钟。低、中、高需求首次等待分别乘 3、3、12，最低分别为 3、3、12 分钟。首次浮动 −20% 至不足 +20%。后续间隔分别为 20、8、12 分钟。每段都除以起点行情速度，跨整点不重算。第 175 分钟仍可判定，最后 5 分钟不新增判定。', 'Base wait in minutes is 8 × (1.25 ÷ value ratio)^2.5, with a minimum of 1. For low, moderate and high demand, multiply by 3, 3 or 12, with minimum waits of 3, 3 or 12 minutes. Only the first wait varies from −20% to just under +20%. Repeat waits are 20, 8 or 12 minutes. Divide each wait by market speed at its start. Crossing the hour does not reset it. Checks can occur at minute 175, but not in the last 5 minutes.', '色違いの基本待ち時間は 8 × (1.25 ÷ 価値の比率)^2.5 分で、最低1分です。需要が低・中・高の順に、初回は基本待ち時間の3倍・3倍・12倍（最低3分・3分・12分）で、初回のみ−20%以上、＋20%未満の変動があります。2回目以降の間隔は順に20分・8分・12分です。各回の待ち時間を、待ち始めた時点のマーケットの速度で割ります。毎正時をまたいでも再計算しません。出品から175分ちょうどまでは判定があり、その後の5分間は新たな判定がありません。') }}</p>
      <p>{{ t('需求低、有需求、需求高的首次判定阈值分别是 6%、13%、80%。后续每次乘以 82%，下限分别是 0.9%、0.9%、12%。这些数值只适用于单次判定，不能当作整单成交率。', 'The first check uses 6%, 13% or 80% for low, moderate or high demand. Each later check multiplies the threshold by 82%, down to 0.9%, 0.9% or 12%, respectively. These thresholds apply to one check, not the entire listing.', '「需要が少ない」「需要あり」「需要が高い」の順に、初回判定のしきい値は6%・13%・80%です。次の判定ごとに前回の82%になり、下限は順に0.9%・0.9%・12%です。いずれも1回の判定に使う値で、出品全体の成立率ではありません。') }}</p>
      <p>{{ t('有需求档超过 90 分钟后，先取下限再乘以四分之一，最低为 0.225%。需求高的挂单最迟在第 120 分钟通过判定，仍须满足收货和额度条件。没人想要的挂单没有判定。', 'After minute 90, moderate demand applies a quarter multiplier after the floor, for a minimum of 0.225%. High demand passes the check by minute 120, subject to delivery and quota checks. No demand means no checks.', '「需要あり」は90分を過ぎると、下限を適用した後に4分の1にするため、最低値は0.225%です。「需要が高い」は遅くとも120分後には判定を通過しますが、受け取り条件と残り回数の確認があります。「誰も欲しがらない」には判定がありません。') }}</p>
      <p>{{ t('异色图鉴完成度和系统报价倍率不直接改变主动挂单的阈值。一次未命中仍可继续判定。', 'Shiny Dex progress and the system offer multiplier do not change listing thresholds. A missed check does not end a listing.', '色違い図鑑の完成度やシステムの募集倍率は、自分の出品のしきい値に直接影響しません。一度成立しなくても次の判定に進めます。') }}</p>
    </details>
    <details>
      <summary>{{ t('手续费、每日额度与巴黎午夜结算', 'Fees, daily limits and midnight in Paris', '手数料・1日の上限・パリ時間の午前0時の扱い') }}</summary>
      <p>{{ t('发布或接受时，按送出方交易费的一半四舍五入收取。地区经济倍率为 1 时，各档费用和异色日限如下。', 'Posting or accepting costs half the outgoing Pokémon’s trade fee, rounded to the nearest whole unit. These fees assume a regional economy multiplier of 1.', '出品するときも募集に応じるときも、出すポケモンの交換手数料の半額（四捨五入）を支払います。地方の経済倍率が1の場合の手数料と色違い交換の1日の上限は次のとおりです。') }}</p>
      <table class="fees pc-table">
        <thead><tr>
          <th scope="col">{{ t('稀有度', 'Rarity', 'レア度') }}</th>
          <th scope="col">{{ t('普通费用', 'Regular fee', '通常色の手数料') }}</th>
          <th scope="col">{{ t('异色费用', 'Shiny fee', '色違いの手数料') }}</th>
          <th scope="col">{{ t('异色日限', 'Shiny/day', '色違いの上限（回/日）') }}</th>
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
      <p>{{ t('城都、神奥、卡洛斯的联盟冠军徽章各给普通稀有度增加 1 次异色额度。当天每张异色挂单预留同档 1 次，哪怕没有判定机会。接受系统异色报价也要有剩余额度。', 'The Johto, Sinnoh and Kalos League Champion badges each add one Common Shiny trade. Each Shiny listing reserves one trade in its tier that day, even with no checks. System Shiny offers also require spare quota.', 'ジョウト・シンオウ・カロスのリーグチャンピオンバッジを獲得するごとに、「よくいる」の色違い交換が1回増えます。色違いの出品は、判定がなくても1件につき当日の同じレア度の枠を1回分確保します。システムの色違い募集に応じる場合も残り回数が必要です。') }}</p>
      <p>{{ t('同日成交只计 1 次。到期未成交或撤回不计次数。按巴黎当地午夜换日，随夏令时调整。昨天的挂单仍占位置，但不占今天的额度；跨日成交也不扣今天的次数。', 'A same-day match counts once. Expiry without a match and withdrawal count zero. Limits reset at Paris midnight, including daylight saving changes. Yesterday’s listing still occupies a slot but neither reserves nor spends today’s quota, even if it matches today.', '当日中に成立すれば1回と数え、未成立での期限切れや取り下げは数えません。回数は夏時間も含めてパリの現地時間の午前0時にリセットされます。前日の出品は引き続き出品枠を使いますが、今日の回数は確保せず、今日成立しても回数は減りません。') }}</p>
      <p>{{ t('延迟查看时先补判，已到成交时间的挂单转入结算。主动挂单目标失效、同日结算时额度不足或收货失败，退回原个体和手续费，不计次数。退款回到原地区钱包。', 'Late checks are resolved before expiry. A listing already due to match goes to settlement. If the target is invalid, the same-day quota runs out or delivery fails, you get the original Pokémon back and a refund to the original region’s wallet. No trade is counted.', '確認が遅れた場合は、期限切れの処理より先に未処理の判定を行い、成立時刻に達した出品を精算します。自分の出品で、相手が対象外になった場合、当日の精算時に回数が足りない場合、受け取りに失敗した場合は、出したポケモンが戻り、元の地方の財布に手数料が返金されます。交換回数は減りません。') }}</p>
      <p>{{ t('接受系统报价后若无法收货，原宝可梦会保留，手续费退回，异色额度不扣。重复个体转为家族经验仍算成交。若与玩家交换时显示待结算，请回到交换界面重试。', 'If delivery fails after you accept a system offer, you keep your Pokémon and get the fee back without spending a Shiny trade. A duplicate converted to family XP still counts as a trade. If a player trade is pending, retry it on the trade screen.', 'システムの募集に応じた後に受け取れなかった場合は、元のポケモンが手元に残り、手数料が戻ります。色違い交換の回数も減りません。重複で進化系統の経験値に変わった場合は成立として数えます。プレイヤー同士の交換が精算待ちの場合は、交換画面に戻って再試行してください。') }}</p>
    </details>
    <details>
      <summary>{{ t('指定异色、地区联通与重复持有', 'Named Shinies, linked regions and duplicates', '色違いの指定・地方の接続・同じポケモンの複数所持') }}</summary>
      <p>{{ t('指定交换要同色、同稀有度，并满足图鉴地区、任务和形态限制。地区尚未联通时，送出个体要属于当前一侧，双方物种也要符合这一侧的野外条件。收藏中的宝可梦和最后一名队员可能无法送出。', 'A named trade needs matching Shiny status and rarity, an open Dex region and eligible quests and forms. Where regions are split, the offered Pokémon must belong to the current side and both species must qualify there in the wild. Favorites and the last party member may be blocked.', '相手を指定する交換では、通常色同士または色違い同士でレア度をそろえ、図鑑の地方、クエスト、フォルムの条件も満たす必要があります。地方がまだつながっていない場合、出すポケモンは今いる側に所属し、双方の種類がその側の野生での出現条件を満たす必要があります。お気に入りや手持ちの最後の1匹は出せないことがあります。') }}</p>
      <p>{{ t('指定异色、添加异色愿望和接受系统异色报价都无需先登记普通色，包括未知图腾的各个字形。任务宝可梦另查任务资格，单人模式下部分系统报价仍要求该任务形态的普通登记。传说、幻之、独有、超级形态和异色百变怪不能交换。', 'You can request a Shiny, add it to your wishes or accept a board offer without registering its regular form first. This includes every Unown letter. Quest rules still apply. Some solo board offers require the exact quest form’s regular entry. Legendary, Mythical, unique and Mega Pokémon and Shiny Ditto are excluded.', '色違いの指定、ほしいものリストへの色違いの追加、システムの色違い募集への応募には、通常色の事前登録は不要です。アンノーンの各文字も同様です。クエスト対象には別途条件があり、ソロモードの一部のシステム募集では、そのクエスト対象のフォルムの通常色登録が必要です。伝説・幻・唯一のポケモン、メガシンカしたポケモン、色違いのメタモンは交換できません。') }}</p>
      <p>{{ t('换入时先处理交换进化，再按进化后的形态、颜色、地区和家族容量判定能否保留。可以重复持有异色，超出容量可能转为家族经验，没有统一的重复上限。', 'Trade evolution happens first. The resulting form, Shiny status, region and family capacity determine whether you keep the Pokémon. Multiple Shinies are possible. Excess copies may become family XP; there is no universal limit.', '受け取り時はまず通信交換による進化を処理し、進化後のフォルム、色、地方、進化系統の空き枠から手元に残せるかを判定します。同じ色違いを複数持つこともできます。枠を超えると進化系統の経験値に変わる場合があり、重複の上限は一律ではありません。') }}</p>
    </details>
  </section>
  <section>
    <h2>{{ t('系统报价与愿望单', 'System offers and wishlists', 'システムの交換募集とほしいものリスト') }}</h2>
    <p>{{ t('同一小时共享行情，报价列表因人而异。系统按已开放地区、当前一侧、图鉴登记和可送出的宝可梦生成报价。系统异色报价成交后，按收到方的代表物种扣同档 1 次额度。', 'Everyone shares the hourly market, but offers vary by open regions, current side, Dex and available Pokémon. A completed system Shiny trade uses one trade in the incoming representative species’ tier.', '同じ時間帯のマーケットの状況は共通ですが、表示される募集はプレイヤーごとに異なります。システムは解放済みの地方、今いる側、図鑑の登録状況、交換に出せるポケモンをもとに募集を作ります。システムの色違い交換が成立すると、受け取る側の代表種のレア度で1回分を消費します。') }}</p>
    <details>
      <summary>{{ t('愿望单能指定形态吗？', 'Can a wish specify a form?', 'ほしいものリストでフォルムを指定できる？') }}</summary>
      <p>{{ t('普通和异色各有 5 个愿望位置。本体愿望可匹配其他形态，指定形态只匹配该形态。彩粉蝶可选 18 种常规花纹，幻彩和球球花纹不能指定。', 'There are five wishes each for regular and Shiny Pokémon. A base wish can match other forms. A specific wish only matches that form. Vivillon has 18 eligible patterns, excluding Fancy and Poké Ball.', '通常色と色違いをそれぞれ5件まで登録できます。基本種を選ぶと別のフォルムも対象になり、フォルムを指定するとそのフォルムだけが対象です。ビビヨンは通常の18種類の模様を指定できます。ファンシーなもようとボールのもようは指定できません。') }}</p>
      <p>{{ t('每分钟每项愿望先按普通 3.2%、异色 0.64% 尝试生成，后续还要筛选候选。多形态物种有 50% 的机会尝试同种换形态。这些都是生成尝试，不保证出现可接受的报价。', 'Each minute, a regular wish has a 3.2% generation attempt and a Shiny wish 0.64%. Further filters apply. Multi-form species have a 50% chance to try a same-species form swap. These attempts do not guarantee an offer you can take.', '毎分、リストの各項目について通常色は3.2%、色違いは0.64%の確率で募集の生成を試み、さらに候補を絞り込みます。複数のフォルムがある場合、50%の確率で同種の別フォルムとの交換を試みます。いずれも生成を試みる確率で、実際に応じられる募集が出るとは限りません。') }}</p>
    </details>
    <details>
      <summary>{{ t('报价数量、存续时间与价值匹配', 'Offer volume, lifetime and value matching', '募集の件数・有効期間・価値の近い相手の選び方') }}</summary>
      <p>{{ t('系统报价最长保留 240 分钟。物种基础权重为 5，常规上限为 10。价值前 10% 的热门物种另按排名分配 14 至 7 的权重。', 'System offers last up to 240 minutes. Species have a base weight of 5 and a usual cap of 10. The top 10% by value have weights from 14 to 7 by rank.', 'システムの募集は最長240分間残ります。種類ごとの基本の重みは5で、通常の上限は10です。価値が上位10%に入る人気の種類には、順位に応じて14から7の重みが別途割り当てられます。') }}</p>
      <p>{{ t('普通非换形态报价和部分指定异色请求优先匹配价值相差不超过 1.8 倍的候选。卡洛斯以外的异色找不到合适项时可选价值最接近的候选。卡洛斯异色会改找同档未登记的卡洛斯异色，没有候选时跳过该报价。任意异色还可能设最低价值。', 'Regular non-form swaps and some specific Shiny requests favor values within a factor of 1.8. Outside this band, a non-Kalos Shiny can use the closest match. A Kalos Shiny seeks an unregistered Kalos Shiny in its tier instead and drops the offer if none qualify. Any-Shiny requests can set a minimum value.', 'フォルム交換以外の通常色の募集と一部の色違い指定では、価値の差が1.8倍以内の候補を優先します。該当する候補がない場合、カロス以外の色違いは最も価値が近い候補を選べます。カロスの色違いは、代わりに同じレア度で図鑑未登録のカロスの色違いを探し、いなければ募集を見送ります。「色違いならどれでも」にも最低価値が設定されることがあります。') }}</p>
    </details>
    <details>
      <summary>{{ t('系统报价倍率影响什么？', 'What does the system multiplier affect?', 'システムの募集倍率は何に影響する？') }}</summary>
      <p>{{ t('常规非愿望报价有 20% 的机会选择异色，另有额外的异色报价，不增加玩家的挂单位。系统按当前一侧同档候选本体统计异色登记比例，任一形态已登记即可。生成可接受请求的主分支以 10% 为基准，乘以登记比例（最低按 15%）和生成时的行情倍率。', 'Standard non-wish offers have a 20% Shiny roll. Extra Shiny offers do not add player listing slots. Coverage counts Shiny registrations of eligible base species in the tier on your side. Any form counts. The primary check for a request you can fill uses 10% × coverage (at least 15%) × the market multiplier when generated.', 'ほしいものリスト以外の通常の募集では、20%の確率で色違いが選ばれます。このほかに色違いの追加募集もありますが、プレイヤーの出品枠は増えません。システムは今いる側の同じレア度の候補を基本種ごとに数え、色違いの登録率を求めます。どれか1つのフォルムが登録済みならその種類を数えます。自分が応じられる募集を作る最初の判定には、10% × 登録率（最低15%）× 生成時のマーケット倍率を使います。') }}</p>
      <p>{{ t('主分支未命中，且不是愿望或换形态时，同档至少有两个本体登记过异色，才会按 8% 和同一倍率另试重复分支。两次阈值不能相加。新获得异色后，已有的求购单不会仅因刷新页面而消失。', 'After a miss, two or more Shiny registrations in that tier allow a separate duplicate check at 8% × the same multiplier, excluding wishes and form swaps. Do not add the thresholds. Registering a new Shiny and refreshing no longer removes existing requests for it.', '最初の判定が外れた場合、ほしいものリストやフォルム交換の募集を除き、同じレア度で2種類以上の基本種の色違いを登録済みなら、重複用の判定を8% × 同じ倍率で別に行います。2つのしきい値は足し合わせません。色違いを新たに入手しても、画面を更新しただけでその色違いを求める既存の募集が消えることはありません。') }}</p>
    </details>
    <details>
      <summary>{{ t('为什么系统会改给已登记的异色？', 'Why might the system offer an already registered Shiny?', '登録済みの色違いに差し替わるのはなぜ？') }}</summary>
      <p>{{ t('常规系统报价生成可满足的异色请求时，未登记的本体或神秘异色有 15% 的机会保留原奖励，与登记率无关。未保留时取消神秘状态，改给同档已登记异色的其他本体。额外的异色报价在这一步直接尝试替换。没有合适替代时，跳过该报价。', 'For a standard Shiny request you can fill, a new or mystery reward has a 15% chance to stay regardless of coverage. Otherwise the system removes mystery status and substitutes a different Shiny already registered in that tier. Extra Shiny offers go straight to substitution at this step. With no substitute, the offer is skipped.', '通常のシステム募集で、自分が応じられる色違いの募集を作るとき、受け取る候補が未登録の基本種かミステリーの色違いなら、登録率にかかわらず15%の確率でそのまま残ります。それ以外はミステリーを解除し、同じレア度で登録済みの別の基本種の色違いに差し替えます。追加の色違い募集ではこの段階ですぐに差し替えを試みます。代わりがいなければ募集を見送ります。') }}</p>
      <p>{{ t('愿望、同种换形态和已走重复分支的报价跳过这次判定。系统没有每日必出新异色的保证。', 'Wishes, form swaps and offers already on the duplicate branch skip this roll. There is no daily guarantee of a new Shiny.', 'ほしいものリスト、同種のフォルム交換、すでに重複用の判定を経た募集では、この判定を省きます。毎日必ず新しい色違いが出るわけではありません。') }}</p>
    </details>
    <details>
      <summary>{{ t('任意异色与神秘交换有什么区别？', 'Any Shiny or a mystery trade?', '「色違いならどれでも」と「ミステリー」の違いは？') }}</summary>
      <p>{{ t('“任意异色”指系统接受你送出的多种异色，仍检查档位、地区和最低价值。非换形态的系统异色报价有 30% 的机会尝试这一选项。“神秘异色”指收到的物种未指定。系统报价必须有符合资格的同侧候选才能接受。', '“Any Shiny” lets you offer different species, subject to tier, region and minimum value. System Shiny offers other than form swaps try this option 30% of the time. A mystery reward hides the species you receive. A system mystery offer needs an eligible candidate on the correct side.', '「色違いならどれでも」は、複数の種類から出す色違いを選べる募集です。レア度、地方、最低価値の条件はあります。フォルム交換以外のシステムの色違い募集では、30%の確率でこの形式を試みます。「ミステリー」は受け取る色違いの種類を指定しない交換です。システムのミステリー募集に応じるには、今いる側に条件を満たす候補が必要です。') }}</p>
      <p>{{ t('神秘异色报价按各自的代表物种筛选稀有度和地区。挑选神秘奖励时，持有任一异色彩粉蝶花纹会让彩粉蝶、粉蝶蛹和粉蝶虫一起退出优先池。仅有异色历史登记不会排除该家族。主动挂单时，正在送出的异色也计入持有。', 'Rarity and region filters use each Mystery Shiny offer’s representative species. If you own any Shiny Vivillon pattern, the preferred mystery pool skips Vivillon, Spewpa and Scatterbug. A past Shiny registration alone does not exclude a family. Your outgoing Shiny still counts when you post a listing.', 'ミステリーの色違い募集では、各募集の代表種をもとにレア度と地方で絞り込みます。報酬を選ぶとき、色違いのビビヨンをどれか1つの模様でも持っていると、ビビヨン・コフーライ・コフキムシがまとめて優先候補から外れます。過去に図鑑登録しただけでは外れません。自分で出品するときは、出す色違いも所持数に含めます。') }}</p>
      <p>{{ t('主动挂单从已开放地区的同档合资格本体中选取，排除送出编号，优先避开已持有的异色及相关进化阶段。优先池为空时放宽选择，可能收到重复异色。收货时若原目标已落入避开名单，系统再选一次，沿用原挂单的需求和计时。', 'Your mystery listing draws from eligible same-tier base species in open regions, excluding the offered ID. It prefers to avoid owned Shinies and related evolutions. If necessary, the pool expands to include duplicates. If the target is on the avoid list at delivery, the game picks again once without changing demand or timing.', '自分で出品するときは、解放済みの地方で条件を満たす同じレア度の基本種から、出すポケモンの番号を除いて選びます。所持している色違いとその進化前後はなるべく避けますが、優先候補がいなければ範囲が広がり、重複することもあります。受け取り時に元の候補が除外対象になっていれば、需要と待ち時間を変えずに一度だけ選び直します。') }}</p>
    </details>
    <details>
      <summary>{{ t('神秘异色挂单如何看需求？', 'How does demand work for mystery listings?', 'ミステリーで色違いを出品したときの需要は？') }}</summary>
      <p v-if="market.rules.SHINY_MYST.POP === 2 / 3">{{ t('看同档候选中价值严格低于送出方的比例。达到 2/3 为需求高，低于 2/3 都是有需求，即使比例为零。发布时锁定需求，挑选奖励时才优先避开已持有的异色。', 'Count the share of eligible same-tier targets worth strictly less than your offer. At least 2/3 means high demand. Anything lower, even zero, means moderate demand. Posting locks demand. Owned Shinies are avoided later when choosing a reward.', '同じレア度の候補のうち、出すポケモンより価値が低いものの割合で決まります。同じ価値のものは含めません。2/3以上なら「需要が高い」、2/3未満は0でも「需要あり」です。需要は出品時に確定します。所持済みの色違いを優先的に避けるのは、その後に報酬を選ぶときです。') }}</p>
      <p v-else>{{ t('看送出方比多少候选更值钱。按同档候选中价值严格较低的比例分档，低于 1/3 为需求低，达到 1/3 为有需求，达到 2/3 为需求高。需求在发布时确定，挑选奖励时才优先避开已持有的异色。', 'Demand uses the share of eligible same-tier targets worth strictly less than your offer. Below 1/3 is low, at least 1/3 is moderate and at least 2/3 is high. Posting locks demand. Owned Shinies are avoided later when choosing a reward.', '同じレア度の候補のうち、出すポケモンより価値が低いものの割合で決まります。同じ価値のものは含めません。1/3未満は「需要が少ない」、1/3以上は「需要あり」、2/3以上は「需要が高い」です。需要は出品時に確定し、所持済みの色違いを優先的に避けるのは報酬を選ぶときです。') }}</p>
      <p>{{ t('首次等待 2–8 分钟，随后按挂单的三个小时分别间隔 7.5、15、10 分钟，每段除以起点行情速度。单次判定为 2% 加上上述比例乘 10.8%。需求高且仍有候选时，第 175 分钟兜底，指定目标的 120 分钟规则不适用。', 'Wait 2–8 minutes initially, then 7.5, 15 or 10 minutes in the first, second or third hour. Divide each wait by market speed when it starts. Each check uses 2% plus 10.8% times that share. High demand with an eligible candidate gets a final fallback at minute 175, instead of minute 120 for a named target.', '最初の待ち時間は2～8分です。その後の判定間隔は出品から1時間目が7.5分、2時間目が15分、3時間目が10分です。各回の待ち時間を、待ち始めた時点のマーケットの速度で割ります。1回の判定には 2% ＋ 上記の割合 × 10.8% を使います。「需要が高い」で候補が残っていれば、175分後に判定の通過が保証されます。相手を指定した場合の120分のルールは適用されません。') }}</p>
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
