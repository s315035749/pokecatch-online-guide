import rules from '../../data/box-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import db from '../../data/win-rules.json' with {type:'json'};

export const boxKey='pokecatch-guide:box:v1';

// Also runs inside the user's game tab as a bookmark. Keep it self-contained.
// A game save never leaves that tab when using the bookmark.
export function pickBox(s){
  const mons=[];
  const stats=['atk','spa','def','spd','spe'];
  function add(m,source){
    const reg=m.reg==='kanto2'?'johto':m.reg||'kanto';
    const up={};
    for(const k of stats)if(m.taste?.up?.[k])up[k]=Number(m.taste.up[k]);
    mons.push({id:Number(m.id),level:Number(m.level),rank:Number(m.rank??0),shiny:!!m.shiny,
      source,away:reg===s.link?.to,up,h:stats.includes(m.taste?.h)?m.taste.h:'',
      ban:(m.ban??[]).filter(k=>/^[a-z0-9-]+$/.test(k)&&typeof k==='string')});
  }
  for(const m of s.mons)add(m,'box');
  for(const slot of s.under?.slots??[])for(const m of slot.mons??[])add(m,'under');
  for(const item of s.pension?.mons??[])add(item.mon,'daycare');
  const shinyDex=Object.keys(s.dex??{}).filter(id=>s.dex[id]?.shiny).map(Number);
  return {format:'pc-box-1',mons,shinyDex,autoSwitch:s.autoSwitch!==false};
}

function downloadBox(select){
  if(location.origin!=='https://pokecatch-online.app')return alert('请在游戏页使用 / Open the game first');
  const raw=localStorage.getItem('gachamon-save-v1');
  if(!raw)return alert('未找到本机存档 / No local save');
  const file=new Blob([JSON.stringify(select(JSON.parse(raw)))],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(file);
  a.download='pokecatch-box.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export const bookmark='javascript:'+encodeURIComponent('('+downloadBox.toString()+')('+pickBox.toString()+')');

const check=ok=>{if(!ok)throw new RangeError('Invalid Box file');};
const stat=k=>['atk','spa','def','spd','spe'].includes(k);
const int=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
export function parseBox(text){
  const input=JSON.parse(text);
  check(input && Array.isArray(input.mons) && (input.mons.length||input.under?.slots?.length||input.pension?.mons?.length));
  const box=input.format===undefined?pickBox(input):input;
  check(box.format==='pc-box-1'&&Array.isArray(box.shinyDex)&&box.shinyDex.every(Number.isInteger)&&
    typeof box.autoSwitch==='boolean'&&box.mons.length);
  const shinyDex=[...new Set(box.shinyDex.filter(id=>Object.hasOwn(db.stats,id)))];
  const mons=box.mons.map(({id,level,rank,shiny,source,away,up,h,ban})=>{
    check(Number.isInteger(id)&&Object.hasOwn(db.stats,id)&&int(level,100)&&level>0&&int(rank,db.maxRank)&&
      typeof shiny==='boolean'&&typeof away==='boolean'&&['box','under','daycare'].includes(source)&&
      (h===''||stat(h))&&up&&typeof up==='object'&&!Array.isArray(up)&&
      Object.keys(up).length<=rules.taste.raised&&
      Object.entries(up).every(([k,v])=>stat(k)&&k!==h&&Number.isFinite(v)&&v>0&&v<=rules.taste.max)&&
      Array.isArray(ban)&&ban.every(k=>typeof k==='string'&&Object.hasOwn(db.moves,k)));
    return {id,level,rank,shiny,source,away,up,h,ban:[...new Set(ban)]};
  });
  return {format:box.format,autoSwitch:box.autoSwitch,shinyDex,mons};
}

export function boxMembers(box){
  const got=new Set(box.shinyDex.flatMap(id=>[id,rules.forms[id]]));
  const bonuses={};
  for(const [region,pool] of Object.entries(rules.pools)){
    const n=pool.filter(id=>got.has(id)).length;
    bonuses[region]=Math.floor(n*targets.dexSteps/pool.length)*(targets.dexMax/targets.dexSteps);
  }
  return box.mons.map(m=>({...m,taste:'',shinyBonus:m.shiny?bonuses[rules.regions[m.id]]:0}));
}

export function readBox(){
  const text=localStorage.getItem(boxKey);
  return text===null?null:parseBox(text);
}
