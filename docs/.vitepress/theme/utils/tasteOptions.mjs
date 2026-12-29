import rules from '../../data/box-rules.json' with {type:'json'};
import {tasteBoost} from './winStats.mjs';
import {tastePenalty} from './winModes.mjs';

const {max,cap,dislike,linear}=rules.taste;
const roundPoints=value=>Math.round(value*1e6)/1e6;

// Match the game's panel only at the display boundary. The worker gets up/h.
const gamePercent=boost=>Math.round(Math.round(boost*1e6)/1000)/10;
export const displayedBoost=points=>gamePercent(tasteBoost(points));
export const tasteDecrease=m=>gamePercent(m.up?dislike:(m.penaltyPct??20)/100);
export const tastePercent=(m,key)=>m.up?displayedBoost(m.up[key]):gamePercent((m.tastePct??20)/100);
export function tasteParts(m,statName){
  const keys=m.up?Object.keys(m.up).sort((a,b)=>m.up[b]-m.up[a]):m.taste?[m.taste]:[];
  const values=keys.map(key=>statName(key)+' +'+tastePercent(m,key)+'%');
  const hate=m.up?m.h:m.taste&&(m.penalty??tastePenalty[m.taste]);
  if(hate)values.push(statName(hate)+' −'+tasteDecrease(m)+'%');
  return values;
}
export const tasteText=(m,statName)=>tasteParts(m,statName).join(' / ');

// Two stored points can each round up by half a millionth. Use the
// steepest slope of the game's curve to bound the possible excess.
const roundingSlack=cap*(2-linear)/max*1e-6;
export function overTasteCap(m){
  return !!m.up&&Object.values(m.up).reduce((sum,n)=>sum+tasteBoost(n),0)>cap+roundingSlack;
}

function pointsFor(boost){
  let lo=0,hi=max;
  for(let i=0;i<50;i++){
    const mid=(lo+hi)/2;
    if(tasteBoost(mid)<boost)lo=mid;
    else hi=mid;
  }
  return (lo+hi)/2;
}

// A fresh favorite starts at +10%. One uninterrupted change of flavor
// decays the original boost from its starting value, not the last rounded step.
const initial=roundPoints(pointsFor(0.1));
export const singleLevels=Array.from({length:Math.ceil(max-initial)+1},(_,n)=>roundPoints(Math.min(max,initial+n)));
const fullLevel=singleLevels.length-1;
export const splitLevels=singleLevels.map(start=>{
  const count=Math.ceil(start-1e-9),boost=tasteBoost(start);
  const steps=[];
  let second=0;
  // When the first stat reaches zero this is no longer a two-stat choice.
  for(let n=1;n<count;n++){
    const first=pointsFor(boost*(1-n/count)**2);
    second=roundPoints(Math.min(second+1,pointsFor(cap-tasteBoost(first))));
    steps.push([roundPoints(first),second]);
  }
  return steps;
});

// Match raw points, never a rounded label. Box order can be the reverse of
// feeding order. An unlisted combination keeps its original values.
export function tasteSelection(m){
  const keys=m.up?Object.keys(m.up):m.taste?[m.taste]:[];
  const hate=m.up?m.h:m.taste?m.penalty??tastePenalty[m.taste]:'';
  const [a='',b='']=keys;
  if(b){
    for(const [first,second] of [[a,b],[b,a]]){
      for(const [level,steps] of splitLevels.entries()){
        const step=steps.findIndex(([x,y])=>x===m.up[first]&&y===m.up[second]);
        if(step>=0)return {first,second,hate,level,step};
      }
    }
  }
  const level=m.up?singleLevels.indexOf(m.up[a]):(m.tastePct??20)===cap*100?fullLevel:-1;
  return {first:a,second:b,hate,level:b?-1:level,step:-1};
}

export function chooseTaste(m,field,value){
  const current=tasteSelection(m);
  const next={...current,[field]:value};
  const {first,second}=next;
  const result={...m};
  if(value===current[field])return result;
  if(first&&(first===second||first===next.hate||second&&second===next.hate))
    throw new RangeError('Choose distinct taste stats');
  // Changing a stat name or dislike leaves all imported amounts untouched.
  if(field==='hate'||((field==='first'||field==='second')&&value&&current[field])){
    if(m.up){
      result.up=Object.fromEntries(Object.entries(m.up).map(([k,n])=>[k===current.first?first:second,n]));
      result.h=next.hate;
      if(m.taste){
        result.taste=m.taste===current.first?first:second;
        result.penalty=next.hate;
      }
    }else{
      result.taste=first;
      result.penalty=next.hate;
    }
    return result;
  }
  for(const key of ['up','h','tastePct','penalty','penaltyPct','tasteEdits'])delete result[key];
  result.taste='';
  if(!first)return result;
  // A custom import has no known starting level. Never silently replace
  // that amount with a full boost when switching to a new flavor.
  if(field==='second'&&current.level===-1){
    if(second)throw new RangeError('Select the starting level first');
    result.up={[first]:m.up[first]};
    result.h=next.hate;
    return result;
  }
  const level=current.first&&next.level>=0?next.level:fullLevel;
  result.h=current.first?next.hate:next.hate||tastePenalty[first];
  if(second){
    const levels=splitLevels[level];
    const [x,y]=levels[Math.min(levels.length-1,Math.max(0,next.step))];
    result.up={[first]:x,[second]:y};
  }else result.up={[first]:singleLevels[level]};
  return result;
}
