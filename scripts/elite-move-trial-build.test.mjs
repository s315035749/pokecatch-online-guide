import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';

test('Vite production builds the recommendation worker with the default IIFE format',async()=>{
  // Enter through the client so Vite also follows the real nested worker URLs.
  const {output}=await build({
    root:fileURLToPath(new URL('../',import.meta.url)),
    base:'/pokecatch-online-guide/',configFile:false,logLevel:'error',
    build:{write:false,rollupOptions:{
      input:fileURLToPath(new URL('../docs/.vitepress/theme/utils/boxTeam/recommendationClient.mjs',import.meta.url)),
      preserveEntrySignatures:'strict'
    }}
  });
  const workers=output.filter(x=>x.type==='asset'&&/\/recommend\.worker-[^/]+\.js$/.test(x.fileName));
  assert.equal(workers.length,1);
  assert.ok(output.some(x=>x.type==='chunk'&&x.isEntry&&x.code.includes(workers[0].fileName)));
});
