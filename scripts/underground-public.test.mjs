import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import {clock,restore,timing,tripRequest,visibleAt,goalFromMask,maskFor,publicDay,rewards,routes,selection,tripOf} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' != '+b);
const sum=values=>values.reduce((s,n)=>s+n,0);
test('two default branches for every opening, including leading zeroes, one loan at most per trio',()=>{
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
  assert.equal(Object.keys(data.days).length,30);
  assert.deepEqual(Object.keys(data.weights),['growth']);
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
  const rows=Object.entries(data.days).filter(([k])=>k.startsWith('growth/A/'));
  close(sum(rows.map(([,d])=>d.eq))/15,94508.5754084736);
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

test('63 non-empty choices across all screens, with no hidden preference for pure targets',()=>{
  let n=0,alternatives=0,crossing=0;
  for(const k of Object.keys(data.choices)){
    const [arm,s]=k.split('/');
    assert.equal(data.choices[k].length,63);
    assert.equal(publicDay(data,0,arm,s),undefined);
    for(let m=1;m<64;m++){
      const goal=goalFromMask(m),unique=new Set();
      assert.equal(maskFor(goal),m);
      const ids=routes(data,m,arm,s);
      if(m<=32)assert.equal(ids.length,1);
      for(const [i,key] of ids.entries()){
        const row=publicDay(data,m,arm,s,i);
        if(key==null){assert.equal(row,undefined);continue}
        if(i)alternatives++;else n++;
        assert.deepEqual(selection(data,row.id),{goal,arm,screen:s,side:i});
        assert.equal(row.runs,m===31?1024:768);
        const plan={...row,trips:row.trips.map(t=>tripOf(data,t))};
        assert.equal(plan.trips.length,10);
        const canonical=row.trips.toSorted().join('.');
        assert(!unique.has(canonical));unique.add(canonical);
        assert.equal(row.loans,plan.trips.filter(t=>t.guest!==null).length);
        if(arm==='C')assert.equal(row.loans,0);
        for(let j=0;j<5;j++){
          const shown=visibleAt(plan,j);
          const pair=plan.trips.slice(j*2,j*2+2);
          assert(pair.every(t=>shown.includes(t.theme)&&t.floor>=t.fromFloor));
          assert.notEqual(pair[0].theme,pair[1].theme);
        }
        const all=rewards(goal,row),paid=rewards(goal,row.paid);
        assert.equal(paid.length,(goal.stones.length===5?1:goal.stones.length)+Number(goal.candy));
        assert(paid.every((x,j)=>x.n>0&&x.n<=all[j].n+1e-5));
        if(!row.late)assert.deepEqual(paid,all);
        else crossing++;
        close(row.ownMinutes+row.loanMinutes,6*sum(row.waves));
      }
    }
  }
  assert.equal(n,1890);assert(alternatives>0&&crossing>0);
  for(const t of Object.values(data.columns)){
    const q=tripRequest(data.members,t);
    const {request}=teamSimulation({version:1,request:q});
    assert.deepEqual(request.team.map(m=>m.shiny?m.id:-m.id),t.ids);
    assert.equal(request.fromFloor,t.fromFloor);
  }
});
test('progress stays with one dated opening, goal, arm and priority',()=>{
  const day='2030-07-04',record={day,revision:data.revision,wave:2,sent:null,mismatch:false};
  const row=publicDay(data,56,'A','0135');
  assert.equal(restore(data,{...record,id:row.id},day).id,row.id);
  const old={...record,revision:data.legacyRevision};
  assert.equal(restore(data,{...old,id:'growth/A/0123'},day).wave,2);
  for(const id of ['salvage/A/0123',row.id])assert.equal(restore(data,{...old,id},day),'mismatch');
  for(const id of ['g0-0/A/0123','g32-2/A/0123','g32-0/B/0123','growth/A/3210',row.id+'/bad'])
    assert.equal(restore(data,{...record,id},day),'mismatch');
});
