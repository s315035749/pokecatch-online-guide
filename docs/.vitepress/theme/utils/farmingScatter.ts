// Labels may move, but the dot always stays at the measured pair of values.
type Position = { x: number; y: number };
type Anchor = { rawX: number; rawY: number };
type Label = Position & Anchor & { endX: number; endY: number };
type Bounds = { left: number; right: number; top: number; bottom: number; width: number; height: number };

// Both guides and dots use this same monotone projection. The uniform view
// starts at zero. The expanded view gives 42% of the axis to the ordered
// observations and 58% to their original distance, with no jitter or breaks.
export function farmingAxis(values: number[], count: number, expand: boolean) {
  const data = [...new Set(values)].sort((a,b) => a-b);
  const lo = data[0] ?? 0, hi = data[data.length-1] ?? 0;
  const spread = expand && data.length >= 3 && hi > lo;
  const stepTarget = (hi || 1) * 1.06 / count;
  const unit = 10 ** Math.floor(Math.log10(stepTarget));
  const step = Math.ceil(stepTarget / unit * 2) * unit / 2;
  if (!spread) {
    const max = count * step;
    return { min:0, max, ticks:Array.from({length:count+1},(_,i)=>i*step),
      expanded:false, project:(n:number) => n/max };
  }
  const span = hi-lo;
  const min = Math.max(0,lo-span*0.07), max = hi+span*0.07;
  const domain = [min, ...data.filter(v=>v>min), max];
  const range = domain.map((v,i) => 0.58*(v-min)/(max-min) + 0.42*i/(domain.length-1));
  function interpolate(n:number, from:number[], to:number[]) {
    const i = from.findIndex(v=>v>=n);
    if (i < 0) return to[to.length-1];
    if (i === 0) return to[0];
    const t = (n-from[i-1])/(from[i]-from[i-1]);
    return to[i-1] + (to[i]-to[i-1])*t;
  }
  const project = (n:number) => interpolate(n,domain,range);
  // Round to readable values only if rounding stays near the intended grid line.
  const ticks = Array.from({length:count+1},(_,i) => {
    const target = i/count;
    const raw = interpolate(target,range,domain);
    const base = 10 ** Math.floor(Math.log10(span/count));
    for (const size of [base,base/2,base/5,base/10,base/20,base/100]) {
      const v = Math.round(raw/size)*size;
      if (v>=min && v<=max && Math.abs(project(v)-target)<0.16/count) return v;
    }
    return raw;
  });
  return {min,max,ticks,expanded:true,project};
}

// Separating axes for a segment and a padded label: the two box axes and
// the normal to the segment. Stop the visible leader at its label edge.
function touches(line: Label, box: Position, halfW: number, halfH: number) {
  const dx = line.endX - line.rawX, dy = line.endY - line.rawY;
  const x = box.x - line.rawX, y = box.y - line.rawY;
  return Math.abs(2*x - dx) <= 2*halfW + Math.abs(dx)
    && Math.abs(2*y - dy) <= 2*halfH + Math.abs(dy)
    && Math.abs(dx*y - dy*x) <= halfW*Math.abs(dy) + halfH*Math.abs(dx);
}
function crosses(a: Label, b: Label) {
  const side = (l: Label, x: number, y: number) => (l.endX-l.rawX)*(y-l.rawY) - (l.endY-l.rawY)*(x-l.rawX);
  return side(a,b.rawX,b.rawY)*side(a,b.endX,b.endY) < 0 && side(b,a.rawX,a.rawY)*side(b,a.endX,a.endY) < 0;
}

// A dense plot may need a separate column of labels. Sorting by height alone can
// still cross lines from dots with different x coordinates. Exchanging the ends
// of a crossing strictly shortens their total length, so this always terminates.
export function farmLabelColumn<T extends Anchor>(raw: T[], edge: number, top: number, bottom: number, width: number) {
  const points = [...raw].sort((a,b) => a.rawY-b.rawY).map((p,i) => {
    const y = top + (i+0.5)*(bottom-top)/raw.length;
    return { ...p, x:edge+width/2, y, endX:edge, endY:y };
  });
  let changed: boolean;
  do {
    changed = false;
    for (const [i,p] of points.entries()) for (let j=0; j<i; j++) {
      const q = points[j];
      if (!crosses(p,q)) continue;
      const y = p.y;
      p.y = p.endY = q.y;
      q.y = q.endY = y;
      changed = true;
    }
  } while (changed);
  return points;
}

