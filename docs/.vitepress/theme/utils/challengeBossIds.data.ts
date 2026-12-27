import { readFileSync } from 'node:fs';

export declare const data: number[];

// The Quick Pokédex only needs to know which species have a guide.
export default {
  watch: ['../../data/legend-challenges.json'],
  load([file]: string[]) {
    const { bosses } = JSON.parse(readFileSync(file, 'utf8'));
    return bosses.map((boss: { foeId: number }) => boss.foeId);
  }
};
