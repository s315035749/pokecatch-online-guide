import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import dex from '../docs/.vitepress/data/pokemon-index.json' with {type:'json'};
import {beingOf,speciesOf,teamApart,moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';

const local=existsSync(new URL('../../cache/app.js',import.meta.url));
test('offline Box identity and Elite restrictions match the local engine', {skip:!local},async()=>{
  const {createEngine}=await import('../../sim/core/engine.mjs');
  const e=await createEngine({autoUpdate:false});
  const {Game:G,CONFIG}=e.g;
  assert.equal(e.manifest.build,db.build);
  assert.equal(CONFIG.VERSION,db.version);
  assert.equal(CONFIG.ELITE.LEGENDS,1);
  for(const id of Object.keys(db.stats).map(Number)){
    for(const shiny of [false,true]){
      const mon={id,shiny};
      assert.equal(beingOf(mon),G.beingOf(mon),String(id));
      assert.equal(speciesOf(mon),G.speciesOf(mon),String(id));
    }
    assert.equal(!!(dex[id].legendary||dex[id].mythical),G.isLegend(id));
    const learned=new Map();
    for(const [level,k,source] of G.learnAllOf({id})){
      if(!learned.has(k)&&e.g.MOVES[k]&&!CONFIG.MOVE_BLACKLIST.includes(k)&&
        (G.movePower(k)>0||e.g.STATUS.MOVES[k]))learned.set(k,level||G.PREVO[source]?.level||0);
    }
    for(const level of new Set([1,100,...learned.values()])){
      if(level>100)continue;
      assert.deepEqual(moveOptions({id,level}).sort(),[...learned].filter(([,lv])=>lv<=level).map(([k])=>k).sort());
    }
  }
  for(const [id,others] of CONFIG.TEAM_APART)for(const peer of others){
    assert.ok(teamApart({id},{id:peer}));
    assert.ok(teamApart({id:peer},{id}));
  }
});
