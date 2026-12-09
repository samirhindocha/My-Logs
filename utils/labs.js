// Lab HbA1c results and weight measurements, kept apart from glucose readings.
// Record: { id, type: 'hba1c' | 'weight', date: 'YYYY-MM-DD', value: number, note: string|null }
import AsyncStorage from '@react-native-async-storage/async-storage';

export const LAB_RECORDS_KEY = '@my_logs_lab_records_v1';

export const LAB_TYPES = {
  hba1c: { label: 'HbA1c', unit: '%', min: 3, max: 20, decimals: 1, placeholder: '6.8' },
  weight: { label: 'Weight', unit: 'kg', min: 20, max: 300, decimals: 1, placeholder: '72.5' },
};

export const loadLabRecords = async () => {
  try {
    const raw = await AsyncStorage.getItem(LAB_RECORDS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.warn('Could not read lab records:', err);
    return [];
  }
};

export const saveLabRecords = (list) => AsyncStorage.setItem(LAB_RECORDS_KEY, JSON.stringify(list));

// Newest first; same-day records keep the one added last on top.
export const sortLabRecords = (list) =>
  [...list].sort((a, b) => (a.date === b.date ? (b.id > a.id ? 1 : -1) : b.date.localeCompare(a.date)));

export const recordsOfType = (records, type) => sortLabRecords(records.filter((r) => r.type === type));

// Estimated HbA1c (ADAG) from the readings in the 90 days up to `isoDate`, so
// a lab result can be compared with what the meter readings suggested.
// Returns { value, count } or null when there are too few readings to say.
export const estimateA1cBefore = (entries, isoDate, minReadings = 10) => {
  const end = new Date(`${isoDate}T00:00:00`);
  const start = new Date(end);
  start.setDate(start.getDate() - 90);
  const startIso = start.toISOString().split('T')[0];
  const values = entries
    .filter(
      (e) =>
        !e.hidden &&
        !e.isExtremeLow &&
        !e.isExtremeHigh &&
        e.reading !== '' &&
        e.reading != null &&
        !isNaN(e.reading) &&
        e.date >= startIso &&
        e.date <= isoDate
    )
    .map((e) => Number(e.reading));
  if (values.length < minReadings) return null;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return { value: Math.round(((avg + 46.7) / 28.7) * 10) / 10, count: values.length };
};
