import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire,registerHooks,stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {example} from './box-elite-example.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation,teamSimulationKey} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

// Mount the actual parent, ranking, report and transfer link in memory. The
// only available report is a synthetic completed one. No browser or solver.
const require=createRequire(import.meta.url);
const vueURL=pathToFileURL(require.resolve('vue')).href;
const {createRenderer,h,nextTick,shallowRef}=require('vue');
const {compileScript,compileStyle,parse}=require('vue/compiler-sfc');
const components=new URL('../docs/.vitepress/theme/components/',import.meta.url);
const fixture='data:text/javascript,'+encodeURIComponent([
  'export const page={},useBox=()=>page, useBoxRecommendations=()=>page;',
  'export const useLocale=()=>({t:(zh,en)=>page.en?en:zh,pokeName:String,localePath:String});',
  'export const withBase=String,useRouter=()=>({go:path=>page.path=path});',
  'export const storageWarning=()=>false,readSetting=()=>{},rememberFields=()=>{},saveSetting=()=>{};',
  'export const pokemonSpriteId=String,shinySpriteUrl=String,data=["625.png"];'
].join('\n'));
const {page}=await import(fixture);
const aliases=['vitepress','../utils/i18n','../utils/useBox','../utils/boxTeam/session',
  '../utils/boxTeam/useBoxRecommendations','../utils/sprite','../utils/shinySprites.data'];
const files=['BoxTeamPanel','EliteBoxRankings','EliteBoxResult','EliteBattleReport','TeamSimulationLink','TrainingRow','TrainingGuest'];
const hook=registerHooks({
  resolve(id,context,next){
    if(id==='vue')return {url:vueURL,shortCircuit:true};
    if(aliases.includes(id))return {url:fixture,shortCircuit:true};
    if(id.endsWith('.json'))return {...next(id,context),importAttributes:{type:'json'}};
    return next(id,context);
  },
  load(url,context,next){
    if(!url.endsWith('.vue'))return next(url,context);
    const filename=url.split('/').at(-1);
    let source='export default {render:()=>null}';
    if(files.includes(filename.slice(0,-4))){
      const {descriptor,errors}=parse(readFileSync(new URL(url),'utf8'),{filename});
      assert.deepEqual(errors,[]);
      source=compileScript(descriptor,{id:filename,inlineTemplate:true}).content;
      if(descriptor.scriptSetup.lang==='ts')source=stripTypeScriptTypes(source);
    }
    return {format:'module',source,shortCircuit:true};
  }
});
const component=async name=>(await import(new URL(name+'.vue',components))).default;
let Panel,Result;
try{
  Panel=await component('BoxTeamPanel');
  Result=await component('EliteBoxResult');
}finally{hook.deregister();}

const element=(tag,text='')=>({tag,text,children:[],props:{},style:{display:''},options:[],addEventListener(){}});
function remove(child){
  if(child.parent)child.parent.children.splice(child.parent.children.indexOf(child),1);
  child.parent=null;
}
const {createApp}=createRenderer({
  createElement:element,createText:text=>element('text',text),createComment:()=>element('comment'),
  setText:(node,text)=>{node.text=text;},setElementText:(node,text)=>{node.text=text;node.children=[];},
  patchProp:(node,key,prev,value)=>{node.props[key]=value;},remove,
  insert(child,parent,before){
    remove(child);
    child.parent=parent;
    parent.children.splice(before?parent.children.indexOf(before):parent.children.length,0,child);
  },
  parentNode:node=>node.parent,nextSibling:node=>node.parent?.children[node.parent.children.indexOf(node)+1]
});
const contents=node=>node.text+node.children.map(contents).join('');
const all=node=>[node,...node.children.flatMap(all)];
const hasClass=name=>node=>node.props.class?.split(' ').includes(name);

function sample(count,borrow){
  const q={...example({tier:5}),mode:'elite',context:{simulation:true,linkTo:null,eliteBest:borrow?4:5,
    eliteTeamCount:count,eliteRoster:borrow?'guest':'own',...borrow&&{eliteGuest:{rank:5,bonus:14,taste:true}}}};
  const {scope}=eliteScope(q);
  const pairs=[4,5,6,7].flatMap(a=>[5,6,7,8].filter(b=>b>a).map(b=>[a,b]));
  const plans=pairs.slice(0,count).map(([a,b],i)=>{
    const order=[0,2,1,3,a,b].map(index=>scope.stock.members[index].key);
    const loan=borrow?scope.loans[i]:null;
    if(loan)order[(i+2)%6]=loan.key;
    const n=count===10?10000:100,wins=i===count-1?0:(95-i)*(n/100);
    const selected={n,wins,first:23001,rate:wins/n,avgTurns:5,avgDamage:1000,avgFainted:1};
    if(i!==count-2)selected.battleSteps=n*(count+5-i);
    return {order,opening:order.toReversed(),openingSlots:1,changes:[],loan,selected,
      bans:order.map(key=>key==='21:2'&&i%2===0?['megahorn']:[])};
  });
  return {q,report:{status:'complete',revision:q.revision,plans}};
}

