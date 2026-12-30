// Offline adapter. The release manifest is transport, not its own authority.
// Pin each reviewed source index as well as its array. Only compileGrid's
// public fields are emitted. No proof paths or battle logs go into the site.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {candidates,details} from '../docs/.vitepress/theme/utils/eliteTargetCost.mjs';

const approved=new Map([
  ['3580604bccca04c117f0099bfaa724419ff616c1cceed9a1d9f0513d186d1058',
    ['legacy','f73','e3d225e70fbd3b8f4f31129926c139bbab69957b2b9e879038b74614918de323']],
  ['0c63ab08eca73dd455fc53725ae1bf320cdfdca5777d66cb3f19fa0d1b1a0d38',
    ['trials','f73','9d2ecae27831fb969eb8302b48938c1006547d084a998ec4812484aff7a73898']],
  ['268594ab192a03fd7f5eeb008d36eba23d35307cffb7415d353969125ce37ae2',
    ['native','f73','f858cc145ae769d9ced3b9a0a6d8237698bdf980af4b5c2fd512addc09a02c58']],
  ['babdd968d9e64504513eb0c5260cec97757b8745109e77989dcbcda4cfa2cd49',
    ['trials','f75','d2e232983b617392acc3f0d79c2099173b7668b392ccb84336938c55d320e7a3']],
  ['61f2c53e753d8b674eeb8d0575aacc99c43fd9347f05cd05d7ee2d2dd132ae20',
    ['trials','f76','01ac220f5de8591f9c9e3e5e924b1847e3875141aa294344edc7354a52787945']],
  ['df86396fd8b8c3dd9772914a129e4456dd3f45a5999e637b89e1ae524ce66e02',
    ['trials','f84','15763cd4b02767d16e7fca7dc53b65364397caaa3d8a78cbd9a62509286332cb']]
]);
const eq=assert.deepEqual;
const hash=x=>createHash('sha256').update(x).digest('hex');
const version=r=>[r.measured,r.build,r.app];
const result=r=>[r.n,r.wins,r.turns];
const profile=m=>[m.id,m.shiny,m.level,m.rank,m.shinyBonus,!!m.eliteGuest,m.ban,m.h,m.up];
const battle=m=>[m.id,m.shiny,m.level,m.rank,m.bonus,m.ban,m.taste?.h,m.taste?.up];
const panelOf=m=>[m.id,m.shiny,m.level,m.rank,m.shinyBonus,m.ban,m.h,m.up];
function checkTeam(row,meta){
  const guest=row.team.findIndex(m=>m.eliteGuest);
  eq(meta.guest??null,meta.uids[guest]??null);
  eq(new Set(meta.uids).size,6);
  eq(meta.team.map(m=>m.uid),meta.uids);
  eq(meta.team.map(m=>!!m.guest),row.team.map(m=>!!m.eliteGuest));
  eq(meta.team.map(battle),row.team.map(panelOf));
  assert(!meta.gate,'entry refused');
  if(guest<0)assert(!meta.card);
  else{
    const m=row.team[guest],c=meta.card;
    eq([c.id,c.rank,c.level,c.shiny,c.sb,c.taste],[m.id,m.rank,m.level,m.shiny,m.shinyBonus,meta.team[guest].taste]);
  }
  eq(row.cost[3],meta.team.reduce((sum,m)=>sum+(m.guest?0:m.taste?.n??0),0),'feeding receipt');
}
function checkPanel(row,meta,panel){
  eq(panel.map(m=>m.uid),meta.uids);
  eq(panel.map(battle),row.team.map(panelOf));
  for(const [i,m] of row.team.entries())if(m.eliteGuest)eq(panel[i].sb,m.shinyBonus);
}
function checkPublic(row,source){
  for(const k of ['stage','group','night','measured','build','app','team','lead','n','wins','turns','cost'])
    eq(row[k],source[k],row.evidence+' '+k);
}

// Tiers III and IV also sign the ordered join between the public array,
// private actor ids, setup and all holdout segments.
function bindingFor(row,i,b,d,meta,raw){
  eq([b.index,b.rowSha256,b.stage,b.group,b.night,b.evidence,b.lead,...result(b)],
    [i,hash(JSON.stringify(row)),row.stage,row.group,row.night,row.evidence,row.lead,...result(row)],'row binding');
  eq([b.key,b.source,b.signature,b.firstSeed,b.orders],[d.key,d.source,d.signature,d.firstSeed,d.orders]);
  eq([b.card,b.ids,b.uids,b.firstUid],[meta.card,row.team.map(m=>m.id),meta.uids,meta.uids[row.lead]]);
  eq(b.files,Object.fromEntries([row.evidence,...d.chunks].map(f=>[f,raw[f]])));
}

