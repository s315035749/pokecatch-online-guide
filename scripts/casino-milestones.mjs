import { verifyReferenceBuild } from './reference-build.mjs';

// 同一版本有不同构建。档位、地区标记和结算逻辑都在闭包里，不能只校验版本号。
export function buildCasinoMilestones(g, appSrc, goldPerCoin) {
  if (!g.CONFIG?.VERSION) throw new Error('Pachinko: missing engine version');
  verifyReferenceBuild(appSrc, { version: g.CONFIG.VERSION, build: g.BUILD });
  if (!g.BUILD) throw new Error('Pachinko: missing engine build');
  if (!Number.isFinite(goldPerCoin) || goldPerCoin <= 0) throw new RangeError('Invalid goldPerCoin');

  // 只解析数值字面量。zFrom、mFrom、kFrom 分别把可用档数增至 3、4、5。
  const gate = appSrc.indexOf('.kFrom!=null?5:');
  const start = appSrc.lastIndexOf('[{at:', gate);
  if (gate < 0 || start < 0 || appSrc.indexOf('.kFrom!=null?5:', gate + 1) !== -1) {
    throw new Error('Missing or ambiguous Pachinko tiers');
  }
  const literal = appSrc.slice(start, appSrc.indexOf(']', start) + 1);
  const tiers = JSON.parse(literal.replace(/\b(at|id):/g, '"$1":'));
  const leagueGate = appSrc.slice(appSrc.lastIndexOf('.regionDone(', start), start);
  const league = leagueGate.match(/^\.regionDone\("(\w+)"\)/)?.[1];
  const reach = appSrc.slice(appSrc.indexOf('.STORY.firstChapterOf(', gate), appSrc.indexOf('.regionDone(', gate));
  // 同一存档的三个标记按 5、4、3 档判断。压缩标识符可以包含 $。
  const gates = appSrc.slice(start + literal.length, appSrc.indexOf('.STORY.firstChapterOf(', gate));
  const chapterFn = gates.match(/^,[\w$]+=([\w$]+)=>\1\.kFrom!=null\?5:\1\.mFrom!=null\?4:\1\.zFrom!=null\?3:2,([\w$]+)=[\w$]+=>\{const [\w$]+=[\w$]+$/)?.[2];
  const regions = Array.from(reach.matchAll(/=\(\)=>([\w$]+)\("(\w+)"\)/g))
    .filter(([, fn]) => fn === chapterFn).map(([, , region]) => region);
  if (tiers.length !== 5 || league !== 'kanto' || regions.join(',') !== 'sinnoh,unova,kalos') {
    throw new Error('Unexpected Pachinko tiers or region gates');
  }

  return tiers.map(({ at, id }, index) => {
    const afterLeague = index < 2;
    const unlockRegion = afterLeague ? league : regions[index - 2];
    const region = g.STORY.REGIONS.find(r => r.key === unlockRegion);
    const zh = g.I18N['zh-Hans'][region?.name];
    const en = g.I18N.en[region?.name];
    if (!zh || !en || g.STORY.firstChapterOf(unlockRegion) < 0) {
      throw new Error(`Unknown Pachinko region: ${unlockRegion}`);
    }
    const nameZh = g.I18N_DATA['zh-Hans'].pokemon[id]?.[0];
    const nameEn = g.I18N_DATA.en.pokemon[id]?.[0];
    if (!nameZh || !nameEn || !g.POKEDEX.some(mon => mon.id === id)) {
      throw new Error(`Unknown Pachinko reward: #${id}`);
    }
    return {
      at, id, nameZh, nameEn,
      unlock: afterLeague ? `通关${zh}联盟后解锁` : `到达${zh}后解锁`,
      unlockEn: afterLeague ? `Clear the ${en} League` : `Reach ${en}`,
      unlockRegion,
      unlockKind: afterLeague ? 'league' : 'reach',
      estGold: Math.round(at * goldPerCoin)
    };
  });
}
