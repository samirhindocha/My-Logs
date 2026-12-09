import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Modal, TextInput, ScrollView, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { parseDDMMYYYY, formatDDMMYYYY } from '../utils/storage';
import { LAB_TYPES, recordsOfType, estimateA1cBefore } from '../utils/labs';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2026-11-12" -> "12 Nov 2026" (year left out when it's this year, unless asked)
const formatLabDate = (iso, withYear = false) => {
  const [y, m, d] = (iso || '').split('-').map(Number);
  if (!y || !m || !d) return iso || '';
  const sameYear = y === new Date().getFullYear();
  return `${d} ${MONTH_SHORT[m - 1]}${withYear || !sameYear ? ` ${y}` : ''}`;
};
const toLocalIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmt = (v) => (Math.round(v * 10) / 10).toFixed(1);

// Change from the previous record: { text, color } or null.
const changeInfo = (list, type) => {
  if (list.length < 2) return null;
  const diff = Math.round((list[0].value - list[1].value) * 10) / 10;
  const unit = type === 'weight' ? ' kg' : '';
  if (diff === 0) return { text: `no change since ${formatLabDate(list[1].date)}`, color: COLORS.muted };
  const arrow = diff < 0 ? '↓' : '↑';
  // Lower HbA1c is better; weight change is shown neutrally.
  const color = type === 'hba1c' ? (diff < 0 ? COLORS.accent : COLORS.high) : COLORS.muted;
  return { text: `${arrow} ${fmt(Math.abs(diff))}${unit} since ${formatLabDate(list[1].date)}`, color };
};

