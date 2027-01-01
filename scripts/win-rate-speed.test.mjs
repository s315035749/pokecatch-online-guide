// Replay the original fixed-rage fixtures with their published tables.
import './fixtures/battle-0342.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {turnQueue}=await import('../docs/.vitepress/theme/utils/winCombat.mjs');
const {randomStream}=await import('../docs/.vitepress/theme/utils/winFloors.mjs');
const {defaultMember}=await import('../docs/.vitepress/theme/utils/winModes.mjs');
const {simulateBatch}=await import('../docs/.vitepress/theme/utils/winRate.mjs');
const {default:db}=await import('../docs/.vitepress/data/win-rules.json',{with:{type:'json'}});

const actor=(spe,status='')=>({mon:{stats:{spe}},status});
function check(team,slots,roll,order,draws){
  const field=team.slice(0,slots),front=team.slice(slots);
  let n=0;
  const queue=turnQueue(field,front,()=>{n++;return roll();});
  assert.deepEqual(queue.map(a=>team.indexOf(a)),order);
  assert.equal(n,draws);
  assert.deepEqual([...field,...front],team);
}

test('A single tie on water floor 37 leaves the next draw for combat',()=>{
  const rolls=[0.6153464466333389,0.24359458032995462];
  check([111,125,125,135].map(s=>actor(s)),2,()=>rolls.shift(),[3,1,2,0],1);
  assert.equal(rolls.shift(),0.24359458032995462);
});

test('Moving the faster and slower battlers never buys a second roll against one tied opponent',()=>{
  for(let fast=0;fast<4;fast++)for(let slow=0;slow<4;slow++){
    if(fast===slow)continue;
    const team=Array.from({length:4},(_,i)=>actor(i===fast?105:i===slow?95:100));
    const [a,b]=[0,1,2,3].filter(i=>i!==fast&&i!==slow);
    for(const first of [0.2,0.8])for(const second of [0.2,0.8]){
      const rolls=[first,second];
      check(team,2,()=>rolls.shift(),first<0.5?[fast,b,a,slow]:[fast,a,b,slow],1);
      assert.equal(rolls.shift(),second);
    }
  }
  const roll=randomStream(470001);
  check([105,100,100,95].map(s=>actor(s)),2,roll,[0,2,1,3],1);
  assert.equal(roll(),0.6725198840722442);
});

test('Unequal speeds are ordered without draws for any live queue size',()=>{
  for(let n=2;n<=6;n++){
    const indices=Array.from({length:n},(_,i)=>i);
    const team=indices.map(i=>actor(i+1));
    check(team,Math.ceil(n/2),()=>0,indices.slice().reverse(),0);
    check(team.reverse(),Math.ceil(n/2),()=>0,indices,0);
  }
});

test('Only equal effective speeds roll, including paralysis and replacement next turn',()=>{
  const a=actor(500),b=actor(125),c=actor(111);
  check([a,b,c],1,()=>0,[0,1,2],0);
  a.status='paralysis';
  check([a,b],1,()=>0.5,[0,1],1);
  check([a,b],1,()=>0.4,[1,0],1);
  check([a,c],1,()=>0,[0,1],0);
  check([c,a,b],1,()=>0.4,[2,1,0],1);
  check([actor(501,'paralysis'),b],1,()=>0,[0,1],0);
  check([b,actor(499,'paralysis')],1,()=>0,[0,1],0);
});

test('Three tied battlers retain the observed Chrome order distribution and draw counts',()=>{
  const team=[actor(100),actor(100),actor(100)];
  const counts={};
  for(let bits=0;bits<8;bits++){
    let n=0;
    const order=turnQueue(team.slice(0,2),team.slice(2),()=>((bits>>n++)&1)?0.75:0.25);
    const key=order.map(a=>team.indexOf(a)).join('');
    counts[key]=(counts[key]??0)+1;
    assert.equal(n,bits&2?2:3);
  }
  assert.deepEqual(counts,{'012':2,'102':2,'021':1,'120':1,'201':1,'210':1});
});

test('Six tied battlers reproduce the warmed browser game queue on every call',()=>{
  const team=[actor(500,'paralysis'),...Array.from({length:5},()=>actor(125))];
  for(let i=0;i<100;i++)check(team,3,randomStream(23008),[2,0,1,3,5,4],7);
});

test('Shared combat keeps seeded floor and turn totals across automatic switches and replays',()=>{
  const q={mode:'candy',target:'water',date:'2026-12-25',fromFloor:1,night:false,runs:1,seed:23008,
    team:[462,130,103,74481,289,82].map((id,i)=>({...defaultMember(id,[100,100,97,100,94,96][i]),
      ban:id===103?['leaf-storm']:[]}))};
  const run=(autoSwitch,tieRule)=>{
    const {counts,turns}=simulateBatch({...q,autoSwitch,tieRule});
    return [counts,turns];
  };
  const current=['0.6.33','0.6.332','0.6.341','0.6.342'].includes(db.version);
  const expected=current?[{48:1},348]:[{53:1},407];
  assert.deepEqual(run(true),expected);
  assert.deepEqual(run(false),current?[{47:1},375]:[{48:1},379]);
  assert.deepEqual(run(true),expected);
  // Chrome 159 compares tied neighbours in insertion order. Exercise the
  // browser trajectory separately from the Node VM's native Array.sort.
  if(current)assert.deepEqual(run(true,'linear'),[{53:1},419]);
  const ug=simulateBatch({mode:'underground',target:'flooded',fromFloor:1,night:false,runs:1,
    seed:23007,autoSwitch:true,team:[12,26,25].map(id=>defaultMember(id,70))});
  assert.deepEqual([ug.counts,ug.turns],[{49:1},current?96:100]);
});
