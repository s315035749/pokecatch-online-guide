import { readFileSync } from 'node:fs';
import { withDexRelease } from '../../../../shared/capture-dex-101.mjs';
import { variantLineup } from '../../../../shared/challenge-recommendations.mjs';
import modes from '../../data/core-modes-0232.json';
import index from '../../data/pokemon-index.json';

type Mode = 'underground' | 'boss' | 'factory';
type Role = 'endgame' | 'battle' | 'gate';
interface Opponent {
  bossId: number;
  tiers: number[];
  shiny: boolean;
}
interface Form {
  id: number;
  name: string;
  modes: Mode[];
  elite: Opponent[];
}
interface Member {
  key: number;
  forms: Form[];
  role: Role;
  outside: boolean;
  note: string;
}
interface CorePools {
  version: string;
  members: Member[];
}
export declare const data: CorePools;

// Frozen at the ledger build. Use battle form IDs, not the current live teams:
// underground-daily-batches.profiles.allRobust.teams[].ids,
// bloc-boss-0232.teams[].{r0,r5}, candy-core.types[].{r0,r5}.ids.
const activities: Mode[] = ['underground', 'boss', 'factory'];

// Index the same Elite I–V squads as LegendaryChallengesView, at build time.
// The archive contains multiple lineups and builds per opponent and tier.
interface EliteSquad {
  ids: number[];
  variants: { winRate: number }[];
}
// An encounter contributes one boss per participating form, across all tiers and Shiny.
function opponentFor(form: Form, bossId: number): Opponent {
  const existing = form.elite.find(row => row.bossId === bossId);
  if (existing) return existing;
  const row: Opponent = { bossId, tiers: [], shiny: false };
  form.elite.push(row);
  return row;
}

interface ShinyBucket {
  captureUnion: boolean;
  squads: { ids: number[]; variants: { winRate: number; orderIds?: number[] }[] }[];
}
type EliteBucket = { squads: EliteSquad[] };
interface ChallengeArchive {
  buckets?: Record<string, EliteBucket>;
  bosses?: { foeId: number; elites?: Record<string, EliteBucket> }[];
}
function indexElite(file: string, forms: Map<number, Form>, shiny: Record<string, ShinyBucket>) {
  const release: ChallengeArchive = JSON.parse(readFileSync(file, 'utf8'));
  // Older challenge pages store their Elite squads under each boss.
  const buckets: Record<string, EliteBucket> = release.buckets ?? {};
  if (!release.buckets) {
    for (const boss of release.bosses ?? []) {
      for (const [tier, bucket] of Object.entries(boss.elites ?? {})) {
        buckets[`${boss.foeId}-${tier}`] = bucket;
      }
    }
  }
  if (!Object.keys(buckets).length) throw new Error('No Elite squads in ' + file);
  for (const [key, bucket] of Object.entries(buckets)) {
    const [bossId, tier] = key.split('-').map(Number);
    if (!(bossId in index) || ![1, 2, 3, 4, 5].includes(tier)) throw new Error('Invalid Elite challenge: ' + key);
    const participants = new Set<number>();
    for (const squad of bucket.squads) {
      if (squad.variants.some(v => v.winRate > 1 && v.winRate <= 100)) {
        for (const id of squad.ids) participants.add(id);
      }
    }
    for (const id of participants) {
      const form = forms.get(id);
      if (!form) continue;
      opponentFor(form, bossId).tiers.push(tier);
    }
  }
  // Match the challenge page's Shiny build eligibility, regardless of the party's own colors.
  for (const [key, bucket] of Object.entries(shiny)) {
    const bossId = Number(key);
    if (!(bossId in index)) throw new Error('Invalid Shiny target: ' + key);
    for (const squad of bucket.squads) {
      const eligible = squad.variants.some(v => v.winRate >= 80 &&
        (v.orderIds === undefined || variantLineup(squad.ids, v, bucket.captureUnion === true)));
      if (!eligible) continue;
      for (const id of squad.ids) {
        const form = forms.get(id);
        if (form) opponentFor(form, bossId).shiny = true;
      }
    }
  }
  for (const form of forms.values()) {
    form.elite.sort((a, b) => a.bossId - b.bossId);
    for (const row of form.elite) row.tiers.sort((a, b) => a - b);
  }
}

export default {
  watch: ['../../../guide/core-pokemon-pools.md', '../../data/legend-{challenges,elite-v1}.json',
    '../../data/capture-union-v1.json', '../../data/capture-dex-101.json'],
  load(files: string[]): CorePools {
    const file = files.find(f => f.endsWith('core-pokemon-pools.md'));
    const archive = files.find(f => f.endsWith('legend-elite-v1.json'))
      ?? files.find(f => f.endsWith('legend-challenges.json'));
    if (!file || !archive) throw new Error('Missing core roster or Elite archive');
    const ledger = readFileSync(file, 'utf8');
    if (!ledger.includes(`v${modes.version}`) || !ledger.includes(modes.build)) {
      throw new Error('The core pool ledger and the archived teams must use the same build.');
    }
    const byKey = new Map<number, Member>();
    const forms = new Map<number, Form>();
    let role: Role = 'endgame';
    for (const line of ledger.split(/\r?\n/)) {
      if (line.startsWith('### 实际出战')) role = 'battle';
      if (line.startsWith('### 只需持有')) role = 'gate';
      const match = /^\|\s*([^|]+?)\s*\|\s*#(\d+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/.exec(line.trim());
      if (!match) continue;
      const [, name, rawId, keyOrStart, note] = match;
      const id = Number(rawId);
      const key = role === 'endgame' ? Number(keyOrStart.slice(1)) : id;
      if (forms.has(id) || !(id in index) || !(key in index)) throw new Error(`Invalid core pool row: ${line}`);
      const uses = activities.filter(mode => modes[mode].includes(id));
      if ((role === 'endgame') !== Boolean(uses.length)) throw new Error(`Check core team usage: ${line}`);
      const member: Member = byKey.get(key) ?? {
        key, forms: [], role, outside: keyOrStart === '起始池外', note: role === 'endgame' ? '' : note
      };
      if (member.role !== role) throw new Error(`Overlapping core pools: #${key}`);
      const form: Form = { id, name, modes: uses, elite: [] };
      forms.set(id, form);
      member.forms.push(form);
      byKey.set(key, member);
    }
    const members = [...byKey.values()];
    const count = (role: Role) => members.filter(m => m.role === role).length;
    if (forms.size !== 100 || count('endgame') !== 72 || count('battle') !== 12 || count('gate') !== 12 ||
        activities.some(mode => modes[mode].some(id => !forms.has(id)))) {
      throw new Error('Review the published core pool: expected 100 forms across 72 + 12 + 12 members.');
    }
    const captures = files.find(f => f.endsWith('capture-union-v1.json'));
    const dexPatch = files.find(f => f.endsWith('capture-dex-101.json'));
    if (!captures || !dexPatch) throw new Error('Missing Shiny challenge data');
    const capture = withDexRelease(JSON.parse(readFileSync(captures, 'utf8')), JSON.parse(readFileSync(dexPatch, 'utf8')));
    indexElite(archive, forms, capture.shiny);
    return { version: modes.version, members };
  }
};
