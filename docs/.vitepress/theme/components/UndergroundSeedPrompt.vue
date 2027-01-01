<script setup>
import {seedSources,deviceSource} from '../utils/ugSeedExport.mjs';
import {hasDays,unavailableDays,inspectDays,beginDay,bindDay} from '../utils/ugSeedDays.mjs';
import {computed,onMounted,ref,shallowRef} from 'vue';
import {useLocale} from '../utils/i18n';
import { useDomainI18n } from '../utils/domainI18n';
import {caveNames} from '../utils/undergroundNames.mjs';

const props=defineProps(['box','opening','ready','boxPath','revision']);
const emit=defineEmits(['finish','fill','regular','resume']);
const {t,typeName}=useLocale();
const { trUgTheme } = useDomainI18n();
const dialog=ref(null);
const key=ref(props.box.undergroundSeedIssue??'LEGACY');
const previous=shallowRef(null),form=shallowRef(null),value=ref(''),verified=ref(false),loading=ref(false);
const canFill=computed(()=>!!form.value||(key.value==='SCREEN'&&props.box.undergroundSeed?.shown.length===0));
const invalid=computed(()=>form.value&&!form.value.same&&(!Number.isSafeInteger(value.value)||value.value<form.value.min||value.value>form.value.max));
const short=computed(()=>form.value&&!form.value.same&&!invalid.value&&form.value.remaining-(form.value.gap?value.value:value.value-form.value.confirmed)<10);
const shown=ref(props.opening?.length===4?[...props.opening]:['','','','']);
const supported=seedSources.map(s=>s.game).join(' / ');
let reviewDay;
const reasons={
  PAIR:['本浏览器无法打开这份跨日材料。请在当前浏览器重新安装书签并导出。普通 Box 可继续用。','This browser cannot open the paired data. Reinstall the bookmark here and export again. My Box still works.','このブラウザではデータを開けません。ブックマークを再設定し、再度書き出してください。通常のボックスは使えます。'],
  DEVICE:['本机跨日记录不可用，请检查存储权限并重新导出。','Local multi-day data unavailable. Check storage and export again.','保存権限を確認し、再度書き出してください。'],
  RESERVE:['未能保存跨日数据，请重新导入今日 Box 或切换普通模式。','Multi-day data could not be saved. Import today’s Box or use regular mode.','複数日分のデータを保存できませんでした。今日のボックスを読み込むか通常モードに切り替えてください。'],
  STALE:['出发记录已更改或有漏记。请收齐队伍后重新导入。','The trip log changed or is incomplete. Collect all teams and import again.','派遣記録に変更または不足があります。全員を回収して再度読み込んでください。'],
  EMPTY:['剩余出发数据不够今天十趟，请重新导入。','Fewer than ten trips remain. Import a fresh Box.','今日の10回分が足りません。再度読み込んでください。'],
  STORAGE:['无法读取本机记录。请允许存储或重新导入。','Cannot read local history. Allow storage or import again.','端末の記録を読み込めません。保存を許可するか再度読み込んでください。'],
  SCREEN:['导出时没能核对四个洞窟。若导出后没有派队，可按游戏里的坑号补填。','The export could not verify all four caves. If you have not sent any teams since exporting, fill in the current bays.','エクスポート時に4つの洞窟を確認できませんでした。その後まだ派遣していなければ、ゲームの枠番号に合わせて入力できます。'],
  BUSY:['导出时还有队伍在外或等待领取，下一次出发的状态还没确定。收齐后再导出即可。','Some teams were still out or awaiting collection. Collect them first, then export again.','エクスポート時に探索中または回収待ちのチームがあり、次の出発時の状態が確定していません。全チームを回収してから、もう一度エクスポートしてください。'],
  LOCKED:['未能确认已开放四个坑位。种子配队需要四坑全部解锁。','Four unlocked bays are required. This export could not confirm all four.','4枠すべての解放を確認できませんでした。シードでの編成には4枠すべての解放が必要です。'],
  POOL:['未能核对全部遭遇和掉落条件。当前种子配队需要六区合流、联盟通关以及相应的石板和化石进度。','The encounter and loot pools could not be verified. Seeded plans need all six regions joined, Leagues cleared and the relevant plate and fossil progress.','出現するポケモンとドロップの条件を確認できませんでした。シードで編成するには、6地方の合流・リーグ制覇に加え、プレートと化石の進捗条件を満たす必要があります。'],
  DATE:['导出时游戏中的地下日期尚未更新。打开游戏的地下派遣页后重新导出。','The Underground day had not rolled over. Open the dispatch screen in the game and export again.','エクスポート時に地下通路の日付がまだ更新されていませんでした。ゲームで地下通路の派遣画面を開き、もう一度エクスポートしてください。'],
  DONE:['导出时今天的十趟已经派完。下个游戏日再导出，即可计算新一轮。','All ten trips had been dispatched at export. Export again on the next game day.','エクスポート時点で今日の10回分はすべて派遣済みです。ゲーム内の日付が変わったら、もう一度エクスポートしてください。'],
  COUNTER:['缺少可靠的出发序号、已派次数或队员占用记录。请在游戏中核对派遣状态后重新导出。','The launch counter, trip count or used team members could not be verified. Check your dispatches and export again.','出発番号、派遣回数、使用済みのポケモンを確認できません。ゲームで派遣状況を確認し、もう一度エクスポートしてください。'],
  VERSION:[`书签与当前游戏版本不匹配。本机配对支持 ${deviceSource.game}，有限文件支持 ${supported}。请更新书签，在游戏的地下通道探险页重新导出。若游戏已更新到其他版本，请等待适配。`,`The bookmark and game versions do not match. Paired bookmarks require ${deviceSource.game}. Finite files support ${supported}. Update the bookmark and export again on the Underground exploration screen. Other builds need verification.`,`ブックマークとゲームのバージョンが一致しません。このブラウザ専用のブックマークは ${deviceSource.game}、回数制限付きファイルは ${supported} に対応しています。ブックマークを更新し、地下通路の探検画面で再度エクスポートしてください。その他のバージョンは対応をお待ちください。`],
  UNAVAILABLE:['书签没有读到完整的地下状态。请重新打开游戏的地下派遣页，再导出一次。','The bookmark could not read the Underground state. Reopen the dispatch screen and export again.','ブックマークで地下通路の状態をすべて取得できませんでした。ゲームで派遣画面を開き直し、もう一度エクスポートしてください。'],
  LEGACY:['这份 Box 缺少当天的出发数据。旧书签、普通备份或直接导入的存档可能不包含这些信息。请用新版书签重新导出。','Daily launch data is missing. Older bookmarks, regular backups and direct saves may omit it. Export with the latest bookmark.','今日の出発データがありません。古いブックマーク、通常のバックアップ、セーブデータの直接読み込みでは含まれない場合があります。最新のブックマークで再度エクスポートしてください。'],
  EXPIRED:['这份 Box 的出发数据属于上个游戏日，今日序号和队员占用需要重新确认。请重新导出。','Launch data belongs to an earlier game day. Export again for today’s counter and available Pokémon.','出発データが前日以前のものです。今日の出発番号と使えるポケモンを確認するため、もう一度エクスポートしてください。'],
  INVALID:['地下数据不完整或记录不一致，请用新版书签重新导出。','Underground data is incomplete or inconsistent. Export again using the latest bookmark.','地下通路のデータに不足または不一致があります。最新のブックマークでもう一度エクスポートしてください。'],
  CAPACITY:['浏览器空间不足，上次只保存了普通 Box。腾出空间后可重新导入原文件。','Storage was low, so only the regular Box was saved. Free space and reimport the original file.','ブラウザの空き容量が足りず、前回は通常のボックスだけを保存しました。空き容量を確保し、元のファイルを読み込み直してください。']
};
function stopped(e){
  form.value=null;
  key.value=e.message==='MISSING'?'EXPIRED':reasons[e.message]?e.message:'STORAGE';
}
async function proceed(){
  if(!form.value){emit('fill',[...shown.value]);return;}
  loading.value=true;
  try{
    const {seed,record}=await beginDay(previous.value,value.value,[...shown.value],verified.value,props.box,reviewDay);
    if(hasDays(props.revision))emit('resume',bindDay(seed,record));
    else stopped(new Error('STALE'));
  }catch(e){stopped(e);}
  finally{loading.value=false;}
}
onMounted(async()=>{
  dialog.value.showModal();
  if(!['EXPIRED','DEVICE','CAPACITY'].includes(key.value))return;
  if(unavailableDays(props.revision)){key.value='RESERVE';return;}
  if(!hasDays(props.revision))return;
  loading.value=true;
  try{
    const saved=await inspectDays(props.revision);
    if((key.value==='DEVICE')!==!!saved.record.grant)throw new Error('STALE');
    reviewDay=saved.today;
    previous.value=saved.record;
    form.value=saved.form;
    value.value=saved.form.value;
    shown.value=['','','',''];
    if(saved.form.same){
      if(!saved.form.paired)await proceed();
      else if(saved.form.shown.length)shown.value=[...saved.form.shown];
    }
  }catch(e){stopped(e);}
  finally{loading.value=false;}
});
</script>

