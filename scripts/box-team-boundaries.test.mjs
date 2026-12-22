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
const {fight}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));

test('fraction includes fainted members except in factory, and clamps negative HP',()=>{
  const row=(hp,max)=>({hp,mon:{max}});
  const party=[row(608,608),row(0,3226)],enemy=[row(1857,3092)];
  assert.equal(boundaryResult('candy',0,party,enemy),'victory');
  assert.equal(boundaryResult('underground',0,party,enemy),'fled');
  assert.equal(boundaryResult('elite',1,[row(1,1)],enemy),'defeat');
  assert.equal(boundaryResult('underground',0,[row(1,1)],[row(1,1)]),'fled');
  assert.equal(boundaryResult('underground',0,[row(3573,3573),row(-632,632)],[row(198,263)]),'victory');
});

test('exits grant stage progress without credit for a knockout, and preserve camps',()=>{
  for(const mode of ['candy','underground']){
    const {condition,team}=inspectTeam(sample(mode));
    const fromFloor=mode==='candy'?4:10;
    const model=prepare({...condition,team,seed:29201,runs:100,fromFloor,toFloor:fromFloor+2});
    const entries=[];
    for(const group of model.groups)group.tie=true;
    const out=fight(model,randomStream(29201),model.groups,(group,r)=>entries.push([group.floor,r.exited]));
    assert.ok(entries.every(([,exited])=>exited));
    assert.equal(out.exits,entries.length);
    assert.equal(out.cleared,0);
    assert.equal(out.stage,3);
    assert.ok(out.win);
    if(mode==='underground')assert.ok(model.groups.some(g=>g.guard&&g.heal));
    else{
      assert.deepEqual(entries.map(x=>x[0]),[4,6]);
      assert.ok(model.groups.at(-1).heal);
      const report=simulate({...condition,team,seed:29201,runs:100,fromFloor:5,toFloor:5});
      assert.equal(report.avgStage,1);
      assert.equal(report.avgDamage,0);
    }
  }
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
