import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire,registerHooks} from 'node:module';
import {parse,compileScript} from 'vue/compiler-sfc';
import {createSSRApp,ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {transformSync} from 'esbuild';
import {simulatorImport} from './simulator-snapshot.mjs';

const file=new URL('../docs/.vitepress/theme/components/WinRateView.vue',import.meta.url);
const require=createRequire(file);
const {descriptor}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
const script=compileScript(descriptor,{id:'WinRateView'});
const compile=new Function('module','require','Worker',transformSync(script.content,{format:'cjs',
  target:'node22',define:{'import.meta.url':JSON.stringify(file.href)}}).code+';return module.exports.default');
// Use the same table resolution as the editor and its Worker in Vite.
const pinned={};
const hook=registerHooks({resolve(name,ctx,next){return next(simulatorImport(name,ctx.parentURL)??name,ctx)}});
try {
  for(const {source} of Object.values(script.imports)){
    const target=simulatorImport(source,file.href);
    if(target&&!pinned[source])pinned[source]=target.endsWith('.json')?require(target):await import(new URL(target,file));
  }
} finally {hook.deregister();}
const {defaultMember,modes,winModel}=pinned['../utils/winModes.mjs'];
const {teamSimulation}=pinned['../utils/teamSimulation.mjs'];
const points={atk:8.244602,spa:8};
const member=id=>({...defaultMember(id),ban:[]});
function underground(){
  return {mode:'underground',target:'industrial',fromFloor:150,night:false,autoSwitch:true,runs:100,seed:23001,
    team:[member(212),{...member(72481),up:{...points},h:'spe',source:'loan'},member(445)]};
}

// Exercise the actual editor actions and inspect the serialized Worker boundary.
// No battle or storage is needed to distinguish a blocked action from a posted request.
async function editor(request,en=false){
  let vm,worker;
  const sent=[];
  class Capture {
    constructor(){worker=this;}
    postMessage(data){assert.ok(winModel);assert.equal(data.model,winModel);sent.push(data.request);}
    terminate(){}
  }
  const imports={
    vitepress:{withBase:x=>x},'../utils/i18n':{useLocale:()=>({t:(zh,english)=>en?english:zh,
      pokeName:String,isEn:ref(en),localePath:String,typeName:String}),isMegaPokemon:()=>false},
    '../utils/domainI18n':{useDomainI18n:()=>({trUgTheme:String})},
    '../utils/useBox':{useBox:()=>({box:ref(null),members:ref([]),error:ref('')})},
    './SimModes.vue':{default:()=>null,choices:modes.map(m=>[m,m,m]),__esModule:true}
  };
  const component=compile({exports:{}},key=>imports[key]??pinned[key]??(key.endsWith('.vue')?()=>null:require(key)),Capture);
  await renderToString(createSSRApp({setup(props,ctx){
    vm=component.setup(props,ctx);
    vm.incoming.value=teamSimulation({version:1,request});
    vm.dates.value.candy='2026-12-28';
    return ()=>null;
  }}));
  function restore(){
    vm.resetTeam();
    assert.deepEqual(sent.at(-1),request);
    vm.stop();
  }
  restore();
  return {vm,sent,restore,reply:data=>worker.onmessage({data}),run(){
    const count=sent.length;
    assert.equal(vm.configError.value,'');
    vm.start();
    assert.equal(sent.length,count+1);
    vm.stop();
    return sent.at(-1);
  }};
}

test('stale Worker progress and unversioned results never enter the editor or its baseline',async()=>{
  const {vm,reply}=await editor(underground(),true);
  for(const stale of [{model:'old',progress:{done:1}},{result:{n:100,wins:100}}]){
    vm.start();reply(stale);
    assert.equal(vm.result.value,null);assert.equal(vm.baseline.value,null);
    assert.equal(vm.progress.value,null);assert.match(vm.message.value,/versions differ/);
  }
});

test('replacing an Underground guest with another species drops the role, not its split settings',async()=>{
  const q=underground(),{vm,run,restore}=await editor(q);
  vm.chooseSlot(0);vm.add(483);
  assert.equal(run().team[1].source,'loan');
  vm.chooseSlot(1);vm.add(150);
  const changed=run().team[1];
  assert.equal(changed.id,150);
  assert.ok(!('source' in changed)&&!('eliteGuest' in changed));
  assert.deepEqual(changed.up,points);
  assert.equal(vm.loanLabel(changed),'');
  restore();
  assert.equal(vm.loanLabel(vm.team.value[1]),'借入');
});

test('only a partial Underground loan party is blocked before posting, in both locales',async()=>{
  for(const en of [false,true]){
    const {vm,run,sent,restore}=await editor(underground(),en);
    vm.remove(0);
    assert.match(vm.configError.value,en?/loan.*3 Pokémon/i:/借入.*3 只/);
    vm.start();assert.equal(sent.length,1);
    vm.add(212);assert.equal(run().team[0].source,'loan');
    restore();
    vm.remove(1);assert.equal(run().team.length,2);
    const own=underground();delete own.team[1].source;
    const manual=await editor(own,en);
    manual.vm.remove(0);assert.equal(manual.run().team.length,2);
  }
});

test('changing modes cannot export an Underground loan or mutate the incoming snapshot',async()=>{
  const {vm,run,restore}=await editor(underground());
  vm.changeMode('underground');assert.equal(run().team[1].source,'loan');
  vm.changeMode('candy');
  const candy=run();
  assert.equal(candy.mode,'candy');
  assert.ok(candy.team.every(m=>!('source' in m)&&!('eliteGuest' in m)));
  assert.deepEqual(candy.team[1].up,points);
  vm.changeMode('underground');assert.equal(run().team[1].source,undefined);
  restore();assert.equal(run().team[1].source,'loan');
});

test('level, taste and order keep the same loan and both exact amounts',async()=>{
  const {vm,run,restore}=await editor(underground());
  vm.team.value[1].level=97;
  vm.changeTaste(1,'hate','spd');vm.move(1,-1);
  const q=run();
  assert.deepEqual(q.team.map(m=>[m.id,m.source]),[[72481,'loan'],[212,undefined],[445,undefined]]);
  assert.deepEqual([q.team[0].level,q.team[0].up,q.team[0].h],[97,points,'spd']);
  restore();assert.deepEqual(run(),underground());
});

test('Elite guest flags stay together on Elite edits and never become an Underground loan',async()=>{
  const {team}=underground();team[1].eliteGuest=true;
  const q={mode:'elite',tier:1,target:638,team,night:false,autoSwitch:true,runs:100,seed:23001};
  const {vm,run,restore}=await editor(q);
  vm.remove(0);vm.changeTaste(0,'hate','spd');
  const edited=run().team[0];
  assert.deepEqual([edited.eliteGuest,edited.source,edited.ban,edited.up],[true,'loan',[],points]);
  vm.changeMode('underground');
  const [m]=run().team;
  assert.ok(!('source' in m)&&!('eliteGuest' in m));
  restore();assert.deepEqual(run(),q);
});
