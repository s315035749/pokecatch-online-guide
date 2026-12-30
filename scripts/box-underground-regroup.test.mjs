import assert from 'node:assert/strict';
import test from 'node:test';
import {example} from './box-underground-example.mjs';
import {requestContext} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {withGuests,defaultLoanPool} from '../docs/.vitepress/theme/utils/undergroundBoxBorrow.mjs';
import {branchPacks} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';
import {themes} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {comparePolicies} from '../docs/.vitepress/theme/utils/undergroundBoxCompare.mjs';
import {reviewContinuation} from '../docs/.vitepress/theme/utils/undergroundBoxReview.mjs';
import {quickBudget} from '../docs/.vitepress/theme/utils/undergroundBoxSamples.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {playRequest,dispatch,currentWave,currentPlans,claim} from '../docs/.vitepress/theme/utils/undergroundPlay.mjs';
import {nextScreens,screenKey} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {branchGraph,branchTable} from '../docs/.vitepress/theme/utils/undergroundBoxBranches.mjs';
import {projectBranches} from '../docs/.vitepress/theme/utils/undergroundBoxProjection.mjs';
import {fromOriginal,price} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';

function fixture(){
  const q=example(22,4);
  q.box.mons=q.box.mons.map((m,i)=>({...m,id:[149,445,376,248,130][i%5],level:[98,97,95,96,94][i%5],
    rank:[4,4,3,3,3][i%5],shiny:false,up:{},h:''}));
  Object.assign(q.box,{autoSwitch:true,shinyDex:[],underground:{slots:4,extra:3,best:200}});
  return {...q,mode:'underground',windowMinutes:1440,undergroundFocus:'stones',
    target:{slots:4,maxTrips:10,starts:[1],themes:['volcanic','dark','flooded','ancient']},
    context:{simulation:true,snapshot:'new-day',returnedBeforeStart:false,borrowTier:1,goal:{stones:[3,4],candy:true}}};
}

test('remaining partners are dealt after the dispatch, not from its old third-owner reservations',()=>{
  const q=fixture(),scope=requestContext(q);
  assert.equal(scope.status,'ready');
  scope.target={...scope.target,themes};
  const initial={used:new Set(),trips:[],bays:q.target.themes.map(theme=>({theme}))};
  const {pool}=withGuests(scope,initial,q.context,defaultLoanPool(),'quick');
  const owners=scope.stock.members;
  const key=i=>owners[i].key;
  const locked=new Set([1,9,5,18,0,2,11,17].map(key));
  const all=branchPacks([...owners,...pool.loans],10,q.target.themes,[1],'quick',true,[],true);
  const rest=branchPacks([...owners.filter(m=>!locked.has(m.key)),...pool.loans],6,[],[1],'quick',true,[],true,'remainder');
  const contains=(groups,theme,a,b)=>groups.some(pack=>pack.some(s=>s.some(t=>t.theme===theme&&
    t.order.includes(key(a))&&t.order.includes(key(b))&&t.order.some(k=>k.startsWith('loan:')))));
  for(const pair of [['lush',20,12],['industrial',6,10]]){
    assert.equal(contains(all,...pair),false);
    assert.equal(contains(rest,...pair),true);
  }
  assert.ok(contains(rest,'lush',21,7));
  for(const pack of rest){
    assert.equal(pack.length,6);
    const used=new Set(locked);
    for(const seat of pack){
      assert.equal(new Set(seat.map(t=>t.theme)).size,12);
      const held=new Set(seat.flatMap(t=>t.order.filter(k=>!k.startsWith('loan:'))));
      for(const id of held){assert(!used.has(id));used.add(id);}
    }
  }
});

