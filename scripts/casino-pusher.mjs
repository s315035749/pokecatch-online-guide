import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';

// 天降周期和槽宽必须属于同一份主包，不能按版本号大小推断。
const widthsByPeriod = new Map([
  [100, [30, 66, 80, 66, 30]],
  [50, [24, 80, 64, 80, 24]]
]);

// 保留 Mega 模块的单参数入口；生成时传入 g，交叉核对引擎实际使用的配置。
export function extractCoinPusher(src, g) {
  if (g && (!g.CONFIG?.VERSION || !g.BUILD)) throw new Error('Missing Coin Pusher engine version or build');
  const reference = verifyReferenceBuild(src, { version: g?.CONFIG?.VERSION, build: g?.BUILD });
  const { pusherSkyEvery } = referenceFeatures(reference);
  const widths = widthsByPeriod.get(pusherSkyEvery);
  const defs = [...src.matchAll(/COIN:(\d+),HOLE:\[[^\]]+\],BINS:\[([^\]]+)\],POSTS:[^;]{1,600}?SKY:\{every:(\d+),slots:\[[^;]{1,120}?megaSlot:(\d+)/g)];
  const branches = [...src.matchAll(/([\w$]+)\.mc=\(\1\.mc\|\|0\)\+1,\1\.mc>=([\w$]+)&&\(\1\.mc=0,[^;]{1,100}kind:"mega",slot:[\w$]+\.DEF\.SKY\.megaSlot/g)];
  if (!widths || defs.length !== 1 || branches.length !== 1) throw new Error('Unknown or ambiguous Coin Pusher rules');
  const [, costText, binText, everyText, slotText] = defs[0];
  const [cost, skyEvery, slot] = [costText, everyText, slotText].map(Number);
  const bins = JSON.parse(`[${binText.replace(/\b(k|w):/g, '"$1":')}]`);
  const binWidths = bins.map(b => b.w);
  if (cost !== 10 || slot !== 2 || skyEvery !== pusherSkyEvery || binWidths.join() !== widths.join() ||
      bins.map(b => b.k).join() !== 'lost,coin,lost,coin,lost') {
    throw new Error(`Unexpected Coin Pusher layout for ${reference.build}`);
  }
  const def = g?.CoinPusher?.DEF;
  if (g && (def?.COIN !== cost || def.SKY?.every !== skyEvery || def.SKY.megaSlot !== slot ||
      def.BINS?.length !== bins.length || bins.some(({ k, w }, i) => def.BINS[i].k !== k || def.BINS[i].w !== w))) {
    throw new Error('Coin Pusher engine layout mismatch');
  }

  // 从 mc 的比较变量反查阈值。先处理普通天降，出盘就清零，落槽才判颜色和发奖。
  const [branch] = branches;
  const local = src.slice(src.lastIndexOf('="alakazite"', branch.index), branch.index + branch[1].length);
  const values = [...local.matchAll(/(?:,|const |let )([\w$]+)=(\d+)(?=[,;])/g)].filter(m => m[1] === branch[2]);
  const eligibleThreshold = Number(values[0]?.[2]);
  const cooldown = local.match(/,([\w$]+)=(\d+);let ([\w$]+)=0,/);
  const cooldownMs = Number(cooldown?.[2]);
  const payout = src.slice(branch.index, branch.index + 44000);
  const miss = payout.match(/\.tp\)\{.{1,950}?,([\w$]+)=[\w$]+\+([\w$]+),[\w$]+\(\);return\}/);
  const color = payout.match(/\.item==="mega"\)\{const [^;]+\.found\([\w$]+,!1\)\?![\w$]+\.found\([\w$]+,!0\):[\w$]+\.found\([\w$]+,!0\)\?!1:Math\.random\(\)<([.\d]+)\);[\w$]+\?\.give\(/);
  const shinyFirst = Number(color?.[1]);
  if (values.length !== 1 || eligibleThreshold !== 3300 || cooldownMs !== 1400 || shinyFirst !== .1 ||
      miss?.[1] !== cooldown[3] || miss?.[2] !== cooldown[1] ||
      !/\.regionDone\("kalos"\);[\w$]+\.CasinoPushOn=/.test(src) ||
      !/if\([\w$]+\.sky\)\{[^{}]+\}else if\(![\w$]+\(\)&&![\w$]+\(\)&&![\w$]+\)\{[^;]+;[\w$]+$/.test(local) ||
      !local.includes('.coins.concat(') || !local.includes('.sky?.kind==="mega"') ||
      !/\.Mega\?\.found\([\w$]+,!1\)&&[\w$]+\.Mega\.found\([\w$]+,!0\)/.test(local)) {
    throw new Error('Coin Pusher rules changed: verify Alakazite before generating guides');
  }
  return {
    cost, skyEvery, binWidths, slot, eligibleThreshold, cooldownMs,
    resetOn: 'display', awardOn: 'prizeSlot',
    // awarding 是旧接口的暂停标志；实际计时器在石头掉出或落入空槽时启动。
    blockedStates: ['sky', 'bothOwned', 'board', 'air', 'queued', 'awarding', 'cooldown'],
    colorPolicy: { shinyFirst, fillMissing: true, stopWhenComplete: true }
  };
}
