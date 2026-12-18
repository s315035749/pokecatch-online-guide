// Use independent battles only. Three planned looks, with 5% split over both
// tails and all three looks for one build and one preselected target.
export const REVIEW_LOOKS = Object.freeze([100, 200, 500]);
const tailLimit = 0.05 / (2 * REVIEW_LOOKS.length);

export function reviewEvidence(wins, runs, target) {
  if (!REVIEW_LOOKS.includes(runs) || !Number.isInteger(wins) || wins < 0 || wins > runs ||
      !(target > 0 && target < 100)) throw new RangeError('Invalid review sample or win-rate target');
  // Exact binomial tails. Accumulate log binomial coefficients to avoid underflow
  // when checking the 2% first-clear threshold and the high-win thresholds.
  const p = target / 100;
  let lower = 0, upper = 0, logChoose = 0;
  for (let i = 0; i <= runs; i++) {
    const mass = Math.exp(logChoose + i * Math.log(p) + (runs - i) * Math.log1p(-p));
    if (i <= wins) lower += mass;
    if (i >= wins) upper += mass;
    if (i < runs) logChoose += Math.log(runs - i) - Math.log(i + 1);
  }
  if (upper <= tailLimit) return 'above';
  if (lower <= tailLimit) return 'below';
  return runs === REVIEW_LOOKS.at(-1) ? 'uncertain' : 'extend';
}

// One callback can run one batch or reuse its recorded outcomes across goals.
// Perfect samples are reported separately. No finite record certifies 100%.
export async function validateThreshold(target, batch) {
  if (!(target > 0 && target < 100)) throw new RangeError('Choose a threshold below 100%');
  let wins = 0, runs = 0;
  for (const next of REVIEW_LOOKS) {
    const size = next - runs;
    const result = await batch(runs, size);
    if (!Number.isInteger(result) || result < 0 || result > size) throw new RangeError('Invalid batch win count');
    wins += result;
    runs = next;
    const verdict = reviewEvidence(wins, runs, target);
    if (verdict !== 'extend') return { target, wins, runs, verdict };
  }
}
