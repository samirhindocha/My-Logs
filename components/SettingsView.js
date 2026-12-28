import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, Alert, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SLOTS, COLORS } from '../constants/theme';
import { DEFAULT_SLOT_TIME_WINDOWS } from '../utils/mySugrImport';
import { getTargets, isValidRange, TARGET_MIN, TARGET_MAX } from '../utils/targets';
import { parseDDMMYYYY, formatDDMMYYYY } from '../utils/storage';
import BottomNav, { BOTTOM_NAV_HEIGHT } from './BottomNav';

const CORE_SLOT_NAMES = SLOTS.filter((s) => s.name !== 'Custom').map((s) => s.name);
const HHMM_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

const TARGET_ROWS = [
  { key: 'before', title: 'Fasting & before meals', sub: 'Also used for 3 AM' },
  { key: 'after', title: 'After meals', sub: 'Also used for custom slots' },
];

// Settings page, one of the bottom-bar tabs.
export default function SettingsView({
  config,
  onNavigate,
  onAdd,
  onSaveConfig,
  onSendTestNotification,
  onCheckRemindersNow,
  onExportBackup,
  onImportBackup,
}) {
  const [doctorVisits, setDoctorVisits] = useState(() => {
    const list = Array.isArray(config.doctorVisits) ? config.doctorVisits.slice() : [];
    if (config.lastDoctorAppointment && !list.includes(config.lastDoctorAppointment)) {
      list.push(config.lastDoctorAppointment);
    }
    return list.sort();
  });
  const [newVisitInput, setNewVisitInput] = useState('');
  const [missingDays, setMissingDays] = useState(config.missingSlotDaysThreshold || '20');
  const [sixReportsDays, setSixReportsDays] = useState(config.sixReportsReminderDays || '14');
  const [carbRatio, setCarbRatio] = useState(config.carbRatio ? String(config.carbRatio) : '');
  // Kept as text while typing; checked and turned into numbers on save.
  const [targetInputs, setTargetInputs] = useState(() => {
    const { before, after } = getTargets(config);
    const toText = (r) => ({ low: String(r.low), high: String(r.high) });
    return { before: toText(before), after: toText(after) };
  });
  const updateTarget = (key, field, value) => {
    setTargetInputs((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value.replace(/[^0-9]/g, '') } }));
  };
  const [slotWindows, setSlotWindows] = useState({
    ...DEFAULT_SLOT_TIME_WINDOWS,
    ...(config.slotTimeWindows || {}),
  });

  const updateSlotWindow = (slotName, field, value) => {
    setSlotWindows((prev) => ({ ...prev, [slotName]: { ...prev[slotName], [field]: value } }));
  };

  // Doctor visits save immediately on add/remove — unlike the rest of this page,
  // there's no separate "Save settings" step for them, so a logbook divider
  // shows up right away instead of depending on the user remembering to save.
  const persistVisits = (nextVisits) => {
    const sorted = [...nextVisits].sort();
    onSaveConfig({
      ...config,
      lastDoctorAppointment: sorted[sorted.length - 1] || '',
      doctorVisits: sorted,
    });
  };

  const handleAddVisit = () => {
    const iso = parseDDMMYYYY(newVisitInput.trim());
    if (!iso) {
      Alert.alert('Invalid Date', 'Please enter the visit date in DD-MM-YYYY format.');
      return;
    }
    const next = Array.from(new Set([...doctorVisits, iso])).sort();
    setDoctorVisits(next);
    setNewVisitInput('');
    persistVisits(next);
  };

  const handleRemoveVisit = (iso) => {
    const next = doctorVisits.filter((d) => d !== iso);
    setDoctorVisits(next);
    persistVisits(next);
  };

  const handleSave = () => {
    const invalidTarget = TARGET_ROWS.find(({ key }) => !isValidRange(targetInputs[key]));
    if (invalidTarget) {
      Alert.alert(
        'Check Target Range',
        `"${invalidTarget.title}" needs a low number and a higher high number, between ${TARGET_MIN} and ${TARGET_MAX} mg/dL. Nothing was saved.`
      );
      return;
    }

    const sanitizedWindows = {};
    CORE_SLOT_NAMES.forEach((slotName) => {
      const win = slotWindows[slotName] || {};
      sanitizedWindows[slotName] = {
        start: HHMM_RE.test(win.start) ? win.start : DEFAULT_SLOT_TIME_WINDOWS[slotName].start,
        end: HHMM_RE.test(win.end) ? win.end : DEFAULT_SLOT_TIME_WINDOWS[slotName].end,
      };
    });

    const sortedVisits = [...doctorVisits].sort();

    const ratio = parseFloat(carbRatio);

    onSaveConfig({
      ...config,
      lastDoctorAppointment: sortedVisits[sortedVisits.length - 1] || '',
      doctorVisits: sortedVisits,
      missingSlotDaysThreshold: missingDays.trim() || '20',
      sixReportsReminderDays: sixReportsDays.trim() || '14',
      slotTimeWindows: sanitizedWindows,
      carbRatio: ratio > 0 ? String(ratio) : '',
      targets: getTargets({ targets: targetInputs }),
    });
    Alert.alert('Settings Saved', 'Your settings have been saved.');
  };

  const ActionRow = ({ icon, title, sub, onPress, last }) => (
    <TouchableOpacity style={[styles.actionRow, !last && styles.rowDivider]} onPress={onPress}>
      <View style={styles.actionIcon}>
        <Feather name={icon} size={18} color={COLORS.accent} />
      </View>
      <View style={styles.actionTextCol}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionSub}>{sub}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={COLORS.placeholder} />
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Doctor visits */}
        <Text style={styles.sectionTitle}>Doctor visits</Text>
        <View style={styles.card}>
          {doctorVisits.length === 0 ? (
            <Text style={styles.emptyText}>No visits logged yet.</Text>
          ) : (
            [...doctorVisits].reverse().map((iso) => (
              <View key={iso} style={[styles.visitRow, styles.rowDivider]}>
                <Feather name="user-check" size={16} color={COLORS.accent} />
                <Text style={styles.visitDateText}>{formatDDMMYYYY(iso)}</Text>
                <TouchableOpacity
                  onPress={() => handleRemoveVisit(iso)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel={`Remove visit on ${formatDDMMYYYY(iso)}`}
                >
                  <Feather name="trash-2" size={16} color={COLORS.danger} />
                </TouchableOpacity>
              </View>
            ))
          )}
          <View style={styles.addVisitRow}>
            <TextInput
              style={[styles.input, styles.addVisitInput]}
              value={newVisitInput}
              placeholder="DD-MM-YYYY"
              placeholderTextColor={COLORS.placeholder}
              onChangeText={setNewVisitInput}
            />
            <TouchableOpacity style={styles.addVisitBtn} onPress={handleAddVisit}>
              <Feather name="plus" size={16} color={COLORS.onAccent} />
              <Text style={styles.addVisitBtnText}>Add</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.helperText}>
          Saved instantly. Each visit marks a line in the logbook to separate readings before and after a checkup. The appointment reminder (90 days) uses the most recent visit.
        </Text>

        {/* Target range */}
        <Text style={styles.sectionTitle}>Target range (mg/dL)</Text>
        <View style={styles.card}>
          {TARGET_ROWS.map(({ key, title, sub }, i) => (
            <View key={key} style={[styles.fieldRow, i < TARGET_ROWS.length - 1 && styles.rowDivider]}>
              <View style={styles.fieldTextCol}>
                <Text style={styles.fieldTitle}>{title}</Text>
                <Text style={styles.fieldSub}>{sub}</Text>
              </View>
              {['low', 'high'].map((field) => (
                <TextInput
                  key={field}
                  style={styles.smallInput}
                  value={targetInputs[key][field]}
                  keyboardType="number-pad"
                  maxLength={3}
                  onChangeText={(v) => updateTarget(key, field, v)}
                  accessibilityLabel={`${title} target, ${field}`}
                />
              ))}
            </View>
          ))}
        </View>
        <Text style={styles.helperText}>
          Lowest and highest reading that count as in range. Use the numbers your doctor gave you. Changing them also re-colours past readings.
        </Text>

        {/* Reminders */}
        <Text style={styles.sectionTitle}>Reminders</Text>
        <View style={styles.card}>
          <View style={[styles.fieldRow, styles.rowDivider]}>
            <View style={styles.fieldTextCol}>
              <Text style={styles.fieldTitle}>Missing log warning</Text>
              <Text style={styles.fieldSub}>Notify if a slot hasn't been logged in this many days</Text>
            </View>
            <TextInput
              style={styles.smallInput}
              value={missingDays}
              keyboardType="numeric"
              placeholder="20"
              placeholderTextColor={COLORS.placeholder}
              onChangeText={setMissingDays}
            />
          </View>
          <View style={styles.fieldRow}>
            <View style={styles.fieldTextCol}>
              <Text style={styles.fieldTitle}>Full 6-report check</Text>
              <Text style={styles.fieldSub}>Remind every this many days</Text>
            </View>
            <TextInput
              style={styles.smallInput}
              value={sixReportsDays}
              keyboardType="numeric"
              placeholder="14"
              placeholderTextColor={COLORS.placeholder}
              onChangeText={setSixReportsDays}
            />
          </View>
        </View>

        {/* Carb counting */}
        <Text style={styles.sectionTitle}>Carb counting</Text>
        <View style={styles.card}>
          <View style={styles.fieldRow}>
            <View style={styles.fieldTextCol}>
              <Text style={styles.fieldTitle}>Carb ratio</Text>
              <Text style={styles.fieldSub}>Grams of carbs covered by 1 unit of insulin</Text>
            </View>
            <TextInput
              style={styles.smallInput}
              value={carbRatio}
              keyboardType="numeric"
              placeholder="—"
              placeholderTextColor={COLORS.placeholder}
              onChangeText={(v) => setCarbRatio(v.replace(/[^0-9.]/g, ''))}
            />
          </View>
        </View>
        <Text style={styles.helperText}>
          Optional. Use the ratio your doctor gave you. When set, the carb counter shows an insulin estimate for the plate; leave it empty to hide it.
        </Text>

        {/* Slot time windows */}
        <Text style={styles.sectionTitle}>Slot time windows</Text>
        <View style={styles.card}>
          {CORE_SLOT_NAMES.map((slotName, i) => (
            <View key={slotName} style={[styles.slotWindowRow, i < CORE_SLOT_NAMES.length - 1 && styles.rowDivider]}>
              <Text style={styles.slotWindowLabel}>{slotName}</Text>
              <TextInput
                style={styles.slotTimeInput}
                value={slotWindows[slotName]?.start || ''}
                placeholder="07:00"
                placeholderTextColor={COLORS.placeholder}
                onChangeText={(v) => updateSlotWindow(slotName, 'start', v)}
              />
              <Text style={styles.slotWindowDash}>–</Text>
              <TextInput
                style={styles.slotTimeInput}
                value={slotWindows[slotName]?.end || ''}
                placeholder="10:00"
                placeholderTextColor={COLORS.placeholder}
                onChangeText={(v) => updateSlotWindow(slotName, 'end', v)}
              />
            </View>
          ))}
        </View>
        <Text style={styles.helperText}>
          Used to guess a reading's slot when importing a CSV. 24-hour HH:MM; an end time earlier than the start wraps past midnight (e.g. 23:00 – 00:30).
        </Text>

        {/* Notifications */}
        <Text style={styles.sectionTitle}>Notifications</Text>
        <View style={styles.card}>
          {ActionRow({
            icon: 'bell',
            title: 'Send test notification',
            sub: 'Confirms notifications work on this device',
            onPress: onSendTestNotification,
          })}
          {ActionRow({
            icon: 'refresh-cw',
            title: 'Check reminders now',
            sub: 'Re-runs the reminder checks and tells you what it found',
            onPress: onCheckRemindersNow,
            last: true,
          })}
        </View>

        {/* Backup */}
        <Text style={styles.sectionTitle}>Backup & restore</Text>
        <View style={styles.card}>
          {ActionRow({
            icon: 'upload',
            title: 'Export backup',
            sub: 'Saves all logs and settings to a file',
            onPress: onExportBackup,
          })}
          {ActionRow({
            icon: 'download',
            title: 'Restore from backup',
            sub: 'Replaces all current logs and settings after you confirm',
            onPress: onImportBackup,
            last: true,
          })}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
          <Text style={styles.saveBtnText}>Save settings</Text>
        </TouchableOpacity>
      </View>

      <BottomNav active="settings" onNavigate={onNavigate} onAdd={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  headerTitle: { fontSize: 28, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.6 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },

  sectionTitle: { fontSize: 12, fontWeight: '700', color: COLORS.muted, marginTop: 20, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 14 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: COLORS.border },
  helperText: { fontSize: 11.5, color: COLORS.muted, lineHeight: 16, marginTop: 8, marginHorizontal: 4 },
  emptyText: { fontSize: 13, color: COLORS.muted, paddingTop: 14 },

  visitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  visitDateText: { flex: 1, fontSize: 14, fontWeight: '600', color: COLORS.ink },
  addVisitRow: { flexDirection: 'row', gap: 8, paddingVertical: 12 },
  input: { height: 44, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 12, fontSize: 14, fontWeight: '600', color: COLORS.ink },
  addVisitInput: { flex: 1 },
  addVisitBtn: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.accent, borderRadius: 12, paddingHorizontal: 16 },
  addVisitBtnText: { color: COLORS.onAccent, fontWeight: '700', fontSize: 14 },

  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  fieldTextCol: { flex: 1 },
  fieldTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  fieldSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  smallInput: { width: 64, height: 44, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, fontSize: 15, fontWeight: '700', color: COLORS.ink, textAlign: 'center' },

  slotWindowRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  slotWindowLabel: { flex: 1, fontSize: 13.5, fontWeight: '600', color: COLORS.ink },
  slotTimeInput: { width: 68, height: 40, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, fontSize: 13.5, fontWeight: '600', color: COLORS.ink, textAlign: 'center' },
  slotWindowDash: { fontSize: 13, color: COLORS.muted },

  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  actionIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: COLORS.accentSoft, alignItems: 'center', justifyContent: 'center' },
  actionTextCol: { flex: 1 },
  actionTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  actionSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },

  footer: { marginBottom: BOTTOM_NAV_HEIGHT, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border },
  saveBtn: { height: 54, borderRadius: 18, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { color: COLORS.onAccent, fontWeight: '700', fontSize: 16 },
});
