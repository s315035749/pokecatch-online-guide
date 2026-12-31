import { blocStageLabel } from './blocBoxRewards.mjs';

// Keep the shared level / rank calculation, including weekend half ranks (III+).
export function blocStageText(step, t) {
  return blocStageLabel(step, (zh, en) => t(zh, en, en.replace(/^Rank /, 'ランク')));
}
