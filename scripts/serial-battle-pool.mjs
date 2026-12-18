// A single coordinator owns all child processes. Only one engine runs in each child.
import {fork} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

export const capacity=14;
export class BattlePool {
  constructor(limit=capacity){
    assert(Number.isInteger(limit)&&limit>0&&limit<=capacity);
    this.limit=limit;
    this.queue=[];
    this.slots=new Set();
    this.maxActive=0;
    this.closed=false;
    this.stop=()=>{for(const slot of this.slots)slot.child.kill()};
    process.once('exit',this.stop);
  }
  submit(message){
    if(this.error||this.closed)return Promise.reject(this.error??new Error('Pool closed'));
    return new Promise((resolve,reject)=>{
      this.queue.push({message,resolve,reject});
      this.pump();
    });
  }
  async map(messages){
    const all=await Promise.allSettled(messages.map(m=>this.submit(m)));
    const failure=all.find(x=>x.status==='rejected');
    if(failure)throw failure.reason;
    return all.map(r=>r.value);
  }
  fail(error){
    this.error??=error;
    for(const e of this.queue.splice(0))e.reject(this.error);
  }
  spawn(raid){
    const target=raid?'solve-raid-chroma.mjs':'serial-battle-worker.mjs';
    const child=fork(fileURLToPath(new URL(target,import.meta.url)),raid?['--id='+raid]:[],{
      execArgv:[],serialization:'advanced',windowsHide:true,stdio:['ignore','inherit','inherit','ipc']
    });
    const slot={child,raid,busy:null};
    this.slots.add(slot);
    this.maxActive=Math.max(this.maxActive,this.slots.size);
    const broken=e=>{slot.busy?.reject(e);slot.busy=null;this.fail(e)};
    slot.done=new Promise(resolve=>{
      let settled=false;
      const finish=(code,signal)=>{
      if(settled)return;
      settled=true;
      this.slots.delete(slot);
      if(raid&&slot.busy&&signal===null&&(code===0||code===1)){
        slot.busy.resolve({id:raid,code});slot.busy=null;
      }else if(slot.busy||!this.closed){
        broken(new Error('Unexpected worker exit '+child.pid+' code='+code+' signal='+signal));
      }
      resolve();this.pump();
      };
      child.once('exit',finish);
      child.once('error',e=>{broken(e);if(!child.pid)finish(null,'spawn')});
    });
    child.on('message',msg=>{
      if(raid||!slot.busy)return broken(new Error('Unsolicited worker response'));
      if(msg.error)return broken(new Error(msg.error));
      slot.busy.resolve(msg.result);slot.busy=null;this.pump();
    });
    return slot;
  }
  pump(){
    while(!this.closed&&!this.error&&this.queue.length){
      const next=this.queue[0];
      const raid=next.message.raidCli;
      // Dedicated encounter scripts go first, then each slot is reused for ordinary work.
      let slot=!raid&&[...this.slots].find(s=>!s.raid&&!s.busy);
      if(!slot){
        if(this.slots.size>=this.limit)return;
        if(raid&&[...this.slots].some(s=>!s.raid))return this.fail(new Error('Schedule encounters first'));
        try{slot=this.spawn(raid)}catch(e){this.fail(e);return}
      }
      slot.busy=this.queue.shift();
      if(!raid)slot.child.send(next.message,err=>{if(err){next.reject(err);this.fail(err)}});
    }
  }
  async ready(){
    const open=this.limit-this.slots.size;
    assert(open>=0);
    const started=await this.map(Array.from({length:open},()=>({kind:'ping'})));
    assert.equal(new Set(started).size,open,'A process failed to start');
    if(this.error)throw this.error;
    return this.pids();
  }
  pids(){return [...this.slots].map(s=>s.child.pid)}
  async close(){
    this.closed=true;
    if(this.queue.length)this.fail(new Error('Closing with pending work'));
    const slots=[...this.slots];
    for(const s of slots){
      if(s.busy||s.raid)s.child.kill();
      else if(s.child.connected)s.child.disconnect();
    }
    await Promise.all(slots.map(s=>s.done));
    process.off('exit',this.stop);
  }
}
