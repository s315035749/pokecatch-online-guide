import test from 'node:test';
import assert from 'node:assert/strict';
import {floorSeries,floorStats,floorChart,reachedFloor,reachedStats} from '../docs/.vitepress/theme/utils/undergroundFloorRange.mjs';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import ranges from '../docs/.vitepress/data/underground-floor-ranges.json' with {type:'json'};

const render = (start, terminal, end) => reachedStats(start,floorSeries(terminal),end);

test('raw cleared-floor archives retain start minus one and nearest ranks',()=>{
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

test('losses on the first and second floors stay separate at either start',()=>{
  for (const start of [1,150]) {
    const first = render(start,{[start-1]:10000});
    assert.deepEqual([first.min,first.mean,first.max,first.low,first.high],Array(5).fill(start));
    assert.equal(first.n,10000);
    const plot=floorChart(first);
    assert.deepEqual(plot.xTicks,[{floor:start,at:50}]);
    assert.equal(plot.points,'50.000,0.000');
    assert.deepEqual(plot.peaks.map(p=>[p.floor,p.share]),[[start,'100.00%']]);
    const mixed = render(start,{[start-1]:10,[start]:80,[start+2]:10});
    assert.deepEqual(mixed.counts,[10,80,0,10]);
    assert.deepEqual([mixed.min,mixed.low,mixed.high,mixed.max],[start,start,start+1,start+3]);
    assert.equal(mixed.mean,start+1.1);
    assert.equal(mixed.n,100);
    assert.equal(render(start,{[start-1]:9,[start]:91}).low,start+1);
  }
});

test('the axis includes the empty prefix without changing the observed minimum, shares or peaks',()=>{
  const raw=Object.freeze({min:176,counts:Object.freeze([1,0,1,0,1])});
  const stats=reachedStats(150,raw);
  assert.deepEqual([stats.min,stats.max,stats.mean,stats.n],[177,181,179,3]);
  const plot=floorChart(stats);
  assert.deepEqual(plot.xTicks[0],{floor:150,at:0});
  assert.deepEqual(plot.xTicks.at(-1),{floor:181,at:100});
  const points=plot.points.split(' ');
  assert.equal(points.length,32);
  assert.ok(points.slice(0,27).every(p=>p.endsWith(',100.000')));
  assert.deepEqual(plot.peaks.map(p=>p.floor),[177,179,181]);
  for (const peak of plot.peaks) {
    assert.equal(peak.share,'33.33%');
    assert.equal(points[peak.floor-150],peak.x.toFixed(3)+','+peak.y.toFixed(3));
  }
  const late=floorChart(render(150,{176:20}));
  assert.deepEqual(late.peaks.map(p=>[p.floor,p.x,p.share]),[[177,100,'100.00%']]);
});

test('a cleared cap or explicit stopping floor does not create an extra arrival',()=>{
  const capped=render(150,{998:2,999:3,1000:5});
  assert.deepEqual(capped.counts,[2,8]);
  assert.deepEqual([capped.min,capped.max,capped.mean,capped.n],[999,1000,999.8,10]);
  assert.deepEqual([capped.low,capped.high],[999,1000]);
  assert.deepEqual(render(1000,{999:1,1000:1}).counts,[2]);
  assert.deepEqual(render(150,{179:6,180:4},180).counts,[10]);
  assert.equal(render(150,{150:3},150).mean,150);
  assert.equal(floorChart(capped).xTicks.at(-1).floor,1000);
});

test('legacy mean-only entries provide an estimate without invented range or chart',()=>{
  assert.equal(render(150,undefined),null);
  assert.equal(render(150,{}),null);
  assert.equal(reachedFloor(0),1);
  assert.equal(reachedFloor(149),150);
  assert.equal(reachedFloor(288.8),289.8);
  assert.equal(reachedFloor(999.5),1000);
  assert.equal(reachedFloor(180,180),180);
});

test('use three highest local peaks, merging tied plateaus and arranging labels by floor',()=>{
  const {peaks}=floorChart(floorStats({min:210,counts:[0,7,7,6,0,2,1,4,0,9,0]}));
  assert.deepEqual(peaks.map(p=>p.floor),[211,217,219]);
  assert.deepEqual(peaks.map(p=>p.share),['19.44%','11.11%','25.00%']);
  assert.equal(floorChart(floorStats({min:300,counts:[100]})).peaks.length,1);
});

test('published distributions reproduce the mean and sample size of every trip',()=>{
  assert.equal(ranges.revision,data.revision);
  // The six-cave core ledger carries identities only, not current measurements.
  const all=data.columns;
  assert.deepEqual(Object.keys(ranges.byTrip).sort(),Object.keys(all).sort());
  for (const [k,t] of Object.entries(all)) {
    const series=ranges.byTrip[k];
    const raw=floorStats(series);
    assert.ok(Math.abs(raw.mean-t.floor)<=0.00000051,k);
    const expected=series.counts.flatMap((count,i)=>Array(count).fill(Math.min(series.min+i+1,1000)));
    const stats=reachedStats(t.fromFloor,series);
    const {min,max,low,high,n,counts}=stats;
    assert.equal(n,expected.length,k);
    assert.equal(stats.mean,expected.reduce((s,x)=>s+x,0)/n,k);
    assert.deepEqual([min,low,high,max],[expected[0],expected[Math.ceil(n/10)-1],expected[Math.ceil(9*n/10)-1],expected.at(-1)],k);
    const {xTicks,yTicks,points,peaks}=floorChart(stats);
    assert.equal(xTicks[0].floor,t.fromFloor,k);
    assert.equal(xTicks.at(-1).floor,max,k);
    assert.equal(points.split(' ').length,max-t.fromFloor+1,k);
    assert.ok(yTicks[0]>=Math.max(...counts)*100/n && yTicks.at(-1)===0);
    assert.ok(xTicks.every(t=>t.at>=0 && t.at<=100));
    assert.ok(!points.includes('NaN'));
    assert.ok(peaks.length>0 && peaks.length<=3);
    for (const p of peaks) assert.equal(p.share,(counts[p.floor-min]*100/n).toFixed(2)+'%');
    assert.equal(n,data.held,k);
    assert.ok(counts[0] && counts.at(-1) && counts.every(v=>Number.isInteger(v)&&v>=0),k);
    assert.ok(t.fromFloor<=min && min<=low && low<=high && high<=max,k);
  }
});
