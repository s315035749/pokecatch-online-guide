// Public fixture only. Regenerate from the signed bundles with ja-lex-f175.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const table = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+name+'.json',import.meta.url)));
const {pokemon,moves,terms} = table('ja-dict');
const dex = table('pokemon-index'), full = table('pokedex-full').list;
const jp = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

test('all 910 published IDs have distinct names in both guide lookups',()=>{
  assert.equal(full.length,910);
  assert.deepEqual(Object.keys(pokemon),Object.keys(dex));
  assert.equal(new Set(Object.values(pokemon)).size,910);
  for(const entry of full){
    const name=pokemon[entry.id];
    assert.match(name,jp);
    assert.equal(terms[entry.nameZh],name,entry.nameZh);
    assert.equal(entry.nameEn,dex[entry.id].nameEn);
  }
});
test('forms preserve Unown punctuation, patterns, regional styles and exceptional species',()=>{
  const expected={25:'ピカチュウ',17201:'ギザみみピチュー',201:'アンノーン（A）',20126:'アンノーン（!）',20127:'アンノーン（?）',
    38601:'デオキシス（アタックフォルム）',42201:'カラナクシ（ひがしのうみ）',47902:'ウォッシュロトム',
    49307:'アルセウス（どく）',49312:'アルセウス（いわ）',64601:'ブラックキュレム',64602:'ホワイトキュレム',
    66603:'ビビヨン（みやびなもよう）',70061:'メガリザードンX',70062:'メガリザードンY',72001:'ときはなたれしフーパ',
    73821:'ゲンシカイオーガ',73831:'ゲンシグラードン',90025:'ピカチュウ（特別な個体）',90125:'クリスマスピカチュウ',90225:'イラストレーターピカチュウ'};
  for(const [id,name] of Object.entries(expected))assert.equal(pokemon[id],name,id);
  for(const [num,count] of [[201,28],[493,18],[666,20]])assert.equal(Object.values(dex).filter(x=>x.num===num).length,count);
});
test('every battle move, including typed attacks and the special action, has a name',()=>{
  assert.deepEqual(Object.keys(moves).sort(),Object.keys(table('en-dict').moves).sort());
  assert.equal(Object.keys(moves).length,665);
  for(const name of Object.values(moves))assert.match(name,jp);
  for(const entry of full)for(const m of entry.topMoves??[])assert(moves[m.nameZh],m.nameZh);
  assert.equal(moves.制裁光砾,'さばきのつぶて');assert.equal(moves.高科技光炮,'テクノバスター');
  assert.equal(moves.成为神,'神になる');
});
test('region, type, weather, items and chapter names stay separate from attack names',()=>{
  for(const k of '关都 城都 丰缘 神奥 合众 卡洛斯 晴朗 下雨 雷暴 下雪 大晴天 火山灰 起雾 沙暴 暴风雪 狂风'.split(' '))assert.match(terms[k],jp,k);
  for(const {zh} of Object.values(table('meta').types))assert.match(terms[zh],jp,zh);
  for(const {name} of table('win-targets').gyms)assert(terms[name],name);
  const guide=table('mega-guide');
  for(const {stoneZh} of [...guide.stones,...guide.legendRaids])assert.match(terms[stoneZh],jp,stoneZh);
  assert.equal(terms.神奇糖果,'ふしぎなアメ');assert.equal(terms.大晴天,'日差しが強い');assert.equal(moves.大晴天,'にほんばれ');
  assert.equal(terms.幽灵,'ゴースト');assert.equal(terms.合众,'イッシュ');
  for(const k of Object.keys(terms))assert.doesNotMatch(k,/[{}<>。！？]/);
});
