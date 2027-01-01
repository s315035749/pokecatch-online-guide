// A fixed dispatch stream for the day-total UI. No tickets, RNG or combat.
import { mockWave } from './ug-seed-play.fixture.mjs';
import { mockAnswer } from './ug-seed-cycle-fixture.mjs';
import { forecast } from '../docs/.vitepress/theme/utils/ugSeedRange.mjs';

// A and B have different clocks, counts and nonzero rewards. On the first
// screen the two forecast waves deliberately have opposite extrema.
export function fixedWave(args, sample) {
  const wave = mockWave(args, [3,2,1,0], [0]);
  const first = args.sent < 4, last = args.sent >= 8;
  const spread = sample === undefined ? 0 : last ? sample : 7 - sample;
  wave.trips.forEach(({theme,seedResult:r}, i) => {
    r.geodes = first ? [11,7,5,i ? 4 : 5,Number(!i)] : last ? [2,3,7,4,Number(!i)] : [3,4,2,i ? 3 : 2,Number(i<2)];
    // The eight generated screens never have both industrial in Bay 1 and
    // crystal in Bay 2. A manually entered legal screen can have both.
    if (!first && !last && i>=2) r.geodes[4]=Number(theme!==(i===2?'crystal':'industrial'));
    if (!i) r.geodes[0] += spread;
    r.floor = (first ? 211 : last ? 393 : 301) + i + spread;
    r.cleared = r.floor - 1;
    r.ms = (first ? 40-i : last ? 55+i : 30+i) * 60000 + spread * 1000;
    r.candy = 5 + args.sent + i + spread;
    r.shards = 71 + args.sent + i - spread;
  });
  return {...wave, stats:{predictCalls:0}};
}

// Only forecast messages fan out. Keep the actual client partitioner and
// forecast loop. Resolve the slices serially in reverse order on one thread.
export function dayWorkers() {
  const queue = [], routes = [], finished = [];
  class Worker {
    postMessage(data) {
      this.data = data;
      if (data.forecastState) queue.push(this);
      else this.onmessage({data:{result:data.loanCycle ? mockAnswer(data) : fixedWave(data)}});
    }
    terminate() { this.stopped = true; }
    async reply() {
      const a = this.data;
      let index = a.sampleRange?.start ?? 0;
      const result = await forecast(a, a.forecastState, args => {
        const wave = fixedWave(args, index);
        (routes[index] ??= []).push(wave.trips);
        return wave;
      }, progress => {
        index++;
        this.onmessage({data:{progress}});
      }, a.sampleRange);
      finished.push(a.sampleRange?.start ?? 0);
      this.onmessage({data:{result}});
    }
  }
  async function complete() {
    routes.length = finished.length = 0;
    const group = queue.splice(0).reverse();
    for (const w of group) await w.reply();
    return group;
  }
  return { Worker, routes, finished, complete };
}
