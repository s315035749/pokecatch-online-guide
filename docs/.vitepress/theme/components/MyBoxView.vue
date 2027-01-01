<script setup>
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import {computed,nextTick,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue';
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {sideForSimulation} from '../utils/boxTeam/simulation.mjs';
import {bookmark as legacyBookmark,bookmarkVersion as legacyVersion,boxKey,pickBox,parseBox,boxMembers,undergroundDepth,undergroundStarts} from '../utils/box.mjs';
import {createBookmark} from '../utils/ugSeedExportPanel.mjs';
import {installDevice} from '../utils/ugSeedDays.mjs';
import {deviceVersion} from '../utils/ugSeedDevice.mjs';
import {useBox} from '../utils/useBox';
import {boxMessage,simMembers} from '../utils/ja-sim.mjs';
import {towerRoster} from '../utils/winStats.mjs';
import TrainingCard from './TrainingCard.vue';

const locale=useLocale();
const {t,tf,pokeName,regionName,localePath}=locale;
const {box,members,error:storageError,save,revision}=useBox();
const error=computed(()=>boxMessage(storageError.value,locale.isJa?.value));
const raw=ref(''),preview=shallowRef(null),notice=ref(''),file=ref(null),summary=ref(null);
const query=ref(''),filter=ref('all'),limit=ref(48);
const mobile=ref(false),copyState=ref(''),manualCopy=ref(null),address=ref(null);
const bookmark=ref(''),paired=ref(false);
const bookmarkVersion=computed(()=>paired.value?deviceVersion:legacyVersion);
let previewRevision=0,installation=0;
function forgetBookmark(){
  installation++;
  bookmark.value='';
  copyState.value='';
  paired.value=false;
}
async function prepareBookmark(){
  forgetBookmark();
  const attempt=installation;
  let code;
  try{code=await installDevice();}
  catch{ /* Private browsing or restricted storage: keep the finite bookmark. */ }
  if(attempt!==installation)return;
  paired.value=!!code;
  bookmark.value=code?createBookmark(pickBox,deviceVersion,code):legacyBookmark;
}
function onReset(event){
  if(event.key===null||event.key===boxKey&&event.newValue===null)prepareBookmark();
}
onBeforeUnmount(()=>window.removeEventListener('storage',onReset));
onMounted(()=>{
  window.addEventListener('storage',onReset);
  prepareBookmark();
  mobile.value=window.matchMedia('(max-width: 700px), (pointer: coarse)').matches;
});
function selectAddress(){
  address.value.focus();
  address.value.select();
  address.value.scrollTop=0;
}
async function copyBookmark(){
  const attempt=installation;
  copyState.value='copying';
  try{
    await navigator.clipboard.writeText(bookmark.value);
    if(attempt===installation)copyState.value='copied';
  }catch{
    if(attempt!==installation)return;
    // Clipboard access may be unavailable or denied. Offer the same URL as the desktop link.
    copyState.value='manual';
    manualCopy.value.open=true;
    selectAddress();
  }
}
const saved=computed(()=>box.value?.heldSupports?boxMembers(box.value,{collection:true}):members.value);
const displayed=computed(()=>preview.value?boxMembers(preview.value,{collection:true}):saved.value);
const tower=computed(()=>towerRoster(preview.value?boxMembers(preview.value):members.value,1));
const qualified=computed(()=>new Set(tower.value.eligible.map(row=>row.index)));
const shiny=computed(()=>displayed.value.filter(m=>m.shiny).length);
const count=n=>n.toLocaleString('en-US');
const towerLink=computed(()=>withBase(localePath('/tools/win-rate'))+'?mode=tower');
const undergroundLink=computed(()=>withBase(localePath('/guide/underground')));
// Preview the exact snapshot that would be saved. parseBox normalizes an
// unknown destination to absence, while null explicitly means no link.
const snapshot=computed(()=>preview.value??box.value);
const heldNames=computed(()=>snapshot.value?.heldSupports?.map(m=>pokeName(m.id)+(m.shiny?' ★':'')).join(t('、',', ','、')));
const side=computed(()=>sideForSimulation(snapshot.value,'sinnoh'));
const inTransit=computed(()=>snapshot.value.mons.filter(m=>m.source==='under').length);
const highestStart=computed(()=>undergroundStarts(snapshot.value.underground).at(-1));
const list=computed(()=>{
  const matches=query.value.trim()?new Set(simMembers(query.value,locale).map(m=>m.id)):null;
  return saved.value.map((m,i)=>({m,i})).filter(({m,i})=>
    (!matches||matches.has(m.id))&&(filter.value==='all'||(filter.value==='shiny'?m.shiny:
      filter.value==='tower'?qualified.value.has(i):filter.value===m.source)));
});
watch([query,filter,box],()=>limit.value=48);
watch([box,error],()=>{notice.value='';},{flush:'sync'});
function showSummary(){
  nextTick(()=>summary.value?.focus());
}
async function inspect(input){
  previewRevision=box.value?revision.value:0;
  notice.value='';preview.value=null;raw.value='';
  try{
    preview.value=parseBox(typeof input==='string'?input:await input.text());
  }catch{
    notice.value=t('未识别到完整 Box，请检查 JSON 和游戏版本。原有数据未改动。','Invalid or incompatible Box JSON. Your current Box is unchanged.','ボックスを正しく読み取れませんでした。JSONとゲームのバージョンを確認してください。保存済みのデータに変更はありません。');
  }
  showSummary();
}
const saving=ref(false);
async function accept(){
  if(saving.value)return;
  saving.value=true;
  if(await save(preview.value,previewRevision)){preview.value=null;query.value='';filter.value='all';}
  else notice.value=error.value;
  saving.value=false;
  showSummary();
}
async function clear(){
  if(saving.value)return;
  if(!confirm(t('清除此浏览器中的 Box、配队方案和跨日配对？之后需重新安装书签。游戏存档不受影响。','Clear My Box, plans and pairing? Reinstall the bookmark afterwards. Your game save is unaffected.','このブラウザのボックス・編成プラン・ペアリングを削除しますか？ブックマークを再設定してください。ゲームのセーブデータには影響しません。')))return;
  saving.value=true;
  // Retire the old link before the first storage write. Clearing the ordinary
  // Box is synchronous, but rotating the IndexedDB key is not.
  forgetBookmark();
  const cleared=await save(null);
  await prepareBookmark();
  saving.value=false;
  if(cleared){preview.value=null;notice.value=t('已清除本机 Box。','Local Box cleared.','この端末のボックスを削除しました。');}
}
function backup(){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(box.value)],{type:'application/json'}));
  a.download='pokecatch-box.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
