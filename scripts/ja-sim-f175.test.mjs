// Synthetic display data only. No worker, browser, save file or simulated battle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { h, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { babelParse, compileScript, parse, walk } from 'vue/compiler-sfc';
import { compileModule, source, trainingComponents } from './training-components.mjs';
import { boxMessage, challengeLabelsJa, matchesKana, simMembers } from '../docs/.vitepress/theme/utils/ja-sim.mjs';
import { findMembers } from '../docs/.vitepress/theme/utils/winSearch.mjs';
import { challengeHeading } from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';

const components = [
  'BoxBookmarkVersion','BoxDayCareNotice','BoxMoveSettings','BoxSwitchState','BoxTeamArena',
  'BoxTeamPanel','BoxTieNotice','MyBoxView','PokemonSlot','SimArena','SimModes','SimMoves',
  'SimSearch','TeamAvatarStrip','TeamSimulationLink','TrainingCard','TrainingDetails','TrainingFlavors',
  'TrainingGuest','TrainingLevel','TrainingRank','TrainingRow','TrainingShiny','TrainingUnit','WinRateView'
];
const names = {25:'ピカチュウ', 376:'メタグロス', 73761:'メガメタグロス'};
const locale = {
  isJa:ref(true), isEn:ref(false), pokeName:id=>names[id] ?? '#'+id,
  t:(zh,en,ja)=>ja ?? en, typeName:String, localePath:path=>'/ja'+path
};
const deps = trainingComponents(locale);
const render = (name,props) => renderToString(h(compileModule(name)(id=>deps[id]).default,props));

test('a loaded team card uses Japanese move names after switching languages', async () => {
  const i18n = { useLocale: () => locale };
  const fixture = trainingComponents(locale, { '../utils/i18n': i18n });
  const component = fixture['./BoxMoveSettings.vue'].default;
  const view = () => renderToString(h(component, {ban:['blue-flare'], restore:['fusion-flare','dragon-pulse']}));
  assert.match(await view(), /Fusion Flare/);
  i18n.japanese = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/ja-dict.json', import.meta.url)));
  const html = await view();
  assert.match(html, /無効にする あおいほのお/);
  assert.match(html, /有効に戻す クロスフレイム/);
  assert.match(html, /有効に戻す りゅうのはどう/);
});

test('Japanese tool pages keep the original slugs and feature components', () => {
  for(const [page,widget,heading] of [['box','MyBoxView','マイボックス'],['win-rate','WinRateView','勝率シミュレーター']]) {
    const md=readFileSync(new URL('../docs/ja/tools/'+page+'.md',import.meta.url),'utf8');
    assert.ok(md.includes("from '../../.vitepress/theme/components/"+widget+".vue'"));
    assert.ok(md.includes('# '+heading));
    assert.ok(md.includes('<'+widget+' />'));
  }
});

test('literal locale calls in editor, team and Box templates provide Japanese and preserve placeholders', () => {
  for(const name of components){
    const {descriptor,errors}=parse(source(name),{filename:name+'.vue'});
    assert.deepEqual(errors,[]);
    const {content}=compileScript(descriptor,{id:name,inlineTemplate:true});
    walk(babelParse(content,{sourceType:'module',plugins:['typescript']}),{enter(n){
      if(n.type!=='CallExpression')return;
      const fn=n.callee.name ?? n.callee.property?.name;
      if(!['t','tf'].includes(fn)||n.arguments[0]?.type!=='StringLiteral')return;
      const [zh,en]=n.arguments,ja=n.arguments[fn==='t'?2:3];
      const context=name+' '+zh.value;
      assert.ok(ja && (ja.type!=='StringLiteral'||ja.value.trim()),context);
      if(fn==='tf'){
        const vars=node=>node.value.match(/\{\w+\}/g)?.sort() ?? [];
        assert.deepEqual(vars(ja),vars(zh),context);
        assert.deepEqual(vars(ja),vars(en),context);
      }
    }});
  }
});

