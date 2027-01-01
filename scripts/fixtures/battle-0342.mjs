// Test-only tables from the public v1.4.2 guide (d2cdf9e). The Node test runner
// isolates each file. Only historical replay suites load this before dynamic imports.
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import targets from './battle-0342/win-targets.json' with {type:'json'};
assert.equal(targets.sha256,'9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b');
const base=new URL('../../docs/.vitepress/data/',import.meta.url).href;
const tables=new Set(['pokemon-index.json','box-rules.json','win-reference.json','win-targets.json','win-rules.json','elite-wild.json']);
registerHooks({resolve(specifier,context,next){
  const result=next(specifier,context);
  const file=result.url.slice(base.length);
  if(result.url.startsWith(base)&&tables.has(file))result.url=new URL('./battle-0342/'+file,import.meta.url).href;
  return result;
}});
