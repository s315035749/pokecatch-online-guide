<script setup>
import { computed, nextTick, ref } from 'vue';
import { withBase } from 'vitepress';
import { useLocale } from '../utils/i18n';
import { pokemonSpriteUrl, shinySpriteUrl } from '../utils/sprite';
import data from '../../data/core-route.json';
import TrainingFlavors from './TrainingFlavors.vue';
import TrainingGuest from './TrainingGuest.vue';
import TrainingLevel from './TrainingLevel.vue';
import TrainingRank from './TrainingRank.vue';
import TrainingShiny from './TrainingShiny.vue';

const { t, pokeName, regionName, typeName, localePath } = useLocale();
const { starters, helpers, targets, members, underground } = data;
const total = Object.keys(members).length;
const gems = data.gems.reduce((s,n)=>s+n,0);
const full = ref(false);
const partial = targets.filter(x=>x.low?.n===128).length;
const team = row => full.value ? row.high : row.low;
const teamsFor = id => targets.filter(row => team(row)?.ids.includes(id) && team(row).loan !== id);
const img = id => id < 0 ? pokemonSpriteUrl(-id) : shinySpriteUrl(id);
const name = id => (id < 0 ? t('普通色 · ', 'Regular · ') : '') + pokeName(Math.abs(id), ({
  55501:'达摩狒狒·达摩', 48701:'起源骑拉帝纳', 64601:'暗黑酋雷姆', 64602:'焰白酋雷姆', 72001:'解放胡帕'
})[Math.abs(id)]);
const pct = s => +(100*s.wins/s.n).toFixed(1) + '%';
const num = n => n.toLocaleString('en-US',{maximumFractionDigits:2});
const dex = n => '+' + n + '%';
const regionCost = region => regionName(region)+' '+data.dex[region][tier.value===6?0:1];
const area = id => ({
  248:t('合众 15 号道路','Unova Route 15'),72481:t('合众 15 号道路','Unova Route 15'),
  376:t('丰缘绿岭市，大吾的家','Steven’s house in Mossdeep City'),462:t('关都发电厂','Kanto Power Plant'),
  289:t('丰缘橙华森林','Petalburg Woods'),445:t('神奥迷幻洞窟 B1F','Wayward Cave B1F'),
  55501:t('沙暴时寻找达摩模式个体','Look for Zen Mode during a sandstorm'),
  589:t('合众雪花市','Icirrus City'),598:t('电气石洞穴 1F','Chargestone Cave 1F'),
  103:t('关都狩猎地带东区','Kanto Safari Zone East'),407:t('丰缘 117 号道路','Hoenn Route 117'),
  226:t('城都 41 号水路','Johto Route 41'),74601:t('天冠山外侧暴雪区','Mt. Coronet, blizzard exterior')
})[id];
const evolution = s => s.party ? t('带上'+name(s.party)+'升级','Level up with '+name(s.party)) :
  s.item ? ({'thunder-stone':t('雷之石','Thunder Stone'),'leaf-stone':t('叶之石','Leaf Stone'),'shiny-stone':t('光之石','Shiny Stone')})[s.item] : 'Lv.'+s.level;
const weather = k => ({clear:t('晴朗','Clear'),storm:t('暴风雨','Storm'),sun:t('日照','Sun'),psyche:t('精神场地','Psychic terrain'),snow:t('雪','Snow'),ash:t('火山灰','Ash')})[k];
const caves = ['flooded','volcanic','crystal','dark','ancient','galleries'];
const cave = key => t(['淹没','熔岩','结晶','幽暗','远古','普通'][key],['Flooded','Volcanic','Crystal','Dark','Ancient','Galleries'][key]);
const dialog = ref(null), mode = ref(''), selected = ref(0), tier = ref(6);
const useLoan = ref(true), screen = ref(0);
const plan = computed(()=>useLoan.value ? underground.loan : underground.own);
const day = computed(()=>plan.value.screens[screen.value]);
const role = computed(()=>members[selected.value]);
const target = computed(()=>targets.find(x=>x.id===selected.value));
// In core-route both the owned members and the loan card were measured at the selected tier.
const squad = computed(()=>tier.value===6 ? target.value.low : target.value.high);
const heading = computed(()=>mode.value==='day' ? t('地下派遣','Underground') :
  mode.value==='cost' ? t('首通奖励与培养投入','First clears and training') : name(selected.value));
