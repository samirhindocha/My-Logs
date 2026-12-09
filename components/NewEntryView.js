import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { Feather } from '@expo/vector-icons';
import { SLOTS, COLORS } from '../constants/theme';
import { formatDateDisplay, getReadingStatus, parseDDMMYYYY, formatDDMMYYYY } from '../utils/storage';
import { parseAccuChekDisplay } from '../utils/ocrParser';
import CarbCounterView from './CarbCounterView';

const CORE_SLOT_NAMES = SLOTS.filter((s) => s.name !== 'Custom').map((s) => s.name);

// `draft` ({ slot, carbs, meal }) pre-fills a new reading, e.g. when the
// Carbs page sends a counted plate here.
export default function NewEntryView({
  existingEntries = [],
  onSave,
  onCancel,
  editingEntry = null,
  draft = null,
  carbRatio,
  onOpenImport,
}) {
  const isCustomEditingSlot = !!editingEntry && !CORE_SLOT_NAMES.includes(editingEntry.slot);
  const editedTimeMatch = editingEntry?.time?.match(/^(\d{1,2}:\d{2})\s*(AM|PM)$/i);

  const [selectedDate, setSelectedDate] = useState(
    editingEntry ? new Date(editingEntry.date) : new Date()
  );
  const [selectedSlot, setSelectedSlot] = useState(
    editingEntry ? (isCustomEditingSlot ? 'Custom' : editingEntry.slot) : draft?.slot || 'Fasting'
  );
  const [customLabel, setCustomLabel] = useState(isCustomEditingSlot ? editingEntry.slot : '');
  const [customTime, setCustomTime] = useState(editedTimeMatch ? editedTimeMatch[1] : '10:30');
  const [customPeriod, setCustomPeriod] = useState(editedTimeMatch ? editedTimeMatch[2].toUpperCase() : 'AM');

  const [focusField, setFocusField] = useState('reading');
  const [reading, setReading] = useState(editingEntry ? String(editingEntry.reading ?? '') : '');

  const lastEntryWithUnits = [...existingEntries].reverse().find((e) => e.am || e.pm || e.extra);
  const [amUnits, setAmUnits] = useState(editingEntry ? editingEntry.am || '' : lastEntryWithUnits?.am || '');
  const [pmUnits, setPmUnits] = useState(editingEntry ? editingEntry.pm || '' : lastEntryWithUnits?.pm || '');
  const [extraUnits, setExtraUnits] = useState(editingEntry ? editingEntry.extra || '' : '');
  const [note, setNote] = useState(editingEntry ? editingEntry.note || '' : '');

  // Carbs eaten with this reading: a number in grams, plus the counted foods
  // when they came from the carb counter (null when typed on the keypad).
  const startCarbs = editingEntry ? editingEntry.carbs : draft?.carbs;
  const [carbs, setCarbs] = useState(startCarbs != null ? String(startCarbs) : '');
  const [meal, setMeal] = useState((editingEntry ? editingEntry.meal : draft?.meal) || null);
  const [carbsOpen, setCarbsOpen] = useState(false);
  const [pickerItems, setPickerItems] = useState([]);

  const openCarbCounter = () => {
    setPickerItems(meal ? meal.map((it, i) => ({ ...it, key: it.key || `${it.foodId}_${i}` })) : []);
    setCarbsOpen(true);
  };

  const [isJumpModalOpen, setIsJumpModalOpen] = useState(false);
  const [jumpDateInput, setJumpDateInput] = useState(
    formatDDMMYYYY(new Date().toISOString().split('T')[0])
  );

  const shiftDay = (days) => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + days);
    setSelectedDate(next);
  };

  const handleJumpDateConfirm = () => {
    const iso = parseDDMMYYYY(jumpDateInput);
    if (!iso) {
      Alert.alert('Invalid Date', 'Please enter a valid date in DD-MM-YYYY format.');
      return;
    }
    setSelectedDate(new Date(iso));
    setIsJumpModalOpen(false);
  };

  const handleCaptureMeter = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Camera permission is needed to scan your glucometer.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        quality: 1,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const recognized = await TextRecognition.recognize(result.assets[0].uri);
        const lines = recognized.blocks.flatMap((block) => block.lines.map((line) => line.text));
        const parsed = parseAccuChekDisplay(lines);

        if (!parsed.reading) {
          Alert.alert(
            'No Reading Found',
            `Could not detect a glucose value in the photo. Please try again or enter it manually.\n\nDetected text:\n${recognized.text || '(none)'}`
          );
          return;
        }

        setReading(parsed.reading);
        if (parsed.time && selectedSlot === 'Custom') {
          const timeMatch = parsed.time.match(/^(\d{1,2}:\d{2})\s*(AM|PM)$/i);
          if (timeMatch) {
            setCustomTime(timeMatch[1]);
            setCustomPeriod(timeMatch[2].toUpperCase());
          }
        }
        if (parsed.date) {
          const d = new Date(parsed.date);
          if (!isNaN(d.getTime())) setSelectedDate(d);
        }

        Alert.alert(
          'Glucometer Scanned',
          `• Reading: ${parsed.reading} mg/dL\n• Date: ${parsed.date || 'Today'}\n• Time: ${parsed.time || '—'}\n\nPlease review and press "Save reading".`
        );
      }
    } catch (e) {
      Alert.alert('Scanner Error', 'Could not process the meter image.');
    }
  };

  const handleKeyPress = (key) => {
    let currentVal =
      focusField === 'reading'
        ? reading
        : focusField === 'am'
        ? amUnits
        : focusField === 'pm'
        ? pmUnits
        : focusField === 'carbs'
        ? carbs
        : extraUnits;

    let nextVal = currentVal;
    if (key === 'del') {
      nextVal = currentVal.slice(0, -1);
    } else if (key === '00') {
      if (currentVal.length > 0 && currentVal.length <= 3) nextVal = currentVal + '00';
    } else {
      const maxLen = focusField === 'reading' ? 4 : focusField === 'carbs' ? 3 : 2;
      if (currentVal.length < maxLen) {
        nextVal = currentVal === '0' ? key : currentVal + key;
      }
    }

    if (focusField === 'reading') {
      setReading(nextVal);
    } else if (focusField === 'am') {
      setAmUnits(nextVal);
    } else if (focusField === 'pm') {
      setPmUnits(nextVal);
    } else if (focusField === 'carbs') {
      // A typed total no longer matches the counted foods.
      setCarbs(nextVal);
      setMeal(null);
    } else {
      setExtraUnits(nextVal);
    }
  };

  const isExtremeLow = reading !== '' && parseFloat(reading) < 50;
  const isExtremeHigh = reading !== '' && parseFloat(reading) > 250;
  const status = getReadingStatus(reading, isExtremeLow, isExtremeHigh);
  const canSave = reading.length > 0;

  const handleSave = () => {
    if (!canSave) return;
    const dateStr = selectedDate.toISOString().split('T')[0];
    const finalSlot = selectedSlot === 'Custom' ? customLabel || 'Custom' : selectedSlot;

    const performSave = (id) => {
      onSave({
        id,
        date: dateStr,
        slot: finalSlot,
        time: selectedSlot === 'Custom' ? `${customTime} ${customPeriod}` : '',
        reading: parseFloat(reading),
        isExtremeLow,
        isExtremeHigh,
        am: amUnits,
        pm: pmUnits,
        extra: extraUnits,
        carbs: carbs !== '' ? parseFloat(carbs) : null,
        meal: carbs !== '' && meal && meal.length ? meal : null,
        note: note.trim() ? note.trim() : null,
        hidden: false,
      });
    };

    // Editing an existing record just updates it in place — no duplicate check needed.
    if (editingEntry) {
      performSave(editingEntry.id);
      return;
    }

    const existingIndex = existingEntries.findIndex(
      (e) => e.date === dateStr && e.slot === finalSlot
    );

    if (existingIndex >= 0) {
      Alert.alert(
        'Duplicate Entry',
        `A log for ${finalSlot} on this date already exists. Do you want to replace it?`,
        [
          { text: 'Discard', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: () => performSave(existingEntries[existingIndex].id) },
        ]
      );
    } else {
      performSave(Date.now().toString());
    }
  };

  // Where the reading sits on a 40–300 mg/dL scale, for the range bar.
  const RANGE_MIN = 40;
  const RANGE_MAX = 300;
  const toPct = (v) => Math.min(100, Math.max(0, ((v - RANGE_MIN) / (RANGE_MAX - RANGE_MIN)) * 100));
  const lowEndPct = toPct(70);
  const highStartPct = toPct(140);
  const markerPct = reading ? toPct(parseFloat(reading)) : null;

  const focusLabel =
    focusField === 'reading'
      ? 'Reading'
      : focusField === 'am'
      ? 'Morning units'
      : focusField === 'pm'
      ? 'Evening units'
      : focusField === 'carbs'
      ? 'Carbs'
      : 'Extra units';

  const doseCards = [
    { field: 'am', label: 'Morning', value: amUnits },
    { field: 'pm', label: 'Evening', value: pmUnits },
    { field: 'extra', label: 'Extra', value: extraUnits },
  ];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={onCancel} accessibilityLabel="Close">
          <Feather name="x" size={19} color={COLORS.ink} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{editingEntry ? 'Edit reading' : 'New reading'}</Text>
        <TouchableOpacity style={styles.iconBtn} onPress={onOpenImport} accessibilityLabel="Import readings">
          <Feather name="download" size={19} color={COLORS.ink} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.scanBtn} onPress={handleCaptureMeter}>
          <Feather name="camera" size={17} color={COLORS.onAccent} />
          <Text style={styles.scanText}>Scan</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Date */}
        <View style={styles.dateCard}>
          <TouchableOpacity style={styles.arrowBtn} onPress={() => shiftDay(-1)} accessibilityLabel="Previous day">
            <Feather name="chevron-left" size={22} color={COLORS.ink} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.dateCenter}
            onPress={() => {
              setJumpDateInput(formatDDMMYYYY(selectedDate.toISOString().split('T')[0]));
              setIsJumpModalOpen(true);
            }}
          >
            <Text style={styles.dateText}>{formatDateDisplay(selectedDate)}</Text>
            <Text style={styles.dateHint}>Tap to pick a date</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.arrowBtn} onPress={() => shiftDay(1)} accessibilityLabel="Next day">
            <Feather name="chevron-right" size={22} color={COLORS.ink} />
          </TouchableOpacity>
        </View>

        {/* Time Slots */}
        <Text style={styles.sectionHeader}>Time slot</Text>
        <View style={styles.slotsGrid}>
          {SLOTS.map((slot) => {
            const isSelected = selectedSlot === slot.name;
            return (
              <TouchableOpacity
                key={slot.name}
                style={[styles.slotChip, isSelected && styles.slotChipActive]}
                onPress={() => setSelectedSlot(slot.name)}
              >
                <Text style={[styles.slotName, isSelected && styles.slotNameActive]} numberOfLines={2}>
                  {slot.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {selectedSlot === 'Custom' && (
          <View style={styles.customContainer}>
            <Text style={styles.fieldLabel}>Label this reading</Text>
            <TextInput
              style={styles.customInput}
              placeholder="e.g. After a walk"
              placeholderTextColor={COLORS.placeholder}
              value={customLabel}
              onChangeText={setCustomLabel}
            />
            <View style={styles.customTimeRow}>
              <Text style={styles.customTimeLabel}>Time</Text>
              <TextInput
                style={styles.customTimeInput}
                value={customTime}
                onChangeText={setCustomTime}
                placeholder="10:30"
                placeholderTextColor={COLORS.placeholder}
              />
              <View style={styles.periodToggle}>
                {['AM', 'PM'].map((period) => (
                  <TouchableOpacity
                    key={period}
                    style={[styles.periodOptionBtn, customPeriod === period && styles.periodOptionBtnActive]}
                    onPress={() => setCustomPeriod(period)}
                  >
                    <Text style={[styles.periodOptionBtnText, customPeriod === period && styles.periodOptionBtnTextActive]}>
                      {period}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* Reading */}
        <TouchableOpacity
          style={[styles.readingCard, focusField === 'reading' && styles.activeCardBorder]}
          onPress={() => setFocusField('reading')}
          activeOpacity={0.8}
        >
          <View style={styles.readingTop}>
            <Text style={styles.fieldLabel}>Reading</Text>
            <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
              <Text style={[styles.statusText, { color: status.color }]}>{status.text}</Text>
            </View>
          </View>
          <View style={styles.readingValRow}>
            <Text style={[styles.readingValue, !reading && styles.placeholderValue]}>{reading || '––'}</Text>
            <Text style={styles.readingUnit}>mg/dL</Text>
          </View>
          <View style={styles.rangeBar}>
            <View style={[styles.rangeSeg, { width: `${lowEndPct}%`, backgroundColor: COLORS.low }]} />
            <View style={[styles.rangeSeg, { width: `${highStartPct - lowEndPct}%`, backgroundColor: COLORS.accent }]} />
            <View style={[styles.rangeSeg, { flex: 1, backgroundColor: COLORS.high }]} />
            {markerPct !== null && <View style={[styles.rangeMarker, { left: `${markerPct}%` }]} />}
          </View>
        </TouchableOpacity>

        {/* Insulin Units */}
        <Text style={styles.sectionHeader}>Insulin units</Text>
        <View style={styles.insulinGrid}>
          {doseCards.map((d) => (
            <TouchableOpacity
              key={d.field}
              style={[styles.doseCard, focusField === d.field && styles.activeCardBorder]}
              onPress={() => setFocusField(d.field)}
              activeOpacity={0.8}
            >
              <Text style={styles.doseLabel}>{d.label}</Text>
              <View style={styles.doseValRow}>
                <Text style={[styles.doseValue, !d.value && styles.placeholderValue]}>{d.value || '––'}</Text>
                <Text style={styles.doseUnit}>u</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.helperText}>
          Units auto-fill from your previous entry. Values below 50 or above 250 are flagged as extreme.
        </Text>

        {/* Carbs */}
        <Text style={styles.sectionHeader}>Carbs eaten (optional)</Text>
        <View style={styles.carbRow}>
          <TouchableOpacity
            style={[styles.carbCard, focusField === 'carbs' && styles.activeCardBorder]}
            onPress={() => setFocusField('carbs')}
            activeOpacity={0.8}
          >
            <View style={styles.doseValRow}>
              <Text style={[styles.doseValue, !carbs && styles.placeholderValue]}>{carbs || '––'}</Text>
              <Text style={styles.doseUnit}>g</Text>
            </View>
            <Text style={styles.carbSub} numberOfLines={1}>
              {meal && meal.length
                ? `${meal.length} food${meal.length === 1 ? '' : 's'} counted`
                : carbs
                ? 'Typed in'
                : 'Tap to type'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.countBtn} onPress={openCarbCounter}>
            <Feather name="pie-chart" size={18} color={COLORS.accent} />
            <Text style={styles.countBtnText}>{meal && meal.length ? 'Edit foods' : 'Count carbs'}</Text>
          </TouchableOpacity>
        </View>

        {/* Note */}
        <Text style={styles.sectionHeader}>Note (optional)</Text>
        <TextInput
          style={styles.noteInput}
          placeholder="e.g. walked after lunch"
          placeholderTextColor={COLORS.placeholder}
          value={note}
          onChangeText={setNote}
          multiline
        />
      </ScrollView>

      {/* Keypad */}
      <View style={styles.keypadWrapper}>
        <View style={styles.keypadIndicator}>
          <Text style={styles.keypadTypingText}>Typing into: {focusLabel}</Text>
          <Text style={styles.keypadUnitHint}>
            {focusField === 'reading' ? 'mg/dL' : focusField === 'carbs' ? 'grams' : 'units'}
          </Text>
        </View>

        <View style={styles.keypadGrid}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'].map((k) => (
            <TouchableOpacity
              key={k}
              style={[styles.keyBtn, k === 'del' && styles.delKeyBtn]}
              onPress={() => handleKeyPress(k)}
              accessibilityLabel={k === 'del' ? 'Delete' : k}
            >
              {k === 'del' ? (
                <Feather name="delete" size={20} color={COLORS.ink} />
              ) : (
                <Text style={styles.keyText}>{k}</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={[styles.saveBtn, canSave ? styles.saveBtnActive : styles.saveBtnDisabled]}
          disabled={!canSave}
          onPress={handleSave}
        >
          <Text style={[styles.saveText, canSave ? styles.saveTextActive : styles.saveTextDisabled]}>
            {canSave ? (editingEntry ? 'Update reading' : 'Save reading') : 'Enter a reading to save'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Carb counter, over the whole form so the form keeps its state */}
      {carbsOpen && (
        <View style={styles.carbOverlay}>
          <CarbCounterView
            mode="picker"
            items={pickerItems}
            onChangeItems={setPickerItems}
            slot={selectedSlot === 'Custom' ? customLabel || 'Custom' : selectedSlot}
            carbRatio={carbRatio}
            onCancel={() => setCarbsOpen(false)}
            onClear={
              carbs || meal
                ? () => {
                    setCarbs('');
                    setMeal(null);
                    setCarbsOpen(false);
                  }
                : undefined
            }
            onDone={(total) => {
              setCarbs(String(total));
              setMeal(pickerItems);
              setCarbsOpen(false);
            }}
          />
        </View>
      )}

      {/* Jump to date */}
      <Modal visible={isJumpModalOpen} transparent animationType="fade" onRequestClose={() => setIsJumpModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Jump to date</Text>
            <Text style={styles.modalSubtitle}>Enter the date as DD-MM-YYYY</Text>
            <TextInput
              style={styles.modalInput}
              value={jumpDateInput}
              onChangeText={setJumpDateInput}
              placeholder="DD-MM-YYYY"
              placeholderTextColor={COLORS.placeholder}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setIsJumpModalOpen(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={handleJumpDateConfirm}>
                <Text style={styles.modalConfirmText}>Jump</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.3, marginLeft: 4 },
  scanBtn: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.accent, paddingHorizontal: 14, borderRadius: 14 },
  scanText: { color: COLORS.onAccent, fontWeight: '700', fontSize: 13.5 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 16 },

  dateCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderRadius: 18, padding: 8, borderWidth: 1, borderColor: COLORS.border },
  arrowBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: COLORS.chip, alignItems: 'center', justifyContent: 'center' },
  dateCenter: { flex: 1, alignItems: 'center' },
  dateText: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  dateHint: { fontSize: 11.5, fontWeight: '500', color: COLORS.muted, marginTop: 1 },

  sectionHeader: { fontSize: 12, fontWeight: '700', color: COLORS.muted, marginTop: 16, marginBottom: 8 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  slotsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slotChip: { width: '31.6%', minHeight: 44, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  slotChipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  slotName: { fontSize: 12.5, fontWeight: '700', color: COLORS.ink, textAlign: 'center' },
  slotNameActive: { color: COLORS.onAccent },

  customContainer: { backgroundColor: COLORS.surface, borderWidth: 1.5, borderColor: COLORS.accent, borderRadius: 16, padding: 12, marginTop: 8, gap: 4 },
  customInput: { fontSize: 15, fontWeight: '600', color: COLORS.ink, borderBottomWidth: 1.5, borderBottomColor: COLORS.border, paddingVertical: 6 },
  customTimeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 10 },
  customTimeLabel: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  customTimeInput: { flex: 1, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, fontSize: 14, fontWeight: '600', color: COLORS.ink },
  periodToggle: { flexDirection: 'row', backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 3, gap: 2 },
  periodOptionBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  periodOptionBtnActive: { backgroundColor: COLORS.accent },
  periodOptionBtnText: { fontSize: 12.5, fontWeight: '700', color: COLORS.muted },
  periodOptionBtnTextActive: { color: COLORS.onAccent },

  readingCard: { backgroundColor: COLORS.surface, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 18, borderWidth: 1.5, borderColor: COLORS.border, marginTop: 16, gap: 6 },
  readingTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  readingValRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  readingValue: { fontSize: 52, fontWeight: '800', color: COLORS.ink, letterSpacing: -2 },
  placeholderValue: { color: '#C9D0D5' },
  readingUnit: { fontSize: 16, fontWeight: '600', color: COLORS.muted },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  rangeBar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'visible', marginTop: 6, marginBottom: 4 },
  rangeSeg: { height: 8 },
  rangeMarker: { position: 'absolute', top: -4, width: 16, height: 16, marginLeft: -8, borderRadius: 8, backgroundColor: COLORS.surface, borderWidth: 3, borderColor: COLORS.ink },

  insulinGrid: { flexDirection: 'row', gap: 8 },
  doseCard: { flex: 1, backgroundColor: COLORS.surface, borderRadius: 16, paddingVertical: 10, alignItems: 'center', borderWidth: 1.5, borderColor: COLORS.border },
  doseLabel: { fontSize: 11.5, fontWeight: '600', color: COLORS.muted },
  doseValRow: { flexDirection: 'row', alignItems: 'baseline', gap: 2, marginTop: 2 },
  doseValue: { fontSize: 22, fontWeight: '800', color: COLORS.ink },
  doseUnit: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  activeCardBorder: { borderColor: COLORS.accent },
  helperText: { fontSize: 11.5, color: COLORS.muted, marginTop: 8 },
  carbRow: { flexDirection: 'row', gap: 8 },
  carbCard: { flex: 1, backgroundColor: COLORS.surface, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1.5, borderColor: COLORS.border },
  carbSub: { fontSize: 11.5, fontWeight: '500', color: COLORS.muted, marginTop: 1 },
  countBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 16, backgroundColor: COLORS.accentSoft, borderWidth: 1.5, borderColor: COLORS.accentSoft },
  countBtnText: { fontSize: 14, fontWeight: '700', color: COLORS.accent },
  carbOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.bg, zIndex: 50, elevation: 50 },
  noteInput: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontWeight: '500', color: COLORS.ink, minHeight: 52, textAlignVertical: 'top' },

  keypadWrapper: { backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
  keypadIndicator: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 8 },
  keypadTypingText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  keypadUnitHint: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  keypadGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between' },
  keyBtn: { width: '32.2%', height: 46, backgroundColor: COLORS.bg, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  delKeyBtn: { backgroundColor: COLORS.track },
  saveBtn: { height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  saveBtnActive: { backgroundColor: COLORS.accent },
  saveBtnDisabled: { backgroundColor: COLORS.track },
  saveText: { fontSize: 16, fontWeight: '700' },
  saveTextActive: { color: COLORS.onAccent },
  saveTextDisabled: { color: COLORS.muted },

  modalOverlay: { flex: 1, backgroundColor: COLORS.scrim, justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 340, backgroundColor: COLORS.surface, borderRadius: 24, padding: 20 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.3 },
  modalSubtitle: { fontSize: 13, color: COLORS.muted, marginTop: 4, marginBottom: 14 },
  modalInput: { height: 48, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 14, fontSize: 15, fontWeight: '600', color: COLORS.ink, marginBottom: 16 },
  modalBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalCancelBtn: { height: 44, paddingHorizontal: 16, justifyContent: 'center' },
  modalCancelText: { fontSize: 14, fontWeight: '700', color: COLORS.muted },
  modalConfirmBtn: { height: 44, backgroundColor: COLORS.accent, paddingHorizontal: 22, borderRadius: 14, justifyContent: 'center' },
  modalConfirmText: { fontSize: 14, fontWeight: '700', color: COLORS.onAccent },
});
