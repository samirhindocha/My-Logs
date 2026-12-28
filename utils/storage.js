import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEY } from '../constants/theme';
import { DEFAULT_TARGETS } from './targets';

export const getStoredEntries = async () => {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch (err) {
    console.error('Storage read error', err);
    return [];
  }
};

export const saveStoredEntries = async (data) => {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Storage write error', err);
  }
};

// The dose a new reading starts from: the entry with the latest date that has a morning
// or evening dose. Can't rely on list order alone, since imports and back-dated readings
// are also added to the front; on the same date the most recently added one wins.
export const findLatestDoseEntry = (entries = []) =>
  entries.reduce((latest, e) => ((e.am || e.pm) && (!latest || e.date > latest.date) ? e : latest), null);

export const formatDateHeader = (dateStr) => {
  if (!dateStr) return '';
  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  
  if (dateStr === today) return 'Today';
  if (dateStr === yesterday) return 'Yesterday';
  
  const parts = dateStr.split('-');
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
};

// User-facing manual date entry is DD-MM-YYYY; internally entries/config are
// keyed by ISO YYYY-MM-DD strings, so these convert at the input boundary.
export const parseDDMMYYYY = (str) => {
  const match = String(str ?? '').trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return `${yyyy}-${mm}-${dd}`;
};

export const formatDDMMYYYY = (isoStr) => {
  if (!isoStr) return '';
  const parts = isoStr.split('-');
  if (parts.length !== 3) return '';
  const [year, month, day] = parts;
  return `${day}-${month}-${year}`;
};

export const formatDateDisplay = (dateObj) => {
  if (!dateObj) return '';
  const today = new Date();
  const isToday =
    dateObj.getDate() === today.getDate() &&
    dateObj.getMonth() === today.getMonth() &&
    dateObj.getFullYear() === today.getFullYear();

  const formatted = dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return isToday ? `Today · ${formatted}` : formatted;
};

// Automatic numerical + boolean flag threshold evaluation. `range` is the slot's
// target ({ low, high }, see utils/targets.js).
export const getReadingStatus = (value, isExtremeLow, isExtremeHigh, range = DEFAULT_TARGETS.before) => {
  if (isExtremeLow) {
    return { text: 'EXTREME LOW', color: '#1E3A8A', bg: '#D6E2FF' };
  }
  if (isExtremeHigh) {
    return { text: 'EXTREME HIGH', color: '#9A3412', bg: '#FBD9C4' };
  }
  if (!value || isNaN(value)) {
    return { text: 'ENTER A VALUE', color: '#5B6472', bg: '#EEF1F0' };
  }

  const num = parseFloat(value);
  if (num < 50) {
    return { text: 'EXTREME LOW', color: '#1E3A8A', bg: '#D6E2FF' };
  }
  if (num < range.low) {
    return { text: 'LOW', color: '#1D4ED8', bg: '#E0E9FD' };
  }
  if (num > 250) {
    return { text: 'EXTREME HIGH', color: '#9A3412', bg: '#FBD9C4' };
  }
  if (num > range.high) {
    return { text: 'HIGH', color: '#C2410C', bg: '#FDEBDD' };
  }

  return { text: 'IN RANGE', color: '#0B7A66', bg: '#DFF1EC' };
};