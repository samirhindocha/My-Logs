// Imports a FreeStyle (LibreView "Glucose Data") CSV export into this app's
// entry format.
//
// File shape: an optional metadata line ("Glucose Data,Generated on,...") comes
// first, then a header row with columns like "Device Timestamp", "Record Type"
// and "Strip Glucose mg/dL". Only finger-stick strip readings are imported:
// the reading comes from "Strip Glucose mg/dL" and the date/time from
// "Device Timestamp" (DD-MM-YYYY HH:MM). Rows without a strip value (sensor
// history/scans, insulin, notes, blank padding rows) are ignored.
//
// Like the mySugr import, the meal slot is a best-effort guess from time of day.
import {
  DEFAULT_SLOT_TIME_WINDOWS,
  parseCsv,
  guessSlotFromMinutes,
  resolveBucketDate,
  isInDateRange,
} from './mySugrImport';

// "22-01-2021 09:29" (also "/" or "." separators, optional seconds, optional
// AM/PM) -> { date: "2021-01-22", display: "9:29 AM", totalMinutes: 569 }.
// Parsed manually (no Date object) so a device timezone can't shift the day.
const parseDeviceTimestamp = (str) => {
  const match = (str || '')
    .trim()
    .match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;
  const [, dd, mm, yyyy, hh, min, periodRaw] = match;
  const day = parseInt(dd, 10);
  const month = parseInt(mm, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  let hour24 = parseInt(hh, 10);
  const minute = parseInt(min, 10);
  if (periodRaw) {
    hour24 = (hour24 % 12) + (periodRaw.toUpperCase() === 'PM' ? 12 : 0);
  }
  if (hour24 > 23 || minute > 59) return null;

  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return {
    date: `${yyyy}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    display: `${hour12}:${min} ${period}`,
    totalMinutes: hour24 * 60 + minute,
  };
};

// Same return shape as parseMySugrCsv: { entries, skipped, outOfRange }.
export const parseFreeStyleCsv = (csvText, slotTimeWindows = DEFAULT_SLOT_TIME_WINDOWS, range = null) => {
  const rows = parseCsv(csvText || '');

  // The header isn't always the first row (LibreView puts a metadata line above it).
  const headerRowIndex = rows.findIndex((r) => r.some((h) => h.trim().toLowerCase() === 'device timestamp'));
  if (headerRowIndex === -1) return { entries: [], skipped: 0, outOfRange: 0 };

  const header = rows[headerRowIndex].map((h) => h.trim().toLowerCase());
  const timestampCol = header.indexOf('device timestamp');
  const readingCol = header.indexOf('strip glucose mg/dl');
  const noteCol = header.indexOf('notes');
  if (readingCol === -1) return { entries: [], skipped: 0, outOfRange: 0 };

  const entries = [];
  let skipped = 0;
  let outOfRange = 0;

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const cols = rows[r];
    const rawReading = (cols[readingCol] || '').trim();
    if (!rawReading) continue; // not a strip reading (or a blank padding row)

    const reading = parseFloat(rawReading);
    const ts = parseDeviceTimestamp(cols[timestampCol]);
    if (isNaN(reading) || !ts) {
      skipped++;
      continue;
    }

    const slot = guessSlotFromMinutes(ts.totalMinutes, slotTimeWindows);
    const { bucketDate, rolledFromNextDay } = resolveBucketDate(ts.date, ts.totalMinutes, slot, slotTimeWindows);

    if (!isInDateRange(bucketDate, range)) {
      outOfRange++;
      continue;
    }

    const rawNote = noteCol >= 0 ? (cols[noteCol] || '').trim() : '';

    entries.push({
      date: bucketDate,
      time: ts.display,
      slot,
      rolledFromNextDay,
      reading,
      isExtremeLow: reading < 50,
      isExtremeHigh: reading > 250,
      am: '',
      pm: '',
      extra: '',
      note: rawNote ? rawNote : null,
      hidden: false,
      source: 'freestyle',
    });
  }

  return { entries, skipped, outOfRange };
};
