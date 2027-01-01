import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import ranges from '../docs/.vitepress/data/underground-floor-ranges.json' with {type:'json'};
import {clock,restore,timing,tripRequest,visibleAt,goalFromMask,maskFor,publicDay,rewards,routes,selection,tripOf,scheduleId} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {themeKeys,nextScreens,screenKey} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {partyIssue} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {createHash} from 'node:crypto';
import legacy from './fixtures/battle-0342/win-targets.json' with {type:'json'};
import {checkedLoot} from '../docs/.vitepress/theme/utils/undergroundLootTables.mjs';
import {publicProfile} from '../docs/.vitepress/theme/utils/undergroundPublicProfile.mjs';
import {reviewStoneChoice} from '../docs/.vitepress/theme/utils/undergroundPublicPolicy.mjs';

const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' != '+b);
const sum=values=>values.reduce((s,n)=>s+n,0);
const price=v=>rewards(goalFromMask(31),v)[0].n;
const variants={442:4900,244:1960,343:3920,424:1960,433:3920,334:3136,1441:39200};
// These two historical examples require the original 1,248 nominations.
// The expanded pool wins on 442 for this opening, leaving no reversal to test.
const firstSource=data.sources[0];
const originalPool={...data,columns:data.columns.slice(0,firstSource.to+1),sources:[firstSource]};

test('stone finalists cancel shared training exposure and require a lower-tier gain',()=>{
  const plan=(a,b,c,k)=>({scores:[a,b],candyScore:c,exposure:new Map([['shared',[.2,1]],[k,[.01,.1]]])});
  const stone=plan(4,40,180,'x'),balanced=plan(3.99,40.5,182,'y');
  assert.equal(reviewStoneChoice(stone,balanced),balanced);
  for(const other of [plan(3.99,40.5,182,'x'),plan(3.95,41,188,'y'),plan(3.99,40,185,'y'),
    plan(3.99,39,190,'y'),plan(3.99,41,175,'y')])assert.equal(reviewStoneChoice(stone,other),stone);
  const multi={...stone,scores:[4,40,52]};
  assert.equal(reviewStoneChoice(multi,{...balanced,scores:[3.99,41,51]}),multi);
});

test('previous multi-tier mixed stone decisions cannot restore under the new review',()=>{
  const key='0,1,3,4',day='2030-07-04';
  const saved={revision:data.revision,id:'p2:g56-1/C/'+key,day,wave:1,sent:null,refreshes:[[]],done:false};
  assert.equal(restore(data,saved,day),'mismatch');
  assert.equal(selection(data,scheduleId(56,1,'C',key)).side,1);
  for(const id of ['p2:g56-0/C/','p2:g56-2/C/','p2:g48-1/C/','p3:g56-1/C/','p2:g16-0/C/']){
    assert.equal(restore(data,{...saved,id:id+key},day),'mismatch');
  }
  for(const id of ['p2:g63-1/C/','p2:growth/C/']){
    assert.equal(restore(data,{...saved,id:id+key},day).id,id+key);
  }
});

test('current columns and the old six-cave lineup archive cannot be confused',()=>{
  assert.deepEqual([data.version,data.build,data.training,data.held],['0.6.35','4683d5b759',128,512]);
  assert.equal(data.sha256,'cd5ebdd3b78b6384e06f3e8f38a896509d54ea5cdfa9539d42524a17f7c6ebba');
  assert.deepEqual(data.sources,[
    {from:0,to:1247,sha256:data.sha256},
    {from:1248,to:1534,sha256:'443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682'}
  ]);
  assert.equal(data.columns.length,data.sources.at(-1).to+1);
  const original=data.columns.slice(0,data.sources[0].to+1);
  assert.deepEqual(data.themes,themeKeys);
  assert.equal(data.history.version,'0.6.332');
  const archive=Object.entries(data.days);
  assert.equal(archive.length,15);
  close(sum(archive.map(([,d])=>d.eq))/15,94508.5754084736);
  for(const [id,d] of archive){
    assert.equal(d.version,data.history.version);
    assert.equal(selection(data,id),null);
    assert.equal(publicDay(data,31,'A',id.split('/')[2]),undefined);
  }
  for(const theme of themeKeys){
    const group=data.columns.filter(t=>t.theme===theme);
    const own=group.filter(t=>t.guest===null);
    assert.equal(original.filter(t=>t.theme===theme&&t.guest===null).length,60);
    assert.equal(own.length,theme==='lush'?69:70);
    assert(group.length>own.length);
    assert([-64601,-64602].every(id=>own.some(t=>t.ids.includes(id))));
    const reserves=own.filter(t=>t.reserve);
    assert.equal(new Set(reserves.flatMap(t=>t.ids.map(c=>data.members[c].uid))).size,42);
  }
});

