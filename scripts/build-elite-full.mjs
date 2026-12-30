// Run from the site root with an explicit project root. Only reviewed exports are read.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eligibleTraining, winTiers } from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';
import { canRaise, winBand, winBands } from '../docs/.vitepress/theme/utils/eliteWinBands.mjs';
import { qualified } from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import { readStage } from '../docs/.vitepress/theme/utils/eliteFull.mjs';

const game={measured:'0.6.354',build:'94ea9c5723',app:'a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f'};
const inputs={regular:'a4b21a8751e2539821733adc8be0606c0c58713739b959a5cf33b840ce86fd62',
  special:'37045f232ef4623cf4e466361d485aa2ae7963aa7cf8915609789522249bfa73'};
const roster='4c646b2df222a28459a663f72c68b52b42992cb5cb1dc1e7f31f39d94e503fef';
const sha=data=>createHash('sha256').update(data).digest('hex');
function signed(file,hash){
  const bytes=readFileSync(file);
  assert.equal(sha(bytes),hash,file);
  return JSON.parse(bytes);
}
const same=assert.deepStrictEqual;
const slotOf=team=>team.findIndex(m=>m.eliteGuest);
const idsOf=team=>team.map(m=>m.id);
const starter=build=>build.request.team.every(m=>m.shinyBonus===(m.eliteGuest?8:6));
function prefer(a,b){
  if(starter(a)!==starter(b))return starter(a)?-1:1;
  for(const [i,n] of a.cost.entries())if(n!==b.cost[i])return n-b.cost[i];
  return b.wins-a.wins;
}

// The regular export includes independent alternative routes. Use the reviewed
// display selector on one fixed source, not a concatenation of those routes.
export function regularBands(builds){
  const tiers=winTiers(builds);
  for(const t of tiers)t.options.sort(prefer);
  const first=tiers.flatMap(t=>t.options).sort(prefer)[0];
  return winBands({tiers,initial:tiers.find(t=>t.options.includes(first))});
}
// Special coverage already pins its bands, chosen anchors and options.
function specialBands(path,builds){
  const byKey=new Map(builds.map(b=>[b.key,b]));
  same([...byKey.keys()].sort(),[...path.qualified].sort());
  return path.bands.map(({index,anchor,points})=>{
    const series=points.map(({key,wins,n,options})=>{
      const build=byKey.get(key);
      same([build.wins,build.n,winBand(build)],[wins,n,index]);
      return {build,tier:{wins,n,options:options.map(k=>byKey.get(k))}};
    });
    return {index,points:series,anchor:series.find(p=>p.build.key===anchor)};
  });
}

// The signed row, binding and detail must describe the very same measurement.
export function bind(row,b,d,stage,index){
  const {team,n,wins,turns,group,lead,night,cost}=row;
  same([row.measured,row.build,row.app],[game.measured,game.build,game.app]);
  same([b.rowSha256,b.index,b.evidence,b.stage,b.group,b.night,b.ids,b.firstUid,b.lead,b.wins,b.n,b.turns],
    [sha(JSON.stringify(row)),index,row.evidence,stage,group,night,idsOf(team),b.uids[lead],lead,wins,1000,turns]);
  same([d.signature,d.key,d.source,d.team,d.cost,d.wins,d.n,d.turns,d.pass,d.notEntered,d.exit,d.bill.cost],
    [b.signature,b.key,b.source,team,cost,wins,n,turns,true,0,0,cost]);
  assert(row.stage===stage && n===1000 && qualified({encounter:stage.split('/')[0]},row));
  assert(eligibleTraining(team) && cost.length===7 && cost.every(Number.isFinite));
  assert(b.firstUid && new Set(b.uids).size===6 && team.filter(m=>m.eliteGuest).length<=1);
  const guest=team[slotOf(team)];
  if(guest)same([b.card.id,b.card.sb,b.card.rank,b.card.level,b.card.shiny],[guest.id,guest.shinyBonus,guest.rank,100,true]);
  else assert(!b.card);
  return {id:index,key:b.key,measured:row.measured,n,wins,turns,lead,night,cost,training:true,
    source:b.source,request:{team},extra:d.extras,requirements:d.conditions};
}

