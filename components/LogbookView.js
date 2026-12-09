import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SectionList,
  TouchableOpacity,
  Alert,
  Platform,
  Share,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SLOTS, COLORS } from '../constants/theme';
import { formatDateHeader, getReadingStatus } from '../utils/storage';
import { itemCarbs, describePortion } from '../utils/carbs';
import BottomNav from './BottomNav';
import OptionSheet from './OptionSheet';

const CORE_SLOT_NAMES = SLOTS.filter((s) => s.name !== 'Custom').map((s) => s.name);
const FILTER_OPTIONS = ['All', ...CORE_SLOT_NAMES, 'Other'];
const SLOT_SHORT = {
  Fasting: 'FST',
  'Before Lunch': 'BL',
  'After Lunch 2hr': 'AL',
  'Before Dinner': 'BD',
  'After Dinner': 'AD',
  '3 AM': '3AM',
};
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Lists the foods counted for a reading's carbs.
const showMeal = (item) => {
  const lines = item.meal && item.meal.length
    ? item.meal.map((it) => `• ${it.name} — ${describePortion(it)} — ${itemCarbs(it)} g`).join('\n')
    : 'Carbs were typed in, not counted from foods.';
  Alert.alert(`${item.carbs} g carbs · ${item.slot}`, lines);
};

