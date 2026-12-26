import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import {clock,restore,timing,tripRequest,visibleAt} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' != '+b);
const sum=values=>values.reduce((s,n)=>s+n,0);
test('four choices for every opening, including leading zeroes, one loan at most per trio',()=>{
  const screens=new Set();
  for(const [id,day] of Object.entries(data.days)){
    const [goal,arm,screen]=id.split('/');
    assert.equal(screen,day.screen);
    assert.match(screen,/^[0-5]{4}$/);
    assert(['A','C'].includes(arm));
    screens.add(screen);
    const plan={...day,trips:day.trips.map(k=>data.trips[k])};
    const {trips}=plan;
    assert.equal(day.waves.length,5);
    assert.equal(trips.length,10);
    for(let i=0;i<5;i++){
      const visible=visibleAt(plan,i);
      assert.equal(new Set(visible).size,4);
      const pair=trips.slice(2*i,2*i+2);
      assert.notEqual(pair[0].theme,pair[1].theme);
      for(const t of pair){
        assert(visible.includes(t.theme));
        assert([null,0,1,2].includes(t.guest));
        assert(t.floor>=t.fromFloor);
        close(sum(t.geodes.map((v,j)=>v*data.weights[goal][j])),t.geodeEq);
        close(t.eq,t.shards+t.geodeEq);
      }
    }
    assert.equal(trips.filter(t=>t.guest!==null).length,day.loans);
    if(arm==='C') assert.equal(day.loans,0);
    close(day.ownMinutes+day.loanMinutes,6*sum(day.waves));
    for(const k of ['eq','shards','geodeEq']) close(day[k],sum(trips.map(t=>t[k])));
    day.geodes.forEach((n,i)=>close(n,sum(trips.map(t=>t.geodes[i]))));
  }
  assert.equal(screens.size,15);
  assert.equal(Object.keys(data.days).length,60);
  assert.equal(data.weights.salvage[4],0);
});
test('published schedules identify the verified build and use held-out absolute floors',()=>{
  assert.deepEqual([data.version,data.build,data.runs],['0.6.332','e2057e16bb',1024]);
  const day=data.days['growth/A/0123'];
  assert.equal(day.loans,8);
  close(day.eq,94643.4574042158);
  const first=data.trips[day.trips[0]];
  assert.equal(first.floor.toFixed(1),'353.6');
  close(day.waves[0],146.9824088541665);
  assert.equal(first.guest,2);
  const recycled=data.days['salvage/C/1345'];
  assert.equal(data.trips[recycled.trips[8]].fromFloor,100);
  assert.deepEqual([recycled.lateStart,recycled.late],[1,13]);
});
test('simulator receives the exact start, order, colors, bonuses and taste without individual identities',()=>{
  for(const t of Object.values(data.trips)){
    const q=tripRequest(data.members,t);
    const {request}=teamSimulation({version:1,request:q});
    assert.equal(request.target,t.theme);
    assert.equal(request.fromFloor,t.fromFloor);
    assert.equal(request.autoSwitch,true);
    assert.deepEqual(request.team.map(m=>m.shiny?m.id:-m.id),t.ids);
    for(const [i,m] of request.team.entries()){
      const training=data.members[t.ids[i]];
      assert.deepEqual([m.up,m.h,m.shinyBonus,m.ban],[training.up,training.h,m.shiny?20:0,[]]);
      assert(!('uid' in m) && !('owner' in m));
    }
  }
});
test('exact Paris midnight, daylight saving, old data and finished days',()=>{
  const day='2030-07-04',id='growth/A/0123';
  const saved={day,id,revision:data.revision,wave:2,mismatch:false,sent:790};
  assert.equal(clock(Date.parse(day+'T21:59:59Z')).day,day);
  assert.equal(clock(Date.parse(day+'T22:00:00Z')).day,'2030-07-05');
  assert.deepEqual(clock(Date.parse('2030-01-03T23:00:00Z')),{day:'2030-01-04',minute:0});
  assert.deepEqual(restore(data,saved,day),saved);
  assert.equal(restore(data,saved,'2030-07-05'),'expired');
  for(const change of [{revision:'prior'},{id:'growth/B/0123'},{wave:6},{wave:5},{sent:-1}])
    assert.equal(restore(data,{...saved,...change},day),'mismatch');
  assert.equal(restore(data,{...saved,wave:5,sent:null},day).wave,5);
});
test('later wave waits for both claims, separates 20:00 from midnight',()=>{
  const waves=[120,120,120,120,120];
  assert.equal(timing(waves,3,1079).lateStart,false);
  const late=timing(waves,3,1080);
  assert(late.lateStart && !late.overnight);
  assert.equal(timing(waves,4,1320).overnight,true);
  assert.equal(timing(waves,3,1000,1150).times[4].at,1150);
  assert.equal(timing(waves,3,1050,1100).times[4].at,1170);
});
