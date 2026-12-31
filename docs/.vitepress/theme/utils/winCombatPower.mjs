// Live, dimensionless multipliers. Team suggestion averages are not battle damage.
const hpShare=(unit,max)=>unit?Math.min(1,Math.max(0,unit.hp/Math.max(1,max))):1;

export function powerFactor(move,user,foe,selecting=false,userMax=user?.mon.max){
  const hp=move.hpRule,condition=move.condition;
  if(hp){
    if(hp.low){
      const step=Math.floor(48*hpShare(user,userMax));
      return hp.low.find(([end])=>step<=end)[1]/move.power;
    }
    return Math.max(1/move.power,hp.foe?hpShare(foe,foe?.mon.max):hpShare(user,userMax));
  }
  if(!condition||selecting&&condition.cure)return 1;
  if(condition.foe)return condition.foe.includes(foe?.status)?2:1;
  if(condition.self){
    if(!condition.self.includes(user?.status))return 1;
    return condition.fullAtk&&user.status==='burn'?2/move.burn:2;
  }
  return condition.half&&foe&&foe.hp*2<=foe.mon.max?2:1;
}

// Native selection, minimum damage and actual hits use different rounding points.
// The optional user max also covers Ditto attacking with a transformed stat line.
export function liveAttack(a,b,{move,physical,stab,climate,eff},gap,stat){
  const atkKey=physical?'atk':'spa',defKey=physical?'def':'spd';
  const level=2*a.level/5+2,stabScale=stab?1.5:1;
  const attack=a.stats[atkKey],defense=b.stats[defKey];
  const scaled=(value,key,status)=>stat[status]?.[0]===key?value*stat[status][1]:value;
  const base=(power,status,target,selecting)=>{
    const atk=scaled(attack,atkKey,status),def=scaled(defense,defKey,target);
    return level*power*atk/(selecting?Math.max(1,def):def)/50+2;
  };
  return {
    score:(status,target,user,foe)=>base(move.power*powerFactor(move,user,foe,true,a.max),status,target,true)*
      (move.accuracyPct/100*stabScale*climate)*eff,
    hit:(power,status,target,crit,roll)=>Math.max(1,Math.floor(
      base(power,status,target,false)*(stabScale*climate)*eff*gap*crit*roll))
  };
}

export function cureOnHit(move,foe,damage){
  if(!damage||foe.hp<=0||!move.condition?.cure||!move.condition.foe.includes(foe.status))return;
  const cleared=foe.status;
  foe.status='';
  foe.age=foe.cap=foe.sleep=0;
  return cleared;
}
