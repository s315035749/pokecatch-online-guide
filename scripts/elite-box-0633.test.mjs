import assert from 'node:assert/strict';
import test from 'node:test';
import {available,battlePlan,defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {validChallenge,challengeRegion} from '../docs/.vitepress/theme/utils/eliteBoxTarget.mjs';
import {captureMetrics} from '../docs/.vitepress/theme/utils/captureClock.mjs';

const damage={
  71501:{psychic:1.1,flying:.75,fairy:.75},71502:{psychic:1.1,bug:.75,ghost:.75},
  73801:{ice:.75,bug:.75},73811:{ice:.75,bug:.75},73821:{water:1.1,fire:.9,grass:.75},
  73831:{fire:1.1,water:.5},73841:{flying:1.1,ice:.5,rock:.75},77191:{steel:.5}
};
test('0.6.33: all elite encounters resolve the exact enemy, zone and throw rule',()=>{
  let count=0;
  const shiny=new Set();
  for(const type of ['zone','roam','mega','chroma','elite','chapterRaid','league']){
    const list=type==='chroma'?[...available.chroma,...available.zone.filter(z=>[64901,64902,64903,64904].includes(z.id))]:available[type];
    for(const z of list){
      const {id}=z;
      const forms=id===386?[386,38601,38602,38603]:[undefined];
      const colours=type==='chapterRaid'?(z.shinyOnly?[true]:[false,true]):[undefined];
      for(const tier of ['elite','league'].includes(type)?[1,2,3,4,5]:[0]){
        for(const forme of forms)for(const shinyFoe of colours){
          const target={id,tier,encounter:type==='elite'?undefined:type,forme,shinyFoe};
          assert(validChallenge(target,true));
          assert.equal(challengeRegion(target),z.region);
          const q={...target,target:id,mode:'elite',team:[defaultMember(6)],night:false};
          const plan=battlePlan(q);
          if(type!=='league')assert.equal(plan.groups[0].team[0].id,forme??id);
          if(damage[id])assert.deepEqual(plan.weatherDamage,damage[id]);
          if(type==='chroma')shiny.add(forme??id);
          const rate=({chroma:.01,zone:3/255,roam:.04,mega:.01})[type]??0;
          assert.equal(plan.catchRate,rate);
          assert.equal(captureMetrics(q).baseRate,rate||null);
          count++;
        }
      }
    }
  }
  assert.deepEqual([count,shiny.size],[554,75]);
});
