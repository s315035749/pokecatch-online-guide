import {marker,denied,replaceDays} from './ugSeedDays.mjs';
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
      error.value=t('无法读取本机 Box，请检查浏览器存储权限或重新导入。','Cannot read My Box. Check site storage or import again.');
    }
  }
  function changed(event){
    if(event.key===boxKey||event.key===null)refresh();
  }
  async function save(next){
    const id=Math.max(Date.now(),boxRevision()+1);
    try{
      if(next)storeBox(localStorage,next,id);
      else localStorage.removeItem(boxKey);
    }catch{
      error.value=t('写入失败，请检查本机存储权限和剩余空间。','Could not save. Check storage permissions and space.');
      return false;
    }
    // New revisions cannot see a prior Box's reserve, including on quota failure.
    try{
      localStorage.removeItem(marker);
      localStorage.removeItem(denied);
      const current=()=>next?JSON.parse(localStorage.getItem(boxKey))?.importId===id:!localStorage.getItem(boxKey);
      if(await replaceDays(next,id,current)&&current())localStorage.setItem(marker,String(id));
    }catch{
      // Report optional storage failure only when the player requests a new day.
      if(next?.undergroundReserve){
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
