import { SLOTS } from '../constants/theme';
import { classifyEntry } from './targets';

const CORE_SLOT_NAMES = SLOTS.filter((s) => s.name !== 'Custom').map((s) => s.name);

export const MIN_READINGS = 5; // fewer than this in the period is too little to describe
const MIN_HIGH_DAYS = 3;
const HIGH_SHARE = 0.5;
const MIN_LOWS_IN_SLOT = 2;
const GOOD_SHARE = 0.8;
const MIN_CHANGE = 15; // mg/dL
const MAX_INSIGHTS = 5;

const shiftIso = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const average = (list) => {
  const values = list
    .filter((e) => e.reading !== '' && e.reading != null && !isNaN(e.reading))
    .map((e) => Number(e.reading));
  return { count: values.length, avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null };
};

// Describes patterns in the readings from `cutoff` (ISO date) onwards, most important
// first: lows, frequent highs, change since the previous `days` days, then what's going
// well. Only describes what was logged; it never suggests a dose.
// Returns { enoughData, insights: [{ key, type: 'low'|'high'|'change'|'good', title, detail }] }.
export const buildInsights = (entries, targets, { cutoff, days }) => {
  const visible = entries
    .filter((e) => !e.hidden)
    .map((e) => ({ ...e, level: classifyEntry(e, targets) }))
    .filter((e) => e.level);
  const current = visible.filter((e) => e.date >= cutoff);
  const previousCutoff = shiftIso(cutoff, -days);
  const previous = visible.filter((e) => e.date >= previousCutoff && e.date < cutoff);

  const lows = [];
  const highs = [];
  const changes = [];
  const good = [];
  let otherLows = current.filter((e) => e.level === 'low');

  CORE_SLOT_NAMES.forEach((slot) => {
    const list = current.filter((e) => e.slot === slot);
    if (!list.length) return;

    const slotLows = list.filter((e) => e.level === 'low');
    if (slotLows.length >= MIN_LOWS_IN_SLOT) {
      otherLows = otherLows.filter((e) => e.slot !== slot);
      lows.push({
        key: `low-${slot}`,
        type: 'low',
        weight: slotLows.length,
        title: `${slot}: ${slotLows.length} low readings`,
        detail: `Below target in ${slotLows.length} of ${plural(list.length, 'reading')}.`,
      });
    }

    // Days rather than readings, so several readings in one day count once.
    const loggedDays = new Set(list.map((e) => e.date)).size;
    const highDays = new Set(list.filter((e) => e.level === 'high').map((e) => e.date)).size;
    if (highDays >= MIN_HIGH_DAYS && highDays / loggedDays >= HIGH_SHARE) {
      highs.push({
        key: `high-${slot}`,
        type: 'high',
        weight: highDays / loggedDays,
        title: `${slot} is often high`,
        detail: `Above target on ${highDays} of ${plural(loggedDays, 'day')} logged.`,
      });
    }

    const now = average(list);
    const before = average(previous.filter((e) => e.slot === slot));
    if (now.count >= MIN_READINGS && before.count >= MIN_READINGS) {
      const diff = Math.round(now.avg) - Math.round(before.avg);
      if (Math.abs(diff) >= MIN_CHANGE) {
        changes.push({
          key: `change-${slot}`,
          type: 'change',
          weight: Math.abs(diff),
          title: `${slot} average is ${diff > 0 ? 'up' : 'down'} ${Math.abs(diff)} mg/dL`,
          detail: `${Math.round(now.avg)} now, ${Math.round(before.avg)} in the ${days} days before.`,
        });
      }
    }

    const inRange = list.filter((e) => e.level === 'in').length;
    if (list.length >= MIN_READINGS && inRange / list.length >= GOOD_SHARE) {
      good.push({
        key: `good-${slot}`,
        type: 'good',
        weight: inRange / list.length,
        title: `${slot} is mostly in range`,
        detail: `In range for ${inRange} of ${list.length} readings.`,
      });
    }
  });

  // Lows are never left out, even when they don't form a pattern in one slot.
  if (otherLows.length) {
    const slots = Array.from(new Set(otherLows.map((e) => e.slot)));
    lows.push({
      key: 'low-other',
      type: 'low',
      weight: 0,
      title: lows.length
        ? `${plural(otherLows.length, 'other low reading')}`
        : `${plural(otherLows.length, 'low reading')}`,
      detail: `Below target at: ${slots.join(', ')}.`,
    });
  }

  const byWeight = (a, b) => b.weight - a.weight;
  const lowCards = lows.sort(byWeight);
  const rest = [...highs.sort(byWeight), ...changes.sort(byWeight).slice(0, 1), ...good.sort(byWeight).slice(0, 1)];
  const insights = [...lowCards, ...rest.slice(0, Math.max(0, MAX_INSIGHTS - lowCards.length))];

  return { enoughData: current.length >= MIN_READINGS, insights };
};