function trials(read,idx,folder){
  const all=read(folder+'details.json',idx.output[folder+'details.json']);
  const bindingFile=folder+'bindings.json';
  const bindings=Object.hasOwn(idx.output,bindingFile)?read(bindingFile,idx.output[bindingFile]):null;
  if(bindings)eq(bindings.length,all.length);
  const byReceipt=new Map(all.map(d=>[d.evidence,d]));
  eq(byReceipt.size,all.length);
  return (row,i)=>{
    const d=byReceipt.get(row.evidence);
    assert(d?.pass&&!d.ordinary,'ineligible trial');
    checkPublic(row,d);
    const setup=read(row.evidence,idx.raw[row.evidence]);
    const {meta,p}=setup;
    if(bindings){
      bindingFor(row,i,bindings[i],d,meta,idx.raw);
      eq([p.key,p.source],[d.key,d.source]);
      eq(d.met,row.wins*100>=d.target*row.n,'unrounded research threshold');
    }
    eq([idx.t.key,idx.t.night,p.group,p.first,p.n,p.cost,setup.team,setup.lock],
      [row.stage,row.night,row.group,d.firstSeed,row.n,row.cost,row.team,idx.lock]);
    eq(hash(JSON.stringify(setup)),d.signature);
    eq(setup.bill,d.bill);
    eq(d.bill.cost,row.cost);
    checkTeam(row,meta);
    const orders={};
    let n=0,wins=0,turns=0,used=0,first=0;
    for(const f of d.chunks){
      const part=read(f,idx.raw[f]);
      eq([part.first,part.signature],[d.firstSeed+n,d.signature]);
      eq(part.trace.seed,part.first);
      eq(part.trace.active,meta.uids);
      checkPanel(row,meta,part.trace.panel);
      for(const [win,length,order,,spent,prize] of part.rows){
        eq(Number(order[0]),row.lead);
        orders[order]=(orders[order]??0)+1;
        eq(spent,meta.guest?win:0);
        eq(prize,win);
        n++;wins+=win;turns+=win*length;used+=spent;first+=prize;
      }
    }
    eq(orders,d.orders);
    eq([n,wins,turns,used,first,d.notEntered,d.exit,d.losses,d.balls,d.stored],
      [...result(row),d.used,d.firstWins,0,0,n-wins,0,0]);
    return {seed:d.firstSeed,uid:meta.uids,signature:d.signature,orders:d.orders,spent:used,first,balls:0,stored:0,
      notEntered:0,exit:0,source:d.source,number:d.number};
  };
}

function native(read,idx,folder){
  const ledger=read(folder+'ledger.json',idx.outputs[folder+'ledger.json']);
  return row=>{
    const [file,position]=row.evidence.split('#/');
    eq(file,folder+'ledger.json');
    const d=ledger[position];
    assert(d?.status==='eligible','ineligible ledger position');
    eq(d.index,Number(position));
    checkPublic(row,d);
    eq(d.paid.cost,row.cost);
    checkTeam(row,d.meta);
    checkPanel(row,d.meta,d.panel);
    const total={n:0,wins:0,turns:0,first:0,used:0,balls:0,stored:0,loss:0,notEntered:0,exit:0};
    const orders={};
    let seed=d.seed;
    for(const chunk of d.chunks){
      const part=read(chunk.file,chunk.sha256);
      eq([part.index,part.begin,part.end],[d.index,seed,chunk.end]);
      for(const x of part.rows){
        eq(x.seed,seed++);
        if(!x.entered){total.notEntered++;continue}
        if(x.exit){total.exit++;continue}
        eq(x.legs[0].order[0],row.lead);
        const order=x.legs[0].order.join('');
        orders[order]=(orders[order]??0)+1;
        if(x.panel)checkPanel(row,d.meta,x.panel);
        eq(x.loss,!x.win);
        eq(x.used,!!(d.meta.guest&&(x.first||x.stored)));
        assert(!x.stored||x.ball&&x.win);
        total.n++;total.wins+=+x.win;total.loss+=+x.loss;
        if(x.win)total.turns+=x.turns;
        if(x.first)total.first++;
        if(x.ball)total.balls++;
        if(x.stored)total.stored++;
        if(x.used)total.used++;
      }
      eq(seed-1,chunk.end);
    }
    eq(seed-1,d.end);
    eq(orders,d.counters.orders);
    eq(result(total),result(row));
    for(const [k,v] of Object.entries(total))eq(v,d.counters[k],row.evidence+' '+k);
    return {seed:d.seed,uid:d.meta.uids,orders:d.counters.orders,spent:total.used,first:total.first,balls:total.balls,
      stored:total.stored,notEntered:total.notEntered,exit:total.exit,source:d.style};
  };
}

