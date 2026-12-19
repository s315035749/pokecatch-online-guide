type Named = { id: number; nameZh: string; nameEn: string; cat?: string; familyRoot?: number;
  evoFrom?: { id: number } | null; evoTo: { id: number }[] };

type Layout = { baseById: Partial<Record<number, number>>; dexNoById: Partial<Record<number, string>> };
const isolated = (p: Named) => p.cat === 'special' || [90025, 90125, 90225, 17201].includes(p.id);

// Only actual evolution links and the game grid's form map join families. A shared num is not a link.
export function buildDexSearch<T extends Named>(list: T[], layout: Layout) {
  const graph = new Map(list.map(p => [p.id, new Set<number>()]));
  const separate = new Set(list.filter(isolated).map(p => p.id));
  for (const p of list) {
    if (separate.has(p.id)) continue;
    const links = [p.familyRoot, layout.baseById[p.id], p.evoFrom?.id, ...p.evoTo.map(e => e.id)];
    for (const id of links) {
      if (id == null || separate.has(id) || !graph.has(id)) continue;
      graph.get(p.id)!.add(id);
      graph.get(id)!.add(p.id);
    }
  }
  const names = list.map(p => ({ p, zh: p.nameZh.toLowerCase(), en: p.nameEn.toLowerCase() }));
  return (term: string, matchesText: (p: T, query: string) => boolean) => {
    const q = term.trim().toLowerCase();
    const ids = new Set<number>();
    const exact = new Set<number>();
    if (!q) return { ids: new Set(graph.keys()), exact };
    const code = /^(?:#|no\.?\s*)?(\d+)(-\S+)?$/i.exec(q);
    if (code) {
      const number = Number(code[1]);
      const suffix = code[2];
      for (const p of list) {
        if (suffix ? layout.dexNoById[p.id]?.toLowerCase() === `${String(number).padStart(3, '0')}${suffix}` : p.id === number) ids.add(p.id);
      }
      return { ids, exact: ids };
    }
    // A category query must not expand to the families of every Mega.
    if (q === 'mega' || q === '超级' || q === '超级进化') {
      for (const p of list) if (p.cat === 'mega') ids.add(p.id);
      return { ids, exact };
    }
    const family = new Set<number>();
    for (const { p, zh, en } of names) {
      const full = zh === q || en === q;
      if (full) exact.add(p.id);
      const nameHit = zh.includes(q) || en.includes(q);
      if (nameHit || matchesText(p, q)) ids.add(p.id);
      // Single characters and incidental substrings still match directly, but never seed a family.
      if (full || (nameHit && !separate.has(p.id) && (/^[\p{Script=Han}]{2,}$/u.test(q) || en.split(/[\s()\-]+/).includes(q)))) family.add(p.id);
    }
    for (const id of family) for (const other of graph.get(id)!) family.add(other);
    for (const id of family) ids.add(id);
    if (exact.size) for (const id of separate) if (!exact.has(id)) ids.delete(id);
    return { ids, exact };
  };
}

export type DexNote = { zh: string; en: string };
export type ItemSource = { first: DexNote; repeat?: DexNote; underground?: { floor: number } };
export type Acquisition = {
  acquisition?: DexNote;
  questSteps?: DexNote;
  tradeInfo?: DexNote;
  guideLinks?: string[];
};
