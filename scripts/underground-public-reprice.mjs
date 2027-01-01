// Offline, reward-only projection of an existing public table. No battle,
// candidate nomination, or fallback from a missing histogram to a mean.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {lootModel,friendBonus,withFriendBonus} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {tripCandy} from '../docs/.vitepress/theme/utils/undergroundGoals.mjs';
import {loot640,checkedLoot} from '../docs/.vitepress/theme/utils/undergroundLootTables.mjs';
import {publicProfile} from '../docs/.vitepress/theme/utils/undergroundPublicProfile.mjs';
import source from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import distribution from '../docs/.vitepress/data/underground-floor-ranges.json' with {type:'json'};

const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
// Ordered inputs are bound separately. The two public files alone do not
// contain the 128-run selection histograms. Never use held data as a proxy.
const inputs={
  source:'3cafafe8b872d100e55e4f06a3ceb34e25679b25817a535d5e082e5a6b10d721',
  held:'1e233d2de70dbccad4a02a9535d5a5155be0db7faf78be9dda6b45a200664e8c',
  training:'1b4c9709ae3f60dc4b74dd0111a7ebf68bf687b836316e40813f3a09663fec62',
  pool:'cf8830b3c4fedc0b0cf5a3e19ee6e04aa5de13af3117557b3e82c4da56e389a0'
};
const base=lootModel();
const round=x=>Number(x.toFixed(8));
export function priceHistogram(trip,series,n){
  const {fromFloor:start,guest}=trip;
  assert(Number.isInteger(series?.min)&&series.min>=start-1&&series.min+series.counts.length<=1001,'invalid last-clear range');
  const counts={};
  let count=0;
  series.counts.forEach((v,i)=>{
    assert(Number.isSafeInteger(v)&&v>=0,'invalid frequency');
    if(v)counts[series.min+i]=v;
    count+=v;
  });
  assert(count===n&&n>0,'incomplete distribution');
  const bonus=guest===null?0:friendBonus(80);
  const {shards,geodes}=withFriendBonus(base(start,{counts,n}),bonus);
  const candy=tripCandy({start,counts,n,loan:bonus?{points:80}:undefined}).candy;
  return [shards,...geodes,candy].map(round);
}

export function reprice(training,data=source,ranges=distribution){
  assert.equal(digest(data),inputs.source,'public base mismatch');
  assert.equal(digest(ranges),inputs.held,'report archive mismatch');
  assert.equal(digest(training),inputs.training,'ordered training archive mismatch');
  assert.equal(digest(checkedLoot()),inputs.pool,'unreviewed reward pool');
  const fit=data.columns.map((c,k)=>priceHistogram(c,training[k],data.training));
  const columns=data.columns.map((c,k)=>{
    const [shards,...rest]=priceHistogram(c,ranges.byTrip[k],data.held);
    // error is the relative standard error of cleared floors in the original
    // ranking rule. It has no reward weights. Clock panels stay historical.
    return {...c,fit:fit[k],shards,geodes:rest.slice(0,5),candy:rest[5]};
  });
  const [version,build,sha256]=loot640;
  const meta={kind:'fixed-clears-v1',battleRevision:data.revision,loot:{version,build,sha256},inputs};
  const hash=digest({meta,columns});
  const revision='ug-reprice-'+hash.slice(0,16);
  const result={...data,columns,revision,repricing:{...meta,digest:hash}};
  publicProfile(result);
  return {data:result,ranges:{...ranges,revision}};
}

export function readTraining(file){
  const rows=JSON.parse(gunzipSync(readFileSync(file))).columns;
  return rows.map((row,k)=>{
    assert.equal(row.k,k,'column order mismatch');
    return row.series;
  });
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [file,destination]=process.argv.slice(2);
  assert(file&&destination,'Supply the signed training archive and a new isolated output directory');
  const {data,ranges}=reprice(readTraining(file));
  mkdirSync(destination);
  for(const [name,table] of [['underground-public',data],['underground-floor-ranges',ranges]]){
    writeFileSync(join(destination,name+'.json'),JSON.stringify(table)+'\n',{flag:'wx'});
  }
  console.log(data.revision,data.columns.length,'conditional prices, historical battles and timing');
}
