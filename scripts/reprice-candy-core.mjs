// Reprice the v1.0.0 six-run summaries. No engine, network or team search needed.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const path='docs/.vitepress/data/candy-core.json';
const source='8d881078fe90d51c8a30fc5a3453ed1abec94c0c';
const old=JSON.parse(execFileSync('git',['show',source+':'+path],{cwd:root,encoding:'utf8'}));
assert.equal(old.build,'5c4243f096');
assert.equal(old.trials,6);
assert.equal(old.types.length,18);
// Historical cumulative Mega XL totals, including doubled rewards. From
// candy-factory.json: cumBig and cumBig minus stepCandyQty for the preceding 5F.
const oldBig={"45":17,"50":22,"55":28,"60":42,"65":50,"70":70,"75":82,"80":110,"85":127,"90":169,"95":195,"100":257,"105":294,"110":384};
// v0.6.245 / 293b5bb7e4: CandyRun.stepOf + isSB, cumulative per completed 5F.
// Columns: floor, XL, Mega XL, Rare Candy.
const payouts=[
  [5,8,0,0],
  [10,17,0,5],
  [15,27,0,5],
  [20,38,0,10],
  [25,51,0,10],
  [30,51,4,15],
  [35,51,8,15],
  [40,51,12,15],
  [45,51,17,15],
  [50,51,22,20],
  [55,51,28,20],
  [60,51,35,20],
  [65,51,43,20],
  [70,51,53,25],
  [75,51,65,25],
  [80,51,79,25],
  [85,51,96,25],
  [90,51,117,30],
  [95,51,143,30],
  [100,51,174,30],
  [105,51,211,30],
  [110,51,256,35]
];
const pay=f=>payouts[Math.floor(f/5)-1];
for (const [f,xl,big,rare] of payouts) {
  assert.equal(rare,5*[10,20,30,50,70,90,110].filter(t=>t<=f).length);
  assert(xl>=0&&big>=0);
}
assert.equal(pay(100)[3]*2,60);
const mean=values=>values.reduce((s,v)=>s+v,0)/values.length;
const rounded=values=>Number(mean(values).toFixed(1));
const fields=['rare','xl','big','xp'];
const byField=fn=>Object.fromEntries(fields.map(k=>[k,fn(k)]));
const periods=perRun=>({perRun,daily1:{...perRun},daily2:byField(k=>2*perRun[k])});

// Keep the minimum and maximum. Enumerate all sorted integer samples matching
// both reported means. Accept only a unique histogram at reward boundaries.
function project(team){
  assert.equal(new Set(team.ids).size,6);
  assert.equal(team.xl,51);
  assert(team.min>=50&&team.max<110&&team.max-team.min<=12);
  const possibilities=new Set();
  function visit(prefix){
    if(prefix.length===old.trials-1){
      const floors=[...prefix,team.max];
      if(rounded(floors)!==team.avg)return;
      const bands=floors.map(f=>f-f%5);
      if(rounded(bands.map(f=>oldBig[f]))===team.big)possibilities.add(JSON.stringify(bands));
      return;
    }
    for(let f=prefix.at(-1);f<=team.max;f++)visit([...prefix,f]);
  }
  visit([team.min]);
  assert.equal(possibilities.size,1,'Missing or ambiguous payout distribution: '+team.ids);
  const rewardBands=JSON.parse([...possibilities][0]);
  const samples=rewardBands.map(f=>{
    const [floor,xl,big,rare]=pay(f);
    assert.equal(floor,f);
    return {xl,big,rare,xp:150000*xl+600000*big};
  });
  const reach=Object.fromEntries([50,60,70,80,90,100,110].map(f=>[f,rewardBands.filter(b=>b>=f).length/old.trials]));
  const amounts=periods(byField(k=>mean(samples.map(s=>s[k]))));
  const crossings=[50,70,90,110].reduce((n,f)=>n+rewardBands.filter(b=>b>=f).length,0);
  assert.equal(samples.reduce((n,s)=>n+s.rare,0),15*old.trials+5*crossings);
  const {ids,avg,min,max,flavors}=team;
  return {ids,avg,min,max,...(flavors?{flavors}:{}),rewardBands,reach,...amounts};
}
const types=old.types.map(({type,color,zh,r0,r5})=>({type,color,zh,r0:project(r0),r5:project(r5)}));
const longTerm=Object.fromEntries(['r0','r5'].map(tier=>[tier,periods(byField(k=>mean(types.map(row=>row[tier].perRun[k]))))]));
const output={gameVersion:old.gameVersion,build:old.build,sampleVersion:old.gameVersion,sampleBuild:old.build,
  rewardVersion:'0.6.245',rewardBuild:'293b5bb7e4',method:'historical-5F-projection',trials:old.trials,
  rareCandyDailyCap:'unlimited',rotation:'equal-weight-estimate',names:old.names,types,longTerm};
if(process.argv.includes('--write'))writeFileSync(root+path,JSON.stringify(output,null,2)+'\n');
assert.deepEqual(JSON.parse(readFileSync(root+path,'utf8')),output);
console.log('Checked 36 original lineups, 216 reward bands, 2 periods and both long-term estimates.');
