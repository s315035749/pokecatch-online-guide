// Synthetic UI fixtures only. The rows deliberately contain no prediction material.
import {seedRules} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import { parseBox } from '../docs/.vitepress/theme/utils/box.mjs';
import { seedDay } from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';

export function sample(sent = 0, revision = 77) {
  const ids = [6, 9, 3, 445, 282, 149, 25, 94, 31, 130, 143, 248];
  const box = parseBox(JSON.stringify({
    format:'pc-box-1', linkTo:null, autoSwitch:false, shinyDex:Array.from({length:151}, (_,i) => i+1),
    underground:{ extra:3, slots:4, best:150 },
    mons:Array.from({length:30}, (_,i) => ({
      id:ids[i%ids.length], source:'box', level:100, rank:5, shiny:i%4===0, away:false,
      ban:i%12===0 ? ['scratch'] : [], up:i%3===1 ? { atk:25, spe:18 } : {}, h:i%3===1 ? 'spa' : ''
    }))
  }));
  const seed = {
    version:1, game:seedRules.game,build:seedRules.build,script:seedRules.script, day:seedDay(), n:1201 + sent, sent,
    shown:['volcanic', 'dark', 'flooded', 'ancient'],
    used:Array.from({length:sent*3}, (_,i) => i), plates:['fire'],
    rows:Array.from({length:10-sent}, (_,i) => ({ n:1201+sent+i }))
  };
  box.undergroundSeed = seed;
  return { box, revision, seed, friendship:80 };
}

export function mockWave(args, slots = [2, 0, 3, 1], loanAt = [0]) {
  const { seed, revision, sent, shown, friendship } = args;
  const trips = slots.slice(0, 10-sent).map((slot,i) => {
    const offset = (sent+i)*3;
    const order = [0,1,2].map(j => revision + ':' + (offset+j));
    const bans = [offset % 12 === 0 ? ['ember'] : [], [], []];
    const guest = {};
    if (friendship != null && loanAt.includes(i)) {
      const owner = 'assumed_' + (i+1), key = 'guest_' + (i+1);
      guest.loan = { owner, key, id:448, level:100, rank:5, shiny:false, up:{}, h:'', ban:[],
        usedToday:false, regionOk:true, away:false };
      guest.borrowTier = [0,1,15,40,80].indexOf(friendship);
      order[2] = 'loan:' + revision + ':' + owner + ':' + key;
    }
    const floor = 310 + i * 3;
    return { slot, theme:shown[slot], order, bans, fromFloor:150, ...guest, seedResult:{
      n:seed.n + sent - seed.sent + i, floor, cleared:floor-1, ms:3900000 + i*180000,
      geodes:[2, 0, 1, 3, i === 0 ? 1 : 0], shards:18+i, candy:21-i,
      plates:i === 0 && !args.plates.includes('water') ? ['water'] : []
    } };
  });
  return { trips };
}
