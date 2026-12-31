// No game input or VitePress server needed. Keep a single locale instance through language switches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { caveNames, caveNamesEn, caveNamesJa, caveTranslations } from '../docs/.vitepress/theme/utils/undergroundNames.mjs';

const table = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+name+'.json', import.meta.url)));
const dict = table('ja-dict');
const {outputFiles} = await build({
  stdin: {resolveDir:fileURLToPath(new URL('../docs/.vitepress/theme/utils/', import.meta.url)), contents:
    "export * from './ja-lex'; export * from './domainI18n'; export * from './rarity'; export {lang} from './i18n'; export { installJapanese } from './ja-dictionary.mjs';"},
  bundle:true, write:false, platform:'node', format:'esm',
  plugins:[{name:'locale-fixture',setup(api){
    api.onResolve({filter:/^\.\/i18n$/}, () => ({path:'lang',namespace:'fixture'}));
    api.onLoad({filter:/.*/,namespace:'fixture'}, () => ({contents:
      "export const lang={value:'ja-JP'};export const useLocale=()=>({lang,isEn:{get value(){return lang.value==='en-US'}},pokeName:id=>'#'+id});"}));
  }}]
});
const lex = await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const tr = lex.useDomainI18n();
// Resolve the same instance before and after the Japanese route loads its dictionary.
lex.installJapanese(dict);
test.beforeEach(() => {lex.lang.value='ja-JP';});
const samples = {
  trTerm:['大晴天','Harsh sunlight','日差しが強い'], trMove:['大晴天','Sunny Day','にほんばれ'],
  trProgressionRestriction:['伊布(仅白天)','Eevee (Day only)','イーブイ（昼のみ）'],
  trFlavor:['甜','Sweet','あまい'], trTasteExpr:['辣（物攻 +20%）','Spicy (Atk +20%)','からい（こうげき +20%）'],
  trCat:['特攻','Special','特殊'], trTierLabel:['闪·单味 R2','Shiny · 1-Taste R2','色違い・味1種 R2'],
  trUgTheme:['淹没洞窟','Flooded Cavern','水没洞窟'], trGemTier:['传说','Legendary','伝説'],
  trCandyItem:['神奇糖果','Rare Candy','ふしぎなアメ'], trSpotName:['四天王：科拿','Elite Four: Lorelei','四天王：カンナ'],
  trBreedLabel:['培育屋 1/8 孵蛋','Day Care 1/8 Egg','育て屋でふか（1/8）'],
  trSceneTag:['糖果工厂低保 2/6 + 冲层 4 次','Candy 50F 2/6 + Push ×4','アメ工場 50階 2/6・高層挑戦 4回'],
  trTargetBuild:['直接喂满 16 颗（+20.0%）','Feed 16 cubes (+20.0%)','ポロックを16個与える（+20.0%）'],
  trCostText:['1 颗蛋白石','1 Opal','オパール1個'],
  trObtainTip:['禁产蛋（仅限野外/定点/剧情刷闪）','Cannot breed (wild / static / story encounter only)','タマゴを産まない（野生・固定シンボル・ストーリーでのみ色違いを狙える）']
};
test('all domain functions follow the language at call time', () => {
  assert.deepEqual(Object.keys(tr).sort(),Object.keys(samples).sort());
  for(const [locale,i] of [['zh-CN',0],['ja-JP',2],['en-US',1],['ja-JP',2]]) {
    lex.lang.value=locale;
    for (const [fn,values] of Object.entries(samples)) assert.equal(tr[fn](values[0]),values[i],locale+' '+fn);
    assert.equal(tr.trCostText(),'-');
  }
});
test('search folds kana, punctuation widths, case and spacing without merging forms',()=>{
  const match=lex.matchesJaPokemon;
  for(const [id,name] of Object.entries(dict.pokemon))assert(match(Number(id),name),name);
  for (const [id,query,other] of [[25,'ぴかちゅう',26],[25,'＃００２５',90025],[150,'ﾐｭｳﾂｰ',151],
    [70061,'めが リザードンＸ',70062],[20127,'アンノーン？',20126],[29,'ニドラン♀',32],
    [42201,'ひがしのうみ',422],[47902,'ロトム ウォッシュ',47901],[64602,'キュレムホワイト',64601],
    [66603,'みやびなもよう',66602],[73821,'げんし カイオーガ',382]]) {
    assert(match(id,query),query); assert(!match(other,query),query);
  }
  assert.equal(lex.normalizeJaSearch('ﾃｸﾉ･ﾊﾞｽﾀｰ'),lex.normalizeJaSearch(tr.trMove('高科技光炮')));
});
test('rarity and cave labels retain old fields and match all live keys',()=>{
  for(const [k,m] of Object.entries(lex.RARITY_META)) {
    for(const [fn,zh,en] of [[lex.rarityLabel,m.zh,m.en],[lex.rarityGemLabel,m.gemZh,m.gemEn]]){
      assert.equal(fn(k,false),zh); assert.equal(fn(k,true),en); assert.equal(fn(k,false,true),dict.terms[zh]);
      assert.equal(fn('future',false,true),'future'); assert.equal(fn(undefined,false,true),'');
    }
  }
  const live=table('win-targets').underground.themes.map(t=>t.key);
  assert.equal(live.length,12);assert.deepEqual(Object.keys(caveNamesJa),live);
  for(const key of live){
    assert.equal(caveTranslations[caveNames[key]],caveNamesEn[key]);
    assert.equal(tr.trUgTheme(caveNames[key]),caveNamesJa[key]);
    assert.equal(tr.trUgTheme(key),caveNamesJa[key]);
  }
  assert.equal(tr.trUgTheme('结晶洞窟（冰 / 超能 / 钢）'),'水晶洞窟（こおり / エスパー / はがね）');
  for(const row of table('priority').undergroundThemes) {
    const result=tr.trUgTheme(row.zh);
    assert(result.startsWith(caveNamesJa[row.key]+'（'));assert.doesNotMatch(result,/（[^）]*[一-龥]/u);
  }
});
test('live guide inputs have Japanese names and localized conditions, costs and counts',()=>{
  for(const [zh,value] of Object.entries(dict.terms))assert.equal(tr.trTerm(zh),value);
  for(const [zh,value] of Object.entries(dict.moves))assert.equal(tr.trMove(zh),value);
  assert.equal(tr.trMove('DD金勾臂'),'ＤＤラリアット');
  assert.equal(tr.trMove('纹理2'),'テクスチャー２');
  assert.equal(tr.trTerm('陨石'),'いんせき');assert.equal(tr.trUgTheme('陨石'),'隕石');
  assert.equal(tr.trTerm('闪光'),'色違い');assert.equal(tr.trMove('闪光'),'フラッシュ');
  assert.equal(tr.trSpotName('城都 · 冰河徽章'),'ジョウト・アイスバッジ');
  assert.equal(tr.trSpotName('#56 神奥·冰河徽章（夜）'),'#56 シンオウ・グレイシャバッジ（夜）');
  assert.equal(tr.trSpotName('#84 合众·巨人洞窟（昼·白森林）'),'#84 イッシュ・ジャイアントホール（昼・ホワイトフォレスト）');
  assert.equal(tr.trSpotName('#78–83 合众联盟（6 连战）'),'#78–83 イッシュリーグ（6連戦）');
  assert.equal(tr.trSpotName('丰缘 124 号道路'),'ホウエン・124ばんすいどう');
  for(const raid of table('mega-guide').legendRaids)assert.equal(tr.trMove(raid.burstZh),dict.moves[raid.burstZh]);
  const fields={restrictedTags:'trProgressionRestriction',breedLabel:'trBreedLabel',obtainTip:'trObtainTip',targetBuild:'trTargetBuild',
    reasons:'trSceneTag',leader:'trTerm',itemZh:'trTerm',locationZh:'trTerm',reviveLocationZh:'trTerm',map:'trSpotName'};
  const values=Object.fromEntries(Object.keys(fields).map(k=>[k,new Set()]));
  function collect(x,key){
    if(Array.isArray(x))for(const item of x)collect(item,key);
    else if(x && typeof x==='object')for(const [k,v] of Object.entries(x))collect(v,k);
    else if(typeof x==='string' && fields[key] && /[一-龥]/u.test(x))values[key].add(x);
  }
  for(const name of ['priority','rank-priority','taste-priority','shiny-priority','priority-2d','chapters','bloc-boss','elite-core','growth-route','underground-public','candy-guide','league-challenges','farming'])collect(table(name));
  assert.equal(values.map.size,24);
  for(const chapter of table('chapters').chapters)for(const branch of chapter.branchPool) {
    if(branch.leaderZh)assert(dict.terms[branch.leaderZh],branch.leaderZh);
  }
  for(const [key,inputs] of Object.entries(values)){
    assert(inputs.size,key);
    for(const input of inputs){
      const output=tr[fields[key]](input);
      assert.notEqual(output,input,input);
      assert.doesNotMatch(output,/undefined|仅|需|进化|仅限|育屋刷|游戏城|飞|传说|孵蛋|异色|满|神兽|队员|精英|闪|初阶|气|任务|喂/);
    }
  }
  assert.equal(tr.trProgressionRestriction('黏美龙(需雨天/暴风雨/浓雾进化)'),'ヌメルゴン（雨 / 雷雨 / 濃霧で進化）');
  assert.equal(tr.trProgressionRestriction('皮卡丘(仅夜晚/需雨天)',90125),'クリスマスピカチュウ（夜のみ / 雨）');
  assert.equal(tr.trTasteExpr('涩（特攻 -2.5%） / 酸（物防）'),'しぶい（とくこう -2.5%） / すっぱい（ぼうぎょ）');
  assert.equal(tr.trCostText('共 7 阶 / 13 颗宝石(含传说2阶) + 2 闪(关都闪图6%/丰缘闪图12%) + 1 口味(共16颗)'),
    '合計7ランク / ジュエル13個（伝説2ランク） + 色違い2匹（カントーの色違い図鑑6% / ホウエンの色違い図鑑12%） + 味強化1匹（ポロック計16個）');
  assert.equal(tr.trTerm('unlisted-key'),'unlisted-key');
});
