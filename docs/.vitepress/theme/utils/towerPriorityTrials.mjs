import db from '../../data/win-rules.json' with {type:'json'};
import {battlePlan,sameBuild,validMember} from './winModes.mjs';
import {towerRoster} from './winStats.mjs';
import {unit,climbGroups,fight} from './winCombat.mjs';
import {randomStream} from './winFloors.mjs';
import {train} from './towerPriorityPlan.mjs';

// As in winRate.towerTrials, one fixed weekly climb per worker. Only immutable
// units are reusable: fight creates fresh HP/status and rotates the full roster.
export function createTowerTrials({team,date,autoSwitch},onTrial,
  {build=unit,climb=climbGroups,battle=fight,reuse={}}={}){
  if(!sameBuild)throw Error('Win rate data version mismatch');
  if(!team.length||team.some(m=>!validMember(m)||m.source==='loan'))throw new RangeError('Invalid party');
  const input={mode:'tower',target:'normal',fromFloor:1,date,team,autoSwitch,night:false};
  const make=m=>build(m,0,db.hpBoost);
  // One weekly climb and immutable units per executor, never one model per step.
  const upgrades=reuse.upgrades??=new Map(),plates=reuse.plates??=new WeakMap();
  const units=reuse.units??=new WeakMap();
  function original(m){
    if(!units.has(m))units.set(m,make(m));
    return units.get(m);
  }
  function modelFor(members,allies){
    const model=battlePlan({...input,team:members});
    model.allies=allies;
    model.tower={...towerRoster(members,1),autoSwitch:autoSwitch!==false};
    for(const row of model.tower.eligible){
      if(!row.forms)continue;
      // A single training edit cannot change the owned plate IDs. The family
      // winner (and therefore the stats used for each form) can still change.
      const owner=members[row.index];
      if(!plates.has(owner))plates.set(owner,row.forms.map(id=>make({...owner,id})));
      row.forms=plates.get(owner);
    }
    return model;
  }
  let base,groups;
  return (seed,n,slot=-1,partial)=>{
    if(!base){
      base=modelFor(team,team.map(original));
      groups=reuse.groups??=climb(base);
    }
    let model=base;
    if(slot!==-1){
      if(!upgrades.has(slot)){
        const member=train(team[slot]);
        upgrades.set(slot,{member,ally:make(member)});
      }
      // Keep one changed unit per visited slot, never a full model per option.
      const {member,ally}=upgrades.get(slot);
      model=modelFor(team.with(slot,member),base.allies.with(slot,ally));
    }
    if(!model.tower.eligible.length)return null;
    const floors=[];
    for(let i=0;i<n;i++){
      const result=battle(model,randomStream(seed+i),groups(i));
      floors.push(result.stage);
      onTrial?.(seed+i,slot,result);
      if(partial&&i+1<n&&(i+1)%10===0)partial(i+1);
    }
    return floors;
  };
}
