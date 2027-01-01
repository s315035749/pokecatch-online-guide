import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = file => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+file,import.meta.url)));
const care = read('farming-day-care.json');

test('Current Day Care data and historical hourly measurements keep separate signatures', () => {
  const history = read('farming-0.6.29.json');
  assert.deepEqual([history.source.version,history.source.build], ['0.6.29','921f27e475']);
  assert.deepEqual([care.version,care.build,care.appSha256], ['0.6.41','8d943327fc','b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9']);
  assert.deepEqual(care.slots,[60,6000,25000]);
  assert.deepEqual(care.points,{xp:1,berry:4,egg:250});
});

test('Normal ranks and Victini on R5 use seven effect columns', () => {
  assert.deepEqual(care.shiny,[1.05,1.08,1.1,1.15,1.2,1.25,1.3]);
  assert.deepEqual(care.xp,[.1,.15,.2,.3,.4,.5,.65]);
  assert.deepEqual(care.typeXp,[.15,.25,.35,.45,.6,.8,1]);
  assert.deepEqual(care.hatch,[260,250,240,230,220,210,210]);
  assert.deepEqual(care.twins,[10,12,14,16,18,20,25]);
  assert.deepEqual(care.level,[10,20,30,40,50,60,70]);
  assert.deepEqual(care.juice,[.5,.75,1,1.25,1.5,2,2.5]);
});

test('Reward intervals preserve units and the R4 change in Exp. Candy size', () => {
  assert.deepEqual(care.gold,[6000,12000,25000,40000,60000,80000,100000]);
  assert.deepEqual(care.rareHours.map(h=>h*60),[720,480,360,240,120,60,45]);
  assert.deepEqual(care.candyMinutes,[120,60,30,20,40,18,14]);
  assert.deepEqual(care.candyXP,[250000,250000,250000,250000,1000000,1000000,1000000]);
  assert.deepEqual(care.geodeHours,[12,10,8,6,5,3.5,3]);
  assert.deepEqual(care.findMinutes,[60,50,40,30,20,15,12]);
});

test('All directed berry sources have a complete schedule', () => {
  assert.equal(Object.keys(care.seekMinutes).length,14);
  assert.equal(new Set(Object.values(care.seekers).flat()).size,16);
  for (const key of Object.keys(care.seekers)) assert.equal(care.seekMinutes[key].length,7);
  assert.deepEqual(care.seekers['belue-berry'],[43]);
  assert.deepEqual(care.seekMinutes['belue-berry'],[2880,2160,1440,1080,720,480,360]);
  assert.deepEqual(care.seekMinutes['starf-berry'],[4320,2880,2160,1440,1080,720,540]);
});
