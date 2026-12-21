import {computed,onBeforeUnmount,onMounted,shallowRef,ref} from 'vue';
import {boxKey,readBox,boxMembers} from './box.mjs';
import {useLocale} from './i18n';

export function useBox(){
  const {t}=useLocale();
  const box=shallowRef(null),error=ref('');
  const members=computed(()=>box.value?boxMembers(box.value):[]);
  function refresh(){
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
  function save(next){
    try{
      if(next)localStorage.setItem(boxKey,JSON.stringify(next));
      else localStorage.removeItem(boxKey);
    }catch{
      error.value=t('写入失败，请检查本机存储权限和剩余空间。','Could not save. Check storage permissions and space.');
      return false;
    }
    box.value=next;
    error.value='';
    return true;
  }
  onMounted(()=>{refresh();window.addEventListener('storage',changed);});
  onBeforeUnmount(()=>window.removeEventListener('storage',changed));
  return {box,members,error,save};
}
