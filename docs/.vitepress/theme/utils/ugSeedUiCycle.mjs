import { computed, ref, shallowRef, watch } from 'vue';
import { readWave, waveInput } from './ugSeedUi.mjs';

export const guestCounts = [1, 3, 5, 10];

function check(ok) {
  if (!ok) throw new RangeError('GUEST');
}

// A menu can vary only the borrowed slot. Order here means departure order,
// which can be different from both bay order and the planner's group ids.
function checkPartners(top, trip) {
  check(trip.slot === top.slot && trip.theme === top.theme && trip.dispatchOrder === top.dispatchOrder &&
    trip.fromFloor === top.fromFloor &&
    trip.borrowTier === top.borrowTier && trip.seedResult.n === top.seedResult.n &&
    trip.order.length === top.order.length && !!trip.loan === !!top.loan);
  top.order.forEach((key, i) => {
    if (key.startsWith('loan:')) check(trip.order[i].startsWith('loan:'));
    else check(key === trip.order[i] && JSON.stringify(top.bans[i]) === JSON.stringify(trip.bans[i]));
  });
}

export function readMenus(base, count, menus) {
  check(Array.isArray(menus) && menus.length === base.length);
  base.forEach((top, i) => {
    const list = menus[i];
    check(Array.isArray(list) && list.length <= (top.loan ? count : 0));
    const ids = new Set([top.loan?.id]);
    for (const trip of list) {
      checkPartners(top, trip);
      check(!ids.has(trip.loan.id));
      ids.add(trip.loan.id);
    }
  });
  return menus;
}

export function readSelection(request, state, selected, result) {
  const rows = readWave(request, state, result);
  check(rows.length === selected.length);
  selected.forEach((trip, i) => {
    const actual = result.trips[i];
    checkPartners(trip, actual);
    if (!trip.loan) return;
    check(trip.order.every((key, j) => key === actual.order[j]) &&
      trip.loanShinyBonus === actual.loanShinyBonus &&
      ['id','shiny','rank','level','owner','key','h'].every(k => trip.loan[k] === actual.loan[k]) &&
      JSON.stringify(trip.loan.up) === JSON.stringify(actual.loan.up) &&
      JSON.stringify(trip.bans) === JSON.stringify(actual.bans));
  });
  return rows;
}

export function useGuestCycle(props, { state, rows, valid, stopEstimate, resumeEstimate }) {
  const menus = shallowRef([]), selected = shallowRef([]);
  const phase = ref(''), switching = ref(-1);
  let proposal, job;
  const indices = computed(() => menus.value.map((list, i) => {
    const current = selected.value[i];
    if (current === proposal.base[i]) return 0;
    // A smaller menu never silently changes a team the player picked.
    const index = list.findIndex(trip => trip.loan.id === current.loan.id);
    return index < 0 ? -1 : index + 1;
  }));

  function interrupt() {
    const old = job;
    job = null;
    phase.value = '';
    switching.value = -1;
    old?.abort();
  }
  function clear() {
    interrupt();
    proposal = null;
    selected.value = menus.value = [];
  }
  function cancelChange() {
    if (!job || !valid()) return;
    interrupt();
    resumeEstimate();
  }
  function requestCycle(task, loanCycle) {
    const args = waveInput(proposal.request, state.value, task.signal, () => {});
    return props.runWave({ ...args, loanCycle });
  }

  async function prepare() {
    if (!proposal || !valid()) return;
    interrupt();
    menus.value = [];
    const { base } = proposal;
    const count = props.loanCount;
    if (!guestCounts.includes(count) || props.friendship == null || !base.some(t => t.loan))
      return resumeEstimate();
    stopEstimate(true);
    const task = job = new AbortController();
    phase.value = 'loading';
    try {
      const result = await requestCycle(task, { base, count });
      if (task !== job || !valid()) return;
      menus.value = readMenus(base, count, result.menus);
      phase.value = '';
    } catch {
      if (task === job) phase.value = 'failed';
    } finally {
      if (task === job) {
        job = null;
        resumeEstimate();
      }
    }
  }
  function begin(request, base) {
    proposal = { request, base };
    selected.value = base;
    prepare();
  }
  async function advance(i) {
    if (job || !menus.value[i]?.length || !valid()) return;
    const { request, base } = proposal;
    const next = menus.value[i][indices.value[i]] ?? base[i];
    const choice = selected.value.with(i, next);
    // Hide any finished range until commit. It still belongs to the old
    // rows if the user cancels or the worker rejects this selection.
    stopEstimate(true);
    const task = job = new AbortController();
    switching.value = i;
    phase.value = 'switching';
    try {
      const result = await requestCycle(task, { base, selected:choice });
      if (task !== job || !valid()) return;
      // Only commit once the complete new wave passes the same checks as
      // the main result. Changing an early guest can alter later drops.
      rows.value = readSelection(request, state.value, choice, result);
      stopEstimate();
      selected.value = choice;
      phase.value = '';
    } catch {
      if (task === job) phase.value = 'rejected';
    } finally {
      if (task === job) {
        job = null;
        switching.value = -1;
        resumeEstimate();
      }
    }
  }
  watch(() => props.loanCount, prepare, { flush:'post' });
  return { begin, clear, prepare, advance, cancelChange, phase, menus, indices, switching };
}