// Try short, straight leaders first. All decisions are independent of selection.
export function placeFarmLabels<T extends Anchor>(raw: T[], box: Bounds) {
  const w = box.width / 2, h = box.height / 2;
  const minX = box.left+w, maxX = box.right-w, minY = box.top+h, maxY = box.bottom-h;
  if (maxX < minX || maxY < minY) return;
  const choices = raw.map(p => {
    const options: (Label & { cost: number })[] = [];
    const add = (cx: number, cy: number) => {
      const x = Math.min(maxX, Math.max(minX, cx));
      const y = Math.min(maxY, Math.max(minY, cy));
      const dx = p.rawX-x, dy = p.rawY-y;
      const above = Math.abs(dy)-h >= Math.abs(dx)-w;
      // Connect to the near edge, keeping the tip away from rounded corners.
      const endX = x + (above ? Math.min(w-12, Math.max(12-w, dx)) : Math.sign(dx)*w);
      const endY = y + (above ? Math.sign(dy)*h : Math.min(h-8, Math.max(8-h, dy)));
      const length = Math.hypot(endX-p.rawX,endY-p.rawY);
      if (length < 13 || raw.some(q => Math.abs(q.rawX-x)<w+10 && Math.abs(q.rawY-y)<h+10)) return;
      const line = { rawX:p.rawX, rawY:p.rawY, x, y, endX, endY };
      if (raw.some(q => q !== p && touches(line, {x:q.rawX,y:q.rawY}, 4, 4))) return;
      const cost = length + 0.3 * Math.abs(above ? dx : dy);
      options.push({ ...line, cost });
    };
    for (const gap of [14, 22, 34, 48, 64, 84, 110, 142]) {
      for (const side of [-1,1]) {
        for (const offset of [0,-0.65,0.65,-1.2,1.2,-1.8,1.8]) {
          add(p.rawX + offset*w, p.rawY + side*(h+gap));
          add(p.rawX + side*(w+gap), p.rawY + offset*h);
        }
      }
    }
    const unique = new Map<string,typeof options[number]>();
    for (const option of options.sort((a,b) => a.cost-b.cost)) {
      const key = Math.round(option.x/8)+':'+Math.round(option.y/8);
      if (!unique.has(key)) unique.set(key,option);
    }
    return [...unique.values()];
  });
  // Place constrained labels first. A bounded search can revise a nearby
  // label instead of displacing the whole group to the edge of the chart.
  const blocked = (p: Label, q: Label) =>
    (Math.abs(q.x-p.x)<box.width+5 && Math.abs(q.y-p.y)<box.height+6)
    || touches(p,q,w+3,h+3) || touches(q,p,w+3,h+3) || crosses(p,q);
  const placed: Label[] = [];
  let best: Label[] | undefined;
  let score = Infinity, budget = 280;
  function search(rest: number[], sum: number) {
    if (!rest.length) {
      if (sum < score) { best = placed.slice(); score = sum; }
      return;
    }
    if (--budget < 0) return;
    let index = -1, available: typeof choices[number] = [];
    let bound = sum;
    for (const i of rest) {
      const candidates: typeof choices[number] = [];
      for (const p of choices[i]) {
        if (p.cost + sum >= score) break;
        if (!placed.some(q => q && blocked(p,q))) candidates.push(p);
        if (candidates.length === 14) break;
      }
      if (!candidates.length) return;
      bound += candidates[0].cost;
      if (bound >= score) return;
      if (index === -1 || candidates.length < available.length ||
        (candidates.length === available.length && candidates[0].cost > available[0].cost)) {
        index = i;
        available = candidates;
      }
    }
    const remaining = rest.filter(i => i !== index);
    for (const p of available) {
      if (budget <= 0 || bound + p.cost - available[0].cost >= score) break;
      placed[index] = p;
      search(remaining, sum+p.cost);
      delete placed[index];
    }
  }
  search(raw.map((_,i)=>i).sort((a,b)=>choices[a].length-choices[b].length),0);
  return best?.map(({x,y,endX,endY},i) => ({ ...raw[i], x, y, endX, endY }));
}