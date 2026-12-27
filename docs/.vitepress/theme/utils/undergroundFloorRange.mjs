// One count per absolute floor, including gaps. A first-floor loss
// contributes to start - 1. Older saved trips may have only the mean.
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
  return {min, max:min+counts.length-1, low, high, n, counts};
}

export function floorChart({min, max, counts, n}) {
  const peak = Math.max(...counts)*100/n;
  const unit = 10 ** Math.floor(Math.log10(peak/4));
  const step = [1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(s => s*unit*4 >= peak) * unit;
  const ceiling = Math.min(100,4*step);
  const yTicks = Array.from({length:5},(_,i)=>Number((ceiling*(4-i)/4).toFixed(4)));
  const span = max-min;
  const x = floor => span ? (floor-min)*100/span : 50;
  const intervals = Math.min(4,span);
  const xTicks = Array.from({length:intervals+1},(_,i)=>{
    const floor = min + Math.round(i*span/(intervals || 1));
    return {floor,at:x(floor)};
  });
  const y = count => 100 - (100 * count / n) * 100 / ceiling;
  const points = counts.map((v,i)=>x(min+i).toFixed(3)+','+y(v).toFixed(3)).join(' ');
  // A flat summit is one peak. Show an actual floor near its center.
  const candidates = [];
  for (let i=0; i<counts.length; i++) {
    const start=i, count=counts[i];
    while (counts[i+1]===count) i++;
    if (count>(counts[start-1]??0) && count>(counts[i+1]??0)) {
      candidates.push({floor:min+Math.floor((start+i)/2),count});
    }
  }
  const peaks = candidates.sort((a,b)=>b.count-a.count || a.floor-b.floor).slice(0,3)
    .sort((a,b)=>a.floor-b.floor).map(({floor,count},i,chosen)=>({
      floor, share:(count*100/n).toFixed(2)+'%', x:x(floor), y:y(count),
      labelX:(i+.5)*100/chosen.length
    }));
  return {xTicks,yTicks,points,peaks};
}