<template>
  <dialog ref="dialog" aria-labelledby="ug-gap-title" class="seed-prompt" @cancel.prevent="emit('finish',false)">
    <header>
      <h2 id="ug-gap-title">{{ loading?t('正在读取','Loading','読み込み中'):form?t('核对今天的出发','Check today\'s trips','今日の派遣を確認'):canFill?t('补填当前四个洞窟','Enter the four current caves', '現在の4つの洞窟を入力'):t('本次无法按种子配队','Seeded teams unavailable', 'シードで編成できません') }}</h2>
      <button type="button" class="close" :aria-label="t('关闭','Close', '閉じる')" @click="emit('finish',false)">×</button>
    </header>
    <template v-if="form&&!form.same">
      <label class="count">
        <b>{{ form.gap?t('上次核准后至昨天新增的成功趟数','Additional successful trips since the last check, through yesterday','前回の確認後から昨日までの追加派遣回数'):t('昨天成功派出几趟？','How many successful trips yesterday?','昨日の派遣回数') }}</b>
        <input v-model.number="value" data-ug="day-count" type="number" inputmode="numeric" :min="form.min" :max="form.max" step="1" />
      </label>
      <small>{{form.day}} · {{ t('已确认','Confirmed','確認済み') }} {{form.confirmed}} · {{form.min}}–{{form.max}}</small>
      <p v-if="form.pending">{{t('上次还有队伍待领。先领取并核对石板，有变化请重导。','Trips were pending. Collect first and reimport if the plates changed.','未回収の記録があります。回収後にプレートが変わった場合は再度読み込んでください。')}}</p>
      <p>{{ form.gap?t('不重复计算已确认的趟数。没再派填 0。','Exclude confirmed trips. Enter 0 if none were added.','確認済みの回数は除き、追加がなければ0を入力。'):t('填昨天全天总数，含已确认的趟数。','Include trips already confirmed yesterday.','確認済みの分を含め、昨日の合計を入力。') }}
      {{ t('每队算一趟，召回也算，失败不算。错一趟就会错位。','Count each team, including recalls. Exclude failed starts. One missed trip shifts the results.','1チームで1回。呼び戻しも含め、出発失敗は除きます。1回違うと結果がずれます。') }}</p>
      <p v-if="invalid||short" role="alert">{{ short?t(...reasons.EMPTY):t('请填写范围内的整数','Enter a whole number in range','範囲内の整数を入力してください') }}</p>
    </template>
    <p v-else-if="form?.paired">{{ t('今天已派','Dispatched today','本日の派遣') }} {{ form.sent }}/10 · {{ t('核对当前四坑，有变化请重导。','Check the four bays. Reimport if changed.','現在の4枠を確認し、変更があれば再度読み込んでください。') }}</p>
    <p v-else-if="!loading">{{ t(...(reasons[key]??reasons.INVALID)) }}</p>
    <div v-if="canFill" class="draws">
      <label v-for="(_,i) in shown" :key="i">{{ t('坑 ','Bay ', '枠') }}{{i+1}}
        <select v-model="shown[i]" :disabled="!!form?.shown?.length">
          <option value="">{{ t('选择洞窟','Select cave', '洞窟を選ぶ') }}</option>
          <option v-for="(name,id) in caveNames" :key="id" :value="id"
            :disabled="shown.includes(id)&&shown[i]!==id">{{ trUgTheme(name) }}</option>
        </select>
      </label>
    </div>
    <template v-if="form">
      <p>{{t('石板（含普通色对应形态）','Plates including non-Shiny forms','プレート（通常色の対応する姿を含む）')}} · {{form.plates.length?form.plates.map(id=>typeName(id)).join(' / '):t('无','None','なし')}}</p>
      <label class="verify"><input type="checkbox" v-model="verified" data-ug="day-verified" />
        {{ form.same?t('今天实际派出数和四坑与上方一致。存档、队员、占用、石板和解锁均与记录相符。','Today’s trips and caves match the values above. The save, team, availability, plates and unlocks still match.','今日の派遣回数と4枠は上記のとおりです。セーブ・手持ち・使用状況・プレート・解放条件が記録と一致します。'):t('已全部领取，今天还未派出。同一存档，队员练度、招式、图鉴、占用、石板及解锁均与记录相符。','All collected, no trips today. Same save, team stats, moves, dex, availability, plates and unlocks match.','全員回収済みで今日は未派遣。同じセーブで、育成・技・図鑑・使用状況・プレート・解放条件が記録と一致します。')}}</label>
      <p>{{t('有变化或记不清，请重新导入。','If anything changed or unsure, import again.','変更や不明な点があれば再度読み込んでください。')}}</p>
    </template>
    <a v-if="!loading&&(!canFill||form)&&!['DONE','LOCKED','POOL'].includes(key)" :href="boxPath">{{ t('前往我的 Box','Manage My Box', 'マイボックスへ') }} →</a>
    <footer>
      <button type="button" :class="{primary:!canFill}" @click="emit('regular')">{{ ready?t('继续普通推荐','Continue with regular teams', '通常モードで続ける'):t('返回填写普通方案','Back to regular setup', '通常モードの設定に戻る') }}</button>
      <button v-if="canFill" type="button" class="primary" :disabled="loading||shown.includes('')||invalid||short||!!form&&!verified" @click="proceed">{{ t('按这四坑配队','Use these caves', 'この4枠で編成') }}</button>
    </footer>
  </dialog>