const goal={stones:[3,4],candy:true};
const endpoint=(_,f)=>({scores:[f,2*f],candy:100-f});
function quote(floors){
  const n=floors.length,mean=floors.reduce((a,b)=>a+b)/n;
  const full={scores:[mean,2*mean],errors:[.1,.1],candy:100-mean};
  const node={children:[],trips:[{clock:floors,trials:n}]};
  return {count:1,visits:1,minutes:1,n,branches:{root:0,nodes:new Map([[0,node]])},
    today:{full,scheduled:full,remaining:1200,complete:1}};
}
test('paired threshold uses seed-level differences, target order and the entire paid window',()=>{
  const a=quote([42,40,42,40]);
  const test=(other,focus='stones')=>comparePolicies(goal,focus,{endpoint},a,other);
  assert.ok(test(quote([43,41,43,41])).improves);
  assert.equal(test(quote([43,41,43,41]),'candy').improves,false);
  assert.equal(test(quote([45,39,42,40])).reason,'UNCERTAIN');
  assert.equal(test(quote([43,41])).reason,'INCOMPARABLE');
  const late=quote([43,41,43,41]);
  late.today.complete=.75;
  assert.equal(test(late).reason,'WINDOW');
  const noPairs=quote([43,41,43,41]);
  delete noPairs.branches.nodes.get(0).trips[0].clock;
  assert.equal(test(noPairs).reason,'NO_PAIRS');
});

test('a missing anchor solves normally, changing a log or card rejects either late response',async()=>{
  const q=fixture(),view={base:q,log:null,card:'income'},read=()=>view;
  const replay={originalKey:()=>undefined};
  const report={dynamic:{},status:'complete'};
  const solve=async input=>{assert.equal(input.dynamic.compareVisits,undefined);return report;};
  const fresh=await reviewContinuation({read,replay,solve});
  assert.equal(fresh.status,'fresh');
  assert.equal(fresh.report,report);
  const changed=await reviewContinuation({read,replay,solve:async()=>{
    view.card='easy';return report;
  }});
  assert.deepEqual(changed,{status:'stale'});
  const changedAgain=await reviewContinuation({read,replay:{originalKey:()=>1},
    lookup:async()=>{view.base.quality='deep';return report;},solve:()=>assert.fail('stale solve')});
  assert.deepEqual(changedAgain,{status:'stale'});
  const cancelled=await reviewContinuation({read,replay,solve:async()=>({status:'cancelled'})});
  assert.equal(cancelled.status,'cancelled');
});

test('layer ranking and replay tables price the same prefixes at and inside the deadline',()=>{
  const opening=['meteor','dark','ancient','flooded'];
  const reward=(_,f)=>({eq:f,candy:f,shards:0,geodes:[0,0,0,0,0],geodeEq:0,scores:[f]});
  for(const compact of [false,true]){
    const decisions=[];
    const graph=branchGraph(opening,5,(state,wave,i)=>{
      const trips=state.screen.slice(0,wave===2?1:2).map((theme,j)=>({
        theme,trials:2,terminal:{1:1,2:1},loan:j===1,
        clock:[60000*1024+1,(i%2+1)*60000*1024+2]
      }));
      (decisions[wave]??=[])[i]=trips;
      return trips;
    },compact);
    const branches=branchTable(graph,decisions);
    for(const remaining of [3,4,1440]){
      const expected=projectBranches({branches,count:5},remaining,reward);
      const direct=projectBranches({branches:{paths:graph.paths},count:5},remaining,reward,
        {...graph,decisions},remaining===1440);
      assert.deepEqual(direct,expected);
      if(remaining===3)assert.equal(direct.complete,0);
    }
  }
});

