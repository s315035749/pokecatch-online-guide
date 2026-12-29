import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {inventory} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {partyIssue} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {branchPacks} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';
import {nextScreens,screenKey} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';

function challenge(pair=[643,64602]){
  const q=example(30,4);
  q.mode='underground';
  q.context={simulation:true,snapshot:'new-day',returnedBeforeStart:true,goal:{stones:[],candy:true}};
  q.target={themes:['flooded','crystal','dark','ancient'],slots:4,maxTrips:10,starts:[1]};
  const ids=[3,6,9,12,15,18,20,22,24,26,28,31,34,36,38,40,42,45,47,49,51,53,55,57,59,62,65,68,...pair];
  q.box.mons=ids.map((id,i)=>({id,level:i<28?40:5,rank:i<28?0:1,shiny:false,source:'box',away:false,up:{},h:'',ban:[]}));
  q.box.shinyDex=[];
  q.box.underground={slots:4,extra:3,top:0,best:0};
  return q;
}

for(const pair of [[643,64602],[644,64601],[643,646]])test('ten physical trios with tail '+pair,()=>{
  const q=challenge(pair),stock=inventory(q.revision,q.box);
  const pack=branchPacks(stock.members,10,q.target.themes,[1],'quick',false)[0];
  assert.equal(pack.length,10);
  assert.equal(new Set(pack.flatMap(rows=>rows[0].order)).size,30);
  for(const rows of pack)for(const t of rows)assert.equal(partyIssue('underground',t.order.map(k=>stock.byKey.get(k))),null);
});

test('impossible duplicate or mutually exclusive leftovers cannot pad a full day',()=>{
  const q=challenge();
  for(let i=0;i<9;i++)q.box.mons[i].id=643;
  const stock=inventory(q.revision,q.box);
  assert.ok(branchPacks(stock.members,10,q.target.themes,[1],'quick',false).every(p=>p.length<10));
});

test('one additional strength slate can recover trained owners hidden by duplicate reserves',()=>{
  const q=example(30,4);
  q.box.mons.push(...Array.from({length:30},(_,i)=>({...q.box.mons[i%5],level:10,rank:0,shiny:false,h:'',up:{}})));
  const stock=inventory(q.revision,q.box),starts=[1,25,50,75,100,150];
  const args=[stock.members,10,q.target.themes,starts,'deep',false];
  const original=branchPacks(...args),expanded=branchPacks(...args,[],true);
  const trained=group=>new Set(group.flatMap(rows=>rows[0].order).filter(k=>stock.byKey.get(k).level>10));
  assert.equal(original.length,1);
  assert.ok(trained(original[0]).size<20);
  assert.equal(expanded.length,2);
  assert.deepEqual(expanded[0],original[0]);
  assert.ok(trained(expanded[1]).size>trained(original[0]).size);
  assert.equal(new Set(expanded[1].flatMap(rows=>rows[0].order)).size,30);
  for(const rows of expanded[1]){
    assert.equal(rows.length,12*starts.length);
    for(const t of rows)assert.equal(partyIssue('underground',t.order.map(k=>stock.byKey.get(k))),null);
  }
});

test('both recommendation cards fill ten legal trips on every observed refresh',async t=>{
  const q=challenge(),stock=inventory(q.revision,q.box);
  const solver=createRecommendationSolver('underground',{workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {seed,runs:n}=msg.input;
      const result={seed,n,counts:{10:n},exits:0,turns:0,damage:0,wins:0,
        totalDurationMs:60000*n,clock:Array(n).fill(60000*1024+10)};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  const result=await solver.start(q).result;
  assert.equal(result.status,'complete',result.reason);
  assert.deepEqual(result.easy.sizes,[4,4,2]);
  for(const {branches,dayCount} of [result.income,result.easy]){
    assert.equal(dayCount,10);
    function check(screen,key,wave,used){
      const {trips}=branches.byWave?.[wave][screenKey(screen)]??branches.nodes[key];
      const taken=new Set(used);
      for(const row of trips){
        assert.ok(screen.includes(row.theme));
        assert.equal(partyIssue('underground',row.order.map(k=>stock.byKey.get(k))),null);
        for(const k of row.order){assert.ok(!taken.has(k));taken.add(k);}
      }
      if(taken.size===30)return 1;
      return nextScreens(screen,trips.map(r=>r.theme)).reduce((n,s)=>n+check(s,(key?key+'/':'')+screenKey(s),wave+1,taken),0);
    }
    assert.equal(check(q.target.themes,'',0,[]),branches.paths);
  }
});
