<script setup>
import BoxBookmarkVersion from './BoxBookmarkVersion.vue';
import {computed,nextTick,onMounted,ref,shallowRef,watch} from 'vue';
import {withBase} from 'vitepress';
import {useLocale} from '../utils/i18n';
import {sideForSimulation} from '../utils/boxTeam/simulation.mjs';
import {bookmark,bookmarkVersion,parseBox,boxMembers,undergroundDepth,undergroundStarts} from '../utils/box.mjs';
import {useBox} from '../utils/useBox';
import {findMembers} from '../utils/winSearch.mjs';
import {towerRoster} from '../utils/winStats.mjs';
import meta from '../../data/meta.json';
import targets from '../../data/win-targets.json';
import index from '../../data/pokemon-index.json';
import PokedexSprite from './PokedexSprite.vue';

const {t,tf,pokeName,regionName,localePath}=useLocale();
const {box,members,error,save}=useBox();
const raw=ref(''),preview=shallowRef(null),notice=ref(''),file=ref(null),summary=ref(null);
const query=ref(''),filter=ref('all'),limit=ref(48);
const mobile=ref(false),copyState=ref(''),manualCopy=ref(null),address=ref(null);
onMounted(()=>{
  mobile.value=window.matchMedia('(max-width: 700px), (pointer: coarse)').matches;
});
function selectAddress(){
  address.value.focus();
  address.value.select();
  address.value.scrollTop=0;
}
async function copyBookmark(){
  copyState.value='copying';
  try{
    await navigator.clipboard.writeText(bookmark);
    copyState.value='copied';
  }catch{
    // Clipboard access may be unavailable or denied. Offer the same URL as the desktop link.
    copyState.value='manual';
    manualCopy.value.open=true;
    selectAddress();
  }
}
const displayed=computed(()=>preview.value?boxMembers(preview.value):members.value);
const tower=computed(()=>towerRoster(displayed.value,1));
const qualified=computed(()=>new Set(tower.value.eligible.map(row=>row.index)));
const shiny=computed(()=>displayed.value.filter(m=>m.shiny).length);
const count=n=>n.toLocaleString('en-US');
const towerLink=computed(()=>withBase(localePath('/tools/win-rate'))+'?mode=tower');
const undergroundLink=computed(()=>withBase(localePath('/guide/underground')));
// Preview the exact snapshot that would be saved. parseBox normalizes an
// unknown destination to absence, while null explicitly means no link.
const snapshot=computed(()=>preview.value??box.value);
const side=computed(()=>sideForSimulation(snapshot.value,'sinnoh'));
const needsInput=computed(()=>side.value===undefined||!snapshot.value.underground);
const inTransit=computed(()=>snapshot.value.mons.filter(m=>m.source==='under').length);
const highestStart=computed(()=>undergroundStarts(snapshot.value.underground).at(-1));
const list=computed(()=>{
  const matches=query.value.trim()?new Set(findMembers(query.value).map(m=>m.id)):null;
  return members.value.map((m,i)=>({m,i})).filter(({m,i})=>
    (!matches||matches.has(m.id))&&(filter.value==='all'||(filter.value==='shiny'?m.shiny:
      filter.value==='tower'?qualified.value.has(i):filter.value===m.source)));
});
watch([query,filter,box],()=>limit.value=48);
watch([box,error],()=>{notice.value='';},{flush:'sync'});
function showSummary(){
  nextTick(()=>summary.value?.focus());
}
async function inspect(input){
  notice.value='';preview.value=null;raw.value='';
  try{
    preview.value=parseBox(typeof input==='string'?input:await input.text());
  }catch{
    notice.value=t('未识别到完整 Box，请检查 JSON 和游戏版本。原有数据未改动。','Invalid or incompatible Box JSON. Your current Box is unchanged.');
  }
  showSummary();
}
function accept(){
  if(save(preview.value)){preview.value=null;query.value='';filter.value='all';}
  else notice.value=error.value;
  showSummary();
}
function clear(){
  if(!confirm(t('清除此浏览器中的 Box 和配队方案？游戏存档不受影响。','Clear My Box and team plans in this browser? Your game save is unaffected.')))return;
  if(save(null)){preview.value=null;notice.value=t('已清除本机 Box。','Local Box cleared.');}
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
          <span class="state">{{ preview?t('预览 · 尚未保存','Preview · Not saved'):t('✓ 已导入','✓ Imported') }}</span> <strong>{{ count(displayed.length) }}</strong> {{ t('只宝可梦','Pokémon') }}
          <div class="figures">
            <span>★ {{ t('异色','Shiny') }} <b>{{ count(shiny) }}</b></span>
            <span>{{ t('对战塔首层可上阵','Tower floor 1 eligible') }} <b>{{ count(qualified.size) }}</b></span>
            <span>{{ t('自动换人','Auto-switch') }} <b>{{ snapshot.autoSwitch?t('开','On'):t('关','Off') }}</b></span>
          </div>
        </template>
        <b v-else-if="notice||error" role="status">{{ notice||error }}</b>
        <template v-else>
          <b class="intro">{{ t('导入收藏，用自己的宝可梦配队','Build teams from your collection') }}</b>
          <div>{{ t('选择游戏导出的 JSON 文件，核对数量后再保存。','Choose your exported JSON file, then check the count before saving.') }}</div>
        </template>
      </div>
      <a v-if="box&&!preview" :href="towerLink" class="cta">{{ t('模拟对战塔','Simulate Tower') }} →</a>
      <button v-else-if="!preview" class="cta" @click="file.click()">{{ error?t('重新导入','Import again'):t('导入 JSON 文件','Import JSON file') }}</button>
      <span v-else-if="box">{{ tf('确认后将替换本机的 {n} 只。','Confirm to replace the {n} Pokémon saved here.',{n:count(members.length)}) }}</span>
    </div>
    <BoxBookmarkVersion v-if="snapshot" :box="snapshot" />
    <p v-if="snapshot && (notice||(!preview&&error))" role="status" class="feedback">{{ notice||error }}</p>
    <p class="privacy">{{ t('精简 Box 和配队方案只保存在此浏览器，不上传存档。每个玩法保留最近 3 组方案，条件相同时可在重开网页后恢复。重新导入或清空 Box 会移除旧方案。','Your reduced Box and team plans stay in this browser. Each mode keeps the last 3 plans for matching settings, even after reopening. Importing again or clearing My Box removes old plans.') }}</p>
    <input ref="file" type="file" accept=".json,application/json" hidden @change="event=>{if(event.target.files.length)inspect(event.target.files[0]);event.target.value=''}"/>
    <div v-if="!preview&&(box||error)" class="bar">
      <button v-if="box" @click="file.click()">{{ t('重新导入','Import again') }}</button>
      <button v-if="box" @click="backup">{{ t('导出 Box','Export Box') }}</button>
      <button class="clear" @click="clear">{{ t('清除本机 Box','Clear local Box') }}</button>
    </div>
    <div v-if="box&&!preview" class="dex-links">
      <a :href="withBase(localePath('/tools/elite-earnings'))">{{ t('劳动所得','Elite Rewards') }} →</a>
      <a :href="withBase(localePath('/guide/shiny-trade'))">{{ t('交换异色','Shiny trades') }} →</a>
      <a :href="withBase(localePath('/reference/pokedex'))">{{ t('图鉴大全','Pokédex') }} →</a>
      <span v-if="!box.dexDisplay?.shiny || !box.eliteProgress">{{ t('旧 Box 可继续使用。要补齐图鉴明暗和精英奖励记录，请更新下方书签，从游戏重新导出并导入。','You can keep using this Box. For full Pokédex shading and Elite reward history, update the bookmark below and import a fresh export from the game.') }}</span>
    </div>
    <small v-if="snapshot?.eliteProgress">{{ t('已读取精英通关和奖励记录。','Elite clears and rewards included.') }}</small>
    <div v-if="snapshot" class="dispatch" :class="{preview}">
      <div class="heading">
        <strong>{{ preview?t('核对地下通道进度','Check Underground progress'):t('地下通道','Underground') }}</strong>
        <a v-if="!preview" :href="undergroundLink">{{ t('前往地下通道','Open Underground') }} →</a>
      </div>
      <dl>
        <div>
          <dt>{{ t('地下配队地区','Underground roster') }}</dt>
          <dd v-if="side===undefined" class="manual">{{ t('未记录，需手选','Not recorded · Select manually') }}</dd>
          <dd v-else>{{ side==='sinnoh'?regionName('sinnoh'):side===null && snapshot.linkTo===null?t('无连接目标','No active link'):t('原有地区','Home side') }}</dd>
        </div>
        <div>
          <dt>{{ t('坑位与最高起层','Bays and highest start') }}</dt>
          <dd v-if="!snapshot.underground" class="manual">{{ t('未记录，需手选两项','Not recorded · Select both manually') }}</dd>
          <dd v-else>{{ tf('{n} 坑 · 最高起层 F{floor}','{n} open · Start up to F{floor}',{n:snapshot.underground.slots,floor:highestStart}) }}</dd>
        </div>
        <div v-if="snapshot.underground?.top!==undefined">
          <dt>{{ t('历史最高 / 当前纪录','All-time best / Current record') }}</dt>
          <dd>{{ undergroundDepth(snapshot.underground) }} / {{ snapshot.underground.best }}</dd>
        </div>
      </dl>
      <p v-if="snapshot.underground && snapshot.underground.top===undefined && highestStart<targets.underground.starts.at(-1)" class="tip">{{ t('这份 Box 只含一项地下纪录。若游戏中可选更高起层，请更新下方书签，从游戏重新导出并导入。','This Box contains only one Underground record. If the game allows a higher start, update the bookmark below and import a fresh export from the game.') }}</p>
      <p v-if="inTransit">{{ tf('导出时有 {n} 只在地下通道派遣中，所有配队模拟均按已归队计算。','On Underground trips at export · {n} Pokémon. All team simulations assume they have returned.',{n:inTransit}) }}</p>
      <p v-if="inTransit&&!snapshot.ownedOnly" class="tip">{{ t('旧版 Box 无法区分借来的队员。仅当导出时地下队伍里有借用成员，才需用下方新书签替换旧书签，回游戏重新导出并导入，以免把借用成员算进自己的队伍。','Older Box files do not identify loans. If a borrowed Pokémon was on a trip at export, replace your old bookmark with the one below, export from the game again and import the new file. Otherwise, keep this Box.') }}</p>
      <p v-if="snapshot.factoryIndices">{{ t('导出时糖果工厂正在进行，配队按本趟结束后计算。','A Candy Factory run was active at export. Teams assume the run has ended.') }}</p>
      <p v-else-if="snapshot.linkTo===undefined">{{ t('旧书签未记录工厂占用，配队按工厂已结束计算。','Older bookmarks omit Factory assignments. Teams assume the run has ended.') }}</p>
      <p v-if="needsInput" class="tip">{{ t('这份 Box 仍可使用。在地下通道切换到「我的 Box」后补选即可。想自动识别？请用下方的新书签替换旧书签，回游戏重新导出，再导入新文件。本站的「导出 Box」只备份已有信息。','You can keep this Box. Select My Box in Underground and fill in the missing settings. For automatic detection, replace your old bookmark with the one below, export again from the game, then import the new file. Export Box here only backs up existing data.') }}</p>
      <div v-if="preview" class="bar">
        <button class="cta" @click="accept">{{ box?t('替换本机 Box','Replace local Box'):t('确认导入','Confirm import') }}</button>
        <button @click="preview=null;showSummary()">{{ t('取消','Cancel') }}</button>
      </div>
    </div>
    <details :open="!box&&!preview" class="instructions">
      <summary>{{ t('从游戏导出 Box 或更新书签','Export from the game or update your bookmark') }}<span v-if="!snapshot"> · v{{ bookmarkVersion }}</span></summary>
      <div class="device" role="group" :aria-label="t('选择导出设备','Choose export device')">
        <button type="button" :aria-pressed="!mobile" @click="mobile=false">{{ t('电脑','Desktop') }}</button>
        <button type="button" :aria-pressed="mobile" @click="mobile=true">{{ t('安卓手机','Android') }}</button>
      </div>
      <ol v-show="!mobile" class="desktop">
        <li>{{ t('在电脑上把这个按钮拖到书签栏。已有旧书签的请先删除，书签不会自动更新。','On desktop, drag this button to your bookmarks bar. Delete any old copy first. Bookmarks do not update automatically.') }}
          <a class="bookmark" draggable="true" :href="bookmark" @click.prevent="notice=t('请拖到书签栏，在游戏页点击该书签。','Drag to the bookmarks bar and click it on the game page.')">{{ t('导出我的 Box','Export My Box') }}</a></li>
        <li>{{ t('打开有存档的 pokecatch-online.app 游戏页，点击刚才的书签，下载 pokecatch-box.json。','Open your game at pokecatch-online.app and click the bookmark to download pokecatch-box.json.') }}</li>
        <li>{{ t('回本页导入文件，核对数量和地下进度后确认。手机也可以导入同一文件。','Import the file here, check the count and Underground progress, then confirm. The same file works on mobile.') }}</li>
      </ol>
      <div v-show="mobile" class="phone">
        <button type="button" class="copy-address" :disabled="copyState==='copying'" @click="copyBookmark">{{ t('复制完整书签地址','Copy full bookmark URL') }}</button>
        <div role="status">
          <span v-if="copyState==='copied'">{{ t('已复制。请粘贴到书签的网址栏。','Copied. Paste it into the bookmark’s URL field.') }}</span>
          <span v-else-if="copyState==='manual'">{{ t('无法自动复制。请全选下方地址并复制。','Couldn’t copy automatically. Select and copy the full URL below.') }}</span>
        </div>
        <details ref="manualCopy">
          <summary>{{ t('手动复制书签地址','Copy the URL manually') }}</summary>
          <textarea ref="address" readonly rows="3" spellcheck="false" :value="bookmark" :aria-label="t('完整书签地址','Full bookmark URL')"></textarea>
          <button type="button" @click="selectAddress">{{ t('全选地址','Select full URL') }}</button>
        </details>
        <ol>
          <li>{{ t('在安卓 Chrome 或同类浏览器中收藏任意网页，编辑书签并命名为','In Chrome or a similar Android browser, bookmark any page. Edit the bookmark and name it') }} <b>BoxExport</b>{{ t('。已有此书签可直接编辑。','. If you already have one, edit it instead.') }}</li>
          <li>{{ t('把书签网址全部替换为复制的地址，确认以 javascript: 开头后保存。','Replace the entire bookmark URL with the copied text. Check that it starts with javascript: and save.') }}</li>
          <li>{{ t('回到同一浏览器中有存档的游戏页，在地址栏输入','Return to the game tab with your save in the same browser. In the address bar type') }} <b>BoxExport</b>{{ t('，点带星标的书签建议。',', then tap the starred bookmark suggestion.') }}
            <strong>★ BoxExport</strong>
            {{ t('不要点搜索，也不要从书签列表打开。','Avoid the search result and the bookmarks menu.') }}</li>
          <li>{{ t('下载 pokecatch-box.json 后回到本页导入，核对数量再确认。','After pokecatch-box.json downloads, import it here and check the count before confirming.') }}</li>
        </ol>
        <p>{{ t('iOS 尚未验证。也可以用电脑导出，再将文件传到手机导入。','iOS is untested. You can also export on a computer and transfer the file to your phone.') }}</p>
      </div>

      <small>{{ t('只读书签提取自有宝可梦、派遣与寄养、普通与异色图鉴显示状态、异色登记、自动换人、地区连接、精英通关和奖励、地下进度及工厂占用。游戏进度变化后请重新导出并导入。Box 文件不能恢复游戏进度。','The read-only bookmark exports owned Pokémon, assignments, Day Care, normal and Shiny Pokédex display states, Shiny Dex entries, auto-switch, region link, Elite clears and rewards, Underground progress and Factory occupancy. Export and import again after your progress changes. The Box file cannot restore game progress.') }}</small>

    </details>
    <details v-if="!preview">
      <summary>{{ t('已有 JSON 或无法使用书签','Paste JSON or import without a bookmark') }}</summary>
      <p>{{ t('在游戏页打开开发者工具，在「应用 → 本地存储 → 游戏域名」找到 gachamon-save-v1。复制它的值，粘贴到下方并读取。请勿将存档发给他人。','In the game tab, open Developer Tools → Application → Local Storage → game origin. Copy the value of gachamon-save-v1 and paste below. Keep your save private.') }}</p>
      <textarea v-model="raw" spellcheck="false" autocomplete="off" :aria-label="t('Box 或游戏存档 JSON','Box or game save JSON')" :placeholder="t('粘贴 Box 或游戏存档 JSON','Paste Box or game save JSON')"></textarea>
      <button :disabled="!raw.trim()" @click="inspect(raw)">{{ t('读取并预览','Preview import') }}</button>
    </details>
    <template v-if="box&&!preview">
      <div class="bar search">
        <input type="search" v-model="query" :aria-label="t('搜索收藏','Search collection')" :placeholder="t('搜索中文名、英文名或编号','Search by name or number')"/>
        <select v-model="filter" :aria-label="t('筛选收藏','Filter collection')">
          <option value="all">{{ t('全部','All') }}</option><option value="shiny">{{ t('异色','Shiny') }}</option>
          <option value="tower">{{ t('对战塔首层可上阵','Tower floor 1 eligible') }}</option><option value="under">{{ t('地下通道','Underground') }}</option>
          <option value="daycare">{{ t('培育屋','Day Care') }}</option>
        </select>
        <b role="status">{{ count(list.length) }} / {{ count(members.length) }}</b>
      </div>
      <p v-if="!list.length">{{ t('没有匹配的宝可梦，试试其他名称或筛选条件。','No matches. Try a different name or filter.') }}</p>
      <div class="collection">
        <article v-for="{m,i} in list.slice(0,limit)" :key="i" :style="{'--tone':meta.types[index[m.id].types[0]].color}">
          <small>Lv.{{ m.level }} · R{{ m.rank }}</small>
          <PokedexSprite :mon-id="m.id" alt=""/>
          <b>{{ pokeName(m.id) }}</b>
          <small v-if="m.shiny" class="gold">★ +{{ m.shinyBonus }}%</small>
          <small v-if="m.source!=='box'">{{ m.source==='under'?t('地下通道','Underground'):t('培育屋','Day Care') }}</small>
        </article>
      </div>
      <button v-if="list.length>limit" class="more" @click="limit+=48">{{ t('显示更多','Show more') }}</button>
    </template>
  </div>
</template>

<style scoped>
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
.manual {color:var(--pc-warn)}
.dispatch p {font-size:14px;margin:6px 0}
.dispatch .tip {border-top:1px solid var(--line);padding-top:8px;margin-top:10px}
.bar {display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:10px 0}
.search {margin-top:22px}
.search input {flex:1 1 190px;min-width:0}
.collection {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(137px,45%),1fr));gap:10px}
article {background:radial-gradient(ellipse at 50% 42%,color-mix(in srgb,var(--tone) 23%,transparent),transparent 65%),var(--pc-surface);text-align:center;border:1px solid var(--line);border-bottom:3px solid var(--tone);border-radius:12px;padding:10px 5px;font-size:14px;overflow-wrap:anywhere}
article small {display:block}
article img {margin:0 auto;width:70px;height:64px;object-fit:contain;image-rendering:pixelated}
.gold {color:var(--pc-warn);font-weight:700}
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