</template>

<style scoped>
.seed-prompt{position:fixed;inset:0;margin:auto;max-height:90dvh;width:min(480px,calc(100% - 28px));box-sizing:border-box;
  padding:20px;border:1px solid var(--ug-border);border-radius:16px;color:var(--vp-c-text-1);
  background:var(--vp-c-bg);box-shadow:0 22px 65px #102c4e30}
.seed-prompt::backdrop{background:#0a20365c}
.seed-prompt header,.seed-prompt footer{display:flex;align-items:center;justify-content:space-between;gap:12px}
.seed-prompt h2{margin:0;padding:0;border:none;font-size:19px;line-height:1.45;letter-spacing:0}
.seed-prompt p{font-size:15px;line-height:1.7;margin:12px 0;color:var(--vp-c-text-2)}
.seed-prompt a{color:var(--ug-tone);font-weight:650}
.seed-prompt button,.draws select{min-height:44px;border-radius:9px;font-weight:600;cursor:pointer}
.seed-prompt .close{font-size:24px;min-width:40px}
.count{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px}
.count input{max-width:86px;min-height:44px;border:1px solid var(--ug-border);border-radius:8px;padding:6px}
.verify{display:block;cursor:pointer;line-height:1.6}
.verify input{appearance:auto;width:18px;height:18px;vertical-align:middle}
.seed-prompt [role=alert]{color:var(--vp-c-danger-1)}
.draws{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
.draws label{display:grid;gap:3px;color:var(--vp-c-text-2);min-width:0}
.draws select,.seed-prompt footer button{color:var(--ug-tone);background:var(--ug-wash);padding:7px 12px;min-width:0;width:100%}
.draws select{appearance:auto}
.seed-prompt footer{margin-top:20px}
.seed-prompt footer .primary{background:#125883;color:white}
.seed-prompt button:disabled{opacity:.5;cursor:not-allowed}
.seed-prompt :is(button,select):focus-visible{outline:3px solid var(--ug-tone);outline-offset:2px}
@media(max-width:480px){.seed-prompt footer{flex-direction:column-reverse}.seed-prompt{padding:14px}.draws select{padding:6px}}
</style>
