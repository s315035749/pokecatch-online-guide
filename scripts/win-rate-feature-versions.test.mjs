import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {releases} from '../shared/feature-releases.mjs';

const docs=new URL('../docs/',import.meta.url);
const components=new URL('.vitepress/theme/components/',docs);
const read=url=>readFileSync(url,'utf8');

test('each simulation, home panel and guide page has an independent history',()=>{
  const ids=new Set();
  for(const prefix of ['','en/']){
    for(const section of ['guide','reference','tools']){
      const dir=new URL(prefix+section+'/',docs);
      for(const file of readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.md'))){
        const key=section+'/'+file.replaceAll('\\','/').slice(0,-3);
        ids.add(key);
        const title=read(new URL(file.replaceAll('\\','/'),dir)).match(/^# .+$/m)?.[0];
        assert.ok(title,key);
        assert.doesNotMatch(title,/\bv\d+\.\d+\.\d+/,key+' version must come from the registry');
      }
    }
  }
  const modes=read(new URL('SimModes.vue',components));
  for(const [,mode] of modes.matchAll(/^\s*\['(\w+)',/gm))ids.add('sim/'+mode);
  for(const file of readdirSync(components).filter(f=>f.endsWith('.vue'))){
    const source=read(new URL(file,components));
    for(const [,key] of source.matchAll(/<FeatureVersion feature="(home\/[\w-]+)"/g))ids.add(key);
  }
  assert.deepEqual(new Set(Object.keys(releases)),ids);
});

test('localized release notes are dated, unique and newest first',()=>{
  for(const [key,rows] of Object.entries(releases)){
    assert.ok(rows.length,key);
    for(const [i,r] of rows.entries()){
      assert.match(r.version,/^\d+\.\d+\.\d+$/,key);
      assert.equal(new Date(r.date).toISOString().slice(0,10),r.date,key);
      assert.ok(r.zh.trim() && r.en.trim(),key);
      if(r.baseline)assert.equal(i,rows.length-1,key);
      if(i){
        const newer=rows[i-1];
        assert.ok(newer.date>=r.date,key);
        assert.ok(newer.version.localeCompare(r.version,'en',{numeric:true})>0,key);
      }
    }
  }
  assert.ok(releases['sim/tower'].some(r=>r.version==='1.0.1'&&r.zh.includes('BP')&&r.en.includes('BP')));
});
