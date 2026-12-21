import assert from 'node:assert/strict';
import test from 'node:test';
import {findMembers} from '../docs/.vitepress/theme/utils/winSearch.mjs';
import index from '../docs/.vitepress/data/pokemon-index.json' with {type:'json'};

const ids=q=>findMembers(q).map(p=>p.id);

test('Single-character search returns all matching forms, including Tyrantrum beyond the old cutoff',()=>{
  const matches=ids('龙');
  assert.deepEqual(matches,Object.values(index).filter(p=>p.nameZh.includes('龙')).map(p=>p.id));
  assert.ok(matches.indexOf(697)>17);
  assert.deepEqual(ids('怪颚龙'),[697]);
  assert.deepEqual(ids('  tYRantrum  '),[697]);
});

test('The shared party and opponent search keeps forms, exact IDs and empty queries distinct',()=>{
  assert.deepEqual(ids('#646'),[646,64601,64602]);
  assert.deepEqual(ids('64602'),[64602]);
  assert.deepEqual(ids('#697'),[697]);
  assert.deepEqual(ids(' # '),[]);
  assert.deepEqual(ids('   '),[]);
});
