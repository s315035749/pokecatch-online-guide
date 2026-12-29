import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {parse,compileScript,compileTemplate} from 'vue/compiler-sfc';
import {createSSRApp,ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {transformSync} from 'esbuild';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {defaultMember,modes} from '../docs/.vitepress/theme/utils/winModes.mjs';

const file=new URL('../docs/.vitepress/theme/components/WinRateView.vue',import.meta.url);
const require=createRequire(file);
const {descriptor}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
const id='WinRateView',script=compileScript(descriptor,{id});
const template=compileTemplate({source:descriptor.template.content,filename:file.pathname,id,ssr:true,
  ssrCssVars:[],compilerOptions:{bindingMetadata:script.bindings}});
assert.deepEqual(template.errors,[]);
const compile=source=>new Function('module','require',transformSync(source,{format:'cjs',target:'node22',
  define:{'import.meta.url':JSON.stringify(file.href)}}).code+';return module.exports');
const view=compile(script.content),{ssrRender}=compile(template.code)({exports:{}},require);

// Render this view's own cards, setup and report slots without starting a worker or reading storage.
async function render(mode,team,en=false){
  const locale={t:(a,b)=>en?b:a,pokeName:id=>'Mon'+id,isEn:ref(en),localePath:x=>x,typeName:x=>x};
  const imports={
    vitepress:{withBase:x=>x},'../utils/i18n':{useLocale:()=>locale,isMegaPokemon:()=>false},
    '../utils/domainI18n':{useDomainI18n:()=>({})},
    '../utils/useBox':{useBox:()=>({box:ref({}),members:ref(team),error:ref('')})},
    './SimModes.vue':{default:()=>null,choices:modes.map(m=>[m,m,m]),__esModule:true},
    './EliteBattleReport.vue':{__esModule:true,default:({team},{slots})=>[slots.setup(),...team.map((_,i)=>slots.member({i}))]}
  };
  const component=view({exports:{}},key=>imports[key]??(key.endsWith('.vue')?()=>null:require(key))).default;
  const app=createSSRApp({ssrRender,setup(props,ctx){
    const state=component.setup(props,ctx);
    state.mode.value=mode;
    state.date.value='2026-12-21';
    if(mode==='elite'){
      state.incoming.value=teamSimulation({version:1,request:{mode,target:638,tier:1,autoSwitch:true,
        night:false,runs:100,seed:42,team}});
      state.resetTeam();
    }else state.team.value=team;
    const values=team.map(()=>1);
    state.result.value={n:1,wins:1,rate:1,avgTurns:1,levelStops:0,avgDamage:1,min:1,max:1,damage:values,alive:values,ready:values};
    return state;
  }});
  return (await renderToString(app)).replace(/<!--.*?-->/g,'');
}
const shiny=(id,shinyBonus)=>({...defaultMember(id),shiny:true,shinyBonus,ban:[]});
const regular={...defaultMember(94),shinyBonus:18};

test('imported guest, zero Dex and taste stay distinct on the cards, setup and member report',async()=>{
  const team=[{...shiny(409,20),eliteGuest:true,source:'loan'},{...shiny(376,0),taste:'atk'},regular];
  for(const en of [false,true]){
    const html=await render('elite',team,en);
    const [editor,report]=html.split('<section tabindex="-1"');
    const dex=en?'Dex':'图鉴',loan=en?'Loan':'借入';
    assert.ok(editor.includes('class="loan-mark">'+loan+'</span>Mon409'));
    assert.ok(editor.includes(dex+' +20%')&&editor.includes(dex+' +0%'));
    assert.ok(report.includes(en?'Taste Atk +20%':'口味 物攻 +20%'));
    assert.ok(report.includes(loan+' Mon409')&&report.includes(dex+' +0%'));
    assert.ok(report.includes('class="loan-mark">'+loan+'</span>'+dex+' +20%'));
    assert.doesNotMatch(html,/\+18%/);
  }
});

test('split tastes show both boosts on the card and use only selects for tastes',async()=>{
  const member={...shiny(248,6),up:{spa:8,atk:8.244602},h:'spe'};
  for(const en of [false,true]){
    const html=await render('elite',[member],en);
    const card=html.split('class="party-deck"')[1].split('</button>')[0];
    for(const text of en?['Atk +9.2%','SpA +9%','Spe −20%']:['物攻 +9.2%','特攻 +9%','速度 −20%'])assert.ok(card.includes(text),text);
    for(const key of ['first','level','second','pair','hate'])assert.ok(html.includes('<select class="taste-'+key+'"'));
    assert.ok(html.includes(en?'8 blocks · Atk +9.2% / SpA +9%':'8 颗 · 物攻 +9.2% / 特攻 +9%'));
    assert.ok(html.includes('class="report-taste">'+(en?'Atk +9.2% / SpA +9% / Spe −20%':'物攻 +9.2% / 特攻 +9% / 速度 −20%')));
    assert.doesNotMatch(html,/口味加成 (%)|taste bonus (%)|9.25%|9.01%/);
  }
});

test('the tower uses each opening member and reserve’s Dex bonus, including zero',async()=>{
  const team=[248,376,445,289,589,462,409].map((id,i)=>shiny(id,i*2));
  const html=await render('tower',team,true);
  const [editor,report]=html.split('<section tabindex="-1"');
  for(const m of team){
    const bonus='Dex +'+m.shinyBonus+'%';
    assert.ok(editor.includes(bonus)&&report.includes(bonus),bonus);
  }
});

test('only the world shield replaces Dex and taste with fixed shiny power',async()=>{
  const team=[{...shiny(248,6),taste:'atk'},regular];
  const shield=await render('worldboss',team,true);
  assert.ok(shield.includes('Fixed +10%'));
  assert.doesNotMatch(shield,/Dex \+|Taste Atk|\+18%|\+6%|report-taste|unit-taste/);
  const capture=await render('worldCatch',team,true);
  assert.ok(capture.includes('Dex +6%')&&capture.includes('Taste Atk +20%'));
  assert.doesNotMatch(capture,/Fixed \+10%|\+18%/);
});
