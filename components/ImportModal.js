import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, Modal, TextInput, TouchableOpacity, Alert, Pressable, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { COLORS } from '../constants/theme';
import { parseDDMMYYYY, formatDDMMYYYY } from '../utils/storage';

export const IMPORT_SOURCES = {
  mysugr: {
    key: 'mysugr',
    label: 'Import from AccuCheck',
    short: 'Acc',
    letter: 'A',
    color: COLORS.acc,
    caption: 'mySugr CSV export',
    hint: 'Uses Date, Time and Blood Sugar Measurement (mg/dL).',
  },
  freestyle: {
    key: 'freestyle',
    label: 'Import from FreeStyle',
    short: 'Free',
    letter: 'F',
    color: COLORS.free,
    caption: 'FreeStyle Glucose Data CSV',
    hint: 'Uses Device Timestamp and Strip Glucose mg/dL.',
  },
};

const PRESETS = [
  { key: '15d', label: '15 days', days: 15 },
  { key: '1m', label: '1 month', months: 1 },
  { key: '2m', label: '2 months', months: 2 },
  { key: '3m', label: '3 months', months: 3 },
  { key: 'all', label: 'All' },
];

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Local-time ISO date (toISOString() is UTC and can be a day off near midnight).
const toLocalIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// 1733737320000 -> "9 Dec, 10:42"
const formatWhen = (ms) => {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Turns the two DD-MM-YYYY fields into { range: { start, end } } (ISO, either
// may be null for no limit) or { error } describing what's wrong.
const resolveRange = (startText, endText) => {
  const start = startText.trim() ? parseDDMMYYYY(startText) : '';
  const end = endText.trim() ? parseDDMMYYYY(endText) : '';
  if (start === null || end === null) {
    return { error: 'Enter dates as DD-MM-YYYY, or leave them empty for no limit.' };
  }
  if (start && end && start > end) return { error: 'Start date must be on or before the end date.' };
  return { range: { start: start || null, end: end || null } };
};

const presetRange = (preset) => {
  if (preset.key === 'all') return { start: '', end: '' };
  const today = new Date();
  const start = new Date(today);
  if (preset.days) start.setDate(start.getDate() - preset.days);
  if (preset.months) start.setMonth(start.getMonth() - preset.months);
  return { start: formatDDMMYYYY(toLocalIso(start)), end: formatDDMMYYYY(toLocalIso(today)) };
};

// Minimal month-grid date picker, rendered inside the import sheet (pure JS, so
// no native date-picker module / dev-client rebuild is needed).
function CalendarView({ title, initialIso, onPick, onCancel }) {
  const base = initialIso ? new Date(`${initialIso}T00:00:00`) : new Date();
  const [year, setYear] = useState(base.getFullYear());
  const [month, setMonth] = useState(base.getMonth());
  const todayIso = toLocalIso(new Date());

  const shiftMonth = (delta) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const NavBtn = ({ icon, delta, label }) => (
    <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftMonth(delta)} accessibilityLabel={label}>
      <Feather name={icon} size={18} color={COLORS.ink} />
    </TouchableOpacity>
  );

  return (
    <View>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <TouchableOpacity style={styles.closeBtn} onPress={onCancel} accessibilityLabel="Back">
          <Feather name="x" size={18} color={COLORS.ink} />
        </TouchableOpacity>
      </View>

      <View style={styles.calNav}>
        <NavBtn icon="chevrons-left" delta={-12} label="Previous year" />
        <NavBtn icon="chevron-left" delta={-1} label="Previous month" />
        <Text style={styles.calMonthLabel}>
          {MONTH_NAMES[month]} {year}
        </Text>
        <NavBtn icon="chevron-right" delta={1} label="Next month" />
        <NavBtn icon="chevrons-right" delta={12} label="Next year" />
      </View>

      <View style={styles.calRow}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} style={styles.calWeekday}>{w}</Text>
        ))}
      </View>

      {Array.from({ length: cells.length / 7 }).map((_, rowIdx) => (
        <View key={rowIdx} style={styles.calRow}>
          {cells.slice(rowIdx * 7, rowIdx * 7 + 7).map((day, i) => {
            if (!day) return <View key={i} style={styles.calCell} />;
            const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const selected = iso === initialIso;
            const isToday = iso === todayIso;
            return (
              <TouchableOpacity
                key={i}
                style={[styles.calCell, isToday && styles.calCellToday, selected && styles.calCellSelected]}
                onPress={() => onPick(iso)}
              >
                <Text style={[styles.calDayText, selected && styles.calDayTextSelected]}>{day}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ))}

      <TouchableOpacity style={styles.calTodayBtn} onPress={() => onPick(todayIso)}>
        <Text style={styles.calTodayText}>Today</Text>
      </TouchableOpacity>
    </View>
  );
}

// Import flow: pick source + date range -> choose a CSV file -> review what
// will be added -> confirm with the final "Import" button. Picking a file
// saves nothing; the preview updates live if the source or range changes.
export default function ImportModal({
  visible,
  onClose,
  analyzeImport,
  onConfirmImport,
  lastImport = null,
  onUndoLastImport,
}) {
  const [source, setSource] = useState('mysugr');
  const [preset, setPreset] = useState('15d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [calendarFor, setCalendarFor] = useState(null); // 'start' | 'end' | null
  const [pickedFile, setPickedFile] = useState(null); // { name, text }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const defaultPreset = PRESETS.find((p) => p.key === '15d');
    const range = presetRange(defaultPreset);
    setPreset(defaultPreset.key);
    setStartDate(range.start);
    setEndDate(range.end);
    setCalendarFor(null);
    setPickedFile(null);
    setBusy(false);
  }, [visible]);

  const applyPreset = (p) => {
    const range = presetRange(p);
    setPreset(p.key);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const { range, error: rangeError } = resolveRange(startDate, endDate);

  // What the confirm button would import, recomputed whenever the file,
  // source or range changes.
  const preview = useMemo(() => {
    if (!pickedFile || !range) return null;
    try {
      return analyzeImport(source, range, pickedFile.text);
    } catch (err) {
      console.warn('Import preview error:', err);
      return { entries: [], duplicates: 0, outOfRange: 0, skipped: 0, failed: true };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedFile, source, range?.start, range?.end, analyzeImport]);

  const handlePickFile = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (picked.canceled || !picked.assets || !picked.assets.length) return;
      const asset = picked.assets[0];
      setBusy(true);
      const text = await new File(asset.uri).text();
      setPickedFile({ name: asset.name || 'Selected file', text });
    } catch (err) {
      console.warn('CSV pick error:', err);
      Alert.alert('Could Not Open File', 'That file could not be read. Pick a CSV export and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview || !preview.entries.length || busy) return;
    setBusy(true);
    try {
      await onConfirmImport(source, preview);
    } finally {
      setBusy(false);
    }
  };

  const rangeSummary = () => {
    if (!startDate.trim() && !endDate.trim()) return 'All records in the file will be imported.';
    if (!startDate.trim()) return `Records up to ${endDate} will be imported.`;
    if (!endDate.trim()) return `Records from ${startDate} onward will be imported.`;
    return `Records from ${startDate} to ${endDate} will be imported. Ones already in your log are skipped.`;
  };

  const DateField = ({ id, label, value, onChange }) => (
    <View style={styles.dateCol}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.dateInputWrap}>
        <TextInput
          style={styles.dateInput}
          value={value}
          placeholder="DD-MM-YYYY"
          placeholderTextColor={COLORS.placeholder}
          keyboardType="numbers-and-punctuation"
          onChangeText={(t) => {
            onChange(t);
            setPreset(null);
          }}
        />
        <TouchableOpacity style={styles.calBtn} onPress={() => setCalendarFor(id)} accessibilityLabel={`Pick ${label.toLowerCase()}`}>
          <Feather name="calendar" size={18} color={COLORS.accent} />
        </TouchableOpacity>
      </View>
    </View>
  );

  const current = IMPORT_SOURCES[source];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {calendarFor ? (
            <CalendarView
              title={calendarFor === 'start' ? 'Start date' : 'End date'}
              initialIso={parseDDMMYYYY(calendarFor === 'start' ? startDate : endDate)}
              onCancel={() => setCalendarFor(null)}
              onPick={(iso) => {
                if (calendarFor === 'start') setStartDate(formatDDMMYYYY(iso));
                else setEndDate(formatDDMMYYYY(iso));
                setPreset(null);
                setCalendarFor(null);
              }}
            />
          ) : (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>Import readings</Text>
                <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
                  <Feather name="x" size={18} color={COLORS.ink} />
                </TouchableOpacity>
              </View>

              {lastImport && (
                <View style={styles.undoRow}>
                  <Feather name="rotate-ccw" size={16} color={COLORS.muted} />
                  <View style={styles.undoTextCol}>
                    <Text style={styles.undoTitle}>
                      Last import: {plural(lastImport.count, 'reading')} from {IMPORT_SOURCES[lastImport.source]?.short || 'CSV'}
                    </Text>
                    <Text style={styles.undoSub}>{formatWhen(lastImport.at)}</Text>
                  </View>
                  <TouchableOpacity style={styles.undoBtn} onPress={onUndoLastImport}>
                    <Text style={styles.undoBtnText}>Undo</Text>
                  </TouchableOpacity>
                </View>
              )}

              <Text style={styles.fieldLabel}>Source</Text>
              <View style={styles.sourceRow}>
                {Object.values(IMPORT_SOURCES).map((s) => {
                  const active = source === s.key;
                  return (
                    <TouchableOpacity
                      key={s.key}
                      style={[styles.sourceCard, active && { borderColor: s.color, borderWidth: 2, backgroundColor: COLORS.bg }]}
                      onPress={() => setSource(s.key)}
                      accessibilityState={{ selected: active }}
                    >
                      <View style={[styles.sourceLetter, { backgroundColor: s.color }]}>
                        <Text style={styles.sourceLetterText}>{s.letter}</Text>
                      </View>
                      <Text style={styles.sourceTitle}>{s.label}</Text>
                      <Text style={styles.sourceCaption}>{s.caption}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.hint}>{current.hint}</Text>

              <Text style={styles.fieldLabel}>Quick range</Text>
              <View style={styles.presetRow}>
                {PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.key}
                    style={[styles.presetChip, preset === p.key && styles.presetChipActive]}
                    onPress={() => applyPreset(p)}
                  >
                    <Text style={[styles.presetText, preset === p.key && styles.presetTextActive]}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.dateRow}>
                {DateField({ id: 'start', label: 'Start date', value: startDate, onChange: setStartDate })}
                {DateField({ id: 'end', label: 'End date', value: endDate, onChange: setEndDate })}
              </View>

              <Text style={[styles.rangeSummary, rangeError && styles.rangeError]}>
                {rangeError || rangeSummary()}
              </Text>

              {!pickedFile ? (
                <TouchableOpacity
                  style={[styles.importBtn, { backgroundColor: current.color }, busy && styles.btnDisabled]}
                  onPress={handlePickFile}
                  disabled={busy}
                >
                  <Feather name="file-text" size={19} color={COLORS.onAccent} />
                  <Text style={styles.importBtnText}>{busy ? 'Reading file…' : `Choose ${current.short} CSV file`}</Text>
                </TouchableOpacity>
              ) : (
                <>
                  {/* Step 2: the picked file and what importing it will do */}
                  <View style={styles.fileCard}>
                    <View style={styles.fileRow}>
                      <View style={[styles.fileIcon, { backgroundColor: current.color }]}>
                        <Feather name="file-text" size={16} color={COLORS.onAccent} />
                      </View>
                      <Text style={styles.fileName} numberOfLines={1}>{pickedFile.name}</Text>
                      <TouchableOpacity onPress={handlePickFile} disabled={busy} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Text style={styles.fileChange}>Change</Text>
                      </TouchableOpacity>
                    </View>

                    {!preview ? (
                      <Text style={styles.previewMuted}>Fix the dates above to see what will be imported.</Text>
                    ) : preview.failed ? (
                      <Text style={styles.previewWarn}>This file could not be read as a {current.short} CSV export.</Text>
                    ) : (
                      <View style={styles.previewList}>
                        <View style={styles.previewLine}>
                          <View style={[styles.previewDot, { backgroundColor: COLORS.accent }]} />
                          <Text style={styles.previewStrong}>{plural(preview.entries.length, 'new reading')} to import</Text>
                        </View>
                        {preview.duplicates > 0 && (
                          <View style={styles.previewLine}>
                            <View style={[styles.previewDot, { backgroundColor: COLORS.placeholder }]} />
                            <Text style={styles.previewText}>{preview.duplicates} already in your log (skipped)</Text>
                          </View>
                        )}
                        {preview.outOfRange > 0 && (
                          <View style={styles.previewLine}>
                            <View style={[styles.previewDot, { backgroundColor: COLORS.placeholder }]} />
                            <Text style={styles.previewText}>{preview.outOfRange} outside the date range (skipped)</Text>
                          </View>
                        )}
                        {preview.skipped > 0 && (
                          <View style={styles.previewLine}>
                            <View style={[styles.previewDot, { backgroundColor: COLORS.high }]} />
                            <Text style={styles.previewText}>{plural(preview.skipped, 'row')} could not be read</Text>
                          </View>
                        )}
                        {preview.entries.length === 0 && preview.duplicates === 0 && preview.outOfRange === 0 && (
                          <Text style={styles.previewWarn}>
                            No readings found. Make sure this is a {current.short} CSV export, or switch the source above.
                          </Text>
                        )}
                      </View>
                    )}
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.importBtn,
                      { backgroundColor: current.color },
                      (!preview || !preview.entries.length || busy) && styles.btnDisabled,
                    ]}
                    onPress={handleConfirm}
                    disabled={!preview || !preview.entries.length || busy}
                  >
                    <Feather name="check" size={19} color={COLORS.onAccent} />
                    <Text style={styles.importBtnText}>
                      {busy
                        ? 'Importing…'
                        : preview && preview.entries.length
                        ? `Import ${plural(preview.entries.length, 'reading')}`
                        : 'Nothing to import'}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: COLORS.scrim, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D5DBD9', marginBottom: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 20, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.3 },
  closeBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.chip, alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.muted, marginBottom: 8 },

  sourceRow: { flexDirection: 'row', gap: 10 },
  sourceCard: { flex: 1, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, padding: 12, gap: 6 },
  sourceLetter: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sourceLetterText: { color: COLORS.onAccent, fontSize: 14, fontWeight: '800' },
  sourceTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  sourceCaption: { fontSize: 11.5, fontWeight: '500', color: COLORS.muted, lineHeight: 15 },
  hint: { fontSize: 11.5, color: COLORS.muted, marginTop: 8, marginBottom: 14 },

  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  presetChip: { height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, justifyContent: 'center' },
  presetChipActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  presetText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  presetTextActive: { color: COLORS.onAccent },

  dateRow: { flexDirection: 'row', gap: 10 },
  dateCol: { flex: 1 },
  dateInputWrap: { flexDirection: 'row', alignItems: 'center', height: 48, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingLeft: 12, paddingRight: 2 },
  dateInput: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '600', color: COLORS.ink, paddingVertical: 0 },
  calBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  rangeSummary: { fontSize: 12.5, color: COLORS.muted, marginTop: 12, marginBottom: 16, lineHeight: 17 },

  rangeError: { color: COLORS.danger, fontWeight: '600' },
  btnDisabled: { opacity: 0.45 },

  undoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.bg, borderRadius: 16, paddingVertical: 8, paddingLeft: 12, paddingRight: 6, marginBottom: 14 },
  undoTextCol: { flex: 1 },
  undoTitle: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  undoSub: { fontSize: 11.5, fontWeight: '500', color: COLORS.muted, marginTop: 1 },
  undoBtn: { height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, justifyContent: 'center' },
  undoBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.danger },

  fileCard: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, padding: 12, marginBottom: 14, gap: 10 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fileIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  fileName: { flex: 1, fontSize: 14, fontWeight: '700', color: COLORS.ink },
  fileChange: { fontSize: 13, fontWeight: '700', color: COLORS.accent },
  previewList: { gap: 6 },
  previewLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  previewDot: { width: 8, height: 8, borderRadius: 4 },
  previewStrong: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  previewText: { fontSize: 13, fontWeight: '500', color: COLORS.muted },
  previewMuted: { fontSize: 12.5, color: COLORS.muted },
  previewWarn: { fontSize: 12.5, fontWeight: '600', color: COLORS.high, lineHeight: 17 },

  importBtn: { height: 56, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  importBtnText: { color: COLORS.onAccent, fontWeight: '700', fontSize: 16 },

  calNav: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  calNavBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: COLORS.chip, alignItems: 'center', justifyContent: 'center' },
  calMonthLabel: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '800', color: COLORS.ink },
  calRow: { flexDirection: 'row' },
  calWeekday: { flex: 1, textAlign: 'center', fontSize: 11.5, fontWeight: '700', color: COLORS.muted, paddingVertical: 6 },
  calCell: { flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12, margin: 1 },
  calCellToday: { borderWidth: 1.5, borderColor: COLORS.accent },
  calCellSelected: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  calDayText: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  calDayTextSelected: { color: COLORS.onAccent, fontWeight: '800' },
  calTodayBtn: { marginTop: 12, alignSelf: 'center', height: 40, paddingHorizontal: 18, borderRadius: 12, backgroundColor: COLORS.chip, justifyContent: 'center' },
  calTodayText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
});