test('Japanese names, kana, numeric IDs and form order coexist with the original lookup', () => {
  for(const term of ['ピカチュウ','ぴかちゅう','ﾋﾟｶﾁｭｳ','＃２５'])assert.equal(simMembers(term,locale)[0].id,25);
  for(const term of ['','376','#376','Pikachu','皮卡丘']){
    assert.deepEqual(simMembers(term,locale),findMembers(term));
    assert.deepEqual(simMembers(term,{isJa:ref(false)}),findMembers(term));
  }
  assert.deepEqual(simMembers('めたぐろす',locale).map(x=>x.id),[376,73761]);
  assert.equal(simMembers('ぴかちゅう',{isJa:ref(false)}).length,0);
  assert.ok(matchesKana('ミュウツー','みゅうつー'));
});

test('training rows distinguish borrowed and owned, fixed shield, zero Dex and no shiny bonus', async () => {
  const member={id:376,level:80,rank:0,shiny:true,shinyBonus:0,up:{atk:8,spa:8},h:'spe'};
  const owned=await render('TrainingRow',{member,ban:['earthquake'],restore:['meteor-mash']});
  for(const part of ['メタグロス','レベル 80','ランク R0','色違い図鑑 +0%','からい','しぶい','あまい','無効にする','有効に戻す'])assert.ok(owned.includes(part),part);
  const guest=await render('TrainingRow',{member:{...member,source:'loan',shinyBonus:20},guest:true,ban:['earthquake'],restore:['meteor-mash']});
  assert.match(guest,/フレンドからレンタル/);
  assert.match(guest,/色違い図鑑 \+20%/);
  assert.match(guest,/無効中/);
  assert.doesNotMatch(guest,/有効に戻す/);
  const shield=await render('TrainingRow',{member,fixedBonus:10});
  assert.match(shield,/色違い固定ボーナス \+10%/);
  assert.doesNotMatch(shield,/図鑑|からい/);
  assert.doesNotMatch(await render('TrainingRow',{member:{...member,shiny:false}}),/色違い/);
  assert.match(await render('TrainingGuest',{borrowed:true}),/レンタル中/);
  assert.match(await render('TrainingGuest',{borrowed:false}),/レンタル推奨/);
});

test('mode labels and challenge headers have Japanese text for each encounter', async () => {
  const {choices}=compileModule('SimModes')(id=>deps[id]);
  const html=await render('SimModes',{mode:'elite'});
  assert.equal(choices.length,12);
  for(const [key,,,,ja] of choices){
    assert.ok(html.includes('data-mode="'+key+'"'));
    assert.ok(ja && html.includes(ja),key);
  }
  const label=(encounter,shinyFoe=false)=>challengeHeading({id:25,tier:2,encounter,shinyFoe},
    {...locale,regionName:String,t:(zh,en,ja)=>ja??challengeLabelsJa[zh]}).label;
  assert.deepEqual(['league','mega','roam','zone','chroma','chapterRaid','elite'].map(k=>label(k)),[
    'リーグ連戦 · II','伝説メガレイド · 通常捕獲','徘徊ポケモンの捕獲','通常捕獲','色違い捕獲','章別メガレイド · 通常色','エリート II'
  ]);
  assert.equal(label('chapterRaid',true),'章別メガレイド · 色違い');
});

test('known storage errors, auto-switch and assignment notices stay distinct',async()=>{
  const error='Could not save. Check storage permissions and space.';
  assert.equal(boxMessage(error,false),error);
  assert.equal(boxMessage('other',true),'other');
  assert.match(boxMessage(error,true),/空き容量/);
  assert.match(boxMessage('无法读取本机 Box，请检查浏览器存储权限或重新导入。',true),/読み込めません/);
  assert.match(await render('BoxSwitchState',{enabled:false}),/自動交代オフ/);
  assert.match(await render('BoxSwitchState',{enabled:true}),/自動交代オン/);
  const html=await render('BoxDayCareNotice',{box:{mons:[{source:'daycare',id:25},{source:'under',id:376}]},order:['8:1','loan:1','8:0']});
  assert.match(html,/育て屋.*ピカチュウ.*地下通路.*メタグロス/s);
});
