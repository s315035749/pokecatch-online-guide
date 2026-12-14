// Verify every proposed triple with the game VM itself before the exact assignment.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createEngine } from '../../sim/core/engine.mjs';
import { createRosterRules } from '../../sim/analyzers/growth-rules.mjs';
import {buildTasteObject} from '../../sim/core/taste-config.mjs';
const dir=new URL('./ug-daily-fixtures/',import.meta.url);
const read=u=>JSON.parse(fs.readFileSync(u,'utf8').replace(/^\uFEFF/,''));
const old=read(new URL('../docs/.vitepress/data/underground-full.json',import.meta.url));
const dex=new Map(read(new URL('../docs/.vitepress/data/pokedex-full.json',import.meta.url)).list.map(x=>[x.id,x]));
const engine=await createEngine({autoUpdate:false,indexStoryForSimulation:true});
const {g,manifest}=engine,G=g.Game,U=g.Underground;
assert.equal(manifest.build,'5c4243f096');
const rules=createRosterRules(g,'uid');
for(const r of g.STORY.REGIONS)if(r.key&&g.STORY.firstChapterOf(r.key)>=0)r.open=true;
const roster=read(new URL('ug232-150-000.json',dir)).teams.map(x=>x.ids);
const candidates=[[643,64601,70031],[483,64601,73831],[445,589,70031],[643,486,48701],[64903,486,48701],[382,64602,73831],[73821,484,647],[382,38601,383],[382,64602,74451],[647,64602,74451],[382,647,64602],[382,38601,73831],[245,484,647],[55501,72141,494],[250,643,73831],[250,484,73831],[289,55501,72141],[55501,72141,376],[717,485,71501],[483,64601,73831],[485,64602,73761],[644,74451,384],[64501,64602,73841],[72001,150,716],[483,289,646],[644,721,71502],[644,64602,73831],[72081,64602,145],[644,64602,73061],[646,697,145]];
for(const theme of old.themes)for(const [k,teams] of Object.entries(theme)){
 if(!Array.isArray(teams)||!/team/i.test(k))continue;
 for(const t of teams)if(t.r5?.byFromFloor?.length)candidates.push(t.ids);
}
for(const f of fs.readdirSync(dir).filter(x=>/^ug232-extra-.*-150\.json$/.test(x)))
 for(const t of read(new URL(f,dir)).entries)candidates.push(t.ids);
const spec=id=>({id,level:100,rank:5,shiny:!g.SPECIALS?.noShiny?.(id),reg:'sinnoh',taste:buildTasteObject(id,dex,5,{mode:'ug'})});
await engine.runOnce({mode:'underground',theme:'flooded',fromFloor:150,team:roster[0].map(spec),env:{time:Date.UTC(2027,1,8,9),badges:'all',shinyDex:10,syncNodeRng:true}},7127,false);
const mons={},validTeams=[],invalidTeams=[];
for(const ids of [...roster,...candidates]){
 const key=ids.toSorted((a,b)=>a-b).join('/');
 if(validTeams.includes(key)||invalidTeams.includes(key))continue;
 for(const id of ids)mons[id]={base:g.FORMS.baseOf(id),single:g.FORMS.single(id),name:engine.getMonName(id),taste:spec(id).taste};
 G.S.mons=ids.map((id,i)=>({...G.makeMon(id,100,{shiny:spec(id).shiny}),...spec(id),uid:'ugR'+i}));
 const team=G.S.mons.map(x=>x.uid);
 const ok=rules.legal('ug',ids)&&U.canSend(team)==null&&team.every(uid=>G.keepOne(team,uid,G.beingOf)==null)&&G.S.mons.every(m=>m.shiny);
 (ok?validTeams:invalidTeams).push(key);
}
const proof={gameVersion:g.CONFIG.VERSION,build:manifest.build,mons,validTeams,invalidTeams};
fs.writeFileSync(new URL('ug232-eligibility.json',dir),JSON.stringify(proof)+'\n');
console.log('Valid triples:',validTeams.length,'invalid:',invalidTeams.length,invalidTeams.slice(0,5));
