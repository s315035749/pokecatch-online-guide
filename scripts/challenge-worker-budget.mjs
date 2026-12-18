import os from 'node:os';
import { setTimeout } from 'node:timers/promises';

function cpuTimes() {
  return os.cpus().reduce(([idle, total], { times }) => [
    idle + times.idle,
    total + Object.values(times).reduce((sum, value) => sum + value, 0)
  ], [0, 0]);
}

export async function availableChallengeWorkers(cap = 10) {
  const [idleBefore, totalBefore] = cpuTimes();
  await setTimeout(350);
  const [idleAfter, totalAfter] = cpuTimes();
  const idle = (idleAfter - idleBefore) / Math.max(1, totalAfter - totalBefore);
  return Math.max(1, Math.min(12, cap,
    Math.floor(os.availableParallelism() * idle * 0.6),
    Math.floor(os.freemem() / 1_000_000_000)));
}
