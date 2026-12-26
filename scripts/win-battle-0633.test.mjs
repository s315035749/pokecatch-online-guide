import test from 'node:test';
import assert from 'node:assert/strict';
import {matchupRating,turnQueue} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {zoneRules} from './win-battle-rules.mjs';

test('zone export retains local night and complete weather damage overrides',()=>{
  const zones=[{id:488,moon:'full'},{id:717,when:'night'},{id:719}];
  const mega={id:73821,mega:true,weather:'storm',weatherDamage:{water:1.1,fire:.9,grass:.75}};
  const byId=Object.fromEntries([...zones,mega].map(z=>[z.id,z]));
  const g={CONFIG:{LEGEND_ZONE:{},ELITE:{TIERS:[1]}},LegendZones:{
    ZONES:zones,MEGA_ZONES:[mega],ROAM_ZONES:[],ELITE_ADJ:{},
    get:id=>byId[id],eliteFoe:z=>z.id,eliteKnobs:()=>({hp:1,power:1})
  }};
  const table=zoneRules(g,byId);
  assert.deepEqual(table.zones.map(z=>z.night),[true,true,false]);
  assert.deepEqual(table.extraZones[0].damage,mega.weatherDamage);
});

test('native tie order consumes the same random stream as the host sort',()=>{
  const side=[138,437,266,437,95,309,178].map(spe=>({mon:{stats:{spe}}}));
  for(let seed=82008000;seed<82008032;seed++){
    const expected=randomStream(seed),actual=randomStream(seed);
    const ordered=side.slice().sort((a,b)=>b.mon.stats.spe-a.mon.stats.spe||expected()-.5);
    const trial={native:true};
    const queue=turnQueue(side.slice(0,6),side.slice(6),actual,trial);
    assert.deepEqual(queue.map(m=>side.indexOf(m)),ordered.map(m=>side.indexOf(m)));
    assert.equal(actual(),expected());
    assert.ok(!trial.multi);
  }
  const tied=Array.from({length:3},()=>({mon:{stats:{spe:100}}})),trial={native:true};
  turnQueue(tied,[],()=>.8,trial);
  assert.equal(trial.multi,true);
});

test('two active opponents combine pressure and penalize the largest weakness once',()=>{
  const pair=(out,turns,eff)=>({out:{turns:out},incoming:{turns,main:{eff}},value:Math.log2(turns/out)});
  const a=pair(2,8,4),b=pair(16,8,2);
  assert.equal(matchupRating([a],true),2);
  assert.equal(matchupRating([a,b],false),.5);
  assert.equal(matchupRating([a,b],true),-.5);
  assert.equal(matchupRating([pair(2,8,1),b],true),.5);
});

test('a duel may request two active opponents, keeping single combat as the default',()=>{
  const q={mode:'duel',target:3,night:false,team:[defaultMember(289),defaultMember(376)],
    enemies:[defaultMember(130),defaultMember(248)]};
  assert.equal(prepare(q).groups[0].slots,1);
  assert.equal(prepare({...q,slots:2}).groups[0].slots,2);
  assert.throws(()=>prepare({...q,slots:3}),RangeError);
});