</script>

<template>
  <div class="box-tool">
    <div ref="summary" class="summary" tabindex="-1" :class="{pending:preview}">
      <div aria-live="polite" aria-atomic="true">
        <template v-if="snapshot">
          <span class="state">{{ preview?t('预览 · 尚未保存','Preview · Not saved','プレビュー · 未保存'):t('✓ 已导入','✓ Imported','✓ 取込済み') }}</span> <strong>{{ count(displayed.length) }}</strong> {{ t('只宝可梦','Pokémon','匹') }}
          <div class="figures">
            <span>★ {{ t('异色','Shiny','色違い') }} <b>{{ count(shiny) }}</b></span>
            <span>{{ t('对战塔首层可上阵','Tower floor 1 eligible','バトルタワー1階に参加可能') }} <b>{{ count(qualified.size) }}</b></span>
            <span>{{ t('自动换人','Auto-switch','自動交代') }} <b>{{ snapshot.autoSwitch?t('开','On','オン'):t('关','Off','オフ') }}</b></span>
          </div>
        </template>
        <b v-else-if="notice||error" role="status">{{ notice||error }}</b>
        <template v-else>
          <b class="intro">{{ t('导入收藏，用自己的宝可梦配队','Build teams from your collection','手持ちを取り込んでチームを編成') }}</b>
          <div>{{ t('选择游戏导出的 JSON 文件，核对数量后再保存。','Choose your exported JSON file, then check the count before saving.','ゲームから書き出したJSONファイルを選び、ポケモンの数を確認してから保存してください。') }}</div>
        </template>
      </div>
      <a v-if="box&&!preview" :href="towerLink" class="cta">{{ t('模拟对战塔','Simulate Tower','バトルタワーを試す') }} →</a>
      <button v-else-if="!preview" class="cta" @click="file.click()">{{ error?t('重新导入','Import again','再インポート'):t('导入 JSON 文件','Import JSON file','JSONファイルを選ぶ') }}</button>
      <span v-else-if="box">{{ tf('确认后将替换本机的 {n} 只。','Confirm to replace the {n} Pokémon saved here.',{n:count(saved.length)}, '確定すると、この端末の{n}匹を入れ替えます。') }}</span>
    </div>
    <BoxBookmarkVersion :latest="bookmarkVersion" v-if="snapshot" :box="snapshot" />
    <p v-if="heldNames" class="support-note">
      <strong>{{ t('培育屋辅助位暂不配队','Day Care helpers excluded from teams','育て屋のサポート枠は編成対象外') }}</strong> · {{ heldNames }}
      <br>{{ t('导出时仍锁定或无法确认。游戏 0.6.41 的蛋类辅助、比克提尼和蒂安希需满 4 小时。旧档请用最新书签重新导出。',
        'Locked or unverified at export. In 0.6.41, egg helpers, Victini and Diancie stay for 4 hours. For older files, export again with the latest bookmark.',
        '書き出し時に引き取り不可、または未確認です。0.6.41 ではタマゴ関連のサポートとビクティニ、ディアンシーは4時間必要です。古いデータは最新のブックマークで書き出し直してください。') }}
    </p>
    <p v-if="snapshot && (notice||(!preview&&error))" role="status" class="feedback">{{ notice||error }}</p>
    <p class="privacy">{{ t('精简 Box 和配队方案只保存在此浏览器，不上传存档。每个玩法保留最近 3 组方案，条件相同时可在重开网页后恢复。重新导入或清空 Box 会移除旧方案。','Your reduced Box and team plans stay in this browser. Each mode keeps the last 3 plans for matching settings, even after reopening. Importing again or clearing My Box removes old plans.','簡易版のボックスと編成プランはこのブラウザにのみ保存し、セーブデータはアップロードしません。各モードで直近3件を保存し、ページを開き直しても条件が同じなら復元できます。再インポートやボックスの削除で以前のプランは消えます。') }}</p>
    <input ref="file" type="file" accept=".json,application/json" hidden @change="event=>{if(event.target.files.length)inspect(event.target.files[0]);event.target.value=''}"/>
    <div v-if="!preview&&(box||error)" class="bar">
      <button v-if="box" @click="file.click()">{{ t('重新导入','Import again','再インポート') }}</button>
      <button v-if="box" @click="backup">{{ t('导出 Box','Export Box','ボックスを書き出す') }}</button>
      <button class="clear" @click="clear">{{ t('清除本机 Box','Clear local Box','この端末のボックスを削除') }}</button>
    </div>
    <div v-if="box&&!preview" class="dex-links">
      <a :href="withBase(localePath('/tools/elite-earnings'))">{{ t('劳动所得','Elite Rewards','エリート報酬') }} →</a>
      <a :href="withBase(localePath('/guide/shiny-trade'))">{{ t('交换异色','Shiny trades','色違い交換') }} →</a>
      <a :href="withBase(localePath('/reference/pokedex'))">{{ t('图鉴大全','Pokédex','ポケモン図鑑') }} →</a>
      <span v-if="!box.dexDisplay?.shiny || !box.eliteProgress">{{ t('旧 Box 可继续使用。要补齐图鉴明暗和精英奖励记录，请更新下方书签，从游戏重新导出并导入。','You can keep using this Box. For full Pokédex shading and Elite reward history, update the bookmark below and import a fresh export from the game.','以前のボックスも使えます。図鑑の表示やエリート報酬の履歴を補うには、下のブックマークを更新し、ゲームから書き出し直して再度取り込んでください。') }}</span>
    </div>
    <small v-if="snapshot?.eliteProgress">{{ t('已读取精英通关和奖励记录。','Elite clears and rewards included.','エリートのクリア状況と報酬履歴を読み込みました。') }}</small>
    <div v-if="snapshot" class="dispatch" :class="{preview}">
      <div class="heading">
        <strong>{{ preview?t('核对导入信息','Check import','取込内容の確認'):t('地下通道','Underground','地下通路') }}</strong>
        <a v-if="!preview" :href="undergroundLink">{{ t('前往地下通道','Open Underground','地下通路へ') }} →</a>
      </div>
      <dl v-if="side!==undefined||snapshot.underground">
        <div v-if="side!==undefined">
          <dt>{{ t('地下配队地区','Underground roster','地下通路で使う地方') }}</dt>
          <dd>{{ side==='sinnoh'?regionName('sinnoh'):side===null && snapshot.linkTo===null?t('无连接目标','No active link','連携先なし'):t('原有地区','Home side','元の地方') }}</dd>
        </div>
        <div v-if="snapshot.underground">
          <dt>{{ t('坑位与最高起层','Bays and highest start','派遣枠と最高開始階') }}</dt>
          <dd>{{ tf('{n} 坑 · 最高起层 F{floor}','{n} open · Start up to F{floor}',{n:snapshot.underground.slots,floor:highestStart}, '{n}枠 · 最高開始階 {floor}階') }}</dd>
        </div>
        <div v-if="snapshot.underground?.top!==undefined">
          <dt>{{ t('历史最高 / 当前纪录','All-time best / Current record','歴代最高 / 現在の記録') }}</dt>
          <dd>{{ undergroundDepth(snapshot.underground) }} / {{ snapshot.underground.best }}</dd>
        </div>
      </dl>
      <p v-if="inTransit">{{ tf('导出时有 {n} 只在地下通道派遣中。','On Underground trips at export · {n} Pokémon.',{n:inTransit}, '書き出し時に{n}匹が地下通路へ派遣中でした。') }}</p>
      <p v-if="snapshot.factoryIndices">{{ t('导出时糖果工厂正在进行，配队按本趟结束后计算。','A Candy Factory run was active at export. Teams assume the run has ended.','書き出し時はアメ工場に挑戦中でした。今回の挑戦が終わった状態で編成します。') }}</p>
      <p v-else-if="snapshot.linkTo===undefined">{{ t('旧书签未记录工厂占用，配队按工厂已结束计算。','Older bookmarks omit Factory assignments. Teams assume the run has ended.','旧ブックマークには工場への参加情報がないため、挑戦終了後として編成します。') }}</p>
      <div v-if="preview" class="bar">
        <button class="cta" @click="accept" :disabled="saving">{{ box?t('替换本机 Box','Replace local Box','端末のボックスを入れ替える'):t('确认导入','Confirm import','取込を確定') }}</button>
        <button @click="preview=null;showSummary()">{{ t('取消','Cancel','キャンセル') }}</button>
      </div>
    </div>
    <details :open="!box&&!preview" class="instructions">
      <summary>{{ t('从游戏导出 Box 或更新书签','Export from the game or update your bookmark','ゲームからの書き出しとブックマークの更新') }}<span v-if="!snapshot"> · v{{ bookmarkVersion }}</span></summary>
      <p class="seed-export"><strong>{{ t('种子模式请在游戏「地下通道 → 探险」页使用书签','For Seed mode, use the bookmark on the Underground exploration screen','シードモードではゲームの「地下通路 → 探検」画面でブックマークを実行') }}</strong>
        {{ t('收回全部队伍，等四个空闲洞窟显示后再导出。普通 Box 可在其他游戏页面导出。','Collect all teams and wait until all four idle caves appear. Regular Box exports work on other game screens too.','全チームを回収し、空き枠の洞窟が4つ表示されてから書き出してください。通常のボックスは他のゲーム画面でも書き出せます。') }}</p>
      <p v-if="paired">{{ t('本书签仅与当前浏览器配对。导出当天导入一次，以后点「生成推荐」核对昨日成功出发数和今日四坑。换档、队伍或石板变化请重导。清除 Box 或换浏览器后请重新安装。','This bookmark is paired with this browser. Import on the export day. Later, check yesterday’s successful departures and today’s four bays when generating teams. Import again after a save, team or plate change. Reinstall after clearing My Box or changing browsers.','このブラウザ専用です。書き出した日に取り込み、次回から編成時に昨日の派遣成功回数と今日の4枠を確認します。セーブ・手持ち・プレートの変更時は再取込、ボックス削除やブラウザ変更時は再設定してください。') }}</p>
      <div class="device" role="group" :aria-label="t('选择导出设备','Choose export device','書き出す端末を選択')">
        <button type="button" :aria-pressed="!mobile" @click="mobile=false">{{ t('电脑','Desktop','パソコン') }}</button>
        <button type="button" :aria-pressed="mobile" @click="mobile=true">{{ t('安卓手机','Android','Androidスマホ') }}</button>
      </div>
      <ol v-show="!mobile" class="desktop">
        <li>{{ t('在电脑上把这个按钮拖到书签栏。已有旧书签的请先删除，书签不会自动更新。','On desktop, drag this button to your bookmarks bar. Delete any old copy first. Bookmarks do not update automatically.','パソコンでこのボタンをブックマークバーにドラッグします。自動更新されないため、古いブックマークは先に削除してください。') }}
          <a v-if="bookmark" class="bookmark" draggable="true" :href="bookmark" @click.prevent="notice=t('请拖到书签栏，在游戏页点击该书签。','Drag to the bookmarks bar and click it on the game page.','ブックマークバーにドラッグし、ゲーム画面でそのブックマークをクリックしてください。')">{{ t('导出我的 Box','Export My Box','マイボックスを書き出す') }}</a></li>
        <li>{{ t('打开有存档的 pokecatch-online.app 游戏页，点击书签，自动下载 pokecatch-box.json。','Open your game at pokecatch-online.app. Click the bookmark to download pokecatch-box.json.','セーブデータのある pokecatch-online.app を開き、ブックマークをクリックすると pokecatch-box.json がダウンロードされます。') }}</li>
        <li>{{ t('回本页导入文件，核对数量后确认。其他浏览器可导入普通库存，跨日配对不随文件迁移。','Import the file here, check the count, then confirm. Other browsers can import the collection, but not its pairing.','このページに戻ってファイルを取り込み、ポケモンの数を確認して確定します。他のブラウザでは通常のボックスのみ取り込めます。') }}</li>
      </ol>
      <div v-show="mobile" class="phone">
        <button type="button" class="copy-address" :disabled="!bookmark||copyState==='copying'" @click="copyBookmark">{{ t('复制完整书签地址','Copy full bookmark URL','ブックマークのURLをすべてコピー') }}</button>
        <div role="status">
          <span v-if="copyState==='copied'">{{ t('已复制。请粘贴到书签的网址栏。','Copied. Paste it into the bookmark’s URL field.','コピーしました。ブックマークのURL欄に貼り付けてください。') }}</span>
          <span v-else-if="copyState==='manual'">{{ t('无法自动复制。请全选下方地址并复制。','Couldn’t copy automatically. Select and copy the full URL below.','自動でコピーできませんでした。下のURLをすべて選択してコピーしてください。') }}</span>
        </div>
        <details ref="manualCopy">
          <summary>{{ t('手动复制书签地址','Copy the URL manually','URLを手動でコピー') }}</summary>
          <textarea ref="address" readonly rows="3" spellcheck="false" :value="bookmark" :aria-label="t('完整书签地址','Full bookmark URL','ブックマークのURL全文')"></textarea>
          <button type="button" @click="selectAddress">{{ t('全选地址','Select full URL','URLをすべて選択') }}</button>
        </details>
        <ol>
          <li>{{ t('在安卓 Chrome 或同类浏览器中收藏任意网页，编辑书签并命名为','In Chrome or a similar Android browser, bookmark any page. Edit the bookmark and name it','Android版Chromeなどで任意のページをブックマークし、名前を') }} <b>BoxExport</b>{{ t('。已有此书签可直接编辑。','. If you already have one, edit it instead.','に変更します。すでにある場合はそのまま編集できます。') }}</li>
          <li>{{ t('把书签网址全部替换为复制的地址，确认以 javascript: 开头后保存。','Replace the entire bookmark URL with the copied text. Check that it starts with javascript: and save.','URL欄をコピーした内容ですべて置き換え、先頭が javascript: であることを確認して保存します。') }}</li>
          <li>{{ t('回到同一浏览器中有存档的游戏页，在地址栏输入','Return to the game tab with your save in the same browser. In the address bar type','同じブラウザでセーブデータのあるゲーム画面に戻り、アドレスバーに') }} <b>BoxExport</b>{{ t('，点带星标的书签建议。',', then tap the starred bookmark suggestion.','と入力して、星印の付いたブックマーク候補をタップします。') }}
            <strong>★ BoxExport</strong>
            {{ t('不要点搜索，也不要从书签列表打开。','Avoid the search result and the bookmarks menu.','検索結果やブックマーク一覧からは開かないでください。') }}</li>
          <li>{{ t('下载 pokecatch-box.json 后回到本页导入，核对数量再确认。','After pokecatch-box.json downloads, import it here and check the count before confirming.','pokecatch-box.json のダウンロード後、このページに戻って取り込み、匹数を確認して確定します。') }}</li>
        </ol>
        <p>{{ t('iOS 尚未验证。也可以用电脑导出，再将文件传到手机导入。','iOS is untested. You can also export on a computer and transfer the file to your phone.','iOSでの動作は未確認です。パソコンで書き出したファイルをスマホに転送して取り込むこともできます。') }}</p>
      </div>

      <p>{{ t('旧书签无法区分辅助位和普通寄放，也不含待换目标。用到这些功能时，请替换书签并重新导出。',
        'Older bookmarks omit pending requests and cannot identify Day Care helpers. Replace the bookmark and export again if you use these features.',
        '旧ブックマークではサポート枠と通常の預け入れを区別できず、交換待ちの情報もありません。利用する場合はブックマークを更新し、再度書き出してください。') }}</p>
      <small>{{ t('只读书签提取自有宝可梦、派遣与寄养、辅助位取回状态、待换异色目标、普通与异色图鉴显示状态、异色登记、自动换人、地区连接、精英通关和奖励、地下进度及本机加密的跨日材料或有限趟数的出发数据、工厂占用。文件请勿分享。本站备份不含出发数据，不能恢复游戏存档。','The read-only bookmark exports owned Pokémon, assignments, Day Care and helper availability, pending Shiny requests, normal and Shiny Pokédex display states, Shiny Dex entries, auto-switch, region link, Elite clears and rewards, Underground progress and encrypted inputs for this browser or a limited trip reserve, and Factory occupancy. Keep this file private. Site backups exclude trip inputs and cannot restore a game save.','読み取り専用のブックマークで、所持ポケモン、派遣・預け入れ、サポート枠の引き取り可否、交換待ちの色違い、通常色と色違いの図鑑表示、色違いの登録状況、自動交代、地方の連携、エリートのクリア状況と報酬、地下通路の進行状況と端末用の暗号化データまたは回数限定の派遣データ、工場への参加状況を書き出します。ファイルは共有しないでください。当サイトのバックアップには出発データが含まれず、ゲームのセーブデータも復元できません。') }}</small>

    </details>
    <details v-if="!preview">
      <summary>{{ t('已有 JSON 或无法使用书签','Paste JSON or import without a bookmark','JSONを貼り付ける場合・ブックマークが使えない場合') }}</summary>
      <p>{{ t('在游戏页打开开发者工具，在「应用 → 本地存储 → 游戏域名」找到 gachamon-save-v1。复制它的值，粘贴到下方并读取。请勿将存档发给他人。','In the game tab, open Developer Tools → Application → Local Storage → game origin. Copy the value of gachamon-save-v1 and paste below. Keep your save private.','ゲーム画面で開発者ツールを開き、「アプリケーション → ローカル ストレージ → ゲームのドメイン」にある gachamon-save-v1 の値をコピーして下に貼り付け、読み込んでください。セーブデータは他人に渡さないでください。') }}</p>
      <textarea v-model="raw" spellcheck="false" autocomplete="off" :aria-label="t('Box 或游戏存档 JSON','Box or game save JSON','ボックスまたはセーブデータのJSON')" :placeholder="t('粘贴 Box 或游戏存档 JSON','Paste Box or game save JSON','ボックスまたはセーブデータのJSONを貼り付け')"></textarea>
      <button :disabled="!raw.trim()" @click="inspect(raw)">{{ t('读取并预览','Preview import','読み込んで確認') }}</button>
    </details>
    <template v-if="box&&!preview">
      <div class="bar search">
        <input type="search" v-model="query" :aria-label="t('搜索收藏','Search collection','手持ちを検索')" :placeholder="t('搜索中文名、英文名或编号','Search by name or number','名前または図鑑番号で検索')"/>
        <select v-model="filter" :aria-label="t('筛选收藏','Filter collection','手持ちを絞り込む')">
          <option value="all">{{ t('全部','All','すべて') }}</option><option value="shiny">{{ t('异色','Shiny','色違い') }}</option>
          <option value="tower">{{ t('对战塔首层可上阵','Tower floor 1 eligible','バトルタワー1階に参加可能') }}</option><option value="under">{{ t('地下通道','Underground','地下通路') }}</option>
          <option value="daycare">{{ t('培育屋','Day Care','育て屋') }}</option>
        </select>
        <b role="status">{{ count(list.length) }} / {{ count(saved.length) }}</b>
      </div>
      <p v-if="!list.length">{{ t('没有匹配的宝可梦，试试其他名称或筛选条件。','No matches. Try a different name or filter.','該当するポケモンがいません。別の名前や条件をお試しください。') }}</p>
      <div class="collection" role="list" :aria-label="t('我的收藏','My collection','手持ちのポケモン')">
        <TrainingCard v-for="{m,i} in list.slice(0,limit)" :key="i" :member="m" :name="pokeName(m.id)" compact role="listitem">
          <small v-if="m.lay" class="location">{{ t('产蛋位 · 可取回','Egg slot · Collect first','産卵枠・引き取り可') }}</small>
          <small v-else-if="m.support" class="location">{{ m.support==='ready'?t('辅助位 · 可取回','Helper · Collect first','サポート・引き取り可'):
            m.support==='locked'?t('辅助位 · 锁定中','Helper · Locked','サポート・ロック中'):t('辅助位 · 待确认','Helper · Unverified','サポート・未確認') }}</small>
          <small v-else-if="m.source!=='box'" class="location">{{ m.source==='under'?t('地下通道','Underground','地下通路'):t('培育屋','Day Care','育て屋') }}</small>
        </TrainingCard>
      </div>
      <button v-if="list.length>limit" class="more" @click="limit+=48">{{ t('显示更多','Show more','もっと見る') }}</button>
    </template>
  </div>