for(const en of [false,true])for(const count of [1,5,10])for(const borrow of [false,true]){
  test((en?'EN':'ZH')+' team count '+count+', '+(borrow?'first clear with guest':'owned rematch'),async t=>{
    const {q,report}=sample(count,borrow),original=structuredClone(report),root=element('root');
    Object.assign(page,{en,path:null,box:shallowRef(q.box),revision:shallowRef(q.revision),report:shallowRef(report),
      progress:shallowRef(null),restored:shallowRef(true),workerLimit:shallowRef('auto'),
      generate:()=>assert.fail('Sorting must not run a search')});
    let transfer;
    const prior=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
    Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{setItem(key,data){
      assert.equal(key,teamSimulationKey);transfer=JSON.parse(data);
    }}});
    const app=createApp({render:()=>h(Panel,{source:'box',mode:'elite',target:q.target,context:q.context,night:false},
      {result:({report,revision,simulation,teamIndex})=>h(Result,{report,revision,simulation,teamIndex})})});
    t.after(()=>{
      app.unmount();
      if(prior)Object.defineProperty(globalThis,'sessionStorage',prior);else delete globalThis.sessionStorage;
    });
    app.mount(root);
    const sort=key=>all(root).find(n=>n.props['data-team-sort']===key);
    const rows=()=>all(root).filter(n=>n.props['data-team-rank']);
    const numbers=()=>rows().map(n=>n.props['data-team-rank']);
    const pressed=()=>rows().filter(n=>n.props['aria-pressed']).map(n=>n.props['data-team-rank']);
    const click=async node=>{assert.equal(node.tag,'button');assert.equal(node.props.type,'button');node.props.onClick();await nextTick();};
    if(count===1){assert.equal(sort('time'),undefined);assert.deepEqual(rows(),[]);return;}
    const ranks=report.plans.map((_,i)=>i+1);
    assert.deepEqual(numbers(),ranks);
    assert.equal(sort('rate').props['aria-pressed'],true);
    assert.equal(sort('time').props['aria-label'],en?'Time to win, shortest first':'期望用时从短到长');
    assert.match(contents(root),en?/failed attempts/:/失败重试/);
    assert.match(contents(root),en?/missing battle steps/:/缺少战斗步数/);
    const lastTimed=rows()[count-3];
    await click(sort('time'));
    assert.equal(sort('time').props['aria-pressed'],true);
    assert.deepEqual(numbers(),[...ranks.slice(0,-2).reverse(),count-1,count]);
    assert.equal(rows()[0],lastTimed);
    assert.deepEqual(pressed(),[1]);
    assert.match(contents(lastTimed),en?/\d+\.\d s/:/\d+\.\d 秒/);
    for(const row of rows().slice(-2))assert.match(contents(row),/—/);
    await click(rows()[0]);
    const index=count-3,p=report.plans[index];
    const checkSelected=async()=>{
      assert.deepEqual(pressed(),[index+1]);
      const result=all(root).find(hasClass('eb-result'));
      const title=(en?'Recommended team ':'推荐编队 ')+String(index+1).padStart(2,'0');
      assert.ok(contents(result).startsWith(title));
      assert.ok(contents(result).includes((100*p.selected.rate).toFixed(count===10?2:1)+'%'));
      const roster=all(result).filter(hasClass('identity'));
      assert.equal(roster.length,p.order.length);
      assert.deepEqual(roster.map(row=>all(row).filter(hasClass('training-guest')).length),
        p.order.map(key=>Number(borrow&&key===p.loan.key)));
      transfer=null;
      await click(all(root).find(hasClass('team-sim-link')).children.find(n=>n.tag==='button'));
      assert.equal(page.path,'/tools/win-rate?from=team');
      const received=teamSimulation(transfer).request;
      assert.deepEqual(received,boxSimulation(q,p));
      return received;
    };
    const received=await checkSelected();
    await click(sort('rate'));
    assert.deepEqual(numbers(),ranks);
    assert.deepEqual(await checkSelected(),received);
    assert.deepEqual(received.team.map(m=>m.ban),p.bans);
    const labels=all(lastTimed).filter(n=>n.props.title).map(n=>n.props.title);
    assert.deepEqual(labels,received.team.map(m=>(m.eliteGuest?(en?'Guest ':'借入 '):'')+m.id+' ★'));
    assert.equal(received.team.filter(m=>m.eliteGuest).length,Number(borrow));
    if(borrow){
      const guest=received.team[p.order.indexOf(p.loan.key)];
      assert.deepEqual([guest.id,guest.level,guest.rank,guest.shiny,guest.shinyBonus,guest.up,guest.h,guest.ban],
        [p.loan.id,100,5,true,14,p.loan.up,p.loan.h,[]]);
      const rematch={...q,context:{...q.context,eliteBest:5}};
      assert.equal(eliteScope(rematch).scope.guestReason,'replay');
      assert.equal(boxSimulation(rematch,p),null);
    }
    assert.deepEqual(report,original);
    await click(sort('time'));
    const legacy=structuredClone(report);
    for(const plan of legacy.plans)delete plan.selected.battleSteps;
    page.report.value=legacy;
    await nextTick();
    assert.deepEqual(numbers(),ranks);
    assert.deepEqual(pressed(),[1]);
    assert.equal(sort('rate').props['aria-pressed'],true);
    await click(sort('time'));
    assert.deepEqual(numbers(),ranks);
    assert.ok(rows().every(row=>contents(row).includes('—')));
  });
}

test('scoped styles keep focus visible and stack the controls for narrow containers',()=>{
  const filename='EliteBoxRankings.vue';
  const {descriptor}=parse(readFileSync(new URL(filename,components),'utf8'),{filename});
  const style=compileStyle({filename,id:'data-v-ranking',source:descriptor.styles[0].content,scoped:true});
  assert.deepEqual(style.errors,[]);
  assert.match(style.code,/:focus-visible/);
  assert.match(style.code,/@container \(max-width:340px\)/);
});
