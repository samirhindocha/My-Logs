import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, Modal, TextInput, TouchableOpacity, Alert } from 'react-native';
import { parseDDMMYYYY, formatDDMMYYYY } from '../utils/storage';

export const IMPORT_SOURCES = {
  mysugr: {
    key: 'mysugr',
    label: 'Import from AccuCheck',
    short: 'Acc',
    hint: 'mySugr "Export as CSV" file — uses Date, Time and Blood Sugar Measurement (mg/dL).',
  },
  freestyle: {
    key: 'freestyle',
    label: 'Import from FreeStyle',
    short: 'Free',
    hint: 'FreeStyle "Glucose Data" CSV — uses Device Timestamp and Strip Glucose mg/dL.',
  },
};

const PRESETS = [
  { key: '15d', label: '15 Days', days: 15 },
  { key: '1m', label: '1 Month', months: 1 },
  { key: '2m', label: '2 Months', months: 2 },
  { key: '3m', label: '3 Months', months: 3 },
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

const presetRange = (preset) => {
  if (preset.key === 'all') return { start: '', end: '' };
  const today = new Date();
  const start = new Date(today);
  if (preset.days) start.setDate(start.getDate() - preset.days);
  if (preset.months) start.setMonth(start.getMonth() - preset.months);
  return { start: formatDDMMYYYY(toLocalIso(start)), end: formatDDMMYYYY(toLocalIso(today)) };
};

// Minimal month-grid date picker, rendered inside the import card (pure JS, so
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

  return (
    <View>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>{title}</Text>
        <TouchableOpacity onPress={onCancel}>
          <Text style={styles.modalClose}>✕</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.calNav}>
        <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftMonth(-12)}>
          <Text style={styles.calNavText}>«</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftMonth(-1)}>
          <Text style={styles.calNavText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.calMonthLabel}>
          {MONTH_NAMES[month]} {year}
        </Text>
        <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftMonth(1)}>
          <Text style={styles.calNavText}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftMonth(12)}>
          <Text style={styles.calNavText}>»</Text>
        </TouchableOpacity>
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

