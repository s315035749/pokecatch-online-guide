import {sealDevice} from './ugSeedDevice.mjs';
import {packTrip,encodeTrip} from './ugSeedPack.mjs';
import {expandBoxSave,seedForBox,parisDay,dayMaterial,seedRules,seedSources,deviceSource} from './ugSeedExport.mjs';

// Only record the reason a current seed could not be attached. No player
// input, external scripts, raw exception text or game state in the message.
function downloadBox(select,version,unpack,project,dateKey,material,rules,sources,packTrip,encodeTrip,seal,publicCode){
  function failed(message){
    if(!globalThis.document?.body)return;
    const note=document.createElement('p');
    note.setAttribute('role','status');
    note.textContent=message;
    note.style.cssText='position:fixed;z-index:2147483647;bottom:12px;left:12px;right:12px;background:#fff;color:#812b17;border:1px solid #ba765a;border-radius:8px;padding:12px;font:15px/1.5 system-ui;pointer-events:none';
    document.body.append(note);
    setTimeout(()=>note.remove(),8000);
  }
  if(location.origin!=='https://pokecatch-online.app'||globalThis.window&&window.top!==window)
    return failed('请在游戏主标签页使用 / Open the main game tab');
  function visible(){
    const board=document.querySelector('#screen-underground.active .ug[data-tab="exp"] [data-ug-bays]');
    if(!board)return [];
    return [0,1,2,3].map(i=>{
      const cell=board.querySelector('.ug-bay.idle[data-bay="'+i+'"]');
      return rules.themes.find(key=>cell?.querySelector('.ug-scene.t-'+key));
    });
  }
  function attach(save,box){
    // Version and live cave checks apply only in a browser game context.
    if(!globalThis.window)return;
    try{
      const scripts=Array.from(document.scripts).filter(s=>s.src.startsWith(location.origin+'/bundle/app.'));
      if(!window.BUILD||!scripts.length){box.undergroundSeedIssue='UNAVAILABLE';return;}
      const source=sources.find(s=>s.build===window.BUILD&&scripts[0].src===location.origin+s.script);
      if(scripts.length!==1||!source){
        box.undergroundSeedIssue='VERSION';
        return;
      }
      if(publicCode){
        const now=Date.now();
        const header=project(save,box,dateKey(now),visible,{...rules,...source},()=>null);
        delete header.rows;
        return seal(save.trainer,box,header,publicCode,now)
          .then(value=>{box.undergroundDevice=value;},()=>{box.undergroundSeedIssue='PAIR';});
      }
      const seed=project(save,box,dateKey(Date.now()),visible,{...rules,...source},material);
      box.undergroundSeed=seed;
      if(!seed.shown.length)box.undergroundSeedIssue='SCREEN';
      // Pin the optional finite extension independently of today's rows.
      const first=seed.n+seed.rows.length;
      if(Number.isSafeInteger(first+19)){
        box.undergroundReserve={version:1,game:seed.game,build:seed.build,script:seed.script,first,
          rows:Array.from({length:20},(_,i)=>encodeTrip(packTrip(material(save.trainer,first+i))))};
      }
    }catch(error){
      if(box.undergroundSeed)return; // Optional reserve failed. The daily projection is still valid.
      const known=['LOCKED','BUSY','DATE','COUNTER','DONE','POOL','UNAVAILABLE'];
      box.undergroundSeedIssue=error instanceof RangeError&&known.includes(error.message)?error.message:'UNAVAILABLE';
    }
  }
  try{
    const raw=localStorage.getItem('gachamon-save-v1');
    if(!raw)return failed('未找到本机存档 / No local save');
    const save=unpack(JSON.parse(raw));
    const box=select(save);
    box.bookmarkVersion=version;
    const task=attach(save,box);
    if(task)return task.then(()=>download(box)).catch(failure);
    download(box);
  }catch{failure();}
  function download(box){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(box)],{type:'application/json'}));
    a.download='pokecatch-box.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function failure(){
    failed('导出 Box 失败，请检查存档、存储和下载权限 / Check your save, storage and download permissions');
  }
}

export function createBookmark(pickBox,version,publicCode){
  const args=[pickBox,version,expandBoxSave,seedForBox,parisDay,publicCode?null:dayMaterial,seedRules,publicCode?[deviceSource]:seedSources,
    publicCode?null:packTrip,publicCode?null:encodeTrip,publicCode?sealDevice:null,publicCode||null]
    .map(x=>typeof x==='function'?x.toString():JSON.stringify(x));
  const script='void ('+downloadBox.toString()+')('+args.join(',')+')';
  return 'javascript:'+encodeURIComponent(script.split(/\r?\n/).map(line=>line.trim()).filter(line=>!line.startsWith('//')).join('\n'));
}
