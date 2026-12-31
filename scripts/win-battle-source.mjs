import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verifyReferenceBuild} from './reference-build.mjs';

const languages = {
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