export default function ImportModal({ visible, onClose, onImport }) {
  const [source, setSource] = useState('mysugr');
  const [preset, setPreset] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [calendarFor, setCalendarFor] = useState(null); // 'start' | 'end' | null

  useEffect(() => {
    if (!visible) return;
    setPreset('all');
    setStartDate('');
    setEndDate('');
    setCalendarFor(null);
  }, [visible]);

  const applyPreset = (p) => {
    const range = presetRange(p);
    setPreset(p.key);
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const handleChoose = () => {
    const start = startDate.trim() ? parseDDMMYYYY(startDate) : '';
    const end = endDate.trim() ? parseDDMMYYYY(endDate) : '';
    if (start === null || end === null) {
      Alert.alert('Invalid Date', 'Please enter dates in DD-MM-YYYY format, or leave them empty for no limit.');
      return;
    }
    if (start && end && start > end) {
      Alert.alert('Invalid Range', 'Start date must be on or before the end date.');
      return;
    }
    onImport(source, { start: start || null, end: end || null });
  };

  const rangeSummary = () => {
    if (!startDate.trim() && !endDate.trim()) return 'All records in the file will be imported.';
    if (!startDate.trim()) return `Records up to ${endDate} will be imported.`;
    if (!endDate.trim()) return `Records from ${startDate} onward will be imported.`;
    return `Records from ${startDate} to ${endDate} will be imported.`;
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          {calendarFor ? (
            <CalendarView
              title={calendarFor === 'start' ? 'Start Date' : 'End Date'}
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
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Import Readings</Text>
                <TouchableOpacity onPress={onClose}>
                  <Text style={styles.modalClose}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>Source</Text>
              <View style={styles.sourceRow}>
                {Object.values(IMPORT_SOURCES).map((s) => {
                  const active = source === s.key;
                  return (
                    <TouchableOpacity
                      key={s.key}
                      style={[styles.sourceBtn, active && (s.key === 'mysugr' ? styles.sourceAcc : styles.sourceFree)]}
                      onPress={() => setSource(s.key)}
                    >
                      <Text style={[styles.sourceText, active && styles.sourceTextActive]}>{s.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.hint}>{IMPORT_SOURCES[source].hint}</Text>

              <Text style={styles.fieldLabel}>Quick Range</Text>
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
                <View style={styles.dateCol}>
                  <Text style={styles.fieldLabel}>Start Date</Text>
                  <View style={styles.dateInputWrap}>
                    <TextInput
                      style={styles.dateInput}
                      value={startDate}
                      placeholder="DD-MM-YYYY"
                      keyboardType="numbers-and-punctuation"
                      onChangeText={(t) => {
                        setStartDate(t);
                        setPreset(null);
                      }}
                    />
                    <TouchableOpacity style={styles.calBtn} onPress={() => setCalendarFor('start')}>
                      <Text style={styles.calBtnText}>📅</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={styles.dateCol}>
                  <Text style={styles.fieldLabel}>End Date</Text>
                  <View style={styles.dateInputWrap}>
                    <TextInput
                      style={styles.dateInput}
                      value={endDate}
                      placeholder="DD-MM-YYYY"
                      keyboardType="numbers-and-punctuation"
                      onChangeText={(t) => {
                        setEndDate(t);
                        setPreset(null);
                      }}
                    />
                    <TouchableOpacity style={styles.calBtn} onPress={() => setCalendarFor('end')}>
                      <Text style={styles.calBtnText}>📅</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              <Text style={styles.rangeSummary}>{rangeSummary()}</Text>

              <TouchableOpacity
                style={[styles.importBtn, source === 'mysugr' ? styles.sourceAcc : styles.sourceFree]}
                onPress={handleChoose}
              >
                <Text style={styles.importBtnText}>Choose {IMPORT_SOURCES[source].short} CSV File</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const ACC_COLOR = '#0D6E5E';
const FREE_COLOR = '#D97706';

const styles = StyleSheet.create({
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(20,32,28,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, backgroundColor: '#FBF9F4', borderRadius: 24, padding: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#14201C' },
  modalClose: { fontSize: 18, fontWeight: '700', color: '#8B9A94' },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: '#8B9A94', textTransform: 'uppercase', marginBottom: 6 },

  sourceRow: { flexDirection: 'row', gap: 8 },
  sourceBtn: { flex: 1, paddingVertical: 12, borderRadius: 14, backgroundColor: '#F0EDE5', alignItems: 'center' },
  sourceAcc: { backgroundColor: ACC_COLOR },
  sourceFree: { backgroundColor: FREE_COLOR },
  sourceText: { fontSize: 13, fontWeight: '700', color: '#3D4C47' },
  sourceTextActive: { color: '#fff' },
  hint: { fontSize: 11, color: '#6B7A75', marginTop: 6, marginBottom: 14 },

  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  presetChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: '#F0EDE5' },
  presetChipActive: { backgroundColor: '#14201C' },
  presetText: { fontSize: 12, fontWeight: '700', color: '#3D4C47' },
  presetTextActive: { color: '#fff' },

  dateRow: { flexDirection: 'row', gap: 10 },
  dateCol: { flex: 1 },
  dateInputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(20,32,28,0.15)', borderRadius: 12 },
  dateInput: { flex: 1, paddingHorizontal: 10, paddingVertical: 9, fontSize: 13, fontWeight: '600', color: '#14201C' },
  calBtn: { paddingHorizontal: 8, paddingVertical: 8 },
  calBtnText: { fontSize: 15 },
  rangeSummary: { fontSize: 11.5, color: '#3D4C47', marginTop: 10, marginBottom: 14 },

  importBtn: { height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  importBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  calNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  calNavBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: '#F0EDE5' },
  calNavText: { fontSize: 16, fontWeight: '800', color: '#3D4C47' },
  calMonthLabel: { flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '800', color: '#14201C' },
  calRow: { flexDirection: 'row' },
  calWeekday: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '700', color: '#8B9A94', paddingVertical: 4 },
  calCell: { flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 10, margin: 1 },
  calCellToday: { borderWidth: 1, borderColor: ACC_COLOR },
  calCellSelected: { backgroundColor: ACC_COLOR },
  calDayText: { fontSize: 13, fontWeight: '600', color: '#14201C' },
  calDayTextSelected: { color: '#fff', fontWeight: '800' },
  calTodayBtn: { marginTop: 10, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, backgroundColor: '#F0EDE5' },
  calTodayText: { fontSize: 12.5, fontWeight: '700', color: '#3D4C47' },
});
