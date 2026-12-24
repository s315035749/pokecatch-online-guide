import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {editMoves} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {planMoves,advanceMoves,moveRewards} from '../docs/.vitepress/theme/utils/boxTeam/movePolicy.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const setup={revision:7,seed:13001,decisionSeed:23001};
const team=ids=>ids.map((id,i)=>({...defaultMember(id),key:'7:'+i,rank:5,shiny:true,shinyBonus:20,ban:[]}));
const elite={condition:{mode:'elite',target:382,encounter:'zone',tier:0,night:false,autoSwitch:true},team:team([226,303])};
const ug={condition:{mode:'underground',target:'galleries',fromFloor:1,night:false},team:team([409,103,464])};
const candy={...ug,condition:{mode:'candy',target:'dragon',fromFloor:1,date:'2026-12-26',night:false}};
const bloc={...ug,condition:{mode:'bloc',target:143,flavor:'spa',night:false}};
function response({request},result=()=>({win:false,stage:0})){
  const {phase,candidates,seed,runs}=request;
  return {status:'complete',phase,rows:candidates.map(({bans})=>({bans,
    trials:Array.from({length:runs},(_,i)=>({seed:seed+i,exits:0,...result(bans,i)}))}))};
}
function legal(state){
  const {team}=state.row,{candidates}=state.request;
  assert.equal(new Set(candidates.map(x=>JSON.stringify(x.bans))).size,candidates.length);
  for(const {bans} of candidates){
    assert.equal(bans.length,team.length);
    for(const [i,m] of team.entries()){
      if(m.source==='loan')assert.deepEqual(bans[i],m.ban);
      else if(bans[i].length)assert.deepEqual(editMoves(m,{disable:bans[i]})?.ban,bans[i]);
    }
  }
}

test('ordered proposal, legality, strict budget and no imported state across all modes',()=>{
  for(const row of [elite,ug,bloc,candy]){
    const changed=structuredClone(row);
    changed.team.forEach(m=>m.ban=['tackle']);
    const copy=structuredClone(changed),s=planMoves(row,setup);
    assert.deepEqual(planMoves(changed,setup),s);
    assert.deepEqual(changed,copy);
    legal(s);
    const d=advanceMoves(s,response(s));
    legal(d);
    const result=advanceMoves(d,response(d));
    assert.ok(result.spent<=result.upperBound);
    assert.deepEqual(result.bans,row.team.map(()=>[]));
    assert.equal(result.gain.deltas.length,result.runs);
  }
});

test('double with flat or harmful singles gets its own test and both proper subsets',()=>{
  const s=planMoves(elite,setup);
  const trial=(b,i)=>({stage:0,win:i<(b[0].length===2?70:b[0].includes('confuse-ray')?20:40)});
  const pair=['confuse-ray','supersonic'];
  const d=advanceMoves(s,response(s,trial));
  for(const ban of [pair,[],[pair[0]],[pair[1]]])assert.ok(d.request.candidates.some(x=>JSON.stringify(x.bans)===JSON.stringify([ban,[]])));
  const result=advanceMoves(d,response(d,trial));
  assert.deepEqual(result.bans,[pair,[]]);
  assert.equal(result.gain.plus,30);
  assert.equal(result.final[0].key,'7:0');
  assert.equal(result.spent,1100+1000*d.request.candidates.length);
});

test('uncertain increment over one cut keeps the single even if a pair wins the pilot',()=>{
  const s=planMoves(elite,setup);
  const trial=(b,i)=>({stage:0,win:i<(b[0].includes('confuse-ray')?500+b[0].length:20)});
  const d=advanceMoves(s,response(s,trial));
  assert.deepEqual(advanceMoves(d,response(d,trial)).bans,[['confuse-ray'],[]]);
});

test('a locked loan remains intact in every trial and the final report',()=>{
  const input=structuredClone(ug);
  Object.assign(input.team[1],{source:'loan',ban:['sleep-powder']});
  const s=planMoves(input,setup);
  legal(s);
  const d=advanceMoves(s,response(s));
  legal(d);
  const result=advanceMoves(d,response(d));
  assert.equal(result.final[1].fixed,true);
  assert.deepEqual(result.bans,[[],['sleep-powder'],[]]);
});

