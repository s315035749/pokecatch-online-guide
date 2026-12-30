import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import manifest from '../docs/.vitepress/data/elite-full.json' with {type:'json'};
import guide from '../docs/.vitepress/data/elite-core.json' with {type:'json'};
import { guideTarget } from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import { stageId, qualified } from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import { readStage } from '../docs/.vitepress/theme/utils/eliteFull.mjs';
import { canRaise,winBand } from '../docs/.vitepress/theme/utils/eliteWinBands.mjs';
import { eligibleTraining } from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';
import { replayAvailable } from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import { bind } from './build-elite-full.mjs';

const eq=assert.deepEqual;
const packs=new Map();
function view(key){
  const name=manifest.files[key];
  if(!packs.has(name)){
    const file=new URL('../docs/.vitepress/data/elite-full/'+name+'.json',import.meta.url);
    const text=readFileSync(file,'utf8');
    assert.doesNotMatch(text,/.local|[\\/](?:cards|worktrees)|seed|uid|screen|signature|evidence|replaySeed/i);
    packs.set(name,JSON.parse(text));
  }
  return readStage(packs.get(name),key);
}

test('all 554 initial targets resolve using the guide menu and 63 separate rematches',()=>{
  const {bosses,leagues,raids,chapters}=guide.catalog;
  const tiers=['1','2','3','4','5'];
  const actual=[];
  function collect(mode,rows,choices){
    for(const entry of rows)for(const diff of choices){
      const target=guideTarget(mode,entry,diff);
      if(target)actual.push(stageId(target));
    }
  }
  collect('boss',bosses,['0',...tiers,'chroma']);
  collect('league',leagues,tiers);
  collect('mega-raid',raids,['capture',...tiers,'chroma']);
  collect('chapter-mega-raid',chapters,['normal','shiny']);
  const keys=Object.keys(manifest.files);
  const repeat=keys.filter(k=>k.endsWith('/repeat'));
  eq(repeat.length,63);
  assert(repeat.every(k=>k.endsWith('/5/repeat') && actual.includes(k.slice(0,-7))));
  eq([...new Set(actual)].sort(),keys.filter(k=>!repeat.includes(k)).sort());
});

test('both sources retain the signed roster counts, empty cards, gates and monotone band points',()=>{
  const counts={};
  for(const key of Object.keys(manifest.files)){
    const {source,cards,version}=view(key);
    eq(source,key.startsWith('elite/')?'regular':'special');
    eq(version,'0.6.354');
    const c=counts[source]??={stages:0,cards:0,empty:0,gated:0,paths:0,points:0,ties:0,options:0};
    c.stages++;
    c.cards+=cards.length;
    eq(cards.length,key==='chroma/383/0'?30:20);
    eq(new Set(cards.map(card=>[...card.ids].sort().join(','))).size,cards.length);
    eq(new Set(cards.map(card=>card.night)).size,1);
    let legend=false;
    const seen=new Set();
    for(const card of cards){
      if(card.category==='legend')legend=true;
      else assert(!legend);
      if(!card.variants.length){c.empty++;assert(!card.condition);continue}
      if(card.variants.every(v=>v.needsOwn)){c.gated++;assert(card.condition)}
      eq(new Set(card.variants.map(v=>v.slot)).size,card.variants.length);
      for(const path of card.variants){
        c.paths++;
        if(path.needsOwn)assert(path.extra.some(m=>m.id===card.condition.id && m.shiny));
        if(key.endsWith('/repeat')||key.startsWith('roam/'))eq(path.slot,-1);
        assert(path.bands.some(b=>b.anchor.tier===path.initial));
        eq(new Set(path.bands.map(b=>b.index)).size,path.bands.length);
        for(const band of path.bands){
          assert(band.points.includes(band.anchor));
          assert(band.points.length>=1 && band.points.length<=5);
          for(const [j,{tier,build}] of band.points.entries()){
            c.points++;
            if(j)assert(canRaise(build,band.points[j-1].build));
            eq(winBand(tier),band.index);
            if(tier.options.length>1)c.ties++;
            eq(new Set(tier.options.map(o=>JSON.stringify(o.request.team))).size,tier.options.length);
            for(const b of tier.options){
              assert(!seen.has(b.id));seen.add(b.id);
              c.options++;
              eq([b.n,b.wins,b.measured,b.night],[1000,tier.wins,version,card.night]);
              assert(qualified({encounter:key.split('/')[0]},b));
              assert(!replayAvailable({},version,b));
              const team=b.request.team;
              eq(team.map(m=>m.id),card.ids);
              assert(eligibleTraining(team));
              eq(team.flatMap((m,i)=>m.eliteGuest?[i]:[]),path.slot<0?[]:[path.slot]);
              assert(b.cost.length===7 && b.cost.every(n=>Number.isFinite(n)&&n>=0));
              assert(team[b.lead] && b.turns>=b.wins);
            }
          }
        }
      }
    }
  }
  eq(counts,{
    regular:{stages:418,cards:8360,empty:91,gated:34,paths:22278,points:44998,ties:728,options:45738},
    special:{stages:199,cards:3990,empty:116,gated:35,paths:11071,points:12856,ties:0,options:12856}
  });
});

test('one Zapdos roster retains all three loan choices and the two Shiny Golem prerequisites',()=>{
  const card=view('elite/145/1').cards[0];
  eq([card.group,card.ids,card.condition.id],[9396,[76,72481,55501,248,462,445],76]);
  eq(card.variants.map(v=>[v.guest,v.needsOwn,v.initial.wins]),[[76,false,988],[undefined,true,998],[72481,true,1000]]);
  eq(card.variants[0].bands.map(b=>b.points.map(p=>p.tier.wins)),[[771,579],[988]]);
  eq(card.variants[0].initial.options[0].request.team.map(m=>m.shinyBonus),[8,6,6,6,6,6]);
  const gated=view('mega/71502/0').cards.find(c=>c.group===36);
  eq(gated.condition.id,630);
  assert(gated.variants.every(v=>v.needsOwn));
  const empty=view('elite/151/5/repeat').cards.find(c=>c.group===2155);
  eq(empty.variants,[]);
  eq(empty.ids.length,6);
});

test('signed binding refuses mismatched borrowed card, order, group, denominator or version',()=>{
  const stage='elite/145/1',build=view(stage).cards[0].variants[0].initial.options[0];
  const {team}=build.request;
  const row={...build,team,stage,group:9396,app:manifest.app,build:manifest.build,evidence:'fixture'};
  const b={...row,index:0,key:'test',source:'original',signature:'test',uids:[1,2,3,4,5,6],firstUid:row.lead+1,
    rowSha256:createHash('sha256').update(JSON.stringify(row)).digest('hex'),ids:team.map(m=>m.id),card:{...team[0],sb:8}};
  const d={...b,bill:{cost:row.cost},pass:true,notEntered:0,exit:0};
  bind(row,b,d,stage,0);
  for(const change of [{card:{...b.card,sb:20}},{ids:[...b.ids].reverse()},{firstUid:null},{group:0},{n:200},{wins:999}]){
    assert.throws(()=>bind(row,{...b,...change},d,stage,0));
  }
  assert.throws(()=>bind({...row,measured:'0.6.353'},b,d,stage,0));
});