</template>

<style scoped>
.support-note{padding:10px 14px;border-left:3px solid var(--accent);background:var(--soft);overflow-wrap:anywhere}
.instructions p{overflow-wrap:anywhere}
.box-tool {--line:var(--pc-border);--soft:color-mix(in srgb,#1f91c6 7%,var(--pc-surface));margin:20px auto;font-size:15px;line-height:1.6}
.box-tool p {line-height:1.65;margin:12px 0}
.box-tool :is(button,input,select,textarea),.box-tool .bookmark,.box-tool .cta {border:1px solid var(--line);padding:7px 13px;min-height:38px;max-width:100%;background:var(--pc-surface);color:inherit;font:inherit;border-radius:8px;text-decoration:none}
.box-tool select {appearance:auto}
.box-tool textarea {display:block;width:100%;margin-bottom:10px}
.box-tool button,.box-tool summary,.box-tool .cta,.box-tool .bookmark {font-weight:650;cursor:pointer}
.box-tool .bookmark {display:inline-block;border:2px dashed currentColor;cursor:grab;color:var(--accent);margin:4px}
.device {display:flex;gap:4px;flex-wrap:wrap;margin:12px 0}
.device button {flex:1 1 100px;max-width:170px}
.device button[aria-pressed=true] {background:var(--accent);color:var(--pc-surface);border-color:var(--accent)}
.phone {overflow-wrap:anywhere}
.phone .copy-address {min-height:44px;background:#ffda71;color:#193552;border-color:#ffda71}
.phone [role=status] {color:var(--accent);font-weight:650;font-size:14px}
.phone [role=status]:not(:empty) {margin-top:6px}
.phone details {background:var(--pc-surface);padding:8px 12px;margin:8px 0}
.phone textarea {font:13px/1.5 monospace;overflow-wrap:anywhere;resize:vertical}
.phone strong {display:block;width:fit-content;color:var(--accent);background:var(--pc-surface);padding:4px 12px;border-left:3px solid currentColor;margin:6px 0}
.phone p {font-size:13px;color:var(--vp-c-text-2)}
.box-tool .clear {color:var(--vp-c-danger-1);margin-left:auto}
.box-tool button:hover {border-color:var(--vp-c-brand-1)}
.box-tool button:disabled {opacity:.5}
.box-tool :is(a,button,summary,input,select,textarea):focus-visible {outline:2px solid var(--accent);outline-offset:3px}
.box-tool .summary {display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-radius:14px;padding:18px 22px 21px;background:linear-gradient(120deg,#12385c,#176386);color:white;box-shadow:inset 0 -4px #10285055;scroll-margin-top:130px;font-variant-numeric:tabular-nums}
.summary:focus {outline:none}
.summary + .box-bookmark-version {margin-top:8px}
.summary :is(.cta,button):focus-visible {outline-color:white}
.summary .intro {display:block;font-size:20px;margin-bottom:4px}
.summary .state {display:inline-block;vertical-align:4px;background:#c8f6df;color:#075242;padding:2px 8px;font-size:13px;font-weight:750;border-radius:6px;margin-right:9px}
.summary.pending .state {background:#ffeaad;color:#573715}
.summary strong {font:800 32px/1.2 system-ui;color:#fff}
.figures {display:flex;flex-wrap:wrap;gap:4px 18px;font-size:14px;color:#e2f4ff;margin-top:6px}
.figures b {color:white;margin-left:3px}
.figures span:first-child {color:#ffe39a}
.box-tool .privacy {color:var(--vp-c-text-2);font-size:13px}
.dex-links {display:flex;align-items:baseline;gap:4px 18px;flex-wrap:wrap;font-size:14px;color:var(--vp-c-text-2)}
.dex-links a {color:var(--accent);font-weight:650}
.box-tool .feedback {font-weight:650;color:var(--pc-warn)}
.box-tool :is(a,button).cta {background:#ffda71;color:#193552;border-color:#ffda71;box-shadow:0 3px #be8430;text-align:center}
.dispatch,details {background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:13px 16px;margin:12px 0}
.box-tool details summary {margin:0;line-height:1.55;color:var(--accent)}
.box-tool details[open] summary {margin-bottom:8px}
.box-tool .heading a {color:var(--accent);font-weight:650}
.preview {border-color:var(--accent)}
.heading {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px}
.preview .bar {margin:13px 0 3px}
.dispatch dl {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:8px;margin:8px 0}
.dispatch dl div {background:var(--pc-surface);border-radius:7px;padding:8px 12px}
.dispatch dt {font-size:13px;color:var(--vp-c-text-2)}
.dispatch dd {margin:0;font-weight:650}
.dispatch p {font-size:14px;margin:6px 0}
.bar {display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:10px 0}
.search {margin-top:22px}
.search input {flex:1 1 190px;min-width:0}
.collection {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(137px,45%),1fr));gap:10px}
.collection .training-card {border-bottom:3px solid var(--ps-accent);border-radius:12px;padding:8px 5px}
.location {margin-top:5px;font-weight:650;font-size:12px;color:var(--vp-c-brand-1)}
.seed-export {padding:10px 14px;border-inline-start:4px solid var(--vp-c-brand-1);background:var(--vp-c-brand-soft);border-radius:6px;line-height:1.6}
.seed-export strong {display:block;color:var(--vp-c-brand-1)}
.more {display:block;margin:15px auto}
@media(max-width:650px){
  .box-tool .summary {padding:15px 14px 19px;font-size:14px}
  .summary .intro {font-size:18px}
  .summary .cta {width:100%}
  .phone .copy-address {width:100%}
  .figures {gap:3px 12px;font-size:13px}
  .bar {gap:7px}
  .box-tool .bar button {padding-inline:9px;font-size:14px}
  .bar select {min-width:0}
  .search input {flex-basis:100%}
  .dispatch,details {padding:11px 12px}
}
</style>