test('missing, misaligned, cancelled and non-battle responses cannot be ranked',()=>{
  const s=planMoves(elite,setup);
  for(const mutate of [r=>r.rows.pop(),r=>r.rows.reverse(),r=>r.rows[0].trials.pop(),
    r=>r.rows[0].trials.reverse(),r=>r.status='cancelled',r=>r.rows[0].trials[1].exits=1]){
    const r=response(s);mutate(r);assert.throws(()=>advanceMoves(s,r),RangeError);
  }
  assert.throws(()=>planMoves(elite,{...setup,decisionSeed:setup.seed+1}),RangeError);
  assert.throws(()=>planMoves({...elite,condition:{mode:'tower'}},setup),RangeError);
});

test('no legal cut stops after open and preserves last damage move',()=>{
  const row={...bloc,team:[{...defaultMember(1,5),ban:[]}]};
  const s=planMoves(row,setup);legal(s);
  assert.equal(s.request.candidates.length,1);
  assert.deepEqual(advanceMoves(s,response(s)).bans,[[]]);
});

test('reward projections ignore raw damage and floors between paid nodes',()=>{
  const candies=moveRewards(candy.condition),blocks=moveRewards({...bloc.condition,flavor:'all'});
  assert.deepEqual(candies({stage:48}),candies({stage:49}));
  assert.notDeepEqual(candies({stage:49}),candies({stage:50}));
  assert.deepEqual(blocks({stage:4,damage:1}),blocks({stage:4,damage:9999}));
  const base=moveRewards(ug.condition)({stage:100}),boost=moveRewards(ug.condition,.15)({stage:100});
  assert.equal(boost.shards,base.shards*1.15);
  assert.equal(boost.geodeEq,base.geodeEq);
});

test('current site simulator accepts all proposals, without applying a rage override',()=>{
  for(const row of [elite,ug,bloc,candy]){
    const s=planMoves(row,setup);
    for(const {bans} of s.request.candidates){
      const input={...row.condition,team:row.team.map((m,i)=>({...m,ban:bans[i]})),seed:setup.seed,runs:1};
      assert.equal(simulateBatch(input).exits,0);
    }
  }
});

test('climbs diversify partners and recheck the complete cross-slot subset lattice',()=>{
  const s=planMoves(ug,setup);
  const pairs=s.request.candidates.filter(c=>c.kind==='cross');
  const touched=pairs.flatMap(c=>c.bans.flatMap((keys,i)=>keys.length?[i]:[]));
  assert.equal(new Set(touched).size,3);
  const pair=pairs[1].bans;
  const d=advanceMoves(s,response(s,bans=>({stage:bans===pair?150:0})));
  const contains=bans=>d.request.candidates.some(c=>JSON.stringify(c.bans)===JSON.stringify(bans));
  assert.ok(contains(pair));
  for(const [i,b] of pair.entries())if(b.length)assert.ok(contains(pair.with(i,[])));
});

test('a reliable primary gain cannot hide a lost rainbow or candy payout',()=>{
  for(const [row,metric] of [[bloc,'blocks'],[candy,'rare']]){
    const s=planMoves(row,{...setup,metric});
    const trial=(b,i)=>{
      const changed=b.some(a=>a.length);
      // Compensate with more frequent small payouts while forfeiting high tiers.
      return {stage:row===bloc?(changed?7:i%2?8:0):(changed?20:i%3?0:30)};
    };
    const d=advanceMoves(s,response(s,trial));
    const f=advanceMoves(d,response(d,trial));
    assert.ok(f.comparisons[0].against.some(x=>x.stable&&x.losses.length));
    assert.deepEqual(f.bans,row.team.map(()=>[]));
  }
});

test('a status fallback already visible under a sleep lock still merits a joint cut',()=>{
  const row={condition:{...elite.condition,target:151},team:team([518,549]).map(m=>({...m,rank:3}))};
  const {request}=planMoves(row,setup);
  assert.ok(request.candidates.some(c=>c.kind==='same'&&c.bans[1].join()==='sleep-powder,stun-spore'));
  assert.equal(request.candidates.length,11);
});