function timed(){
  return {terminate(){},postMessage(msg){
    const {seed,runs:n,target,team}=msg.input;
    const floor=72+themes.indexOf(target)+team.reduce((sum,m)=>sum+m.id,0)%49;
    const result={seed,n,counts:{[floor]:n},exits:0,turns:0,damage:0,wins:0,
      totalDurationMs:60000*n,clock:Array(n).fill(60000*1024+floor)};
    queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
  }};
}
timed.limit=1;
test('stone priority starts cold with the dual-stone graph and adds actual candy to both cards',async t=>{
  const q=fixture(),api=createRecommendationSolver('underground',{workerFactory:timed});
  t.after(()=>api.dispose());
  const mixed=playRequest(q,null);
  const report=await api.start(mixed).result;
  assert.equal(report.status,'complete');
  const stones=structuredClone(mixed);
  stones.context.goal.candy=false;
  delete stones.undergroundFocus;
  const pure=await api.start(stones,()=>assert.fail('a display change requested a search')).result;
  assert.equal(pure.cached,true);
  assert.equal(pure.computed,0);
  assert.equal(pure.goal.candy,false);
  assert.equal(report.goal.candy,true);
  assert.equal(report.focus,'stones');
  for(const id of ['dynamic','easy']){
    const plan=report[id],original=pure[id];
    assert.deepEqual(plan.branches,original.branches);
    assert.deepEqual(plan.today.scheduled.scores,original.today.scheduled.scores);
    assert.equal(original.today.scheduled.candy,0);
    const graph=id==='dynamic'?original.branches:fromOriginal(original);
    const expected=price(graph,report.goal,report.profile,1440);
    assert(expected.today.scheduled.candy>0);
    assert(Math.abs(plan.today.scheduled.candy-expected.today.scheduled.candy)<1e-8);
  }
});

test('both graphs respect exclusive owners and lenders, real draws and a matched replan',async t=>{
  const q=fixture(),api=createRecommendationSolver('underground',{workerFactory:timed});
  t.after(()=>api.dispose());
  const initial=playRequest(q,null);
  const run=request=>api.start(request).result;
  const expanded={...initial,dynamic:{...initial.dynamic,regroup:true}};
  const report=await run(expanded);
  assert.equal(report.status,'complete');
  assert.ok(report.coverage.regroup.alternatives>0);
  assert.deepEqual(report.easy.sizes,[4,4,2]);
  assert.ok((await run(expanded)).cached);
  const scan=(graph,plan)=>{
    const used=new Set(),visitors=new Set();
    function walk(id,offset){
      const {trips,screen,children,offset:actual}=graph.nodes.get(id);
      assert.equal(offset,actual);
      for(const t of trips){
        assert.equal(t.trials,100);
        assert.equal(t.order.filter(k=>k.startsWith('loan:')).length,+!!t.loan);
        assert.ok(screen.includes(t.theme));
        for(const k of t.order){assert(!used.has(k));used.add(k);}
        if(t.loan){assert.equal(t.fb,.03);assert(!visitors.has(t.loan.owner));visitors.add(t.loan.owner);}
      }
      if(children.length){
        const next=nextScreens(screen,trips.map(t=>t.theme));
        assert.equal(children.length,next.length);
        children.forEach((k,j)=>{
          assert.equal(screenKey(graph.nodes.get(k).screen),screenKey(next[j]));
          walk(k,offset+trips.length);
        });
      }else assert.equal(used.size,30);
      for(const t of trips){
        for(const k of t.order)used.delete(k);
        if(t.loan)visitors.delete(t.loan.owner);
      }
    }
    walk(graph.root,0);
    const p=price(graph,report.goal,report.profile,1440);
    assert.ok(Math.abs(p.today.full.scores[0]-plan.today.full.scores[0])<1e-8);
  };
  scan(report.dynamic.branches,report.dynamic);
  scan(fromOriginal(report.easy),report.easy);
  const p=dispatch(initial,null,currentWave(currentPlans(report,q.target.themes).easy,0));
  const log=claim(q,{...p,draws:['industrial','crystal','galleries','lush']});
  const next=playRequest(q,log),bounded={...next,dynamic:{...next.dynamic,compareVisits:2}};
  const r=await run(bounded);
  assert.equal(r.status,'complete');
  const peer=r.dynamic.peer??r.dynamic;
  assert.ok(Object.keys(peer.hist).every(k=>k.length<=2));
  const locked=new Set(log.history[0].trips.flatMap(t=>t.order));
  for(const n of peer.branches.nodes.values())for(const row of n.trips)assert.ok(row.order.every(k=>!locked.has(k)));
  const plain=await run(next);
  assert.equal(plain.cached,false);
  assert.equal(plain.dynamic.peer,undefined);
  assert.equal((await run({...next,dynamic:{...next.dynamic,compareVisits:0}})).reason,'INVALID_DYNAMIC_REQUEST');
});