const bossUrl = id => withBase(localePath('/guide/legendary-challenges'))+'?mode=boss&boss='+id+'&diff=chroma';
async function show(kind,id=0){
  selected.value=id;
  mode.value=kind;
  if(kind==='target')tier.value=!full.value && target.value.low ? 6 : 20;
  await nextTick();
  if(!dialog.value.open)dialog.value.showModal();
  dialog.value.scrollTop=0;
  dialog.value.querySelector('.close').focus({preventScroll:true});
}
</script>

<template>
<div class="lineups">
  <div class="toolbar">
    <strong>{{t('8 + 4 核心宝可梦池','8 + 4 core roster')}}</strong>
    <div class="switch" role="group" :aria-label="t('精英队地区异色图鉴加成','Elite team regional Shiny Dex bonus')">
      <span>{{t('精英图鉴','Shiny Dex')}}</span>
      <button v-for="v in [6,20]" :key="v" :aria-pressed="full===(v===20)" @click="full=v===20">{{dex(v)}}</button>
    </div>
  </div>
  <p class="intro">{{t('起步和补员可并行准备。点头像查获取与阵容，满足前置后可自选捕捉顺序。','Build starters and additions in parallel. Tap a portrait for requirements and teams. Choose any unlocked target.')}}</p>

  <div class="flow">
    <div class="sources">
      <section class="plate red">
        <div class="cap"><strong>{{t('起步 8 只','8 starters')}}</strong><span>{{t('精英出战均为异色','All Shiny in Elite battles')}}</span></div>
        <div class="starters cards">
          <button v-for="id in starters" :key="id" class="tile" @click="show('member',id)">
            <img :src="img(id)" alt="">{{name(id)}}
          </button>
        </div>
        <p>{{t('两只异色班基拉斯分练，超级形态需同色石。抓捷克罗姆前备好骑士蜗牛。','Train two Shiny Tyranitar. Use Shiny Tyranitarite for the Mega. Have Escavalier ready for Shiny Zekrom.')}}</p>
      </section>
      <section class="plate blue">
        <div class="cap"><strong>{{t('补员 4 只','4 additions')}}</strong><span>{{t('本档能帮打的目标','Targets they help defeat')}}</span></div>
        <div class="pair" v-for="id in helpers" :key="id">
          <button class="owner" @click="show('member',id)"><img :src="img(id)" alt="">{{name(id)}}</button>
          <span aria-hidden="true">→</span>
          <div class="targets">
            <button v-for="row in teamsFor(id)" :key="row.id" :title="name(row.id)" :aria-label="name(id)+' → '+name(row.id)" @click="show('target',row.id)"><img :src="img(row.id)" alt=""></button>
            <small v-if="!teamsFor(id).length">{{t('本档所列队伍未用','Unused in these teams')}}</small>
          </div>
        </div>
      </section>
    </div>
    <section class="plate catches">
      <div class="cap"><strong>{{t('22 个异色目标','22 Shiny targets')}}</strong><span>{{t('单场击败率','Win rate per battle')}}</span></div>
      <div class="cards boss-grid">
        <button v-for="row in targets" :key="row.id" class="tile boss" :class="{assisted:team(row)?.ids.some(k=>helpers.includes(k))}" @click="show('target',row.id)">
          <img :src="img(row.id)" alt="">{{name(row.id)}}
          <b v-if="team(row)">{{pct(team(row))}}</b>
          <small v-else>{{t('看 +20%','See +20%')}}</small>
        </button>
      </div>
      <p>{{t('蓝底表示有补员参战。每队借 1 只，击败后投 1 球，单球捕获率 1%。','Blue tiles use additions. Each team borrows one Pokémon. A win gives one throw at 1% catch odds.')}}</p>
      <p v-if="!full">{{t('3 关只列 +20% 一借队。','Three loan teams are listed only at +20%. ')}}
        {{partial ? t(partial+' 关各测 128 场，其余各 1,000 场。',partial+' targets have 128 trials each, the rest 1,000.') : t('各测 1,000 场。','1,000 battles each.')}}</p>
      <p v-else>{{t('各测 1,000 场。切档会换队，增幅包含阵容变化。','1,000 battles each. Changing Dex tiers also changes the lineup.')}}</p>
    </section>
  </div>
  <div class="join" aria-hidden="true"><i></i></div>
  <section class="destination">
    <div><strong>{{t('地下毕业','Underground')}} · {{underground.loan.owned.length}} {{t('只自有','owned')}}</strong>
      <span>{{t('15 种开局的自有并集，每天用 21 或 22 只。','Across 15 openings. Use 21 or 22 of your own per day.')}}</span>
    </div>
    <div><strong>{{num(underground.loan.shards)}}</strong><span>{{t('日均实收真碎片 · 图鉴 +20%','Actual shards/day · +20% Dex')}}</span></div>
    <button @click="useLoan=true;show('day')">{{t('查看 15 种派遣','View 15 openings')}} →</button>
  </section>
  <button class="ledger" @click="show('cost')">
    <span>{{t('全路线累计自练','Trained along the route')}} <b>{{total}}</b> {{t('只','Pokémon')}}</span>
    <span>{{t('首通实领','First clears')}} <b>{{gems}}</b> {{t('颗进阶石','rank gems')}}</span>
    <span>{{t('查看明细','Details')}} ›</span>
  </button>
  <p>{{t('地下另备异色超级暴雪王和普通色暗黑、焰白酋雷姆。坚果哑铃沿用补员个体。','Underground also needs Shiny Mega Abomasnow and regular Black and White Kyurem. Reuse Ferrothorn from the additions.')}}</p>
  <details class="rules">
    <summary>{{t('出战条件和统计方法','Team settings and sample rules')}}</summary>
    <p>{{t('精英队均为异色，Lv.100、进阶 5、固定口味喂满、自动替换。按所列图鉴加成准备各自地区及好友卡，招式默认全开，个别禁招见阵容。','Elite teams are Shiny, Lv.100, rank 5, with fixed maxed tastes and auto-switch. Match the indicated Dex bonus for owned regions and the loan card. Enable all moves except listed bans.')}}</p>
    <p>{{t('捕捉队按每次入场击败率至少 50% 筛选，其他精英关卡门槛 2%。推荐队在可借关卡恰借 1 只，禁借关卡全自有。每场还原初态后统计入库。','Required wins per entry are 50% for catches and 2% for other Elite stages. Recommended teams borrow one eligible guest where allowed and use only owned members elsewhere. Each catch trial resets the account.')}}</p>
    <p>{{t('累计数来自一条核过前置的路线。关卡编号只定位依赖，轮换、夜间、天气和借员可用时间需另等。更换阵容后不保证相同投入。','Totals follow one verified dependency chain. Step numbers identify requirements. Allow for rotations, night, weather and loan availability. Changing teams can change the cost.')}}</p>
  </details>

  <dialog ref="dialog" aria-labelledby="core-title" @click.self="dialog.close()">
    <div class="sheet">
      <header>
        <img v-if="selected" :src="img(selected)" alt="">
        <strong id="core-title">{{heading}}</strong>
        <button class="close" :aria-label="t('关闭','Close')" @click="dialog.close()">×</button>
      </header>
      <div v-if="mode==='target'">
        <div class="switch">
          <span>{{t('地区异色图鉴','Shiny Dex')}}</span>
          <button v-for="v in [6,20]" :key="v" :aria-pressed="v===tier" :disabled="v===6&&!target.low" @click="tier=v">{{dex(v)}}</button>
        </div>
        <div class="stat" aria-live="polite">
          <strong>{{pct(squad)}}</strong>
          <div>{{t('击败','Wins')}} {{num(squad.wins)}} / {{num(squad.n)}} · {{t('战败','Losses')}} {{squad.losses}}
            <br>{{t('投球','Throws')}} {{num(squad.balls)}} · {{t('实际捕获','Caught')}} {{squad.stored}}</div>
          <small>v{{squad.version}} · {{squad.night?t('夜间','Night'):t('白天','Day')}} · {{weather(squad.weather)}}</small>
        </div>
        <p v-if="squad.n===128" class="notice">{{t('小样本，待补测至 1,000 场。','Small sample. A 1,000-trial check is pending.')}}</p>
        <p v-if="!squad.stored">{{t('本批未捕获。路线的成功收据来自另一批。','No catches in this sample. The route catch came from a separate run.')}}</p>
        <p v-if="target.control">{{t('+6% 只有全自有对照，击败 ','At +6% the owned-only control won ')}}
          {{num(target.control.wins)}} / {{num(target.control.n)}}{{t('，暂无一借推荐。','. No verified loan team at this tier.')}}</p>
        <p>{{t('自有异色登记','Shiny Dex entries')}} {{dex(tier)}} · {{squad.regions.map(regionCost).join(' / ')}}<br>
          {{t('好友卡','Loan card')}} {{dex(tier)}} · {{t('按站位排列，Lv.100，进阶 5，口味喂满','In slot order, Lv.100, rank 5, max tastes')}}</p>
        <ol class="six">
          <li v-for="(id,i) in squad.ids" :key="i" :class="{loan:id===squad.loan}">
            <img :src="img(id)" alt="">
            <div class="profile">
              <span class="profile-top">{{i+1}} · <TrainingLevel :level="100" />
                <TrainingGuest v-if="id===squad.loan" :label="t('借入','Loan')" />
                <TrainingRank :rank="5" />
              </span>
              <b>{{name(id)}} <TrainingShiny v-if="id>0" :bonus="tier" /></b>
              <TrainingFlavors :pair="id===squad.loan?squad.taste:members[id].taste" />
            </div>
          </li>
        </ol>
        <p v-if="squad.bans.length" class="notice">
          {{target.id===644?t('骑士蜗牛只留双针，禁用超级角击、十字剪、舍身冲撞、猛撞、终极冲击。','Keep only Twineedle on Escavalier. Disable Megahorn, X-Scissor, Double-Edge, Take Down and Giga Impact.'):
          t('自爆磁怪禁用电磁波和超音波。','Disable Thunder Wave and Supersonic on Magnezone.')}}
          {{t('其余全开，战后恢复。','Keep the rest enabled. Restore after battle.')}}
        </p>
        <p v-else>{{t('招式全开，自动替换。','Enable all moves and auto-switching.')}}</p>
        <strong>{{t('出战前准备','Before the challenge')}}</strong>
        <p v-if="squad.support.length">{{t('先捕获并培养异色助战','Catch and train a Shiny ally first')}} · {{name(squad.support[0])}}</p>
        <p>{{t('普通色持有链','Regular forms to keep')}} · {{target.held.map(name).join(' / ')}}</p>
        <p v-if="target.firstTier.length">{{t('还需精英 I 阶','Also clear Elite I')}} · {{target.firstTier.map(name).join(' / ')}}</p>
        <p>{{target.raid?t('按独立形态取得普通色，打通对应团战 V 阶，再挑战异色。','Obtain the regular form separately and clear its tier V raid before the Shiny challenge.'):t('先通关目标精英 V 阶。','Clear the target’s Elite tier V first.')}}</p>
        <p v-if="target.id===644">{{t('示例第 1 步先取得普通色，第 6 步通过 V 阶。第 7 步捕获的异色从第 12 步才开始助战。','In this example, get regular Zekrom at step 1 and clear tier V at step 6. The Shiny caught at step 7 first fights at step 12.')}}</p>
        <p v-if="target.id===644&&tier===6">{{t('借入的超级大钢蛇放第 1 位，实战我方先出手的是烈咬陆鲨。','Put the borrowed Mega Steelix first. Garchomp actually moves first on your side.')}}</p>
        <details class="rules" :key="selected">
          <summary>{{t('捕获后培养与复用','After the catch')}} · <TrainingFlavors :pair="role.taste" /></summary>
          <p>{{regionName(role.region)}} · Lv.100 · {{t('进阶 5，15 颗进阶石','Rank 5, 15 rank gems')}} · {{role.gems.map(s=>typeName(s.split(':')[0])).join(' / ')}}</p>
          <p>{{role.first?t('示例路线第 '+role.first+' 步开始助战，另用于地下。','First fights at step '+role.first+' in the example. Also used underground.'):t('示例路线只用来派遣地下，无需提前练来打精英。','Used only underground on this route. No need to train early for Elite.')}}</p>
          <p v-if="target.routeSupport.length">{{t('含前置关的 +6% 示例所用异色助战，可换队','Shiny allies in the +6% example including earlier stages. Other teams can differ')}} · {{target.routeSupport.map(name).join(' / ')}}</p>
        </details>
        <details class="rules">
          <summary>{{t('战绩明细','Battle details')}}</summary>
          <p>{{t('未入场','No entry')}} {{squad.notEntered}} · {{t('中退','Exits')}} {{squad.exits}} · {{t('胜场平均回合','Mean turns per win')}} {{squad.turns}}</p>
          <p v-if="squad.own">{{t('同种子对照，','Matched seeds, ')}}{{squad.own.n}}{{t(' 场各自击败',' trials each')}} · {{t('全自有','Owned')}} {{squad.own.wins}} / {{t('一借','One loan')}} {{squad.own.borrowed}}</p>
          <p v-if="target.low">{{t('图鉴 +6% 与 +20% 的击败率','Win rate at +6% and +20%')}} · {{pct(target.low)}} → {{pct(target.high)}}</p>
          <p>{{t('击败后只有一次投球机会。两档可能换队，不能把战绩差全归给图鉴。','Each win allows one throw. Lineups may differ, so the Dex alone cannot explain the gap.')}}</p>
        </details>
        <a class="next" :href="bossUrl(target.id)" @click="dialog.close()">{{t('查精英挑战条件','See Elite requirements')}} →</a>
      </div>

      <div v-else-if="mode==='member'">
        <strong class="profile-top">{{t('异色','Shiny')}} · {{regionName(role.region)}} · <TrainingLevel :level="100" /> <TrainingRank :rank="5" /></strong>
        <p>{{area(selected)}}</p>
        <p v-if="role.start">{{name(role.start)}}<span v-for="e in role.steps" :key="e.to"> → {{evolution(e)}} → {{name(e.to)}}</span>
          <span v-if="role.start!==selected&&!role.steps.length"> → {{t('同色超级石','Matching Shiny Mega Stone')}} → {{name(selected)}}</span>
        </p>
        <p v-if="[248,72481].includes(selected)">{{t('普通形态和超级形态都用异色，各占一个个体。','Keep two Shiny individuals, one in base form and one Mega.')}}</p>
        <p v-if="selected===589">{{t('小嘴蜗只需同行，无需拉满。','Shelmet only needs to be in the party.')}}</p>
        <p><TrainingFlavors :pair="role.taste" /> · {{t('固定喂满 16 次，进阶石共 15 颗','16 feeds, 15 rank gems')}} · {{role.gems.map(s=>typeName(s.split(':')[0])).join(' / ')}}</p>
        <strong>{{t('本档帮打','Helps against')}} · {{dex(full?20:6)}}</strong>
        <div class="targets named">
          <button v-for="row in teamsFor(selected)" :key="row.id" @click="show('target',row.id)"><img :src="img(row.id)" alt="">{{name(row.id)}}</button>
          <span v-if="!teamsFor(selected).length">{{t('该档捕捉队未用','Unused in these catch teams')}}</span>
        </div>
        <p>{{t('示例路线首次出战在第 '+role.first+' 步，共参与 '+role.uses+' 关。','First used at step '+role.first+' in the example, across '+role.uses+' stages.')}}
          {{role.graduate?t('地下借位方案继续使用。','Also used in Underground loan teams.'):''}}</p>
      </div>

      <div v-else-if="mode==='cost'">
        <strong>{{gems}} {{t('颗首通进阶石','first-clear rank gems')}}</strong>
        <p>{{t('普通精英','Regular Elite')}} {{data.gems[0]}} · {{t('团战','Raids')}} {{data.gems[1]}} · {{t('联盟','Leagues')}} {{data.gems[2]}}</p>
        <p>{{t('按 459 步成功记录逐关核对。首通奖励随进度领取，石种和到手时点不同，不能从起步投入直接扣除。','Checked against 459 successful steps. Gem types and unlock times vary. Budget for training before counting later rewards.')}}</p>
        <strong>{{t('37 只累计自练，26 只用于地下借位阵容','37 trained in total, 26 used in Underground loan teams')}}</strong>
        <p>{{t('8 只起步、4 只补员、22 只异色目标和下方 3 只。精英实际出战的是前 12 只与已捕获的 10 只。地下沿用其中 11 只。','Train the 8 starters, 4 additions, 22 Shiny targets and 3 below. The first 12 and 10 catches fight in Elite. Underground reuses 11 of these battlers.')}}</p>
        <div v-for="id in [74601,-64601,-64602]" :key="id" class="extra">
          <img :src="img(id)" alt="">
          <div class="profile">
            <b class="profile-top">{{name(id)}} <TrainingShiny v-if="id>0" /><TrainingRank :rank="5" /></b>
            <TrainingFlavors :pair="members[id].taste" />
            <small>{{id===74601?t('暴雪区的异色暴雪王，另备同色超级石。','Shiny Abomasnow from the blizzard area plus a matching Mega Stone.'):t('沿用对应普通色前置，和异色分开练。','Train the regular prerequisite separately from its Shiny.')}}</small>
          </div>
        </div>
        <p>{{t('每只进阶到 5，合计 ','Rank 5 for each costs ')}}{{data.cost.gems}}{{t(' 颗进阶石。若都从 Lv.5 起，含重练经验共 ',' rank gems in total. From Lv.5, including retraining, budget ')}}{{num(data.cost.from5)}} {{t('经验。','XP.')}}</p>
        <p>{{t('这是 +6% 示例链的用量，含 3 关全自有。当前一借推荐为这 3 关另列 +20% 方案。','These totals follow the +6% example, including three owned-only fights. Those three loan recommendations use +20% teams instead.')}}</p>
      </div>
      <div v-else-if="mode==='day'">
        <div class="switch">
          <button v-for="loan in [true,false]" :key="String(loan)" :aria-pressed="useLoan===loan" @click="useLoan=loan">{{loan?t('允许借位','Allow loans'):t('全自有对照','Owned control')}}</button>
        </div>
        <div class="stat">
          <strong>{{num(plan.shards)}}</strong>
          <div>{{t('真碎片 / 天','shards/day')}} · {{num(plan.minutes)}} {{t('分钟','min')}}</div>
          <small>{{t('15 种开局各 1 天 · 自有并集','15 openings × 1 day · owned across all')}} {{plan.owned.length}}</small>
        </div>
        <p>{{t('四洞，F150 起，六区异色图鉴 +20%，Lv.100、进阶 5、招式全开。每波两趟都收齐再发下一波。','Four caves, from F150, all six regions +20% Shiny Dex. Lv.100, rank 5, all moves on. Collect both trips before the next wave.')}}</p>
        <p v-if="useLoan">{{t('假设 30 位好友可供借用，单趟最多 1 只，同一好友每天最多 3 只，同款需不同个体。亲密度 80，只给借入趟适用奖励加 15%。','Assumes 30 available friends, one loan per trip at most, three per friend per day. Repeated picks require distinct individuals. Friendship 80 adds 15% to eligible rewards on loan trips only.')}}</p>
        <details class="rules">
          <summary>{{t('查看全部自有成员','All owned members')}} · {{plan.owned.length}}</summary>
          <div class="targets named">
            <div v-for="id in plan.owned" :key="id"><img :src="img(id)" alt="">{{name(id)}}</div>
          </div>
        </details>
        <label>{{t('开局四洞','Opening caves')}}
          <select class="pc-select" v-model="screen">
            <option v-for="(row,i) in plan.screens" :key="row.screen" :value="i">{{[...row.screen].map(k=>cave(+k)).join(' · ')}}</option>
          </select>
        </label>
        <p aria-live="polite">{{t('当天实收','Day total')}} <b>{{day.shards}}</b> {{t('真碎片','shards')}} · {{day.minutes}} {{t('分钟','min')}} · {{t('借入','Loans')}} {{day.loans}}<br>
          {{t('晶洞（低至高）','Geodes (low to high)')}} · {{day.geodes.join(' / ')}}</p>
        <section class="trip" v-for="(trip,i) in day.trips" :key="i">
          <b>{{t('第 '+trip.wave+' 波','Wave '+trip.wave)}} · {{cave(caves.indexOf(trip.theme))}}</b>
          <span>F{{trip.floor}} · {{trip.shards}} {{t('真碎片','shards')}}</span>
          <div class="three">
            <div v-for="(id,j) in trip.ids" :key="j" :class="{loan:trip.guest===j}">
              <span class="profile-top"><TrainingLevel :level="100" />
                <TrainingGuest v-if="trip.guest===j" :label="t('借入','Loan')" />
                <TrainingRank :rank="5" />
              </span>
              <img :src="img(id)" alt="">
              <b>{{name(id)}} <TrainingShiny v-if="id>0" :bonus="20" /></b>
              <TrainingFlavors :pair="trip.guest===j?underground.tastes[id]:members[id].taste" />
            </div>
          </div>
        </section>
      </div>
    </div>
  </dialog>