const slotShort = (slot) => SLOT_SHORT[slot] || (slot || '?').slice(0, 3).toUpperCase();
const toLocalIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// "Tue, 8 Dec"
const formatShortToday = () => {
  const d = new Date();
  return `${WEEKDAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
};

export default function LogbookView({
  entries = [],
  doctorVisits = [],
  scrollOffsetRef,
  scrollTargetIdRef,
  onOpenExport,
  onNavigate,
  onOpenEntry,
  onEditEntry,
  onDeleteEntry,
  onToggleHideEntry,
}) {
  const [selectedAvgSlot, setSelectedAvgSlot] = useState('Fasting');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [slotFilter, setSlotFilter] = useState('All');
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const sectionListRef = useRef(null);
  const scrollTargetInfoRef = useRef(null);

  const filteredEntries =
    slotFilter === 'All'
      ? entries
      : slotFilter === 'Other'
      ? entries.filter((e) => !CORE_SLOT_NAMES.includes(e.slot))
      : entries.filter((e) => e.slot === slotFilter);

  const byDate = {};
  filteredEntries.forEach((e) => {
    byDate[e.date] = byDate[e.date] || [];
    byDate[e.date].push(e);
  });
  const doctorVisitSet = new Set(doctorVisits);
  // A visit date with no logs that day still gets its own (empty) section, so
  // its divider shows up as a timeline anchor even without readings attached.
  const dateKeys = Array.from(new Set([...Object.keys(byDate), ...doctorVisits])).sort((a, b) =>
    b.localeCompare(a)
  );
  const sections = dateKeys.map((dateStr) => ({ dateStr, data: byDate[dateStr] || [] }));

  // LogbookView fully unmounts/remounts whenever App.js swaps away to the edit
  // screen and back, so the SectionList has no native scroll memory of its own.
  // On the fresh mount after an edit, jump back to the record that was edited
  // (by id, since editing can move it to a different date section); otherwise
  // fall back to the raw pixel offset captured before navigating away (e.g.
  // after adding a new entry). Runs once per mount — a couple of delayed
  // attempts because the list needs a layout pass before scrollToLocation is
  // reliable, especially for an item outside the initial render window.
  useEffect(() => {
    const targetId = scrollTargetIdRef?.current;
    if (scrollTargetIdRef) scrollTargetIdRef.current = null;

    const restore = () => {
      if (targetId) {
        for (let s = 0; s < sections.length; s++) {
          const itemIndex = sections[s].data.findIndex((it) => it.id === targetId);
          if (itemIndex !== -1) {
            const target = { sectionIndex: s, itemIndex, viewOffset: 90 };
            scrollTargetInfoRef.current = target;
            sectionListRef.current?.scrollToLocation({ ...target, animated: false });
            return;
          }
        }
      }
      if (scrollOffsetRef && scrollOffsetRef.current > 0) {
        sectionListRef.current?.getScrollResponder()?.scrollTo({ y: scrollOffsetRef.current, animated: false });
      }
    };

    const t1 = setTimeout(restore, 60);
    const t2 = setTimeout(restore, 300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dynamic slot average
  const slotMatches = entries.filter(
    (e) => e.slot === selectedAvgSlot && e.reading && !e.isExtremeLow && !e.isExtremeHigh
  );
  const avgValue = slotMatches.length
    ? Math.round(slotMatches.reduce((acc, c) => acc + Number(c.reading), 0) / slotMatches.length)
    : '—';

  // Units today — morning (AM) and evening (PM) doses. If nothing has been
  // logged yet today, fall back to the most recently stored dose for that slot.
  const todayStr = new Date().toISOString().split('T')[0];
  const chronological = [...entries].sort((a, b) => {
    if (a.date === b.date) return (a.time || '').localeCompare(b.time || '');
    return a.date.localeCompare(b.date);
  });
  const todayChrono = chronological.filter((e) => e.date === todayStr);

  const findLatestDose = (list, field) => {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i][field]) return list[i][field];
    }
    return null;
  };

  const morningUnits = findLatestDose(todayChrono, 'am') || findLatestDose(chronological, 'am');
  const eveningUnits = findLatestDose(todayChrono, 'pm') || findLatestDose(chronological, 'pm');

  // Single Day Plain Text Export
  const handleExportSingleDay = async (dateStr) => {
    const dayItems = byDate[dateStr] || [];
    const parts = dateStr.split('-');
    const formattedDate = `${parts[2]}/${parts[1]}/${parts[0]}`;

    const getVal = (slotName) => {
      const match = dayItems.find((e) => e.slot === slotName);
      if (!match) return '—';
      return match.reading || '—';
    };

    // Extract insulin doses
    let amDose = '—';
    let pmDose = '—';
    dayItems.forEach((e) => {
      if (e.am) amDose = e.am;
      if (e.pm) pmDose = e.pm;
    });

    const reportText =
`Date - ${formattedDate}

Fasting: ${getVal('Fasting')}
Before Lunch: ${getVal('Before Lunch')}
After Lunch 2hr: ${getVal('After Lunch 2hr')}
Before Dinner: ${getVal('Before Dinner')}
After Dinner 2hr: ${getVal('After Dinner')}
3 AM: ${getVal('3 AM')}

Insulin  
Before Breakfast: ${amDose}
Before Dinner: ${pmDose}`;

    try {
      if (Platform.OS === 'web') {
        if (navigator.share) {
          await navigator.share({ text: reportText, title: `Glucose Log - ${formattedDate}` });
        } else {
          Alert.alert('Export Day Report', reportText);
        }
        return;
      }

      await Share.share({ message: reportText });
    } catch (e) {
      Alert.alert('Export Day Report', reportText);
    }
  };

  const handleDeletePress = (id) => {
    Alert.alert(
      'Delete Record',
      'Are you sure you want to delete this record?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => onDeleteEntry(id) },
      ]
    );
  };

  // Hero card extras for the selected slot: share of readings in the 70–140
  // target, and the last 7 days' readings as a mini bar chart.
  const slotAll = entries.filter(
    (e) => e.slot === selectedAvgSlot && e.reading !== '' && e.reading != null && !isNaN(e.reading)
  );
  const inRangePct = slotAll.length
    ? Math.round((slotAll.filter((e) => e.reading >= 70 && e.reading <= 140).length / slotAll.length) * 100)
    : null;
  const weekBars = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const iso = toLocalIso(d);
    const dayVals = slotAll.filter((e) => e.date === iso).map((e) => Number(e.reading));
    if (!dayVals.length) return { key: iso, height: 6, empty: true, today: i === 6 };
    const v = dayVals.reduce((a, b) => a + b, 0) / dayVals.length;
    const pct = Math.min(1, Math.max(0.1, (v - 40) / 220));
    return { key: iso, height: Math.round(pct * 64), empty: false, today: i === 6 };
  });

  return (
    <View style={styles.flexOne}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerDate}>{formatShortToday()}</Text>
          <Text style={styles.appTitle}>Logbook</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => setFilterModalOpen(true)} accessibilityLabel="Filter logbook">
            <Feather name="filter" size={19} color={COLORS.ink} />
            {slotFilter !== 'All' && <View style={styles.filterActiveDot} />}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.iconBtn, styles.iconBtnAccent]} onPress={onOpenExport} accessibilityLabel="Export logs">
            <Feather name="download" size={19} color={COLORS.onAccent} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Hero: slot average */}
      <View style={styles.summary}>
        <View style={styles.hero}>
          <View style={styles.heroLeft}>
            <TouchableOpacity style={styles.heroPill} onPress={() => setPickerOpen(true)}>
              <Text style={styles.heroPillText}>{selectedAvgSlot} avg</Text>
              <Feather name="chevron-down" size={14} color={COLORS.onAccent} />
            </TouchableOpacity>
            <View style={styles.rowBaseline}>
              <Text style={styles.heroValue}>{avgValue}</Text>
              {avgValue !== '—' && <Text style={styles.heroUnit}> mg/dL</Text>}
            </View>
            <Text style={styles.heroSub}>
              {inRangePct !== null ? `${inRangePct}% of readings in range` : 'No readings for this slot yet'}
            </Text>
          </View>
          <View style={styles.heroBars} accessible={false}>
            {weekBars.map((b) => (
              <View
                key={b.key}
                style={[
                  styles.heroBar,
                  { height: b.height },
                  b.today && !b.empty && styles.heroBarToday,
                  b.empty && styles.heroBarEmpty,
                ]}
              />
            ))}
          </View>
        </View>

        {/* Doses */}
        <View style={styles.doseRow}>
          <View style={styles.doseCard}>
            <Text style={styles.doseLabel}>Morning dose</Text>
            <Text style={styles.doseValue}>
              {morningUnits || '—'}
              {morningUnits ? <Text style={styles.doseUnit}> units</Text> : null}
            </Text>
          </View>
          <View style={styles.doseCard}>
            <Text style={styles.doseLabel}>Evening dose</Text>
            <Text style={styles.doseValue}>
              {eveningUnits || '—'}
              {eveningUnits ? <Text style={styles.doseUnit}> units</Text> : null}
            </Text>
          </View>
        </View>
      </View>

      {/* Day Groups List — virtualized so a large mySugr import doesn't render
          hundreds of cards eagerly (that was crashing the app on big imports) */}
      <SectionList
        ref={sectionListRef}
        style={styles.listFlex}
        contentContainerStyle={styles.listContent}
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        initialNumToRender={20}
        windowSize={7}
        maxToRenderPerBatch={20}
        removeClippedSubviews={Platform.OS === 'android'}
        onScroll={(e) => {
          if (scrollOffsetRef) scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={32}
        onScrollToIndexFailed={() => {
          // scrollToLocation can fail if the target hasn't been measured yet
          // (item far outside the initial render window) — retry once the
          // list has had a chance to lay out more rows.
          const target = scrollTargetInfoRef.current;
          if (!target) return;
          setTimeout(() => {
            sectionListRef.current?.scrollToLocation({ ...target, animated: false });
          }, 100);
        }}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Feather name="clipboard" size={32} color={COLORS.placeholder} />
            <Text style={styles.emptyTitle}>{entries.length === 0 ? 'No logs yet' : 'No matching records'}</Text>
            <Text style={styles.emptySub}>
              {entries.length === 0 ? "Tap '+' below to add your first reading" : 'Try a different filter'}
            </Text>
          </View>
        }
        renderSectionHeader={({ section: { dateStr, data } }) => (
          <View>
            {doctorVisitSet.has(dateStr) && (
              <View style={styles.doctorVisitDivider}>
                <View style={styles.doctorVisitLine} />
                <View style={styles.doctorVisitChip}>
                  <Feather name="user-check" size={12} color={COLORS.accent} />
                  <Text style={styles.doctorVisitLabel}>Doctor visit</Text>
                </View>
                <View style={styles.doctorVisitLine} />
              </View>
            )}
            <View style={styles.dateGroupHeader}>
              <Text style={styles.dateGroupTitle}>{formatDateHeader(dateStr)}</Text>
              {data.length > 0 && (
                <TouchableOpacity
                  style={styles.dayExportBtn}
                  onPress={() => handleExportSingleDay(dateStr)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Feather name="share-2" size={13} color={COLORS.accent} />
                  <Text style={styles.dayExportText}>Export day</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
        renderItem={({ item }) => {
          const status = getReadingStatus(item.reading, item.isExtremeLow, item.isExtremeHigh);
          const doseMeta = [];
          if (item.time) doseMeta.push(item.time);
          if (item.am) doseMeta.push(`${item.am}u AM`);
          if (item.pm) doseMeta.push(`${item.pm}u PM`);
          if (item.extra) doseMeta.push(`${item.extra}u Ext`);

          return (
            <View style={[styles.card, item.hidden && styles.cardHidden]}>
              <View style={[styles.slotTag, { backgroundColor: status.bg }]}>
                <Text style={[styles.slotTagText, { color: status.color }]}>{slotShort(item.slot)}</Text>
              </View>
              <View style={styles.cardMain}>
                <View style={styles.cardTitleRow}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.slot}
                    {item.rolledFromNextDay ? ' (↓)' : ''}
                  </Text>
                  {item.source === 'mysugr' && (
                    <View style={[styles.sourceBadge, styles.sourceBadgeAcc]}>
                      <Text style={styles.sourceBadgeText}>A</Text>
                    </View>
                  )}
                  {item.source === 'freestyle' && (
                    <View style={[styles.sourceBadge, styles.sourceBadgeFree]}>
                      <Text style={styles.sourceBadgeText}>F</Text>
                    </View>
                  )}
                  {item.carbs != null && (
                    <TouchableOpacity
                      style={styles.carbChip}
                      onPress={() => showMeal(item)}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                      accessibilityLabel={`${item.carbs} grams of carbs, show foods`}
                    >
                      <Feather name="pie-chart" size={10} color={COLORS.accent} />
                      <Text style={styles.carbChipText}>{item.carbs} g</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {doseMeta.length ? doseMeta.join(' · ') : 'No dose recorded'}
                </Text>
                {item.note ? (
                  <View style={styles.cardNoteRow}>
                    <Feather name="file-text" size={11} color={COLORS.muted} style={styles.cardNoteIcon} />
                    <Text style={styles.cardNote} numberOfLines={2}>{item.note}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.cardRight}>
                <Text style={[styles.cardValue, { color: status.color }]}>{item.reading}</Text>
                <Text style={[styles.cardStatus, { color: status.color }]}>{status.text}</Text>
              </View>

              <View style={styles.actionColumn}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => onEditEntry(item)} accessibilityLabel="Edit reading">
                  <Feather name="edit-2" size={15} color={COLORS.muted} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => onToggleHideEntry(item.id)}
                  accessibilityLabel={item.hidden ? 'Show reading' : 'Hide reading'}
                >
                  <Feather name={item.hidden ? 'eye-off' : 'eye'} size={15} color={COLORS.muted} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => handleDeletePress(item.id)} accessibilityLabel="Delete reading">
                  <Feather name="trash-2" size={15} color={COLORS.danger} />
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />

      {/* Avg Slot Picker */}
      <OptionSheet
        visible={pickerOpen}
        title="Choose slot average"
        options={CORE_SLOT_NAMES}
        selected={selectedAvgSlot}
        onSelect={(opt) => {
          setSelectedAvgSlot(opt);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />

      {/* Filter */}
      <OptionSheet
        visible={filterModalOpen}
        title="Filter logbook"
        options={FILTER_OPTIONS}
        selected={slotFilter}
        onSelect={(opt) => {
          setSlotFilter(opt);
          setFilterModalOpen(false);
        }}
        onClose={() => setFilterModalOpen(false)}
      />

      <BottomNav active="log" onNavigate={onNavigate} onAdd={onOpenEntry} />
    </View>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerDate: { fontSize: 13, fontWeight: '500', color: COLORS.muted },
  appTitle: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: COLORS.ink, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  iconBtnAccent: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  filterActiveDot: { position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent, borderWidth: 1.5, borderColor: COLORS.surface },

  summary: { paddingHorizontal: 20, gap: 12 },
  hero: { backgroundColor: COLORS.hero, borderRadius: 24, paddingVertical: 16, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  heroLeft: { flex: 1, gap: 6 },
  heroPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  heroPillText: { color: COLORS.onAccent, fontSize: 12.5, fontWeight: '600' },
  rowBaseline: { flexDirection: 'row', alignItems: 'baseline' },
  heroValue: { fontSize: 44, fontWeight: '800', color: COLORS.onAccent, letterSpacing: -1.5 },
  heroUnit: { fontSize: 14, fontWeight: '600', color: COLORS.heroMuted },
  heroSub: { fontSize: 12.5, fontWeight: '500', color: COLORS.heroMuted },
  heroBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 64, marginLeft: 12 },
  heroBar: { width: 9, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  heroBarToday: { backgroundColor: COLORS.heroHighlight },
  heroBarEmpty: { backgroundColor: 'rgba(255,255,255,0.1)' },

  doseRow: { flexDirection: 'row', gap: 12 },
  doseCard: { flex: 1, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  doseLabel: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  doseValue: { fontSize: 22, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.4, marginTop: 2 },
  doseUnit: { fontSize: 13, fontWeight: '600', color: COLORS.muted },

  listFlex: { flex: 1 },
  listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 100, flexGrow: 1 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 6 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: COLORS.ink, marginTop: 6 },
  emptySub: { fontSize: 13, color: COLORS.muted },
  doctorVisitDivider: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22, marginBottom: 2 },
  doctorVisitLine: { flex: 1, height: 1.5, backgroundColor: COLORS.accent, opacity: 0.4 },
  doctorVisitChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.accentSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  doctorVisitLabel: { fontSize: 11, fontWeight: '700', color: COLORS.accent },
  dateGroupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 8 },
  dateGroupTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  dayExportBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dayExportText: { fontSize: 13, fontWeight: '600', color: COLORS.accent },

  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 11, marginBottom: 8, gap: 10 },
  cardHidden: { opacity: 0.45 },
  slotTag: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  slotTagText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  cardMain: { flex: 1, minWidth: 0, gap: 2 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { flexShrink: 1, fontSize: 14.5, fontWeight: '700', color: COLORS.ink },
  sourceBadge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  sourceBadgeAcc: { backgroundColor: COLORS.acc },
  sourceBadgeFree: { backgroundColor: COLORS.free },
  sourceBadgeText: { fontSize: 10, fontWeight: '800', color: COLORS.onAccent },
  carbChip: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: COLORS.accentSoft, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  carbChipText: { fontSize: 10.5, fontWeight: '800', color: COLORS.accent },
  cardMeta: { fontSize: 12, fontWeight: '500', color: COLORS.muted },
  cardNoteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginTop: 1 },
  cardNoteIcon: { marginTop: 2 },
  cardNote: { flex: 1, fontSize: 11.5, fontWeight: '500', color: COLORS.muted, fontStyle: 'italic' },
  cardRight: { alignItems: 'flex-end' },
  cardValue: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  cardStatus: { fontSize: 9.5, fontWeight: '700', letterSpacing: 0.3, marginTop: 1 },
  actionColumn: { gap: 2, marginLeft: 2 },
  actionBtn: { width: 30, height: 26, alignItems: 'center', justifyContent: 'center' },
});