test('the first quote keeps both cards and all verification samples before any optional regroup',async t=>{
  const q=fixture(),api=createRecommendationSolver('underground',{workerFactory:timed});
  t.after(()=>api.dispose());
  for(const [quality,n] of [['quick',100],['standard',1000],['deep',10000]]){
    const first=playRequest({...q,quality},null);
    const start=async req=>api.start(req).result;
    const result=await start(first);
    assert.equal(result.status,'complete');
    assert.equal(result.dynamic.count,10);
    assert.deepEqual(result.easy.sizes,[4,4,2]);
    const budget=result.coverage.regroup;
    if(quality==='quick'){
      assert.equal(budget.mode,'bounded');
      assert.ok(budget.spent<=budget.limit);
    }else{
      assert.equal(budget.mode,'deferred');
      assert.equal(budget.alternatives,0);
    }
    for(const g of [result.dynamic.branches,fromOriginal(result.easy)]){
      for(const node of g.nodes.values())for(const trip of node.trips){
        assert.equal(trip.trials,n);
        assert.equal(trip.clock.length,n);
      }
    }
    if(quality==='quick'){
      const opt=await start({...first,dynamic:{...first.dynamic,regroup:true}});
      assert.equal(opt.cached,false);
      assert.equal(opt.coverage.regroup.mode,'full');
      assert.ok(opt.coverage.regroup.alternatives>0);
    }
    const hit=await start(first);
    assert.equal(hit.cached,true);
    assert.equal(hit.computed,0);
    assert.deepEqual(hit.coverage.regroup,budget);
  }
});

test('one quick envelope admits whole paid queues, independent of cached flags or duplicates',()=>{
  const stage=(first,count,phase,runs=10,saved=false)=>new Map(
    Array.from({length:count},(_,i)=>[first+i,{key:first+i,part:{runs},phase,batch:saved?{}:undefined}]));
  const cold=quickBudget();
  cold.record(stage(1,100,'shortlist'));
  cold.record(stage(101,100,'verify',100));
  cold.record(stage(101,4,'verify',100));
  for(const saved of [false,true]){
    const b=quickBudget(cold.basis);
    assert.equal(b.summary().base,11000);
    assert.equal(b.summary().pilotLimit,50);
    assert.equal(b.summary().limit,1100);
    assert(b.admit(stage(1,50,'shortlist',10,saved)));
    assert.equal(b.admit(stage(201,6,'shortlist',10,saved)),false);
    assert.equal(b.summary().spent,0);
    assert.ok(b.admit(stage(201,5,'shortlist',10,saved)));
    assert.equal(b.admit(stage(301,11,'verify',100,saved)),false);
    assert.equal(b.summary().spent,50);
    assert.ok(b.admit(stage(301,5,'verify',100,saved)));
    assert.ok(b.admit(stage(301,5,'verify',100,saved)));
    assert.equal(b.summary().spent,550);
    // A previously screened lineup may now need its own final panel.
    // Let a small shortlist finish without admitting more pilots.
    assert.equal(b.admit(stage(251,1,'shortlist',10,saved)),false);
    assert.ok(b.admit(stage(301,10,'verify',100,saved)));
    assert.equal(b.summary().spent,1050);
    assert.equal(b.summary().pilots,50);
    assert.equal(b.admit(stage(311,1,'verify',100,saved)),false);
  }
  const large=quickBudget();
  large.record(stage(1,8192,'verify',100));
  assert.equal(large.admit(stage(9001,1,'verify',100)),false);
});
