import test from 'node:test';
import assert, { deepStrictEqual as same } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { qualified } from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import { readStage } from '../docs/.vitepress/theme/utils/eliteFull.mjs';
import { winBand, canRaise } from '../docs/.vitepress/theme/utils/eliteWinBands.mjs';
import { replayAvailable } from '../docs/.vitepress/theme/utils/eliteCards.mjs';

const data = file => readFileSync(new URL('../docs/.vitepress/data/'+file+'.json', import.meta.url),'utf8');
const manifest = JSON.parse(data('elite-full'));
const text = data('elite-loan-options');
const {version, choices} = JSON.parse(text);
function cardFor(key) {
  const [stage,group] = key.split('#');
  const pack = JSON.parse(data('elite-full/'+manifest.files[stage]));
  return readStage(pack,stage).cards.find(c => c.group === Number(group));
}

// Reviewed pairs are mutually exclusive cards of the same friend species.
// Stage, original group, previous wins, optional wins, winning turns, guest, owned ranks, gems.
const pairs = [
  ['elite/383/1#9718',67,40,431,72541,'11110',4],
  ['elite/383/2#8176',22,20,235,72541,'22222',15],
  ['elite/640/2#8636',122,27,486,71271,'11111',5],
  ['elite/73821/1#10847',47,26,341,709,'11111',5],
  ['elite/719/5#4323',82,62,1465,72081,'55555',75],
  ['elite/77191/5#4746',151,67,1574,72081,'55555',75],
  ['chroma/717/0#1603',680,520,17264,181,'55555',75],
];
test('the small supplement contains only seven distinct, already populated roster paths',()=>{
  same(Object.keys(choices).sort(),pairs.map(p=>p[0]).sort());
  same(version,manifest.version);
  assert.doesNotMatch(text,/\.local|worktrees|seed|uid|signature|evidence|replaySeed|account/i);
  assert(!qualified({encounter:'chroma'},{wins:361,n:1000}));
  assert(!qualified({encounter:'elite'},{wins:19,n:1000}));
});

for(const [key,oldWins,wins,turns,guest,ranks,gems] of pairs) test(key+' keeps the default and binds the alternative to its own training',()=>{
  const capture=key.startsWith('chroma/');
  const card=cardFor(key);
  const row=choices[key];
  const [path]=card.variants;
  const original=path.initial.options[0];
  const [range]=path.bands.filter(b=>b.index===winBand(row));
  same([card.category,path.needsOwn,path.slot,path.guest,original.id,original.wins],
    ['regular',false,row.slot,guest,row.base,oldWins]);
  same([range.points.length,range.anchor.build.id,range.anchor.tier.options.length],[1,row.base,1]);
  same([row.wins,row.turns,row.lead,row.n,row.night],[wins,turns,0,1000,capture]);
  assert(qualified({encounter:key.split('/')[0]},row));
  same(row.team.map(m=>m.id),card.ids);
  same(row.team.map(m=>m.shinyBonus),[capture?8:20,6,6,6,6,6]);
  same(original.request.team[row.slot].shinyBonus,capture?20:8);
  same(row.team.map(m=>m.ban),original.request.team.map(m=>m.ban));
  same(row.team.slice(1).map(m=>m.rank).join(''),ranks);
  same(row.team.map(m=>m.feeds),capture?[16,8,16,16,16,16]:[16,0,0,0,0,0]);
  same(row.cost.slice(0,5),[0,0,capture?5:0,capture?72:0,gems]);
  same(row.extra,path.extra.map(m=>m.id));
  same(row.extra,capture?[409]:[]);
  const request={team:row.team.map((m,i)=>({...m,level:100,shiny:true,eliteGuest:i===row.slot}))};
  const option={...row,request,measured:version};
  assert(!canRaise(option,original));
  assert(!replayAvailable({},version,option));
  for(const other of card.variants){
    if(other!==path)assert(other.needsOwn && other.extra.some(m=>m.id===guest && m.shiny));
    for(const b of other.bands)for(const p of b.points)for(const build of p.tier.options)
      assert.notEqual(build.id,row.id);
  }
});
test('Yveltal retains both gated paths and requires a second species in addition to Ampharos',()=>{
  const card=cardFor('chroma/717/0#1603');
  same(card.condition,{id:181,shiny:true});
  same(card.variants.map(v=>[v.slot,v.initial.wins,v.extra.map(m=>m.id)]),
    [[0,680,[409]],[-1,532,[181,409]],[1,608,[181,409]]]);
});
