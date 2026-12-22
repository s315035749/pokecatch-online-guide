import {ref,onMounted,onBeforeUnmount} from 'vue';

// The game calendar rolls over in Paris. DAYTIME uses the device's local hour.
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'});
export function simulationTime(now){
  const hour=now.getHours();
  return {date:calendar.format(now),night:hour>=20||hour<8};
}

export function useBoxClock(){
  const date=ref(''),night=ref(false);
  function update(){
    const value=simulationTime(new Date());
    date.value=value.date;
    night.value=value.night;
  }
  update();
  let timer;
  onMounted(()=>{
    timer=setInterval(update,30000);
    window.addEventListener('focus',update);
  });
  onBeforeUnmount(()=>{
    clearInterval(timer);
    window.removeEventListener('focus',update);
  });
  return {date,night};
}

// Old files mark individual sides, but not the destination. A team already
// underground identifies the Sinnoh side. Otherwise ask only for a split Box.
export function sideForSimulation(box,region){
  if(box.linkTo!==undefined&&box.linkTo!=='unknown')return box.linkTo;
  if(!box.mons.some(m=>m.away))return null;
  if(region==='sinnoh'){
    const expedition=box.mons.filter(m=>m.source==='under');
    if(expedition.length&&expedition.every(m=>m.away===expedition[0].away))
      return expedition[0].away?'sinnoh':null;
  }
  return undefined;
}
