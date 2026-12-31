import rules from '../../../data/box-rules.json' with {type:'json'};
import dex from '../../../data/pokemon-index.json' with {type:'json'};
import db from '../../../data/win-rules.json' with {type:'json'};

export const boxModes=['underground','bloc','candy','elite'];
// Underground creates a dispatch without the player's switch preference.
export const effectiveSwitch=(mode,setting)=>mode==='underground'||setting!==false;
// 34d9d7d808. The offline parity test checks every form against Game.beingOf
// and Game.speciesOf. Primal forms share the single Mega position.
const mega=new Set([70031,70061,70062,70091,70151,70181,70651,70801,70941,71151,71271,71301,71421,
  71501,71502,71811,72081,72121,72141,72291,72481,72541,72571,72601,72821,73021,73031,73061,73081,
  73101,73191,73231,73341,73541,73591,73621,73731,73761,73801,73811,73821,73831,73841,74281,74451,
  74481,74601,74751,75311,77191]);
const fixed=id=>mega.has(id)?'mega':rules.singles[id];
export const beingOf=m=>fixed(m.id)??(m.shiny?'shiny:':'mon:')+m.id;
export const speciesOf=m=>fixed(m.id)??'sp:'+m.id;
const apart=[[643,64602],[644,64601]];
export const teamApart=(a,b)=>apart.some(([x,y])=>a.id===x&&b.id===y||a.id===y&&b.id===x);

export function partyIssue(mode,team,encounter){
  // Ordinary zones, roaming and chapter raids use the normal two-colour
  // identity. League and first-clear/capture stages use Game.eliteTeam.
  const elite=['elite','league','chroma','mega'].includes(mode==='elite'?encounter??mode:mode);
  const seen=new Set(),individuals=new Set();
  let legends=0,loans=0;
  for(const [i,m] of team.entries()){
    if(m.key!==undefined){
      if(individuals.has(m.key))return 'DUPLICATE_INDIVIDUAL';
      individuals.add(m.key);
    }
    // The picker replaces a matching being (including any other Mega)
    // before canSend runs. Loans share those slots with owned members.
    if(m.source==='loan'){
      if(mode!=='underground'&&!(mode==='elite'&&m.eliteGuest===true&&encounter!=='roam'&&
        !dex[m.id].legendary&&!dex[m.id].mythical&&m.ban?.length===0))return 'LOAN_MODE';
      if(++loans>1)return 'LOAN_LIMIT';
    }
    const key=elite?speciesOf(m):beingOf(m);
    if(seen.has(key))return key==='mega'?'MEGA_LIMIT':'DUPLICATE_FAMILY';
    seen.add(key);
    if(team.slice(0,i).some(a=>teamApart(a,m)))return 'TEAM_APART';
    if(elite&&(dex[m.id].legendary||dex[m.id].mythical)&&++legends>1)return 'LEGEND_LIMIT';
  }
  return null;
}

export function moveOptions(m,profile=db){
  const learned=new Set(),options=[];
  for(const [level,k] of profile.stats[m.id].learn){
    if(learned.has(k))continue;
    learned.add(k);
    const move=profile.moves[k];
    if(level<=m.level&&move&&!move.blacklisted&&(move.power>0||move.effect))options.push(k);
  }
  return options;
}

// Each edit describes one transition from the imported state. Hidden moves
// retained from another form stay untouched. Never mutate the imported array.
export function editMoves(m,{disable=[],restore=[]}){
  if(!Array.isArray(disable)||!Array.isArray(restore))return null;
  const learned=moveOptions(m),ban=new Set(m.ban);
  const touched=[...restore,...disable];
  if(!touched.length||new Set(touched).size!==touched.length||touched.some(k=>!learned.includes(k))||
      disable.some(k=>ban.has(k))||restore.some(k=>!ban.has(k)))return null;
  for(const k of restore)ban.delete(k);
  for(const k of disable)ban.add(k);
  if(!learned.some(k=>!ban.has(k)&&db.moves[k].power>0))return null;
  return {...m,ban:[...ban].sort()};
}
