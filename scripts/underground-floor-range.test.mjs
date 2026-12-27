import test from 'node:test';
import assert from 'node:assert/strict';
import {floorSeries,floorStats,floorChart} from '../docs/.vitepress/theme/utils/undergroundFloorRange.mjs';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import ranges from '../docs/.vitepress/data/underground-floor-ranges.json' with {type:'json'};

test('nearest-rank typical floors and observed extremes include first-floor losses',()=>{
  const bounds=counts=>{
    const {min,low,high,max}=floorStats(floorSeries(counts));
    return [min,low,high,max];
  };
  assert.deepEqual(bounds({300:10,149:10,210:80}),[149,149,210,300]);
  assert.deepEqual(bounds({300:11,149:9,210:80}),[149,210,300,300]);
  assert.deepEqual(bounds({9:1,10:7,100:1}),[9,9,100,100]);
  assert.deepEqual(bounds({149:10000}),[149,149,149,149]);
  assert.deepEqual(bounds({0:11,1:89}),[0,0,1,1]);
  assert.equal(floorSeries(undefined),null);
  assert.equal(floorSeries({}),null);
});

test('the plot uses absolute floors, keeps gaps and scales each floor by the full sample count',()=>{
  const dist=floorSeries({0:0,263:194,265:16,268:9790,275:0});
  const {min,max,n,counts}=floorStats(dist);
  assert.deepEqual([min,max,n],[263,268,10000]);
  assert.deepEqual(counts,[194,0,16,0,0,9790]);
  const line=floorChart(floorStats(dist));
  assert.deepEqual(line.yTicks,[100,75,50,25,0]);
  assert.equal(line.xTicks[0].floor,263);
  assert.equal(line.xTicks.at(-1).floor,268);
  assert.deepEqual(line.points.split(' ').map(p=>Number(p.split(',')[1])),[98.06,100,99.84,100,100,2.1]);
  const flat=floorChart(floorStats(floorSeries({149:100})));
  assert.deepEqual(flat.xTicks,[{floor:149,at:50}]);
  assert.equal(flat.points,'50.000,0.000');
});

test('use three highest local peaks, merging tied plateaus and arranging labels by floor',()=>{
  const {peaks}=floorChart(floorStats({min:210,counts:[0,7,7,6,0,2,1,4,0,9,0]}));
  assert.deepEqual(peaks.map(p=>p.floor),[211,217,219]);
  assert.deepEqual(peaks.map(p=>p.share),['19.44%','11.11%','25.00%']);
  assert.equal(floorChart(floorStats({min:300,counts:[100]})).peaks.length,1);
});

test('published distributions reproduce the mean and sample size of every trip',()=>{
  assert.equal(ranges.revision,data.revision);
  const all={...data.columns,...data.trips};
  assert.deepEqual(Object.keys(ranges.byTrip).sort(),Object.keys(all).sort());
  for (const [k,t] of Object.entries(all)) {
    const {min,max,low,high,n,counts}=floorStats(ranges.byTrip[k]);
    const {xTicks,yTicks,points,peaks}=floorChart({min,max,n,counts});
    assert.ok(yTicks[0]>=Math.max(...counts)*100/n && yTicks.at(-1)===0);
    assert.ok(xTicks.every(t=>t.at>=0 && t.at<=100));
    assert.ok(!points.includes('NaN'));
    assert.ok(peaks.length>0 && peaks.length<=3);
    for (const p of peaks) assert.equal(p.share,(counts[p.floor-min]*100/n).toFixed(2)+'%');
    assert.equal(n,Object.hasOwn(data.trips,k)?data.runs:data.held,k);
    assert.ok(counts[0] && counts.at(-1) && counts.every(v=>Number.isInteger(v)&&v>=0),k);
    assert.ok(t.fromFloor-1<=min && min<=low && low<=high && high<=max,k);
    assert.ok(Math.abs(counts.reduce((s,v,i)=>s+v*(min+i),0)/n-t.floor)<=0.00000051,k);
  }
});
