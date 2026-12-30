import test from 'node:test';
import assert from 'node:assert/strict';
import {projectBranches,projectionBook} from '../docs/.vitepress/theme/utils/undergroundBoxProjection.mjs';
import {price} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';
import {marginal} from '../docs/.vitepress/theme/utils/undergroundBoxMidnight.mjs';

const trip=(theme,minutes,extra={})=>({
  theme,order:[theme],trials:minutes.length,terminal:{1:minutes.length},
  clock:Float64Array.from(minutes,m=>m*60000*1024+1),...extra
});
const endpoint=t=>({eq:t.fb??1,candy:t.fb??1,geodes:[0,0,0,0,0],geodeEq:0,shards:0,scores:[t.fb??1]});
function quote(waves,book,remaining=1440,paid=true){
  const graph={layers:waves.map((trips,i)=>[{ways:1,sent:trips,parents:i?[0]:[]}]),decisions:waves.map(t=>[t])};
  return projectBranches({branches:{},count:waves.flat().length},remaining,endpoint,graph,paid,book);
}

test('only the whole ordered wave duration is reusable across owner and reward changes',()=>{
  const a=trip('dark',[1,8,2,6,4,1,3,2]),b=trip('volcanic',[1,6,5,8,7,2,5,2]);
  const book=projectionBook();
  const initial=quote([[a,b]],book);
  assert.equal(book.durations.size,1);
  const guest={...structuredClone(a),order:['loan:1'],loan:{owner:'assumed_1'},fb:1.03};
  const copy=quote([[guest,structuredClone(b)]],book);
  assert.equal(book.durations.size,1);
  assert.deepEqual(copy,quote([[guest,b]]));
  assert.equal(copy.minutes,initial.minutes);
  assert.notEqual(copy.full.candy,initial.full.candy);
  assert.equal(copy.borrowed,1);
  assert.equal(initial.borrowed,0);
  const changed=structuredClone(a);
  changed.clock[3]+=15*60000*1024;
  const after=quote([[changed,b]],book);
  assert.deepEqual(after,quote([[changed,b]]));
  assert.notEqual(after.minutes,initial.minutes);
  assert.equal(book.durations.size,2);
  const reverse=quote([[b,a]],book);
  assert.deepEqual(reverse,quote([[b,a]]));
  assert.notEqual(reverse.minutes,initial.minutes);
  const shifted=quote([[trip('crystal',Array(8).fill(1))],[a,b]],book);
  assert.deepEqual(shifted,quote([[trip('crystal',Array(8).fill(1))],[a,b]]));
  assert.notEqual(shifted.minutes,1+initial.minutes);
  assert.equal(book.durations.size,5);
});

test('strict payment boundaries and active dispatches never read another wave summary',()=>{
  const a=trip('dark',[719,720]),b=trip('volcanic',[720,720]);
  const book=projectionBook();
  const full=quote([[a],[b]],book,1500);
  const partial=quote([[a],[b]],book,1440,false);
  assert.equal(full.complete,2);
  assert.equal(partial.complete,1);
  assert.deepEqual(partial,quote([[a],[b]],undefined,1440,false));
  assert(partial.scheduled.candy<full.full.candy);
  const locked={...a,protected:true,start:0,end:30};
  assert.deepEqual(quote([[locked]],book),quote([[locked]]));
  assert.notEqual(quote([[locked]],book).minutes,quote([[a]],book).minutes);
});

test('the one-to-four bay fast loop preserves the exact paired sum and grade',()=>{
  const book=projectionBook();
  for(const n of [100,1000,10000]){
    const all=['dark','volcanic','ancient','flooded'].map((name,j)=>
      trip(name,Array.from({length:n},(_,i)=>(1+(i*31+j*7)%173)*700/60000)));
    for(let size=1;size<=4;size++){
      const trips=all.slice(0,size);
      const columns=trips.map((t,i)=>marginal(t,n,i).lengths);
      let sum=0;
      for(let i=0;i<n;i++)sum+=Math.max(...columns.map(c=>c[i]));
      const projected=quote([trips],book);
      assert.equal(projected.minutes,sum/n);
      assert.deepEqual(quote([structuredClone(trips)],book),projected);
    }
  }
  assert.equal(book.durations.size,12);
});

test('dynamic waves reuse only millisecond bounds, even when partly payable',()=>{
  const graph=trips=>({root:0,remaining:trips.length,nodes:new Map([[0,{trips,children:[],offset:0}]])});
  const book={ids:new Map(),waves:new Map(),clockId:projectionBook().id};
  const a=trip('dark',[10,20,30,40]),b={...structuredClone(a),fb:1.03,loan:{owner:'assumed_1'}};
  const run=(t,cache)=>price(graph(t),{},null,25,0,cache,{endpoint});
  const own=run([a],book),borrow=run([b],book);
  assert.equal(book.waves.size,1);
  assert.equal(borrow.today.complete,0.5);
  assert.equal(borrow.expectedLoans,1);
  assert.notEqual(own.today.scheduled.candy,borrow.today.scheduled.candy);
  assert.deepEqual(borrow,run([b]));
  assert.deepEqual(run([a,b],book),run([a,b]));
});
