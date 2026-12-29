// Node-only importer. The public table keeps its original combat, terminal
// histograms, roster and reward sources. Only dispatch time is versioned here.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const version='0.6.351',build='ab134b0fa7';
const sha256='a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4';
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function unpack(samples,n){
  // The two panels contain absolute ticks at equal strides, starting at
  // sample zero. Never use just those 32 values to estimate the mean.
  assert.equal(samples.length,n,'incomplete timing samples');
  assert(samples.every(x=>Number.isSafeInteger(x)&&x>0),'invalid dispatch ticks');
  return samples.filter((_,i)=>i%(n/32)===0);
}

export function applyPublicClocks(data,ranges,patch){
  assert.deepEqual(patch.game,{version,build,sha256});
  assert.equal(data.revision,ranges.revision);
  assert.deepEqual(patch.base,[digest(data),digest(ranges)],'different public input');
  assert.deepEqual([data.training,data.held,data.stepMs],[128,512,2800]);
  const {columns,panels}=data;
  const result=structuredClone(data);
  let count=0;
  // A patch is ordered, exhaustive and limited to guest rows. There is no
  // fill value for an unavailable deployment, donor or timing panel.
  for(const [k,t] of columns.entries()){
    assert.equal(t.panel,k,'shared or reordered panel');
    if(t.guest===null)continue;
    const row=patch.rows[count++];
    assert.equal(row?.k,k,'missing or reordered loan column');
    let ticks,minutes;
    if(row.own!==null){
      const own=columns[row.own];
      assert(own&&own.guest===null,'expected own-only donor');
      assert.deepEqual([own.theme,own.fromFloor,own.ids],[t.theme,t.fromFloor,t.ids],'different ordered battle');
      assert.deepEqual(ranges.byTrip[row.own],ranges.byTrip[k],'different held distribution');
      assert.equal(t.floor,own.floor);
      ticks=structuredClone(panels[own.panel]);
      minutes=own.minutes;
    }else{
      ticks=[unpack(row.fit,data.training),unpack(row.held,data.held)];
      minutes=Number((row.held.reduce((a,b)=>a+b,0)*data.stepMs/data.held/60000).toFixed(8));
    }
    assert(minutes>=t.minutes,'actual HP cannot remove wall time');
    for(let i=0;i<2;i++)assert(ticks[i].length===32&&ticks[i].every((v,j)=>v>=panels[k][i][j]),'timing order mismatch');
    result.panels[k]=ticks;
    result.columns[k].minutes=minutes;
  }
  assert.equal(count,patch.rows.length,'unexpected extra column');
  result.loanTiming={version,build,sha256,method:'rounded-hp-after-clear',input:data.revision,patch:digest(patch)};
  // Any elapsed-time lock from the old table must fail closed, even when
  // the old first wave coincides with the one selected using the new ticks.
  result.revision='ug351-clock-'+result.loanTiming.patch.slice(0,16);
  return {data:result,ranges:{...ranges,revision:result.revision}};
}

export function generate(input,output,expected){
  const read=f=>JSON.parse(readFileSync(f,'utf8'));
  const base=fileURLToPath(new URL('../docs/.vitepress/data/',import.meta.url));
  const patch=read(input);
  assert.equal(digest(patch),expected,'timing patch checksum mismatch');
  const fixed=applyPublicClocks(read(join(base,'underground-public.json')),read(join(base,'underground-floor-ranges.json')),patch);
  // The destination must be a new directory. Never edit the source in place.
  mkdirSync(output);
  for(const [name,doc] of [['underground-public',fixed.data],['underground-floor-ranges',fixed.ranges]]){
    writeFileSync(join(output,name+'.json'),JSON.stringify(doc)+'\n',{flag:'wx'});
  }
  return fixed.data.revision;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [input,output,expected]=process.argv.slice(2);
  if(!expected)throw new Error('Expected timing input, a new output directory and the canonical SHA-256');
  console.log(generate(input,output,expected));
}