// Price each band independently. The seven-band projection matches the
// signed F40/F44 loot input. The current Box model has a different pool.
function columnOracle(data){
  const {conditional}=publicProfile(data);
  const loot=conditional?checkedLoot():legacy.underground.loot;
  if(!conditional)assert.equal(createHash('sha256').update(JSON.stringify(loot)).digest('hex'),
    '8ef8ca9be1802e9fd16e50ed332c16c17607828cc5be9c4019352dd10fe62c02');
  const rates=loot.bands.flatMap((first,i)=>[false,true].map(guard=>{
    const w=Object.fromEntries(loot.items.filter(x=>!guard||x.guard).map(x=>[x.id,(guard&&x.g?x.g:x.w)[i]]));
    const per=(guard?loot.guardRolls:loot.wallRolls)/sum(Object.values(w));
    const vector=[guard?loot.guardShards[i]:w.shards*loot.shards[i]*per,
      ...[0,1,2,3,4].map(t=>w['geode'+t]*per),w['rare-candy']*per];
    return {first,last:(loot.bands[i+1]??1001)-1,guard,vector};
  }));
  return (start,hist)=>{
    const v=Array(7).fill(0);
    assert.equal(sum(hist.counts),data.held);
    for(const {first,last,guard,vector} of rates){
      const lo=Math.max(start,first);
      const count=hist.counts.reduce((s,n,i)=>{
        const hi=Math.min(last,hist.min+i);
        if(hi<lo)return s;
        return s+n*(guard?Math.floor(hi/10)-Math.floor((lo-1)/10):hi-lo+1);
      },0);
      const scale=count*loot.base*(loot.startBonus[start]??1)/data.held;
      vector.forEach((unit,i)=>v[i]+=scale*unit);
    }
    const geodes=v.slice(1,6);
    return {shards:v[0],geodes,geodeEq:sum(geodes.map((x,i)=>x*data.weights.growth[i])),candy:v[6]};
  };
}

test('every battle column has a legal replay team and independently priced terminal histogram',()=>{
  assert.equal(data.revision,ranges.revision);
  const model=columnOracle(data);
  for(const [k,t] of data.columns.entries()){
    const q=tripRequest(data.members,t),row=tripOf(data,k);
    assert.equal(partyIssue('underground',q.team),null);
    assert.equal(q.team.filter(m=>m.source==='loan').length,Number(t.guest!==null));
    if(t.guest!==null){
      assert.equal(q.team[t.guest].source,'loan');
      assert(data.members[t.ids[t.guest]].loan);
    }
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
    const hist=ranges.byTrip[k];
    const raw=model(t.fromFloor,hist);
    close(row.shards,raw.shards*(t.guest===null?1:1.15));
    row.geodes.forEach((v,i)=>close(v,raw.geodes[i]));
    // Each expected count is packed to eight decimals before valuation.
    assert(Math.abs(row.geodeEq-raw.geodeEq)<=sum(data.weights.growth)*5.01e-9);
    close(row.eq,row.shards+row.geodeEq);
    close(row.candy,raw.candy*(t.guest===null?1:1.15));
    assert(data.panels[t.panel].every(series=>series.length===32&&series.every(v=>Number.isInteger(v)&&v>0)));
  }
});

