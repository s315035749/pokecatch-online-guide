import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withEliteRelease} from '../shared/elite-release.mjs';
import {withDexRelease} from '../shared/capture-dex-101.mjs';
import {guideTarget,challengeHeading} from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import {challengeRegion,eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {example} from './box-elite-example.mjs';

const data=name=>JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+name+'.json',import.meta.url)));
const bosses=withEliteRelease(data('legend-challenges').bosses,data('legend-elite-v1'));
const {shiny}=withDexRelease(data('capture-union-v1'),data('capture-dex-101'));
const tiers=['1','2','3','4','5'];
const rows=[
  ['boss',bosses,b=>['0',...(b.hasElite?tiers:[]),...(shiny[b.foeId]||[64901,64902,64903,64904].includes(b.foeId)?['chroma']:[])]],
  ['league',data('league-challenges').leagues,()=>tiers],
  ['mega-raid',data('mega-raid-challenges').bosses,b=>['capture',...tiers,...(shiny[b.foeId]?['chroma']:[])]],
  ['chapter-mega-raid',data('chapter-mega-raids').bosses,b=>b.shinyOnly?['shiny']:['normal','shiny']]
];
const locale={t:(zh,en)=>en,pokeName:id=>String(id),regionName:r=>r};
const sample=example();
const seen=new Set();

test('all supported challenge selections have a model',()=>{
  const targets=rows.flatMap(([mode,roster,options])=>roster.flatMap(row=>
    options(row).map(diff=>JSON.stringify(guideTarget(mode,row,diff)))));
  assert.equal(new Set(targets).size,554);
});

for(const [mode,roster,options] of rows){
  test('every selectable '+mode+' target reaches the matching battle model',()=>{
    for(const row of roster)for(const diff of options(row)){
      const target=guideTarget(mode,row,diff);
      const label=[mode,row.foeId??row.region,diff].join('/');
      assert.ok(target,label);
      assert.equal(seen.has(JSON.stringify(target)),false,label);
      seen.add(JSON.stringify(target));
      const heading=challengeHeading(target,locale);
      assert.doesNotMatch(heading.name+heading.label,/undefined|null/);
      assert.ok(challengeRegion(target),label);
      const result=eliteScope({...sample,target,context:{simulation:true}});
      assert.equal(result.status,'ready',label+' '+result.reason);
      const {team,condition}=orderedTeam(result.scope,{order:[result.pool[0].key]});
      const model=prepare({...condition,team});
      const expected=diff==='0'?row.kind:diff==='capture'?'mega':diff==='chroma'?'chroma':
        mode==='chapter-mega-raid'?'chapterRaid':mode==='league'?'league':'elite';
      assert.equal(model.mode,expected,label);
      if(mode==='league'){
        assert.equal(model.groups.length,row.battleCount,label);
        assert.equal(condition.target,row.region,label);
        assert.equal(heading.foe,undefined);
      }else{
        assert.equal(model.groups[0].team[0].id,row.foeId,label);
        assert.equal(heading.foe,row.foeId,label);
        assert.equal(model.groups[0].team[0].shiny,['chroma','shiny'].includes(diff),label);
      }
      assert.equal(model.catchRate>0,['0','chroma','capture'].includes(diff),label);
      if(tiers.includes(diff))assert.equal(model.tier,Number(diff),label);
    }
  });
}
