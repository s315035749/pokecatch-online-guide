import test from 'node:test';
import assert from 'node:assert/strict';
import {supportsLoot} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {borrowKey,manualBorrowKey,reportAlgorithm} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {openRequest,recommendationReport} from '../docs/.vitepress/theme/utils/boxTeam/openMoves.mjs';

test('underground accepts the verified 0.6.342 build and exact start table only',()=>{
  const combat={version:'0.6.342',build:'89eb0ac82c',sha256:'9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'};
  const underground={starts:[1,25,50,75,100,150],guard:10};
  const data={...combat,underground};
  assert(supportsLoot(data,combat));
  assert(!supportsLoot(data,{...combat,sha256:combat.sha256.slice(0,-1)+'a'}));
  assert(!supportsLoot({...data,build:'2211e63b0a'},combat));
  assert(!supportsLoot({...data,underground:{...underground,starts:underground.starts.slice(0,-1)}},combat));
  assert(!supportsLoot({...data,underground:{...underground,guard:9}},combat));
});

test('underground loot accepts the checked hotfix only with its matching build and digest',()=>{
  const combat={version:'0.6.35',build:'4683d5b759',sha256:'443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682'};
  const data={...combat,underground:{starts:[1,25,50,75,100,150],guard:10}};
  assert(supportsLoot(data,combat));
  assert(!supportsLoot(data,{...combat,sha256:combat.sha256.slice(0,-1)+'0'}));
});

test('depth and goals use a distinct cache namespace and resolve moves on each reachable branch',()=>{
  assert.equal(reportAlgorithm('underground'),'under-12-dynamic-3');
  assert.equal(borrowKey,'borrow-friends-30-branches-3/loan-hp-0351');
  assert.equal(manualBorrowKey,'borrow-multi-2/loan-hp-0351');
  const held={protected:true,order:['1:0'],bans:[['tackle']]};
  const box={format:'pc-box-1',mons:[{ban:['tackle']},{ban:['ember']},{ban:['bite']}]};
  const request={box,revision:1,mode:'underground',context:{undergroundResume:{trips:[held]}}};
  assert.deepEqual(openRequest(request).box.mons.map(m=>m.ban),[['tackle'],[],[]]);
  const trip=()=>({order:['1:1','loan:1:a:b','1:2'],loan:{ban:['roar']},changes:[{key:'1:2',disable:['bite']}]});
  const first=trip(),second=trip();
  const report={income:{trips:[held],branches:{nodes:{'':{trips:[held]},'10,11':{trips:[first]}}}},
    easy:{trips:[],branches:{byWave:[{'11':{trips:[second]}}]}}};
  recommendationReport(request,report);
  for(const t of [first,second])assert.deepEqual(t.bans,[[],['roar'],['bite']]);
  assert.deepEqual(held.bans,[['tackle']]);
  assert.deepEqual(box.mons.map(m=>m.ban),[['tackle'],['ember'],['bite']]);
});