test('one template can use ten separate legal sources and no dispatch slot can mint an extra guest',()=>{
  const k=data.columns.findIndex(t=>t.guest!==null);
  const loans=Array.from({length:10},(_,i)=>tripOf(data,k,i).loan);
  assert.equal(new Set(loans.map(t=>t.template)).size,1);
  assert.equal(new Set(loans.map(t=>t.uid)).size,10);
  assert.equal(new Set(loans.map(t=>t.owner)).size,10);
  assert(loans.every(t=>t.points===80));
  assert.throws(()=>tripOf(data,k,10),/DISPATCH/);
  assert.equal(tripOf(data,k).loan,undefined);
});

function checkTree(day,arm){
  const {opening,nodes,paths}=day.branches;
  const used=new Set(),guests=new Set(),templates=new Set();
  let mass=0,leaves=0,steps=0,loans=0,eq=0,repeated=false;
  function walk(visible,path,i,p,count){
    const node=nodes[path];steps++;
    assert.equal(node.trips.length,day.shape[i]);
    const sent=[],own=[],borrow=[];
    for(const k of node.trips){
      const trip=tripOf(data,k,count+sent.length);
      assert(visible.includes(trip.theme)&&!sent.includes(trip.theme));sent.push(trip.theme);
      eq+=p*trip.eq;
      for(const [j,id] of trip.ids.entries()){
        if(j===trip.guest){
          assert.equal(arm,'A');
          const owner=trip.loan.owner;
          assert(!guests.has(owner));guests.add(owner);
          if(templates.has(id))repeated=true;
          else {templates.add(id);borrow.push(id)}
          loans+=p;
        }else{
          const uid=data.members[id].uid;
          assert(!used.has(uid));own.push(uid);used.add(uid);
        }
      }
    }
    if(i===day.shape.length-1){
      assert.equal(used.size+guests.size,30);leaves++;mass+=p;
    }else{
      const screens=nextScreens(visible,sent);
      assert.equal(screens.length,[1,8,28,56,70][sent.length]);
      for(const s of screens){
        assert(visible.every(t=>sent.includes(t)!==s.includes(t)));
        walk(s,(path?path+'/':'')+screenKey(s),i+1,p/screens.length,count+sent.length);
      }
    }
    for(const id of own)used.delete(id);
    for(const id of borrow)templates.delete(id);
    for(let n=1;n<=sent.length;n++)guests.delete('friend-'+(count+n));
  }
  walk(opening,'',0,1,0);
  assert.equal(steps,Object.keys(nodes).length);
  assert.equal(leaves,paths);assert.equal(paths,variants[day.shape.join('')]);
  close(loans,day.loans);close(mass,1);close(eq,day.eq);
  assert.equal(day.count,10);assert.equal(day.visits,day.shape.length);
  close(day.ownMinutes+day.loanMinutes,sum(day.waves.map((v,i)=>3*v*day.shape[i])));
  assert(!('trips' in day));
  return repeated;
}

test('income compares retained bays and independent sizes, includes easy and owned without looking ahead',()=>{
  const screen='0,1,2,3';
  const free=publicDay(originalPool,31,'A',screen),own=publicDay(originalPool,31,'C',screen);
  assert.deepEqual(free.shape,[3,4,3]);
  assert.deepEqual(own.shape,[4,4,2]);
  close(free.eq,88699.51687960807);
  assert(free.eq>free.easy.eq);
  assert(checkTree(free,'A'));
  for(const [arm,plan] of [['C',own],['A',free]]){
    assert.equal(plan.compared.length,arm==='C'?12:24);
    for(const policy of ['greedy','lookahead']){
      assert.equal(plan.compared.filter(x=>x.arm===arm&&x.source.policy===policy).length,6);
    }
    assert.deepEqual(plan.easy.shape,[4,4,2]);
    assert.equal(plan.easy.branches.paths,4900);
    assert.equal(Object.keys(plan.easy.branches.nodes).length,4971);
    assert(!plan.easy.easy);
    assert.deepEqual(visibleAt(plan,0),themeKeys.slice(0,4));
    assert.equal(visibleAt(plan,1),undefined);
    assert.deepEqual(new Set(plan.compared.map(x=>x.shape.join(''))),new Set(Object.keys(variants)));
    for(const c of plan.compared)assert.equal(c.paths,variants[c.shape.join('')]);
    close(price(plan.fitPaid),Math.max(...plan.compared.map(c=>price(c.fitPaid))));
    assert(price(plan.fitPaid)>=price(plan.easy.fitPaid));
    if(arm==='C')checkTree(plan,arm);
    checkTree(plan.easy,arm);
  }
  assert.deepEqual(free.compared.filter(c=>c.arm==='C'),own.compared);
  assert.equal(publicDay(originalPool,31,'A',themeKeys.slice(0,4).reverse()).branches,free.branches);
});

