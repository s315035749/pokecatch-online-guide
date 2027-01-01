import {marker,denied,replaceDays,deviceImport,withBoxWrite} from './ugSeedDays.mjs';
import {computed,onBeforeUnmount,onMounted,shallowRef,ref} from 'vue';
import {boxKey,readBox,storeBox,boxMembers} from './box.mjs';
import {useLocale} from './i18n';
import {boxRevision} from './boxTeam/session';

export function useBox(){
  const {t}=useLocale();
  const box=shallowRef(null),error=ref(''),revision=ref(0);
  const members=computed(()=>box.value?boxMembers(box.value):[]);
  function refresh(){
    revision.value=boxRevision();
    try{
      box.value=readBox();
      error.value='';
    }catch{
      box.value=null;
      error.value=t('无法读取本机 Box，请检查浏览器存储权限或重新导入。','Cannot read My Box. Check site storage or import again.','マイボックスを読み込めません。保存権限を確認するか再度読み込んでください。');
    }
  }
  function changed(event){
    if(event.key===boxKey||event.key===null)refresh();
  }
  const storedId=()=>{
    const raw=localStorage.getItem(boxKey);
    if(!raw)return 0;
    try{return JSON.parse(raw)?.importId??1;}
    catch{return 0;} // A corrupt entry can still be replaced or cleared.
  };
  async function save(next,expected=box.value?revision.value:0){
    try{
      return await withBoxWrite(locked=>commit(next,expected,locked));
    }catch(e){
      error.value=e.message==='REIMPORT'
        ?t('该文件已导入或早于上次导出。请使用新导出的文件。','Already imported or older. Use a fresh export.','取込済みか古いファイルです。新しく書き出してください。')
        :e.message==='STALE'?t('其他页面已更新 Box，请重新选择文件。','My Box changed in another tab. Select the file again.','別のタブで更新されました。ファイルを選び直してください。')
        :t('写入失败，请检查本机存储权限和剩余空间。','Could not save. Check storage permissions and space.','保存できません。保存権限と空き容量を確認してください。');
      return false;
    }
  }
  async function commit(next,expected,locked){
    if(storedId()!==expected)throw new RangeError('STALE');
    const id=Math.max(Date.now(),boxRevision()+1);
    let secret,issue;
    try{
      secret=await deviceImport(next,id,locked);
    }catch(e){
      if(e.message==='REIMPORT')throw e;
      issue=['EXPIRED','VERSION','PAIR'].includes(e.message)?e.message:
        e instanceof RangeError?'INVALID':'CAPACITY';
    }
    if(storedId()!==expected)throw new RangeError('STALE');
    if(next)storeBox(localStorage,secret?{...next,deviceGrant:secret.grant}:
      issue?{...next,undergroundSeedIssue:issue}:next,id);
    else localStorage.removeItem(boxKey);
    // New revisions cannot see a prior Box's reserve, including on quota failure.
    try{
      localStorage.removeItem(marker);
      localStorage.removeItem(denied);
      const current=()=>next?JSON.parse(localStorage.getItem(boxKey))?.importId===id:!localStorage.getItem(boxKey);
      if(await replaceDays(next,id,current,secret)&&current())localStorage.setItem(marker,String(id));
    }catch{
      // Report optional storage failure only when the player requests a new day.
      if(next?.undergroundReserve||secret){
        try{localStorage.setItem(denied,String(id));}
        catch{ /* The ordinary Box is already saved. */ }
      }
    }
    // The storage event is only delivered to other documents. Notify local
    // consumers even if a second import contains byte-for-byte identical data.
    window.dispatchEvent(new Event(boxKey));
    return true;
  }
  onMounted(()=>{
    refresh();
    window.addEventListener('storage',changed);
    window.addEventListener(boxKey,refresh);
  });
  onBeforeUnmount(()=>{
    window.removeEventListener('storage',changed);
    window.removeEventListener(boxKey,refresh);
  });
  return {box,members,error,revision,save};
}