// Trends card for lab HbA1c results and weight, with sheets to add a record
// and to browse/delete past ones. Records are owned by App (records/onAdd/onDelete).
export default function LabsCard({ records = [], entries = [], onAdd, onDelete }) {
  const [addType, setAddType] = useState(null); // 'hba1c' | 'weight' while the add sheet is open
  const [historyOpen, setHistoryOpen] = useState(false);

  const a1cList = recordsOfType(records, 'hba1c');
  const weightList = recordsOfType(records, 'weight');
  const latestA1c = a1cList[0];
  const latestWeight = weightList[0];
  const a1cEstimate = latestA1c ? estimateA1cBefore(entries, latestA1c.date) : null;
  const a1cChange = changeInfo(a1cList, 'hba1c');
  const weightChange = changeInfo(weightList, 'weight');

  const MiniBars = ({ list, color }) => {
    const pts = list.slice(0, 6).reverse();
    if (pts.length < 2) return null;
    const vals = pts.map((p) => p.value);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return (
      <View style={styles.miniBars}>
        {pts.map((p, i) => {
          const h = hi === lo ? 14 : 6 + ((p.value - lo) / (hi - lo)) * 18;
          return (
            <View
              key={p.id}
              style={[styles.miniBar, { height: h, backgroundColor: i === pts.length - 1 ? color : COLORS.track }]}
            />
          );
        })}
      </View>
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Lab results & weight</Text>
        {records.length > 0 && (
          <TouchableOpacity onPress={() => setHistoryOpen(true)} style={styles.historyLink}>
            <Text style={styles.historyLinkText}>History</Text>
            <Feather name="chevron-right" size={15} color={COLORS.accent} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.tiles}>
        {/* HbA1c */}
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>Lab HbA1c</Text>
          {latestA1c ? (
            <>
              <View style={styles.valueRow}>
                <Text style={styles.tileValue}>{fmt(latestA1c.value)}</Text>
                <Text style={styles.tileUnit}>%</Text>
              </View>
              <Text style={styles.tileDate}>{formatLabDate(latestA1c.date, true)}</Text>
              {a1cChange && <Text style={[styles.tileChange, { color: a1cChange.color }]}>{a1cChange.text}</Text>}
              <MiniBars list={a1cList} color={COLORS.accent} />
            </>
          ) : (
            <Text style={styles.tileEmpty}>No lab result yet</Text>
          )}
        </View>

        {/* Weight */}
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>Weight</Text>
          {latestWeight ? (
            <>
              <View style={styles.valueRow}>
                <Text style={styles.tileValue}>{fmt(latestWeight.value)}</Text>
                <Text style={styles.tileUnit}>kg</Text>
              </View>
              <Text style={styles.tileDate}>{formatLabDate(latestWeight.date, true)}</Text>
              {weightChange && <Text style={[styles.tileChange, { color: weightChange.color }]}>{weightChange.text}</Text>}
              <MiniBars list={weightList} color={COLORS.free} />
            </>
          ) : (
            <Text style={styles.tileEmpty}>No weight logged yet</Text>
          )}
        </View>
      </View>

      {latestA1c && (
        <View style={styles.compareRow}>
          <Feather name="activity" size={14} color={COLORS.accent} />
          <Text style={styles.compareText}>
            {a1cEstimate
              ? `Your meter readings in the 3 months before this test suggest ${fmt(a1cEstimate.value)}% (${a1cEstimate.count} readings). Lab: ${fmt(latestA1c.value)}%.`
              : 'Not enough meter readings in the 3 months before this test to compare with an estimate.'}
          </Text>
        </View>
      )}

      <View style={styles.addRow}>
        <TouchableOpacity style={styles.addBtn} onPress={() => setAddType('hba1c')}>
          <Feather name="plus" size={16} color={COLORS.accent} />
          <Text style={styles.addBtnText}>Lab HbA1c</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.addBtn} onPress={() => setAddType('weight')}>
          <Feather name="plus" size={16} color={COLORS.accent} />
          <Text style={styles.addBtnText}>Weight</Text>
        </TouchableOpacity>
      </View>

      <AddRecordSheet
        type={addType}
        onClose={() => setAddType(null)}
        onSave={(rec) => {
          onAdd(rec);
          setAddType(null);
        }}
      />

      <HistorySheet
        visible={historyOpen}
        records={records}
        onClose={() => setHistoryOpen(false)}
        onDelete={onDelete}
      />
    </View>
  );
}

function AddRecordSheet({ type, onClose, onSave }) {
  const [kind, setKind] = useState('hba1c');
  const [value, setValue] = useState('');
  const [dateInput, setDateInput] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (type) {
      setKind(type);
      setValue('');
      setDateInput(formatDDMMYYYY(toLocalIso(new Date())));
      setNote('');
    }
  }, [type]);

  const info = LAB_TYPES[kind];

  const handleSave = () => {
    const num = parseFloat(value.replace(',', '.'));
    if (isNaN(num) || num < info.min || num > info.max) {
      Alert.alert('Check the value', `${info.label} should be between ${info.min} and ${info.max} ${info.unit}.`);
      return;
    }
    const iso = parseDDMMYYYY(dateInput.trim());
    if (!iso) {
      Alert.alert('Invalid Date', 'Please enter the date as DD-MM-YYYY.');
      return;
    }
    if (iso > toLocalIso(new Date())) {
      Alert.alert('Invalid Date', 'The date cannot be in the future.');
      return;
    }
    onSave({
      id: `lab_${Date.now()}`,
      type: kind,
      date: iso,
      value: Math.round(num * 10) / 10,
      note: note.trim() || null,
    });
  };

  return (
    <Modal visible={!!type} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.sheetOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>Add record</Text>
              <TouchableOpacity style={styles.iconBtn} onPress={onClose} accessibilityLabel="Close">
                <Feather name="x" size={19} color={COLORS.ink} />
              </TouchableOpacity>
            </View>

            <View style={styles.segment}>
              {Object.entries(LAB_TYPES).map(([key, t]) => (
                <TouchableOpacity
                  key={key}
                  style={[styles.segmentBtn, kind === key && styles.segmentBtnActive]}
                  onPress={() => setKind(key)}
                >
                  <Text style={[styles.segmentText, kind === key && styles.segmentTextActive]}>
                    {key === 'hba1c' ? 'Lab HbA1c' : t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>{kind === 'hba1c' ? 'Result' : 'Weight'}</Text>
            <View style={styles.valueInputRow}>
              <TextInput
                style={styles.valueInput}
                value={value}
                onChangeText={(v) => setValue(v.replace(/[^0-9.,]/g, ''))}
                keyboardType="decimal-pad"
                placeholder={info.placeholder}
                placeholderTextColor={COLORS.placeholder}
                autoFocus
              />
              <Text style={styles.valueUnit}>{info.unit}</Text>
            </View>

            <Text style={styles.fieldLabel}>{kind === 'hba1c' ? 'Test date' : 'Date'}</Text>
            <TextInput
              style={styles.input}
              value={dateInput}
              onChangeText={setDateInput}
              placeholder="DD-MM-YYYY"
              placeholderTextColor={COLORS.placeholder}
            />

            <Text style={styles.fieldLabel}>Note (optional)</Text>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              placeholder={kind === 'hba1c' ? 'e.g. lab name' : 'e.g. morning, before breakfast'}
              placeholderTextColor={COLORS.placeholder}
            />

            <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
              <Text style={styles.saveBtnText}>Save {kind === 'hba1c' ? 'HbA1c' : 'weight'}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function HistorySheet({ visible, records, onClose, onDelete }) {
  const [kind, setKind] = useState('hba1c');
  const list = recordsOfType(records, kind);
  const info = LAB_TYPES[kind];

  const confirmDelete = (rec) => {
    Alert.alert('Delete record', `Delete ${info.label} ${fmt(rec.value)} ${info.unit} from ${formatLabDate(rec.date, true)}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDelete(rec.id) },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, styles.historySheet]}>
          <View style={[styles.sheetTitleRow, styles.historyPad]}>
            <Text style={styles.sheetTitle}>History</Text>
            <TouchableOpacity style={styles.iconBtn} onPress={onClose} accessibilityLabel="Close">
              <Feather name="x" size={19} color={COLORS.ink} />
            </TouchableOpacity>
          </View>
          <View style={[styles.segment, styles.historyPad]}>
            {Object.keys(LAB_TYPES).map((key) => (
              <TouchableOpacity
                key={key}
                style={[styles.segmentBtn, kind === key && styles.segmentBtnActive]}
                onPress={() => setKind(key)}
              >
                <Text style={[styles.segmentText, kind === key && styles.segmentTextActive]}>
                  {key === 'hba1c' ? 'Lab HbA1c' : 'Weight'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <ScrollView contentContainerStyle={styles.historyList}>
            {list.length === 0 ? (
              <Text style={styles.historyEmpty}>No {kind === 'hba1c' ? 'HbA1c results' : 'weights'} recorded.</Text>
            ) : (
              list.map((rec, i) => {
                const prev = list[i + 1];
                const diff = prev ? Math.round((rec.value - prev.value) * 10) / 10 : null;
                return (
                  <View key={rec.id} style={styles.historyRow}>
                    <View style={styles.historyMain}>
                      <Text style={styles.historyDate}>{formatLabDate(rec.date, true)}</Text>
                      {rec.note ? <Text style={styles.historyNote} numberOfLines={1}>{rec.note}</Text> : null}
                    </View>
                    {diff !== null && diff !== 0 && (
                      <Text style={styles.historyDiff}>
                        {diff < 0 ? '↓' : '↑'} {fmt(Math.abs(diff))}
                      </Text>
                    )}
                    <Text style={styles.historyValue}>
                      {fmt(rec.value)} {info.unit}
                    </Text>
                    <TouchableOpacity style={styles.historyDelete} onPress={() => confirmDelete(rec)} accessibilityLabel="Delete record">
                      <Feather name="trash-2" size={16} color={COLORS.danger} />
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 22, padding: 16, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  historyLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32, paddingLeft: 8 },
  historyLinkText: { fontSize: 13, fontWeight: '700', color: COLORS.accent },

  tiles: { flexDirection: 'row', gap: 8, marginTop: 12 },
  tile: { flex: 1, backgroundColor: COLORS.bg, borderRadius: 16, padding: 12, minHeight: 96 },
  tileLabel: { fontSize: 11.5, fontWeight: '600', color: COLORS.muted },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 2 },
  tileValue: { fontSize: 26, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.6 },
  tileUnit: { fontSize: 13, fontWeight: '700', color: COLORS.muted },
  tileDate: { fontSize: 11.5, color: COLORS.muted },
  tileChange: { fontSize: 11.5, fontWeight: '700', marginTop: 2 },
  tileEmpty: { fontSize: 12.5, color: COLORS.muted, marginTop: 10 },
  miniBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 26, marginTop: 8 },
  miniBar: { width: 8, borderRadius: 3 },

  compareRow: { flexDirection: 'row', gap: 8, marginTop: 12, backgroundColor: COLORS.accentSoft, borderRadius: 12, padding: 10 },
  compareText: { flex: 1, fontSize: 12, color: COLORS.ink, lineHeight: 17 },

  addRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  addBtn: { flex: 1, height: 44, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addBtnText: { fontSize: 13.5, fontWeight: '700', color: COLORS.accent },

  sheetOverlay: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.scrim },
  sheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%' },
  sheetContent: { padding: 20, paddingBottom: 24 },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
  iconBtn: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },

  segment: { flexDirection: 'row', backgroundColor: COLORS.bg, borderRadius: 14, padding: 4, gap: 4 },
  segmentBtn: { flex: 1, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  segmentBtnActive: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  segmentText: { fontSize: 13.5, fontWeight: '700', color: COLORS.muted },
  segmentTextActive: { color: COLORS.ink },

  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.muted, marginTop: 16, marginBottom: 6 },
  valueInputRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  valueInput: { flex: 1, height: 58, borderRadius: 16, borderWidth: 1.5, borderColor: COLORS.accent, paddingHorizontal: 16, fontSize: 26, fontWeight: '800', color: COLORS.ink },
  valueUnit: { fontSize: 18, fontWeight: '700', color: COLORS.muted, minWidth: 28 },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg, paddingHorizontal: 12, fontSize: 15, fontWeight: '600', color: COLORS.ink },
  saveBtn: { height: 54, borderRadius: 16, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  saveBtnText: { fontSize: 16, fontWeight: '700', color: COLORS.onAccent },

  historySheet: { paddingTop: 20, height: '75%' },
  historyPad: { marginHorizontal: 20 },
  historyList: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 },
  historyEmpty: { fontSize: 14, color: COLORS.muted, paddingVertical: 20 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  historyMain: { flex: 1, minWidth: 0 },
  historyDate: { fontSize: 14.5, fontWeight: '700', color: COLORS.ink },
  historyNote: { fontSize: 12, color: COLORS.muted, marginTop: 1 },
  historyDiff: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  historyValue: { fontSize: 16, fontWeight: '800', color: COLORS.ink, minWidth: 64, textAlign: 'right' },
  historyDelete: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
});