test('a holdout reversal does not trigger reselection',()=>{
  const screen='0,1,2,3',baseline=publicDay(originalPool,31,'A',screen);
  const losing=new Set(baseline.branches.nodes[''].trips);
  const reversed={...originalPool,columns:originalPool.columns.map((t,k)=>losing.has(k)?{...t,shards:0,geodes:[0,0,0,0,0]}:t)};
  const day=publicDay(reversed,31,'A',screen);
  assert(price(day.fitPaid)>price(day.easy.fitPaid));
  assert(price(day.paid)<price(day.easy.paid));
  assert.deepEqual(day.branches,baseline.branches);
});

test('63 masks, both arms, multi-digit labels, mixed priority and Paris collection window',()=>{
  const screen='7,8,10,11';
  for(const arm of ['A','C']){
    assert.equal(publicDay(data,0,arm,screen),undefined);
    for(let mask=1;mask<=63;mask++){
      const goal=goalFromMask(mask);
      assert.equal(maskFor(goal),mask);
      const sides=routes(data,mask,arm,screen);
      assert.deepEqual(sides,mask>32?[0,1,2]:[0]);
      for(const side of sides)assert.deepEqual(selection(data,scheduleId(mask,side,arm,screen)),{goal,arm,screen,side});
    }
  }
  for(const [mask,side] of [[16,0],[32,0],[57,0],[57,1],[57,2],[63,0]]){
    const plan=publicDay(data,mask,'A',screen,side,1080);
    assert(plan.late>0&&plan.late<=1+1e-8);
    const goal=goalFromMask(mask),paid=rewards(goal,plan.paid),all=rewards(goal,plan);
    assert(paid.every((r,i)=>r.n>=0&&r.n<=all[i].n));
    assert(paid.some((r,i)=>r.n<all[i].n));
    if(mask===57)assert.deepEqual(paid.map(x=>x.tier),[4,3,0,'candy']);
    assert(paid.filter(x=>x.credit>0).length<=1);
    if(goal.candy&&(side===2||mask===32))close(plan.fitPaid.candy,Math.max(...plan.compared.map(x=>x.fitPaid.candy)));
  }
  const expired=publicDay(data,31,'C',screen,0,1440);
  close(price(expired.paid),0);assert(expired.eq>0);
  assert.notEqual(publicDay(data,31,'C',screen).branches,expired.branches);
});

