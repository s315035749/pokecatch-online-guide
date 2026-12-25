import rules from '../../data/box-rules.json' with {type:'json'};

// DEX.unique only restricts Tower entry. SPECIALS.noShiny is independent.
// Pre-0.6.32 snapshots do not export either list.
const unique=new Set(rules.unique),noShiny=new Set(rules.noShiny);
export const towerUnique=id=>unique.has(id);
export const canBeShiny=id=>!noShiny.has(id);
