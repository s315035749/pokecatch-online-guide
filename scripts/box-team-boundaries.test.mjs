import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sample} from './box-team-fixtures.mjs';
import {inspectTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {boundaryResult,unit,prepareGroups} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {prepare,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};

// Inject only the initial boundary or freeze state. Keep the production
// combat and floor transition functions intact, without runtime test flags.
const url=new URL('../docs/.vitepress/theme/utils/winCombat.mjs',import.meta.url);
const src=readFileSync(url,'utf8').replace(/from '([^']+)'/g,(_,path)=>"from '"+new URL(path,url).href+"'")
  .replace('let turns=0,calm=0;',`
    let turns=0,calm=0;
    if(group.freeze)for(const m of [...side,...enemies])m.status='freeze';
    if(group.tie)calm=8;
  `);
const {fight,hit,choices,fresh}=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {hit,choices,fresh};').toString('base64'));

test('climbs scale surviving HP to six slots, other battles count fainted members',()=>{
  const row=(hp,max)=>({hp,mon:{max}});
  const party=[row(608,608),row(0,3226)],enemy=[row(1857,3092)];
  for(const mode of ['tower','candy']){
    const check=(team,hp)=>boundaryResult(mode,0,team,[row(hp,600)]);
    assert.equal(boundaryResult(mode,0,party,enemy),'defeat');
    assert.equal(check(party,100),'defeat');
    assert.equal(check(party,99),'victory');
    assert.equal(check([row(10,10),row(10,30),row(-10,80)],100),'defeat');
    assert.equal(check([row(10,10),row(10,30),row(-10,80)],99),'victory');
    assert.equal(check(Array(5).fill(row(1,1)),500),'defeat');
    assert.equal(check(Array(6).fill(row(1,1)),500),'victory');
    assert.equal(boundaryResult(mode,0,party,[row(1,1),row(-5,6)]),'victory');
  }
  assert.equal(boundaryResult('zone',0,party,enemy),'defeat');
  assert.equal(boundaryResult('underground',0,party,enemy),'fled');
  assert.equal(boundaryResult('elite',1,[row(1,1)],enemy),'defeat');
  assert.equal(boundaryResult('underground',0,[row(1,1)],[row(1,1)]),'fled');
  assert.equal(boundaryResult('underground',0,[row(3573,3573),row(-632,632)],[row(198,263)]),'victory');
});

test('only Underground advances on a losing stall, with no knockout credit',()=>{
  for(const mode of ['candy','underground','tower']){
    const {condition,team}=inspectTeam(sample(mode==='tower'?'candy':mode));
    const fromFloor=mode==='candy'?4:10;
    const model=prepare({...condition,team,mode,...mode==='tower'&&{target:'normal'},seed:29201,runs:100,fromFloor,toFloor:fromFloor+2});
    const entries=[];
    for(const group of model.groups)group.tie=true;
    const out=fight(model,randomStream(29201),model.groups,(group,r)=>entries.push([group.floor,!!r.exited]));
    assert.equal(out.cleared,0);
    if(mode==='underground'){
      assert.ok(entries.every(([,exited])=>exited));
      assert.equal(out.exits,entries.length);
      assert.equal(out.stage,3);
      assert.ok(out.win);
      assert.ok(model.groups.some(g=>g.guard&&g.heal));
    }else{
      assert.deepEqual(entries,[[fromFloor,false]]);
      assert.deepEqual([out.exits,out.stage,out.win,out.failure],[0,0,false,'#'+fromFloor]);
    }
    if(mode==='candy'){
      assert.ok(model.groups.at(-1).heal);
      const report=simulate({...condition,team,seed:29201,runs:100,fromFloor:5,toFloor:5});
      assert.equal(report.avgStage,1);
      assert.equal(report.avgDamage,0);
    }
  }
});

test('electric immunity skips active paralysis but consumes damage effect rolls even on Tri Attack',()=>{
  const ids=Object.keys(db.stats).filter(id=>db.stats[id].types.includes('electric')).map(Number);
  assert.equal(ids.length,54);
  assert.deepEqual(new Set(db.immunity.paralysis),new Set(ids));
  function strike(id,key,tri=.5,active=false){
    const source=key==='tri-attack'?82:25;
    const a=unit({id:source,level:60},0,1),b=unit({id,level:100},0,1);
    a.moves=a.moves.filter(m=>m.key===key||active&&m.key==='thunder-wave');
    const opts=choices(a,b,{},false,false),v=fresh(b);
    const rolls=[...(opts.effects.length?[.99]:[]),.5,.5,.5,tri,0];
    let n=0;
    const damage=hit(fresh(a),v,opts,1,()=>rolls[n++]);
    return [v.status,n,opts.effects.length,damage];
  }
  assert.deepEqual(strike(25,'tri-attack'),['',5,0,5]);
  assert.deepEqual(strike(25,'tri-attack',0),['burn',5,0,5]);
  assert.deepEqual(strike(25,'tri-attack',.99),['freeze',5,0,5]);
  assert.deepEqual(strike(25,'thunderbolt',0),['',4,0,2]);
  assert.deepEqual(strike(7,'tri-attack',.5),['paralysis',5,0,4]);
  assert.deepEqual(strike(25,'thunderbolt',0,true),['',4,0,2]);
  assert.equal(strike(7,'thunderbolt',0,true)[2],1);
});

test('opening queue gets a ninth pair, or a 201st round with damage',()=>{
  for(const [seed,frozen,turns,win] of [[29368,true,9,false],[29461,true,9,true],[29368,false,201,true]]){
    const party=[248,94,212,47,442,130].map(id=>({id,level:100}));
    const group={kind:'wild',slots:1,team:[{id:74,level:63}],end:true,freeze:frozen};
    const model={mode:'chapter',condition:{night:false},tier:0,groups:[group],
      allies:party.map(m=>unit(m,0,db.hpBoost))};
    prepareGroups(model);
    if(!frozen){
      for(const m of [...model.allies,...group.monsters])m.max*=10000;
    }
    const out=fight(model,randomStream(seed));
    assert.deepEqual([out.turns,out.win],[turns,win]);
  }
});
