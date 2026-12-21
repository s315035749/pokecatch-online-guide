import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitMegaQuery, chapterNumber, farmRoutes } from './mega-lookup.mjs';
import { curve, megaPityCost, megaTargetCost } from './mega-pity.mjs';

const guide = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/mega-guide.json', import.meta.url)));
const stone = key => guide.stones.find(s => s.key === key);
const routes = (key, filters) => farmRoutes(stone(key), { category: 'all', phase: 'all', weather: 'all', ...filters });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' vs ' + expected);

test('颜色词独立于名称，可指定普通或异色，不误删普通系', () => {
  for (const name of ['异色赫拉克罗斯', '赫拉克罗斯 异色', '✦ 赫拉克罗斯', '闪光赫拉克罗斯']) {
    assert.deepEqual(splitMegaQuery(name), { text: '赫拉克罗斯', shiny: true });
  }
  assert.deepEqual(splitMegaQuery('ShInY Mega Charizard X'), { text: 'Mega Charizard X', shiny: true });
  assert.deepEqual(splitMegaQuery('Gengar Normal'), { text: 'Gengar', shiny: false });
  assert.deepEqual(splitMegaQuery('普通石'), { text: '石', shiny: false });
  assert.deepEqual(splitMegaQuery('普通系'), { text: '普通系' });
  assert.equal(chapterNumber('Ch.86'), 86);
  assert.equal(chapterNumber('第16章'), 16);
});

test('42 种石种均有速查路线。地点、天气、时段在同一条路线上匹配', () => {
  for (const s of guide.stones) {
    assert.ok(routes(s.key).length, s.key);
    if (s.pickup) assert.ok(s.pickup.placeZh && s.pickup.placeEn && s.pickup.teamZh && s.pickup.teamEn);
  }
  assert.equal(guide.stones.filter(s => s.pickup).length, 6);
  assert.deepEqual(routes('heracronite', { chapter: 16, phase: 'day' })[0].places.map(p => p.chapter), [16]);
  assert.equal(routes('heracronite', { phase: 'night' }).length, 0);
  assert.equal(routes('tyranitarite', { chapter: 95, phase: 'day' }).length, 0);
  assert.equal(routes('tyranitarite', { chapter: 95, phase: 'night' }).length, 1);
  assert.equal(routes('banettite', { phase: 'day' }).length, 0);
  assert.equal(routes('medichamite', { weather: 'fog' }).length, 1);
  assert.equal(routes('blastoisinite', { weather: 'rain', chapter: 2 }).length, 1);
  assert.equal(routes('lucarionite', { shiny: true })[0].source.channel, 'chapter_raid');
  assert.equal(routes('lucarionite', { shiny: false })[0].source.channel, 'story');
});

test('赫拉克罗斯两色都缺时下次异色 0.3%，已有普通石时 3%，任意出石重置计数', () => {
  const p = curve(.03, 49, .005, 'eligibleDefeat');
  const any = megaPityCost(p, 0, 10);
  const shiny = megaTargetCost(p, 0, 10, true, true);
  const normal = megaTargetCost(p, 0, 10, false, true);
  near(shiny.rate, .003);
  near(normal.rate, .027);
  near(shiny.expected, 1.9 * any.expected);
  near(normal.expected, 1.1 * any.expected);
  // At least two drops, or just one shiny drop in ten unboosted defeats.
  near(shiny.cumulative, 1 - .97 ** 10 - .9 * 10 * .03 * .97 ** 9);
  assert.equal(shiny.guarantee, 486);
  assert.deepEqual(megaTargetCost(p, 0, 10, true, false), any);
  const last = p.guarantee - 1;
  near(megaTargetCost(p, last, 1, true, true).cumulative, .1);
  near(megaTargetCost(p, last, 2, true, true).cumulative, .1 + .9 * .03);
  assert.equal(megaTargetCost(p, last, 1, true, false).cumulative, 1);
  assert.equal(megaTargetCost(p, last, p.guarantee, true, true).cumulative < 1, true);
  assert.equal(megaTargetCost(p, last, p.guarantee + 1, true, true).cumulative, 1);
});

test('喷火龙与三石晶洞先均分未集齐石种，每次出石后更新缺色和候选数', () => {
  const p = curve(.01, 99, .005, 'eligibleDefeat');
  near(megaTargetCost(p, 0, 1, true, true, [2]).rate, .0005);
  near(megaTargetCost(p, 0, 1, true, true, [0]).rate, .001);
  assert.equal(megaTargetCost(p, 0, 1, true, true, [2]).guarantee, 4 * p.guarantee);
  const geo = curve(.10, 9, .025, 'openSupreme');
  near(megaTargetCost(geo, 0, 1, true, true, [2, 2]).rate, .1 / 3 * .1);
  assert.equal(megaTargetCost(geo, 0, 1, true, true, [2, 2]).guarantee, 270);
  // A guaranteed drop each roll isolates the evolving pool from the pity curve.
  const certain = curve(1, 0, .1);
  near(megaTargetCost(certain, 0, 2, true, true, [1]).cumulative, .05 + .45 * .5 + .5 * .1);
  near(megaTargetCost(certain, 0, 2, true, false, [2, 1]).cumulative, 1/3 + 1/3 * 1/3 + 1/3 * 1/2);
  assert.equal(megaTargetCost(certain, 0, 5, true, true, [2, 2]).cumulative < 1, true);
  assert.equal(megaTargetCost(certain, 0, 6, true, true, [2, 2]).cumulative, 1);
});

test('拾取计算换算下一次有效判定之后的场次，按目标色计算', () => {
  const p = curve(.01, 34, .005, 'discoveryCheck', 15);
  const r = megaTargetCost(p, 34, 10, true, true);
  near(r.rate, .0015);
  near(r.expectedAdditionalBattles, (r.expected - 1) * 15);
  assert.equal(r.guaranteedAdditionalBattles, (r.guarantee - 1) * 15);
});
