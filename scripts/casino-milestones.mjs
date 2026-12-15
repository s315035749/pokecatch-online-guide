import { createHash } from 'node:crypto';

// 同一版本有不同构建。档位、地区标记和结算逻辑都在闭包里，不能只校验版本号。
const APP_SHA256 = 'c9ec8e40412167bd6f3612986f3a731c07fc3675cab1ab9c7845dbc0a9d51258';

export function buildCasinoMilestones(g, appSrc, goldPerCoin) {
  if (g.CONFIG.VERSION !== '0.6.245' || createHash('sha256').update(appSrc).digest('hex') !== APP_SHA256) {
    throw new Error('Pachinko: expected 0.6.245 / 293b5bb7e4. Verify the milestone rules before updating.');
  }
  if (!Number.isFinite(goldPerCoin) || goldPerCoin <= 0) throw new RangeError('Invalid goldPerCoin');

  // 只解析数值字面量。zFrom、mFrom、kFrom 分别把可用档数增至 3、4、5。
  const gate = appSrc.indexOf('.kFrom!=null?5:');
  const start = appSrc.lastIndexOf('[{at:', gate);
  const literal = appSrc.slice(start, appSrc.indexOf(']', start) + 1);
  const tiers = JSON.parse(literal.replace(/\b(at|id):/g, '"$1":'));
  const leagueGate = appSrc.slice(appSrc.lastIndexOf('.regionDone(', start), start);
  const league = leagueGate.match(/^\.regionDone\("(\w+)"\)/)?.[1];
  const reach = appSrc.slice(appSrc.indexOf('.STORY.firstChapterOf(', gate), appSrc.indexOf('.regionDone(', gate));
  const regions = Array.from(reach.matchAll(/=\(\)=>\w+\("(\w+)"\)/g), m => m[1]);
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
