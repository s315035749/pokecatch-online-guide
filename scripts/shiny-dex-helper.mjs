/**
 * v0.6.21 地区异色图鉴共享工具（10 档，+2% 至 +20%）
 * - Mega 按基础种（FORMS.baseOf(id)）所属地区计算异色图鉴加成。按地区同步 S.dex[id].shiny 并刷新 Game.shinyDex 缓存。
 * - 统一单槽标签（闪+4%·...）、队伍成本计算（同地区多闪共享一次图鉴成本）与成本摘要（1 闪(丰缘闪图20%)）。
 */

export const REGION_ORDER = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'];
export const REGION_ZH = {
  kanto: '关都',
  johto: '城都',
  hoenn: '丰缘',
  sinnoh: '神奥',
  unova: '合众',
  kalos: '卡洛斯'
};

export const MAX_SHINY_DEX_STEP = 10;
export const SHINY_SLOT_COST = 800;
export const SHINY_DEX_STEP_COST = 350;

export function shinyDexRegionOf(g, id) {
  const targetId = g.FORMS?.isMega?.(id) ? (g.FORMS.baseOf?.(id) ?? id) : id;
  return g.Game.regionOfDex?.(targetId) || 'kanto';
}

export function buildRegionShinyIdMap(g) {
  const map = new Map();
  for (const reg of REGION_ORDER) {
    const info = g.Game.shinyDex?.(reg);
    map.set(reg, info?.ids ? [...info.ids] : []);
  }
  return map;
}

export function invalidateShinyDexCache(g) {
  const S = g.Game.S;
  if (!S) return;
  if (S.dex) delete S.dex[-1];
  if (typeof g.Game.registerDex === 'function') {
    g.Game.registerDex(-1, true);
    delete S.dex?.[-1];
    delete S.seen?.[-1];
    delete S.seenShiny?.[-1];
  }
}

export function createShinyDexApplier(g) {
  const regionIds = buildRegionShinyIdMap(g);
  let lastKey = null;
  let lastState = null;

  return function applyShinyDex(metas, builds, force = false) {
    const stepsByReg = {};
    for (let i = 0; i < builds.length; i++) {
      const b = builds[i];
      const m = metas[i];
      if (!m.isLegend && b.s && (b.sd || 0) > 0 && m.sreg) {
        const st = Math.max(1, Math.min(MAX_SHINY_DEX_STEP, Math.round(b.sd)));
        stepsByReg[m.sreg] = Math.max(stepsByReg[m.sreg] || 0, st);
      }
    }
    const key = REGION_ORDER.map((r) => stepsByReg[r] || 0).join(',');
    if (!force && lastState === g.Game.S && key === lastKey) return stepsByReg;

    const dex = g.Game.S.dex || (g.Game.S.dex = {});
    for (const reg of REGION_ORDER) {
      const ids = regionIds.get(reg) || [];
      const step = stepsByReg[reg] || 0;
      const need = step <= 0 ? 0 : Math.ceil((step * ids.length) / MAX_SHINY_DEX_STEP);
      for (let i = 0; i < ids.length; i++) {
        dex[ids[i]] = i < need ? { caught: 1, shiny: 1 } : { caught: 1 };
      }
    }
    invalidateShinyDexCache(g);
    lastKey = key;
    lastState = g.Game.S;
    return stepsByReg;
  };
}

export function normalizeBuildsShiny(metas, builds) {
  const regMax = {};
  for (let i = 0; i < builds.length; i++) {
    const b = builds[i];
    const m = metas[i];
    if (!m.isLegend && b.s && (b.sd || 0) > 0 && m.sreg) {
      const st = Math.max(1, Math.min(MAX_SHINY_DEX_STEP, Math.round(b.sd)));
      regMax[m.sreg] = Math.max(regMax[m.sreg] || 0, st);
    }
  }
  return builds.map((b, i) => {
    const m = metas[i];
    const isShiny = !m.isLegend && Boolean(b.s) && (b.sd || 0) > 0 && Boolean(m.sreg);
    return {
      s: isShiny,
      sd: isShiny ? regMax[m.sreg] : 0,
      t: b.t || 0,
      r: b.r || 0
    };
  });
}

