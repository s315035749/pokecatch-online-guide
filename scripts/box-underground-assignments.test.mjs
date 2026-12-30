import test from 'node:test';
import assert from 'node:assert/strict';
import {bayAssignments} from '../docs/.vitepress/theme/utils/undergroundBoxAssignments.mjs';
import {themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';

// Array-based reference from the original per-screen search. A tie preserves
// the first predecessor mask, and then the first destination mask.
function reference(roles,screen,available,reserve){
  const rows=Array(1<<screen.length);
  rows[0]={score:0,used:0,picks:[]};
  for(const r of roles){
    if(!(available&(1<<r.index)))continue;
    for(let mask=rows.length-1;mask>=0;mask--){
      const prev=rows[mask];
      if(!prev)continue;
      for(const [i,theme] of screen.entries()){
        const dest=mask|(1<<i),pick=r.best.get(theme);
        if(dest===mask||!pick)continue;
        const score=prev.score+pick.score-reserve*r.mean;
        if(!rows[dest]||score>rows[dest].score){
          rows[dest]={score,used:prev.used|(1<<r.index),picks:[...prev.picks,pick.trip]};
        }
      }
    }
  }
  return rows.slice(1).filter(Boolean).map(row=>({
    ...row,picks:row.picks.sort((a,b)=>screen.indexOf(a.theme)-screen.indexOf(b.theme))
  }));
}

function roster(count,score){
  return Array.from({length:count},(_,index)=>{
    const best=new Map();
    for(const [i,theme] of themeKeys.entries()){
      const value=score(index,i);
      if(value!==undefined)best.set(theme,{trip:{theme,index},score:value});
    }
    const mean=[...best.values()].reduce((x,v)=>x+v.score,0)/best.size;
    return {index,best,mean};
  });
}

test('all dispatch sizes keep the original slot order, reservations and exact tie decisions',()=>{
  const order=['meteor','dark','flooded','hideout'];
  for(const score of [()=>0,()=>1,(i,j)=>((i*19+j*37)%11)/7,
    (i,j)=>1+Number.EPSILON*((i+j)%3),(i,j)=>i%3===j%3?undefined:(i-j)/5]){
    const roles=roster(10,score);
    for(const subset of [roles,roles.filter(x=>x.index%3===0),roles.slice(7)]){
      for(let slots=1;slots<=4;slots++)for(const reserve of [0,1]){
        const screen=order.slice(4-slots);
        for(const mask of [1023,0b1010011000,1<<9,0]){
          const expected=reference(subset,screen,mask,reserve);
          assert.deepEqual(bayAssignments(subset,screen,mask,reserve),expected);
          for(let take=1;take<=slots;take++){
            const best=expected.filter(row=>row.picks.length===take).sort((a,b)=>b.score-a.score)[0];
            assert.deepEqual(bayAssignments(subset,screen,mask,reserve,take),best);
            // Even a common bonus can round two near-equal scores to a tie.
            for(const exact of [0,take]){
              const rank=(score,k)=>k<take?-Infinity:score+.055*k;
              const rows=expected.filter(row=>exact?row.picks.length===exact:row.picks.length>=take);
              const value=r=>rank(r.score,r.picks.length);
              const winner=rows.sort((a,b)=>value(b)-value(a))[0];
              assert.deepEqual(bayAssignments(subset,screen,mask,reserve,exact,rank),winner);
            }
          }
        }
      }
    }
  }
});