function packStage({stage,groups},regular,files,pack,memberIndex,stats){
  const {coverage,rows,details,bindings}=files;
  const detail=new Map(details.map(d=>[d.key,d]));
  same(rows.length,bindings.length);
  same(coverage.length,groups.length);
  // The special detail file only contains accepted rows. Its signed coverage
  // still identifies the roster and time of every empty card.
  const byGroup=new Map(coverage.map(c=>[c.group,{parent:regular?details.find(d=>d.group===c.group):
    {team:c.roster,night:c.night},builds:[]}]));
  for(const [i,row] of rows.entries()){
    const b=bindings[i];
    byGroup.get(row.group).builds.push(bind(row,b,detail.get(b.key),stage,i));
  }
  function member({rank,shinyBonus,taste,feeds,h,up,ban}){
    const training={rank,shinyBonus,taste,feeds,h,up,ban};
    const k=JSON.stringify(training);
    if(!memberIndex.has(k))memberIndex.set(k,pack.members.push(training)-1);
    return memberIndex.get(k);
  }
  function config(b){
    return [b.id,b.lead,b.turns,b.cost,b.request.team.map(member)];
  }
  const cards=coverage.map((c,i)=>{
    const {group}=c,original=regular?c.original:c.scope.slot;
    same([c.stage,c.card??c.number,c.groups??[group]],[stage,i+1,groups[i]]);
    assert(groups[i].includes(group));
    const {parent,builds}=byGroup.get(group);
    const ids=idsOf(parent.team),night=parent.night;
    if(!regular)same([c.night,idsOf(c.roster)],[night,ids]);
    const category=regular?(c.noLegend?'regular':'legend'):c.scope.category;
    const routes=regular?c.routes:c.paths;
    const paths=[];
    for(const route of routes){
      const all=builds.filter(b=>b.source===route.source);
      if(!all.length)continue;
      const slot=slotOf(all[0].request.team);
      const expected=route.source==='original'?original:route.source==='owned'?-1:regular?route.slot:c.scope.alt;
      same(slot,expected);
      assert(slot<0 || (!stage.endsWith('/repeat')&&!stage.startsWith('roam/')));
      const conditions=regular?parent.conditions:(c.gate.conditional??[]);
      const prerequisites=conditions.map(k=>{
        assert(/^shiny\/\d+$/.test(k),k);
        return Number(k.split('/')[1]);
      });
      const extras=[...new Set([...all[0].extra,...prerequisites])];
      if(original>=0 && slot!==original)assert(extras.includes(ids[original]));
      for(const b of all){
        same([b.night,idsOf(b.request.team),slotOf(b.request.team),b.extra],[night,ids,slot,all[0].extra]);
      }
      const bands=regular?regularBands(all):specialBands(route,all);
      assert(bands.length);
      const first=bands.map(b=>b.anchor.build).sort(prefer)[0];
      const ranges=bands.map(({anchor,points,index})=>{
        assert(points.includes(anchor) && points.length<=5);
        const series=points.map(({tier,build},j)=>{
          if(j)assert(canRaise(build,points[j-1].build),stage+' '+group+' '+build.key);
          assert(tier.options.includes(build) && winBand(tier)===index);
          const options=[build,...tier.options.filter(o=>o!==build)];
          for(const o of options)assert(o.wins===tier.wins && o.n===tier.n);
          stats.points++;
          stats.displayed+=options.length;
          stats.ties+=Number(options.length>1);
          return [tier.wins,...options.map(config)];
        });
        return [points.indexOf(anchor),series];
      });
      paths.push([slot,extras,bands.findIndex(b=>b.anchor.build===first),ranges]);
    }
    assert(paths.length===new Set(builds.map(b=>b.source)).size);
    assert(new Set(paths.map(p=>p[0])).size===paths.length);
    paths.sort((a,b)=>Number(b[0]===original)-Number(a[0]===original)||a[1].length-b[1].length);
    stats.paths+=paths.length;
    if(!paths.length)stats.empty++;
    else if(original>=0 && paths[0][0]!==original)stats.gated++;
    return [group,night,ids,original,category,paths];
  });
  // Stable roster ordering. Keep even the cards with no passing measurement.
  const priority=c=>[Number(c[4]!=='regular'),Number(!c[5].length),Number(c[5][0]?.[0]!==c[3]),c[5][0]?.[1].length??0];
  cards.sort((a,b)=>{const x=priority(a),y=priority(b);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2]||x[3]-y[3]});
  same(new Set(cards.map(c=>JSON.stringify([c[1],[...c[2]].sort()]))).size,cards.length);
  pack.stages[stage]=cards;
  // Validate the actual browser representation against the signed arrays before writing.
  const decoded=readStage(pack,stage);
  for(const card of decoded.cards)for(const path of card.variants)for(const band of path.bands){
    for(const point of band.points)for(const b of point.tier.options){
      const r=rows[b.id];
      same([r.group,r.lead,r.night,r.turns,r.wins,r.n,r.cost],[card.group,b.lead,card.night,b.turns,b.wins,b.n,b.cost]);
      same(JSON.stringify(b.request.team),JSON.stringify(r.team.map(m=>({id:m.id,shiny:m.shiny,level:m.level,
        rank:m.rank,shinyBonus:m.shinyBonus,taste:m.taste,feeds:m.feeds,h:m.h,up:m.up,ban:m.ban,
        ...(m.eliteGuest?{eliteGuest:true,source:m.source}:{})}))));
    }
  }
  stats.cards+=cards.length;
  stats.rows+=rows.length;
  stats.scenes++;
}

