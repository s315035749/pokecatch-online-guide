import db from '../../data/win-rules.json' with {type:'json'};

export const settings={seed:120500001,runs:100,confirm:{seed:120800001,runs:500},stages:[
  {phase:'screen',seed:120100001,n:8,keep:48},
  {phase:'review',seed:120300001,n:32,keep:20}
]};
export const cacheKey='pokecatch-guide:tower-priority';
export const algorithm=['tower-4',db.version,db.build,db.sha256];
export function towerWeek(now=new Date()){
  const date=new Date(now);
  date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
  return date.toISOString().slice(0,10);
}
export async function cacheId(input,revision,rules=algorithm){
  if(!globalThis.crypto?.subtle)return null;
  const bytes=new TextEncoder().encode(JSON.stringify([rules,revision,input]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
// Modes retain separate storage slots. The algorithm revision invalidates old reports.
const storageKey=limit=>limit?cacheKey+':steps-'+limit:cacheKey;
function validSequence(r,{steps:limit,team,settings}){
  if(r.limit!==limit||!Array.isArray(r.steps)||r.steps.length>limit)return false;
  if(typeof r.entered!=='boolean'||(r.entered?!Number.isFinite(r.base):r.base!==null))return false;
  const complete=r.steps.length===limit;
  if(complete?r.stop!=='complete':!['blocked','exhausted','unstable','no-gain'].includes(r.stop))return false;
  if((r.stop==='blocked')!==(r.steps.length===0&&!r.entered))return false;
  const used=new Set();
  return r.steps.every((p,i)=>{
    if(!Number.isInteger(p.slot)||!team[p.slot]||used.has(p.slot)||!p.up||!Number.isFinite(p.mean))return false;
    used.add(p.slot);
    const source=p.seed===settings.seed?settings:settings.confirm;
    if(!source||p.seed!==source.seed||p.runs!==source.runs)return false;
    if(i===0&&(p.base!==r.base||p.runs!==r.baseRuns))return false;
    if(!r.entered&&i===0)return p.delta===null;
    return Number.isFinite(p.base)&&p.delta>0&&p.delta===Math.round((p.mean-p.base)*p.runs);
  });
}
export function cachedResult(key,input){
  if(!key)return null;
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey(input.steps)));
    if(saved?.key!==key)return null;
    const r=saved.result;
    if(input.steps)return validSequence(r,input)?r:null;
    const valid=rows=>Array.isArray(rows)&&rows.length<=10&&rows.every(p=>
      input.team[p.slot]&&p.up&&Number.isFinite(p.mean)&&(r.entered?p.delta>0:p.delta===null));
    if(!r.skipped||!r.rounds?.length||!valid(r.picks)||!valid(r.unlocks))return null;
    if(r.entered===true){
      if(!Number.isFinite(r.base)||r.unlocks.length||!(r.runs===input.settings.runs||r.runs===input.settings.confirm?.runs))return null;
    }else if(r.entered!==false||r.base!==null||r.picks.length||r.runs!==(r.groups?input.settings.runs:0))return null;
    return r;
  }catch{return null;}
}
export function saveResult(key,result){
  if(!key)return;
  try{localStorage.setItem(storageKey(result.limit),JSON.stringify({key,result}));}
  catch{/* A blocked or full cache must not discard the just-completed report. */}
}
