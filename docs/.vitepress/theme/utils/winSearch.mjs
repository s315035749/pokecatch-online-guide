import index from '../../data/pokemon-index.json' with {type:'json'};

const members=Object.values(index);
export function findMembers(text){
  const q=text.trim().toLowerCase().replace(/^#/,'').trim();
  if(!q)return [];
  const id=Number(q),exact=[],others=[];
  for(const mon of members){
    const en=mon.nameEn?.toLowerCase();
    if(mon.id===id||mon.nameZh===q||en===q)exact.push(mon);
    else if(mon.num===id||mon.nameZh.includes(q)||en?.includes(q))others.push(mon);
  }
  return exact.concat(others);
}