test('one to three bays cover every reachable screen with disjoint wave reservations, without inflating shortages',()=>{
  for(const [screen,count,paths] of [['0',8,11**7],['6,10',9,45**4],['1,3,11',10,84**3]]){
    for(const arm of ['C','A']){
      const day=publicDay(data,31,arm,screen);
      for(const row of [day,day.easy]){
        assert.equal(row.count,count);assert.equal(row.missing,0);
        const {opening,nodes,byWave}=row.branches;
        assert.equal(sum(row.shape),count);
        assert.equal(nodes[''],byWave[0][screen]);
        if(row===day.easy)assert.equal(row.branches.paths,paths);
        const busy=new Set();
        let ways=new Map([[screen,1]]),eq=0;
        for(const [i,table] of byWave.entries()){
          const next=new Map(),used=new Set();
          assert.equal(Object.keys(table).length,ways.size);
          const total=sum([...ways.values()]);
          for(const [key,n] of ways){
            const visible=key.split(',').map(k=>themeKeys[k]);
            const picks=table[key].trips.map(k=>tripOf(data,k));
            assert.equal(picks.length,row.shape[i]);
            const own=new Set();
            for(const trip of picks){
              if(arm==='C')assert.equal(trip.guest,null);
              eq+=trip.eq*n/total;
              for(const [j,id] of trip.ids.entries())if(j!==trip.guest){
                const uid=data.members[id].uid;
                assert(!busy.has(uid)&&!own.has(uid));own.add(uid);used.add(uid);
              }
            }
            if(i<byWave.length-1)for(const after of nextScreens(visible,picks.map(t=>t.theme))){
              const s=screenKey(after);next.set(s,(next.get(s)??0)+n);
            }
          }
          for(const uid of used)busy.add(uid);
          if(next.size)ways=next;
        }
        assert.equal(ways.size,Object.keys(byWave.at(-1)).length);
        assert.equal(sum([...ways.values()]),row.branches.paths);
        close(eq,row.eq);assert.equal(screenKey(opening),screen);
      }
    }
  }
  const first=data.columns.find(t=>t.reserve).ids.join();
  const one={...data,columns:data.columns.filter(t=>t.reserve&&t.ids.join()===first)};
  const short=publicDay(one,31,'C','0,1,2,3');
  assert.deepEqual([short.count,short.status,short.missing,short.branches.paths],[1,'partial',9,1]);
  close(short.eq,tripOf(one,short.branches.nodes[''].trips[0]).eq);
  assert.equal(publicDay({...one,columns:[]},31,'A','0,1,2,3'),undefined);
});

test('exact Paris date and variable waves, saved observations cannot restore old fixed plans',()=>{
  const day='2030-07-04',id=scheduleId(31,0,'A','0,1,2,3');
  const saved={day,id,revision:data.revision,wave:1,mismatch:false,sent:null,easy:true,done:false,refreshes:[['','','','']]};
  assert.equal(clock(Date.parse(day+'T21:59:59Z')).day,day);
  assert.equal(clock(Date.parse(day+'T22:00:00Z')).day,'2030-07-05');
  assert.deepEqual(clock(Date.parse('2030-01-03T23:00:00Z')),{day:'2030-01-04',minute:0});
  assert.deepEqual(restore(data,saved,day),saved);
  assert.equal(restore(data,{...saved,id:'growth/A/0,1,2,3'},day),'mismatch');
  assert.equal(restore(data,saved,'2030-07-05'),'expired');
  for(const change of [{revision:'prior'},{id:'growth/B/0,1,2,3'},{id:'growth/A/0123'},{wave:2},{sent:400},{refreshes:undefined},{wave:0}])
    assert.equal(restore(data,{...saved,...change},day),'mismatch');
  assert.equal(timing([120,120,120],1,1079).lateStart,false);
  const late=timing([120,120,120],1,1080);
  assert(late.lateStart&&!late.overnight);
  assert.equal(timing([120,120,120],2,1320).overnight,true);
  assert.equal(timing([120,120,120],1,1000,1150).times[2].at,1150);
});

