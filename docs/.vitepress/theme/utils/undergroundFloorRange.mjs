import targets from '../../data/win-targets.json' with {type:'json'};

// Raw counts are keyed by last cleared floor, including start - 1 on a
// first-floor defeat. Keep this encoding for the archive and reward model.
export function floorSeries(histogram) {
  if (!histogram) return null;
  const floors = Object.keys(histogram).filter(f => histogram[f] > 0).map(Number);
  if (!floors.length) return null;
  const min = Math.min(...floors), max = Math.max(...floors);
  const counts = Array.from({length:max-min+1}, (_,i) => histogram[min+i] ?? 0);
  return {min, counts};
}

export function floorStats({min, counts}) {
  const n = counts.reduce((sum, v) => sum + v, 0);
  // Nearest-rank P10/P90, consistent with the win simulator.
  let low, high, seen = 0;
  for (const [i,count] of counts.entries()) {
    seen += count;
    if (low === undefined && seen * 10 >= n) low = min+i;
    if (seen * 10 >= 9*n) {
      high = min+i;
      break;
    }
  }
  const mean = counts.reduce((sum,v,i)=>sum+v*(min+i),0)/n;
  return {min, max:min+counts.length-1, low, high, mean, n, counts};
}

// Recommended trips run to defeat or the floor limit. A successful stop
// at an explicit toFloor also ends there, without entering another floor.
// This is an estimate only when called with a legacy cleared-floor mean.
export function reachedFloor(cleared, toFloor=targets.underground.cap) {
  return Math.min(cleared+1, toFloor, targets.underground.cap);
}

export function reachedStats(start, series, toFloor) {
  if (!series) return null;
  // Transform before taking the mean or percentiles. Both defeat on
  // the final floor and clearing it contribute to the same destination.
  const histogram = {};
  for (const [i,count] of series.counts.entries()) {
    const floor = reachedFloor(series.min+i, toFloor);
    histogram[floor] = (histogram[floor] ?? 0) + count;
  }
  const reached = floorSeries(histogram);
  return reached && {start, ...floorStats(reached)};
}

export function floorChart({min, start=min, max, counts, n}) {
  const peak = Math.max(...counts)*100/n;
  const unit = 10 ** Math.floor(Math.log10(peak/4));
  const step = [1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(s => s*unit*4 >= peak) * unit;
  const ceiling = Math.min(100,4*step);
  const yTicks = Array.from({length:5},(_,i)=>Number((ceiling*(4-i)/4).toFixed(4)));
  // The plot starts at the selected bay floor, even if no one fell there.
  // Keep the observed minimum and the normalization denominator untouched.
  const span = max-start;
  const x = floor => span ? (floor-start)*100/span : 50;
  const intervals = Math.min(4,span);
  const xTicks = Array.from({length:intervals+1},(_,i)=>{
    const floor = start + Math.round(i*span/(intervals || 1));
    return {floor,at:x(floor)};
  });
  const y = count => 100 - (100 * count / n) * 100 / ceiling;
  const points = Array.from({length:span+1},(_,i)=>{
    const floor = start+i;
    return x(floor).toFixed(3)+','+y(counts[floor-min] ?? 0).toFixed(3);
  }).join(' ');
  // A flat summit is one peak. Show an actual floor near its center.
  const candidates = [];
  for (let i=0; i<counts.length; i++) {
    const left=i, count=counts[i];
    while (counts[i+1]===count) i++;
    if (count>(counts[left-1]??0) && count>(counts[i+1]??0)) {
      candidates.push({floor:min+Math.floor((left+i)/2),count});
    }
  }
  const peaks = candidates.sort((a,b)=>b.count-a.count || a.floor-b.floor).slice(0,3)
    .sort((a,b)=>a.floor-b.floor).map(({floor,count},i,chosen)=>({
      floor, share:(count*100/n).toFixed(2)+'%', x:x(floor), y:y(count),
      labelX:(i+.5)*100/chosen.length
    }));
  return {xTicks,yTicks,points,peaks};
}
