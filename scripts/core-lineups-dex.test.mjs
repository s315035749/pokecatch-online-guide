import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import * as vue from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';
import * as renderer from 'vue/server-renderer';
import route from '../docs/.vitepress/data/core-route.json' with { type: 'json' };

const filename = 'CoreLineups.vue';
const source = readFileSync(new URL('../docs/.vitepress/theme/components/' + filename, import.meta.url), 'utf8');
// Open the requested detail in SSR without a DOM or changes to the page API.
const { descriptor } = parse(source.replace('</script>', `
const refs = {mode,selected,tier,useLoan,screen};
for (const [key, value] of Object.entries(detail)) refs[key].value = value;
</script>`), { filename });
const { content } = compileScript(descriptor, { id: 'core', inlineTemplate: true, templateOptions: { ssr: true } });
const load = new Function('module', 'require', 'detail', transformSync(content, { format: 'cjs' }).code);

for (const en of [false,true]) {
  const t = (zh,english) => en ? english : zh;
  const imports = {
    vue, 'vue/server-renderer':renderer, vitepress:{withBase:String},
    '../utils/i18n':{useLocale:()=>({t,pokeName:String,regionName:String,typeName:String,localePath:String})},
    '../utils/sprite':{pokemonSpriteUrl:String,shinySpriteUrl:String}, '../../data/core-route.json':route
  };
  const render = detail => {
    const mod = {exports:{}};
    load(mod, k=>imports[k], detail);
    return renderer.renderToString(vue.h(mod.exports.default));
  };
  const label = t('异色图鉴','Shiny Dex');
  function check(card,id,bonus,loan) {
    assert.equal(card.includes('class="loan"'),loan);
    assert.equal(card.includes(t('借','Loan · ')),loan);
    assert.equal(card.includes(t('普通色 · ','Regular · ')),id<0);
    assert.deepEqual([...card.matchAll(/class="member-dex"[^>]*>([^<]+)/g)].map(m=>m[1]),
      id>0 ? [label+' +'+bonus+'%'] : []);
    assert(card.includes(t('忌',' / avoid ')));
  }
  test(t('精英逐只显示本档借员和自有图鉴','Elite guests and owned members show the measured tier'), async()=>{
    for(const target of route.targets) for(const [tier,team] of [[6,target.low],[20,target.high]]) {
      if(!team) continue;
      const html = await render({mode:'target',selected:target.id,tier});
      const cards = [...html.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/g)];
      assert.equal(cards.length,6);
      team.ids.forEach((id,i)=>check(cards[i][0],id,tier,id===team.loan));
    }
  });
  test(t('地下按借位槽显示满档图鉴，排除普通色','Underground marks loan slots and skips regular forms'), async()=>{
    for(const useLoan of [true,false]) {
      const plan = useLoan ? route.underground.loan : route.underground.own;
      for(const [screen,day] of plan.screens.entries()) {
        const html = await render({mode:'day',useLoan,screen,tier:6});
        const cards = [...html.matchAll(/<div class="(?:loan)?"[^>]*><img [\s\S]*?<\/div>/g)];
        assert.equal(cards.length,30);
        day.trips.forEach((trip,i)=>trip.ids.forEach((id,j)=>check(cards[i*3+j][0],id,20,j===trip.guest)));
      }
    }
  });
}