// F73's sealed conversion has three different original layouts. Resolve the
// signed source position, not just the aggregate row or its filename.
function legacy(read,idx){
  const dir='.local/collect07/';
  const proofs=read(dir+'evidence.json',idx.records[dir+'evidence.json']);
  const pins=read(dir+'pins.json',idx.records[dir+'pins.json']);
  const load=f=>read(f,pins[f].hash,pins[f].lf);
  let previous,raw,study;
  return (row,i)=>{
    const p=proofs[i];
    eq([p.i,p.evidence,p.group,p.stage,...result(p)],[i,row.evidence,row.group,row.stage,...result(row)]);
    const [file,pos]=row.evidence.split('#');
    if(file!==previous){
      raw=load(file);
      previous=file;
      if(p.batch==='F67')study=candidates(raw);
    }
    if(p.batch==='F67'){
      const t=study[Number(pos.split('/')[1])];
      eq(details(raw,t).team.map(profile),row.team.map(profile));
      eq([raw.version,raw.build,t.lead,...result(t),...t.cost.slice(0,6)],
        [row.measured,row.build,row.lead,...result(row),...row.cost.slice(0,6)]);
    }else if(p.batch==='F62'){
      const t=raw[pos];
      eq([t.version,t.seed,t.initial,...result(t)],[row.measured,p.seed,p.initial,...result(row)]);
      eq(t.panel.map(battle),row.team.map(panelOf));
      eq(t.panel.map(m=>m.uid),p.uid);
      eq(t.panel.map(m=>m.sb!=null),row.team.map(m=>!!m.eliteGuest));
      eq(Object.keys(t.orders).map(o=>Number(o[0])),[row.lead]);
    }else{
      eq(p.batch,'F54');
      const [gi,,fi,,pi]=pos.split('/');
      const g=raw[gi],family=g.families[fi],point=family.points[pi];
      eq([g.stage,g.group,g.env.night,point.seed,point.digest,point.source,...result(point)],
        [row.stage,row.group,row.night,p.seed,p.digest,p.source,...result(row)]);
      eq(family.members.map(m=>m[0]),p.uid);
      eq(family.members.map(([,id,shiny,guest,reg,level,rank,ban,,up,h])=>
        [id,shiny,level,rank,guest?point.card:point.d[family.regions.indexOf(reg)],guest,ban,h||undefined,up??undefined]),
        row.team.map(profile));
      const leads=g.capture?Object.keys(point.native.orders).map(o=>+o[0]):[point.native.legs[0][0]];
      assert(leads.every(v=>v===row.lead),'historical lead');
    }
    return {source:p.batch,seed:p.seed,balls:p.balls,stored:p.stored};
  };
}

export function verifyBatch(file,digest,rows,onProof){
  const batch=approved.get(digest);
  assert(batch,'unreviewed batch');
  const [kind,round,stamp]=batch,folder='.local/'+round+'-export01/';
  const root=resolve(dirname(file),'../..');
  const read=(name,expected,lf=false)=>{
    let data=readFileSync(resolve(root,name));
    if(lf)data=data.toString().replaceAll('\r\n','\n');
    eq(hash(data),expected,'proof signature '+name);
    return JSON.parse(name.endsWith('.gz')?gunzipSync(data):data);
  };
  const idx=read(folder+'index.json',stamp);
  const key=kind==='legacy'?'.local/collect07/rows.json':folder+'rows.json';
  eq((idx.output??idx.outputs??idx.records)[key],digest,'batch identity');
  eq(resolve(root,key),file,'batch location');
  const verify={legacy,native,trials}[kind](read,idx,folder);
  for(const [i,row] of rows.entries()){
    if(kind!=='legacy')eq(version(row),version(idx.game??idx.version));
    const proof=verify(row,i);
    onProof?.(row,{batch:digest,index:i,receiptPosition:kind==='native'?Number(row.evidence.split('#/')[1]):undefined,...proof});
  }
}
