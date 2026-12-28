import { SLOTS } from '../constants/theme';

// Target glucose ranges in mg/dL. `before` covers fasting, before-meal and 3 AM
// readings; `after` covers after-meal and custom-slot readings.
export const DEFAULT_TARGETS = {
  before: { low: 70, high: 140 },
  after: { low: 70, high: 140 },
};

// Readings outside these are always flagged as extreme, so targets stay within them.
export const TARGET_MIN = 50;
export const TARGET_MAX = 250;

const BEFORE_SLOTS = SLOTS.map((s) => s.name).filter((n) => n !== 'Custom' && !n.startsWith('After'));

export const isValidRange = (range) => {
  const low = Number(range?.low);
  const high = Number(range?.high);
  return low >= TARGET_MIN && high <= TARGET_MAX && low < high;
};

const cleanRange = (range, fallback) =>
  isValidRange(range) ? { low: Number(range.low), high: Number(range.high) } : fallback;

// Targets from the saved config; older configs and backups without any get the defaults.
export const getTargets = (config) => ({
  before: cleanRange(config?.targets?.before, DEFAULT_TARGETS.before),
  after: cleanRange(config?.targets?.after, DEFAULT_TARGETS.after),
});

export const targetForSlot = (targets, slot) => (BEFORE_SLOTS.includes(slot) ? targets.before : targets.after);

// 'low' | 'in' | 'high', or null when the entry has no usable reading.
export const classifyEntry = (entry, targets) => {
  if (entry.isExtremeLow) return 'low';
  if (entry.isExtremeHigh) return 'high';
  if (entry.reading === '' || entry.reading == null || isNaN(entry.reading)) return null;
  const value = Number(entry.reading);
  const { low, high } = targetForSlot(targets, entry.slot);
  if (value < low) return 'low';
  return value > high ? 'high' : 'in';
};