</div>
</template>

<style scoped>
.lineups {
  --red: #c23a45;
  --blue: #2466b4;
  --ink: var(--vp-c-text-1);
  --sub: var(--vp-c-text-2);
  --edge: var(--vp-c-divider);
  --bg: var(--vp-c-bg);
  --surface: var(--vp-c-bg-soft);
  --accent: #076653;
  --soft: color-mix(in srgb,var(--accent) 10%,transparent);
  container: pool / inline-size;
  margin: 1rem 0 1.6rem;
  font-size: 14px; line-height: 1.5; color: var(--ink);
}
.lineups:where(.dark *) { --red: #ff979b; --blue: #8ac3ff; --accent: #79dcc7; }
.lineups p { font-size: 13px; line-height: 1.65; margin: 9px 0 0; color: var(--sub); }
.lineups button { color: inherit; font-size: inherit; line-height: inherit; font-weight: 600; border-radius: 9px; cursor: pointer; }
.lineups button:hover { background: var(--surface); color: var(--accent); }
.lineups button:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.lineups img { width: 48px; height: 48px; flex: none; object-fit: contain; image-rendering: pixelated; }
.toolbar, .cap, .switch, .ledger, .destination, header, .stat, .targets, .extra, .owner, .six li { display: flex; gap: 8px; align-items: center; }
.toolbar, .cap, .ledger, .destination { justify-content: space-between; flex-wrap: wrap; }
.toolbar strong, .sheet header { font-size: 19px; }
.switch { gap: 3px; padding: 3px; background: var(--surface); border-radius: 11px; width: fit-content; flex-wrap: wrap; }
.switch span { padding: 0 6px; font-size: 12px; color: var(--sub); }
.switch button { padding: 6px 11px; }
.switch [aria-pressed=true], .switch [aria-pressed=true]:hover { color: white; background: #076653; }
.switch button:disabled { opacity: .5; cursor: default; }
.flow { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.22fr); gap: 12px; margin-top: 14px; }
.sources { display: flex; flex-direction: column; gap: 12px; }
.plate { --tone: var(--accent); border: 1.5px solid var(--tone); border-radius: 14px; padding: 12px; min-width: 0; }
.red { --tone: var(--red); }
.blue { --tone: var(--blue); flex: 1; display: flex; flex-direction: column; }
.blue .pair { flex: 1; }
.cap { margin-bottom: 7px; color: var(--tone); gap: 3px 8px; }
.cap strong, .destination strong { font-size: 16px; }
.cap span, .lineups small { display: block; color: var(--sub); font-size: 12px; font-weight: 450; }
.cards, .pair, .three, .sheet .six { display: grid; gap: 4px; }
.starters { grid-template-columns: repeat(4,minmax(0,1fr)); }
.boss-grid { grid-template-columns: repeat(6,minmax(0,1fr)); }
.cards .tile, .three > div, .named button { display: flex; flex-direction: column; align-items: center; padding: 2px; overflow-wrap: anywhere; font-size: 12px; line-height: 1.3; }
.tile img { width: 54px; height: 54px; }
.tile b, .tile small { margin-top: auto; padding-top: 3px; color: var(--accent); }
.tile small { color: var(--sub); font-size: 11px; }
.tile.boss { padding-bottom: 6px; }
.tile.assisted, .loan { background: color-mix(in srgb,var(--blue) 10%, transparent); color: var(--blue); }
.tile:hover, .owner:hover, .targets button:hover { box-shadow: inset 0 0 0 1px currentColor; }
.pair { grid-template-columns: minmax(76px,31%) auto 1fr; align-items: center; color: var(--blue); }
.pair + .pair, .trip, .extra { border-top: 1px solid var(--edge); }
.pair .owner { gap: 2px; font-size: 12px; color: var(--ink); min-height: 52px; overflow-wrap: anywhere; }
.targets { flex-wrap: wrap; gap: 1px; }
.targets img, .pair img { width: 38px; height: 38px; }
.join { margin: 0 24%; position: relative; height: 33px; }
.join::before { content: ''; display: block; height: 13px; border: 2px solid var(--accent); border-top: none; border-radius: 0 0 8px 8px; }
.join i { position: absolute; height: 12px; left: 50%; border-left: 2px solid var(--accent); }
.join::after { content: ''; position: absolute; bottom: 5px; left: calc(50% - 4px); width: 9px; height: 9px; transform: rotate(45deg); border: solid var(--accent); border-width: 0 2px 2px 0; }
.destination { border-radius: 14px; padding: 16px; background: var(--soft); color: var(--accent); }
.destination span { display: block; color: var(--sub); font-size: 13px; }
.destination button { background: var(--bg); padding: 9px 14px; }
.ledger { width: 100%; padding: 10px; margin: 8px 0; border: 1px solid var(--edge); }
.ledger b { font-size: 18px; color: var(--accent); }
.ledger span:last-child, .next { color: var(--accent); }
.rules { margin: 10px 0; padding: 8px 0; }
.rules summary { cursor: pointer; color: var(--accent); font-weight: 600; }
.lineups dialog { margin: auto; width: min(610px,96vw); max-width: calc(100vw - 10px); max-height: 88dvh; overscroll-behavior: contain; background: var(--bg); color: var(--ink); padding: 0; border: none; border-radius: 16px; }
dialog::backdrop { background: rgb(8 19 37 / 56%); }
.sheet { padding: 0 18px 20px; overflow-wrap: anywhere; }
.sheet header { position: sticky; top: 0; background: var(--bg); z-index: 1; padding: 10px 0; margin-bottom: 12px; border-bottom: 1px solid var(--edge); }
.sheet .close { margin-left: auto; font-size: 24px; width: 38px; height: 38px; flex: none; background: var(--surface); }
.sheet .stat { flex-wrap: wrap; margin-top: 10px; border-radius: 10px; padding: 10px 14px; background: var(--soft); }
.stat strong { color: var(--accent); font-size: 24px; margin-right: 6px; }
.stat small { width: 100%; }
.sheet p { margin-bottom: 12px; color: var(--ink); }
.sheet .notice { border-left: 3px solid var(--red); padding-left: 10px; }
.sheet .six { list-style: none; margin: 10px 0; padding: 0; grid-template-columns: repeat(2,minmax(0,1fr)); }
.sheet .six li, .extra { margin: 0; padding: 5px 2px; border-radius: 8px; line-height: 1.4; font-size: 13px; }
.sheet .named { margin-top: 8px; }
.named button, .named > div { width: 80px; }
.named > div { align-self: flex-start; font-size: 12px; text-align: center; }
.named > div img { margin: auto; }
.sheet select { width: 100%; min-width: 0; margin-top: 4px; font-size: 13px; white-space: nowrap; }
.trip { padding: 10px 0; font-size: 13px; }
.trip > span { color: var(--sub); padding-left: 12px; }
.three { grid-template-columns: repeat(3,minmax(0,1fr)); margin-top: 6px; }
.three > div { border-radius: 8px; text-align: center; gap: 3px; }
.profile { flex: 1; min-width: 0; display: grid; gap: 3px; }
.profile .training-flavors { justify-content: flex-start; }
.profile-top { display: flex; width: 100%; gap: 2px 4px; align-items: center; flex-wrap: wrap; }
.three > div, .six li { padding: 5px; }
.three .training-flavors { margin-top: auto; }
.loan { box-shadow: inset 0 0 0 1px var(--blue); }
@media(max-width: 390px) {
  .three { grid-template-columns: minmax(0,1fr); }
  .three > div { display: grid; grid-template-columns: auto minmax(0,1fr); text-align: left; gap: 3px 8px; }
  .three img { grid-area: 1 / 1 / 4; }
  .three .training-flavors { justify-content: flex-start; }
}
@container pool (min-width: 781px) and (max-width: 970px) {
  .boss-grid { grid-template-columns: repeat(5,minmax(0,1fr)); }
}
@container pool (max-width: 780px) {
  .flow { grid-template-columns: minmax(0,1fr); }
  .join { margin: 0 42%; }
  .boss-grid { grid-template-columns: repeat(6,minmax(0,1fr)); }
}
@container pool (max-width: 490px) {
  .boss-grid { grid-template-columns: repeat(4,minmax(0,1fr)); }
  .tile { text-wrap: balance; }
  .boss-grid:lang(en), .starters:lang(en) { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .cap strong { font-size: 15px; }
  .plate { padding: 9px; }
  .pair .owner { flex-direction: column; padding: 3px 0 6px; }
  .blue .pair { flex: auto; }
  .ledger { font-size: 13px; }
  .ledger span:last-child { width: 100%; text-align: right; }
  .tile img { width: 46px; height: 46px; }
}
@media(max-width: 520px) {
  .sheet { padding: 0 12px 12px; }
  .sheet .six { grid-template-columns: minmax(0,1fr); }
  .sheet select { padding-inline: 5px 20px; font-size: 12px; }
}
</style>
