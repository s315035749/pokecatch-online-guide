// Rank the complete pool first. Searching, limiting the list and opening the chart
// must all refer to the same places, including ties across the visible cutoff.
export function priorityRanking(items, { dim, endSub, resSub, ignoreCost }) {
  const weekly = dim === 'res' && resSub !== 'all';
  const endMode = dim === 'end' && endSub !== 'all';
  const rows = items.map(item => {
    const res = ignoreCost ? item.resNoCost : item.res;
    const combo = ignoreCost ? item.comboNoCost : item.combo;
    const metric = weekly ? item.weekly[resSub]
      : endMode ? item.endDetail[endSub]
      : dim === 'end' ? item.end
      : dim === 'res' ? res : combo;
    const digits = weekly ? (resSub === 'candy' ? 0 : 3) : 1;
    const value = Number(metric.toFixed(digits));
    return { item, res, combo, metric, value, rank: 0, tied: false };
  });
  rows.sort((a, b) => {
    const diff = b.metric - a.metric;
    if (diff) return diff;
    if (weekly) return b.item.resDetail[resSub] - a.item.resDetail[resSub] || b.res - a.res || a.item.id - b.item.id;
    if (endMode) return b.item.hits[endSub] - a.item.hits[endSub] || b.item.end - a.item.end || a.item.id - b.item.id;
    return b.item.end - a.item.end || b.res - a.res || a.item.id - b.item.id;
  });
  rows.forEach((row, i) => {
    const previous = rows[i - 1];
    if (previous?.value === row.value) {
      row.rank = previous.rank;
      previous.tied = row.tied = true;
    } else {
      row.rank = i + 1;
    }
  });
  return rows;
}

export function matchesPriority(item, query, displayName) {
  const term = query.trim().toLowerCase();
  if (/^#?\d+$/.test(term)) return Number(term.replace('#', '')) === item.num;
  return item.nameZh.includes(term) || displayName.toLowerCase().includes(term);
}

export function weeklyChange(mode, amount) {
  const digits = mode === 'candy' ? 0 : 3;
  return amount.toLocaleString('en-US', {
    signDisplay: 'exceptZero', maximumFractionDigits: digits
  });
}
