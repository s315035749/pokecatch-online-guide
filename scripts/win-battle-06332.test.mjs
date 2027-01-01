import test from 'node:test';
import assert from 'node:assert/strict';
import {battleEnvironment,available,defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {moveOptions,editMoves} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {boxMembers,parseBox,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};

const revised=['0.6.332','0.6.341','0.6.342','0.6.40','0.6.401'].includes(db.version);
const sleep=['hypnosis','dark-void'];
test('Darkrai has the same sleep moves as an ally and an enemy, including both level boundaries',()=>{
  assert.deepEqual(db.stats[491].learn.filter(([,k])=>sleep.includes(k)),
    revised?[[28,'dark-void']]:[[28,'hypnosis'],[69,'dark-void']]);
  for(const level of [27,28,68,69,100]){
    const member=defaultMember(491,level);
    const expected=level<28?[]:revised?['dark-void']:level<69?['hypnosis']:sleep;
    const model=prepare({mode:'duel',target:491,team:[member],enemies:[member],night:false});
    for(const side of [model.allies[0],model.groups[0].monsters[0]]){
      assert.deepEqual(side.moves.filter(m=>m.effect==='sleep').map(m=>m.key),expected);
    }
  }
  assert.deepEqual([db.moves['dark-void'].type,db.moves['dark-void'].chance],['dark',.6]);
});

test('An old Hypnosis ban stays attached to its key and never disables Dark Void',()=>{
  const saved=pickBox({mons:[{id:491,level:28,ban:['hypnosis']}]});
  const [m]=boxMembers(parseBox(JSON.stringify(saved)));
  const active=x=>prepare({mode:'duel',target:248,team:[x],enemies:[defaultMember(248)],night:false})
    .pairs[0][0].out.effects.filter(a=>a.effect==='sleep').map(a=>a.key);
  assert.deepEqual(active(m),revised?['dark-void']:[]);
  assert.deepEqual(moveOptions(m).filter(k=>sleep.includes(k)),[revised?'dark-void':'hypnosis']);
  if(revised){
    assert.equal(editMoves(m,{restore:['hypnosis']}),null);
    const muted=editMoves(m,{disable:['dark-void']});
    assert.deepEqual(active(muted),[]);
    assert.deepEqual(active(editMoves(muted,{restore:['dark-void']})),['dark-void']);
  }
  assert.deepEqual(m.ban,['hypnosis']);
});

test('Displayed encounter time and terrain agree with the battle plan after switching targets',()=>{
  const scoped=!!db.battle?.scopedNight;
  for(const [mode,id,local] of [['zone',491,true],['elite',717,true],['chroma',720,false],
    ['mega',71501,false],['mega',71502,false],['event',146,false],['candy','water',false],['gym',3,null]]){
    const row=available[mode].find(x=>x.id===id);
    for(const night of [false,true]){
      const fixed=scoped&&local!==null;
      const env=battleEnvironment(mode,row,night);
      const m=prepare({mode,target:id,night,tier:mode==='elite'?1:0,team:[defaultMember(248)],
        date:'2027-02-17',fromFloor:1,toFloor:1});
      assert.equal(env.fixed,fixed);
      assert.equal(env.night,fixed?local:night);
      assert.equal(m.night??night,env.night);
      assert.equal(m.weather,env.weather);
      if(mode==='mega'&&scoped)assert.equal(env.weather,'psyche');
      if(mode==='event')assert.equal(env.weather,'clear');
    }
  }
});
