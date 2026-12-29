import {onMounted,onUnmounted,ref,watch} from 'vue';
import {boxKey} from '../box.mjs';
import {version,reportAlgorithm} from './request.mjs';
import {openPlans,plans,limit} from './planStore.mjs';

const settingsKey='pokecatch-guide:box-settings';
const sessions=new WeakMap();

// An actual dispatch and the player's selections belong to the imported Box.
// Only calculated reports depend on the rules/build. Keep reading the old
// shared scope until the next settings write, without rewriting the import.
function settingsFor(storage,revision){
  const saved=JSON.parse(storage.getItem(settingsKey));
  if(!saved)return {};
  if(saved.revision===revision)return saved.fields;
  if(saved.scope){
    const [format,,id]=JSON.parse(saved.scope);
    if(format==='plans-1'&&id===revision)return saved.fields;
  }
  return {};
}

// importId belongs to this browser only. Old imported Boxes have no ID and
// stay on revision 1 until the next confirmed import. Never rewrite on read.
function loadSettings(state){
  state.settings.clear();
  state.reports.clear();
  try{
    const storage=window.localStorage;
    const raw=storage?.getItem(boxKey);
    state.revision=raw?(JSON.parse(raw).importId??1):state.revision+1;
    state.hasBox=!!raw;
    if(!raw)return;
    state.settings=new Map(Object.entries(settingsFor(storage,state.revision)));
  }catch{
    state.unavailable.value=true;
  }
}
function session(){
  let state=sessions.get(window);
  if(!state){
    state={revision:0,settings:new Map(),reports:new Map(),unavailable:ref(false)};
    sessions.set(window,state);
    loadSettings(state);
    window.addEventListener(boxKey,()=>{
      loadSettings(state);
      try{window.localStorage?.removeItem(settingsKey);}
      catch{state.unavailable.value=true;}
      access(state,db=>plans(db,null));
    });
    window.addEventListener('storage',event=>{
      if(event.key===boxKey||event.key===null)loadSettings(state);
    });
  }
  return state;
}
async function access(state,fn){
  try{
    state.db??=openPlans(window.indexedDB);
    return await fn(await state.db);
  }catch{
    // Some private sessions disallow IndexedDB or run out of space.
    state.unavailable.value=true;
  }
}
export const storageWarning=()=>typeof window==='undefined'?ref(false):session().unavailable;
export const boxRevision=()=>session().revision;
export const readSetting=key=>typeof window==='undefined'?undefined:session().settings.get(key);
export function saveSetting(key,value,accept){
  const state=session();
  if(state.hasBox)try{
    // Merge just this field so another tab's unrelated choices survive.
    const storage=window.localStorage;
    const fields=settingsFor(storage,state.revision);
    if(accept && !accept(fields[key]))return false;
    fields[key]=value;
    storage.setItem(settingsKey,JSON.stringify({revision:state.revision,fields}));
  }catch{
    state.unavailable.value=true;
  }
  state.settings.set(key,value);
  return true;
}

// Only opt in for records that are edited as a whole, such as a dispatch log.
// Check the stored field again at commit, even if storage events are delayed.
export function useGuardedSetting(key){
  const initial=readSetting(key),stale=ref(false);
  let snapshot=JSON.stringify(initial);
  function matches(value){
    if(JSON.stringify(value)!==snapshot)stale.value=true;
    return !stale.value;
  }
  function check(event){
    if(event && event.key!==settingsKey && event.key!==null)return;
    const state=session();
    if(!state.hasBox)return;
    try{
      // A queued event can predate our own last write. Read the live value.
      matches(settingsFor(window.localStorage,state.revision)[key]);
    }catch{
      state.unavailable.value=true;
    }
  }
  onMounted(()=>{
    window.addEventListener('storage',check);
    check();
  });
  onUnmounted(()=>window.removeEventListener('storage',check));
  function save(value){
    if(stale.value || !saveSetting(key,value,matches))return false;
    snapshot=JSON.stringify(value);
    return true;
  }
  return {initial,stale,save};
}

export function rememberFields(mode,fields){
  // Hydrate VitePress's default public guide before applying local choices.
  onMounted(()=>{
    for(const [name,field] of Object.entries(fields)){
      const key=mode+'/'+name;
      const last=readSetting(key);
      if(last!==undefined)field.value=last;
      watch(field,value=>saveSetting(key,value),{flush:'sync'});
    }
  });
}

function reportScope(state,mode){
  return state.hasBox?JSON.stringify(['plans-1',version,state.revision,reportAlgorithm(mode)]):null;
}
export function findReport(mode,key){
  return session().reports.get(mode)?.get(key);
}
export async function storedReport(mode,key){
  const state=session(),scope=reportScope(state,mode);
  if(!scope)return;
  const row=await access(state,db=>plans(db,mode));
  if(scope!==reportScope(state,mode)||row?.scope!==scope)return;
  const result=row.entries.find(e=>e.key===key)?.report;
  if(result?.revision===state.revision&&['complete','partial'].includes(result.status))return result;
}
export function keepReport(mode,key,report){
  const state=session(),{reports}=state,scope=reportScope(state,mode);
  if(!reports.has(mode))reports.set(mode,new Map());
  const entries=reports.get(mode);
  entries.delete(key);
  entries.set(key,report);
  if(entries.size>limit)entries.delete(entries.keys().next().value);
  if(scope&&report.revision===state.revision){
    return access(state,db=>scope===reportScope(state,mode)&&plans(db,mode,{scope,key,report}));
  }
}