export function generate(root,verify){
  const dir=resolve(import.meta.dirname,'../docs/.vitepress/data');
  const queue=signed(join(root,'worktrees/joint-f73/research/joint-f73/.local/followup/F121-rosters.json'),roster).queue;
  const groups=queue.flatMap(x=>x.groups.flat());
  same([queue.length,groups.length,new Set(groups).size],[617,12543,12543]);
  const manifest={version:game.measured,build:game.build,app:game.app,files:{}};
  const output=new Map(),reports={};
  for(const [source,hash] of Object.entries(inputs)){
    const regular=source==='regular',slug='elite-'+source+'-f121';
    const base=join(root,'worktrees',slug,'research',slug);
    const index=signed(join(base,'.local/f121-export01/index.json'),hash);
    same(index.game,game);
    const stats=reports[source]={scenes:0,cards:0,rows:0,empty:0,gated:0,paths:0,points:0,ties:0,displayed:0};
    const shardMap=new Map(index.shards.map(s=>[s.stage,s]));
    const stages=queue.filter(q=>q.track===(regular?'cost':'elite'));
    same(stages.length,shardMap.size);
    for(let i=0;i<stages.length;i+=20){
      const name=source+'-'+i/20;
      const pack={version:game.measured,source,n:1000,stages:{},members:[]};
      const memberIndex=new Map();
      for(const entry of stages.slice(i,i+20)){
        const shard=shardMap.get(entry.stage);
        const file=shard.file??shard.index;
        const meta=signed(join(base,file),shard.sha256);
        const hashes=regular?meta.files:shard.output;
        const files={};
        for(const field of ['coverage','rows','bindings','details']){
          const rel=dirname(file)+'/'+field+'.json';
          files[field]=signed(join(base,rel),hashes[rel]);
        }
        packStage(entry,regular,files,pack,memberIndex,stats);
        manifest.files[entry.stage]=name;
      }
      output.set('elite-full/'+name+'.json',JSON.stringify(pack)+'\n');
    }
    console.log(JSON.stringify({source,...stats}));
    same([stats.scenes,stats.cards,stats.rows,stats.empty,stats.gated],regular?[418,8360,52995,91,34]:[199,3990,13048,116,35]);
  }
  same(Object.keys(manifest.files).length,617);
  output.set('elite-full.json',JSON.stringify(manifest)+'\n');
  if(!verify)mkdirSync(join(dir,'elite-full'),{recursive:true});
  for(const [name,data] of output){
    // A Windows checkout may convert the generated JSON's final LF to CRLF.
    // Research signatures above always cover the original, unmodified bytes.
    if(verify)assert.equal(sha(readFileSync(join(dir,name),'utf8').replace(/\r\n$/,'\n')),sha(data),name);
    else writeFileSync(join(dir,name),data);
  }
  return reports;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  assert(process.argv[2],'Expected project root');
  generate(resolve(process.argv[2]),process.argv.includes('--verify'));
}