export function buildShinyDexReqs(metas, builds) {
  const regStep = {};
  for (let i = 0; i < builds.length; i++) {
    const b = builds[i];
    const m = metas[i];
    if (!m.isLegend && b.s && (b.sd || 0) > 0 && m.sreg) {
      regStep[m.sreg] = Math.max(regStep[m.sreg] || 0, b.sd);
    }
  }
  const entries = REGION_ORDER.filter((r) => regStep[r] > 0).map((r) => [r, regStep[r] * 10]);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function teamTotalCostWithShinyDex(metas, builds) {
  let sum = 0;
  const regStep = {};
  for (let i = 0; i < builds.length; i++) {
    const b = builds[i];
    const m = metas[i];
    const rankCost = (b.r || 0) * m.gemCost * 10;
    const megaStoneCost = m.isMega ? 1500 : 0;
    const tasteCost = (b.t || 0) <= 0 ? 0 : 20 + (b.t - 1) * 6;
    const shinySlotCost = !m.isLegend && b.s && (b.sd || 0) > 0 ? SHINY_SLOT_COST : 0;
    sum += rankCost + megaStoneCost + tasteCost + shinySlotCost;
    if (shinySlotCost && m.sreg) {
      regStep[m.sreg] = Math.max(regStep[m.sreg] || 0, b.sd);
    }
  }
  for (const step of Object.values(regStep)) {
    sum += step * SHINY_DEX_STEP_COST;
  }
  return sum;
}

function formatPct(pct) {
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

export function formatMonBuildLabelWithShinyDex(meta, b, tasteSteps) {
  const isShiny = !meta.isLegend && Boolean(b.s) && (b.sd || 0) > 0;
  if (!isShiny && !b.t && !b.r) return '裸R0';
  const parts = [];
  if (isShiny) parts.push(`闪+${b.sd * 2}%`);
  if (b.t > 0) {
    const step = tasteSteps[Math.min(tasteSteps.length - 1, b.t)];
    parts.push(`${meta.flavorZh}+${formatPct(step.pct)}`);
  }
  if (b.r > 0) parts.push(`R${b.r}`);
  else if (parts.length > 0) parts.push('R0');
  return parts.join('·');
}

export function formatTeamCostSummaryWithShinyDex(metas, builds) {
  let shinies = 0;
  let openedTastes = 0;
  let totalBlocs = 0;
  let totalRanks = 0;
  let legRanks = 0;
  let megas = 0;
  let naked = 0;
  const regStep = {};
  for (let i = 0; i < builds.length; i++) {
    const b = builds[i];
    const m = metas[i];
    const isShiny = !m.isLegend && Boolean(b.s) && (b.sd || 0) > 0;
    if (m.isMega) megas++;
    if (!isShiny && !b.t && !b.r) naked++;
    if (isShiny) {
      shinies++;
      if (m.sreg) regStep[m.sreg] = Math.max(regStep[m.sreg] || 0, b.sd);
    }
    if (b.t > 0) {
      openedTastes++;
      totalBlocs += Math.max(0, b.t - 1);
    }
    if (b.r > 0) {
      totalRanks += b.r;
      if (m.isLegend) legRanks += b.r;
    }
  }
  if (naked === builds.length) return megas > 0 ? `${megas} Mega · 全员裸面板 R0` : '全员裸面板 R0';
  const segs = [];
  if (megas > 0) segs.push(`${megas} Mega`);
  if (totalRanks > 0) segs.push(legRanks > 0 ? `共 ${totalRanks} 阶宝石(含传说${legRanks})` : `共 ${totalRanks} 阶宝石(0传说阶)`);
  else segs.push('0 宝石');
  if (shinies > 0) {
    const reqStr = REGION_ORDER.filter((r) => regStep[r] > 0)
      .map((r) => `${REGION_ZH[r]}闪图${regStep[r] * 10}%`)
      .join('/');
    segs.push(reqStr ? `${shinies} 闪(${reqStr})` : `${shinies} 闪`);
  } else {
    segs.push('0 闪');
  }
  if (openedTastes === 0) segs.push('0 口味');
  else if (totalBlocs === 0) segs.push(`${openedTastes} 天然味(0颗)`);
  else segs.push(`${openedTastes} 口味(共${totalBlocs}颗)`);
  if (naked > 0) segs.push(`${naked} 裸R0`);
  return segs.join(' · ');
}

export function toMonBuildRecords(metas, builds, tasteSteps) {
  const maxT = tasteSteps.length - 1;
  return builds.map((b, i) => {
    const m = metas[i];
    const step = tasteSteps[Math.min(maxT, b.t || 0)];
    const isShiny = !m.isLegend && Boolean(b.s) && (b.sd || 0) > 0;
    const rec = {
      s: isShiny ? 1 : 0,
      t: b.t || 0,
      k: step.k,
      pct: step.pct,
      r: b.r || 0,
      lbl: formatMonBuildLabelWithShinyDex(m, b, tasteSteps)
    };
    if (isShiny) {
      rec.sd = b.sd;
      rec.spct = b.sd * 2;
      rec.sreg = m.sreg;
    }
    return rec;
  });
}