test('all focuses compare intact policies, including every owned and easy nomination',()=>{
  const screen=['volcanic','dark','flooded','ancient'],goal=goalFromMask(56);
  const vector=x=>rewards(goal,x).map(t=>t.n);
  const rows=arm=>[0,1,2].map(s=>publicDay(data,56,arm,screen,s));
  const own=rows('C'),free=rows('A');
  for(const plans of [own,free]){
    const candidates=plans[0].compared;
    assert.deepEqual(new Set(candidates.map(x=>x.source.focus)),new Set([0,1,2]));
    for(const plan of plans){
      assert.equal(plan.compared,candidates);
      for(const row of [plan,plan.easy]){
        const pool=candidates.filter(x=>row===plan||x.shape.join('')==='442');
        assert(pool.some(x=>x.source===row.source&&x.fitPaid===row.fitPaid));
        const scores=vector(row.fitPaid);
        assert(!pool.some(x=>{
          const rival=vector(x.fitPaid);
          return rival.every((n,i)=>n>=scores[i])&&rival.some((n,i)=>n>scores[i]);
        }));
      }
    }
  }
  assert.deepEqual(free[1].compared.filter(x=>x.arm==='C'),own[1].compared);
  const stone=free[1],balanced=free[0];
  assert(vector(stone.fitPaid)[0]>=3.9312);
  assert(!vector(balanced.paid).every((n,i)=>n>vector(stone.paid)[i]));
  assert.equal(stone.screen,'0,1,3,4');
  assert.equal(publicDay(data,56,'A',screen.toReversed(),1).branches,stone.branches);
});

test('held rewards and clocks have no vote in choosing teams, rhythms or cave decisions',()=>{
  const other={...data,columns:data.columns.map(t=>({...t,candy:0,shards:0,geodes:[0,0,0,0,0]})),
    panels:data.panels.map(([fit])=>[fit,Array(32).fill(1000000)])};
  for(const arm of ['A','C'])for(const side of [0,1,2]){
    const pick=d=>publicDay(d,56,arm,'0,1,3,4',side);
    const a=pick(data),b=pick(other);
    for(const [x,y] of [[a,b],[a.easy,b.easy]]){
      assert.deepEqual(x.source,y.source);
      assert.deepEqual(x.branches,y.branches);
      assert.deepEqual(x.fitPaid,y.fitPaid);
      assert.equal(y.eq,0);assert(x.eq>0);
    }
  }
});

test('the published expansion retains both complete original comparisons and can improve 442',()=>{
  const screen='0,1,2,3';
  for(const arm of ['C','A']){
    const before=publicDay(originalPool,31,arm,screen),after=publicDay(data,31,arm,screen);
    assert.equal(after.compared.length,before.compared.length*2);
    assert.deepEqual(after.compared.filter(c=>c.source.columns===originalPool.columns.length),before.compared);
    assert.equal(after.source.columns,data.columns.length);
    assert.deepEqual(after.shape,[4,4,2]);
    assert(price(after.fitPaid)>price(before.fitPaid));
    assert(price(after.easy.fitPaid)>price(before.easy.fitPaid));
    close(price(after.fitPaid),Math.max(...after.compared.map(c=>price(c.fitPaid))));
    close(after.eq,after.easy.eq);
    checkTree(after,arm);
  }
});

test('appending a new measured candidate retains the original full-policy pool and its identities',()=>{
  const data=originalPool;
  const offset=data.columns.length,seed=data.columns.find(t=>!t.reserve&&t.guest===null&&t.theme==='flooded');
  const extra={...seed,ids:seed.ids.toReversed(),fit:seed.fit.map(v=>v*1.1),panel:data.panels.length};
  const next={...data,revision:'extension-test',sources:[{from:0,to:offset-1},{from:offset,to:offset}],
    columns:[...data.columns,extra],panels:[...data.panels,data.panels[seed.panel]]};
  const before=publicDay(data,31,'A','0,1,3,4'),after=publicDay(next,31,'A','0,1,3,4');
  assert.deepEqual(after.compared.filter(x=>x.source.columns===offset),before.compared);
  assert(after.compared.some(x=>x.source.columns===offset+1));
  assert(price(after.fitPaid)>=price(before.fitPaid));
  assert(price(after.easy.fitPaid)>=price(before.easy.fitPaid));
  assert.notEqual(after.branches,before.branches);
  const record={day:'2030-07-04',revision:data.revision,id:before.id,wave:0,sent:null,refreshes:[],done:false};
  assert.equal(restore(next,record,record.day),'mismatch');
});
