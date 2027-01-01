import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {routesPerChapter} from './win-battle-tables.mjs';
import {usesActiveRage} from './win-battle-rules.mjs';
import {verifyReferenceBuild} from './reference-build.mjs';

const languages = {
 '0.6.41': {
  zhUrl: ['lang-zh-Hans.js','1c9d54a1fae25cd367fac00836c3e330bff3efd973fc78040056f57d450b7b26'],
  enUrl: ['lang-en.js','34346e2aaf577376d21a225cc0c7ad26d81689379e4477dc0e73d40f8d798966']
 },
 '0.6.40': {
  zhUrl: ['lang-zh-Hans.js','96a2d3afcfb5af5a67ea128d6b31c345ee6e154f3a71e48833f116ab229328a2'],
  enUrl: ['lang-en.js','8b39ffd93a877db75b06087c51befa37e19ecfe26de68097fd15b8e49cc23b51']
 },
 '0.6.401': {
  zhUrl: ['lang-zh-Hans.js','53326db6c1c8692ebfd75052842c6582ad740bf907d260881d916790d0dc24bb'],
  enUrl: ['lang-en.js','6d2772ff637f9da3b7f3164756c7535bcc3140dfd37c563d3ab209de50574fa6']
 }
};

// Verify bytes and provenance before evaluating the offline bundle.
export function battleSource(cacheDir){
  const read=file=>readFileSync(join(cacheDir,file));
  const manifest=JSON.parse(read('manifest.json'));
  if(!manifest.build||!manifest.appUrl)throw Error('Missing battle manifest fields');
  const identity=verifyReferenceBuild(read('app.js'),manifest);
  for(const [key,[file,digest]] of Object.entries(languages[identity.version]??{})){
    const name=file.slice(0,-3);
    if(manifest[key]!==`https://pokecatch-online.app/bundle/${name}.${digest.slice(0,10)}.js`||
       createHash('sha256').update(read(file)).digest('hex')!==digest)
      throw Error('Battle language mismatch: '+file);
  }
  return identity;
}

// The updater supplies LOCAL_GAME_CACHE_DIR. Separate input and output roots
// also let a maintainer stage all four files without changing the live tables.
export function battlePaths(env=process.env){
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const siteDir=resolve(env.WIN_SITE_DATA_DIR||fileURLToPath(new URL('../docs/.vitepress/data',import.meta.url)));
  return {
    cacheDir:resolve(env.LOCAL_GAME_CACHE_DIR||join(root,'cache')),
    dataDir:resolve(env.WIN_DATA_DIR||join(root,'data')),
    siteDir,outDir:resolve(env.WIN_OUTPUT_DIR||siteDir)
  };
}

// Opt-in mixed route sample. Bind the exact set of previously published
// encounters, not just the game's digest (which does not identify the seeds).
export function chapterArchive(identity,previous){
  const {version,build,sha256,chapterRoutes}=previous;
  const digest=createHash('sha256').update(JSON.stringify(chapterRoutes)).digest('hex');
  if(identity.version!=='0.6.41'||version!=='0.6.401'||build!=='facbf5cb7b'||
     sha256!=='95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'||
     digest!=='b0dcc6527bdbb7db3b14682d2682423a93302fc67a8fec87a369067d60536911')
    throw Error('Unexpected chapter archive');
  return {routes:chapterRoutes,source:{version,build,sha256,digest,firstIndex:1,count:routesPerChapter-1}};
}

export function validatedConfig(g,identity,manifest,{extracted,dex,index,rawMeta,meta}){
  const c=g.CONFIG;
  if(c.VERSION!==identity.version)throw Error('Battle configuration version mismatch');
  if(identity.version!==meta.gameVersion||identity.build!==meta.build)
    throw Error('Win rate engine and site data differ');
  if(extracted.VERSION!==meta.gameVersion||rawMeta.build!==meta.build||dex.some(p=>!index[p.id]))
    throw Error('Sync site data first');
  // Legacy extractions predate these rules and used serialized config values.
  // For modern bundles the verified VM, never the extraction itself, is the oracle.
  if(!c.POWER_HP)return extracted;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const count=Object.keys(g.Game.DEX).length;
  if(rawMeta.gameVersion!==identity.version||['appUrl','zhUrl','enUrl'].some(k=>rawMeta.sources?.[k]!==manifest[k])||
    !same(extracted,c)||new Set(dex.map(p=>p.id)).size!==count||dex.length!==count||dex.some(p=>{
      const live=g.Game.DEX[p.id];
      const entry=index[p.id];
      return !live||entry.bst!==p.bst||!same(entry.types,p.types)||!same(p.stats,live.stats)||!same(p.types,live.types)||
        !same(p.learn,live.learnAll.map(([level,key])=>[level,key]));
    }))throw Error('Re-extract the verified battle bundle before generation');
  return c;
}

export function validateReferenceInputs(identity,targets,rules,box){
  for(const table of [targets,rules,box]){
    const needsHash=table!==box||rules.powerHp;
    if(table.version!==identity.version||table.build!==identity.build||(needsHash&&table.sha256!==identity.sha256))
      throw Error('Win reference input mismatch. Run build-win-rate first with the same engine.');
  }
  if(!targets.chapters?.length||!targets.gyms?.length||targets.chapters.some(({id})=>{
    const routes=rules.chapterRoutes?.[id];
    return routes?.length!==routesPerChapter||routes.some(r=>!r.length);
  }))throw Error('Missing sampled chapter routes. Run build-win-rate first.');
  // The earlier generator emitted the same upstream identity without this capability.
  if((rules.battle?.activeRage??false)!==usesActiveRage(identity))
    throw Error('Boss rage rule mismatch. Run build-win-rate first.');
  if(identity.version==='0.6.41'&&(!rules.battle.jointSwitch||!rules.rageTeam))
    throw Error('Missing active party rules. Run build-win-rate first.');
}

// A boss-only trace and a route both start the gym with the same single ally.
// Compare in slot order so a change of team, scaling or HP cannot go unnoticed.
export function checkGymTrace({id,team},rules,values){
  const routes=rules.chapterRoutes[id];
  if(!routes||values.length!==team.length||!values.every(v=>v>0)||routes.some(route=>{
    const [kind,,,enemies]=route.at(-1);
    return kind!=='gym'||enemies.length!==team.length||enemies.some(([foe,level,hp],i)=>
      foe!==team[i][0]||level!==team[i][1]||hp!==values[i]);
  }))throw Error('Unexpected gym HP or roster in chapter '+id);
}
