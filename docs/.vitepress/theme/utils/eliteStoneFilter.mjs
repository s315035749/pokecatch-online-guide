// Compact projection of mega-guide.stones[].sources, checked by elite-stone-filter.test.mjs.
// The four Ch.86 stones share a single gift, including Charizard X and Y.
const kantoChoice = new Set([70031, 70061, 70062, 70091]);
const normalGifts = new Set([73031, 72481]);

export function createStoneFilter(regularMegaIds, rankMilestones) {
  // Day Care, tower (165/200), Lucario (story + missing-color raid) and R5.
  const bothColors = new Set([71151, 75311, 73761, 74481, ...rankMilestones]);
  return (squad, variant) => {
    const ids = variant.orderIds ?? squad.ids;
    let usedChoice = false;
    for (const [index, id] of ids.entries()) {
      if (!regularMegaIds.has(id) || bothColors.has(id)) continue;
      const shiny = variant.monBuilds?.[index]?.s;
      if (shiny !== 0 && shiny !== false) return false;
      if (normalGifts.has(id)) continue;
      if (!kantoChoice.has(id) || usedChoice) return false;
      usedChoice = true;
    }
    return true;
  };
}
