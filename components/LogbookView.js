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
  Modal,
  Pressable,
  TextInput,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { SLOTS, COLORS } from '../constants/theme';
import { formatDateHeader, getReadingStatus } from '../utils/storage';
import { DEFAULT_TARGETS, classifyEntry, targetForSlot } from '../utils/targets';
import { itemCarbs, describePortion, carbLogTitle, describeRecordFoods, formatClock } from '../utils/carbs';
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
// Period for the hero average, in days (0 = all time). Remembered between visits.
const AVG_PERIOD_KEY = '@my_logs_avg_period_days_v1';
const DEFAULT_AVG_DAYS = 90;
const AVG_PERIOD_OPTIONS = [
  { key: '90', label: 'Last 3 months' },
  { key: '60', label: 'Last 2 months' },
  { key: '30', label: 'Last 1 month' },
  { key: '15', label: 'Last 15 days' },
  { key: '7', label: 'Last 7 days' },
  { key: '0', label: 'All time' },
  { key: 'custom', label: 'Custom days…' },
];
const isPresetDays = (days) => AVG_PERIOD_OPTIONS.some((o) => o.key === String(days));
// Short label for the period pill: "3 months", "15 days", "All time".
const periodLabel = (days) => {
  if (!days) return 'All time';
  if (days % 30 === 0) return `${days / 30} month${days === 30 ? '' : 's'}`;
  return `${days} day${days === 1 ? '' : 's'}`;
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
  carbLog = [],
  onChangeCarbLog,
  doctorVisits = [],
  targets = DEFAULT_TARGETS,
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
  const [avgDays, setAvgDays] = useState(DEFAULT_AVG_DAYS);
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [customDaysOpen, setCustomDaysOpen] = useState(false);
  const [customDaysInput, setCustomDaysInput] = useState('');

  // The chosen period is remembered (this view remounts after every edit).
  useEffect(() => {
    AsyncStorage.getItem(AVG_PERIOD_KEY)
      .then((v) => {
        const n = parseInt(v, 10);
        if (!isNaN(n) && n >= 0) setAvgDays(n);
      })
      .catch(() => {});
  }, []);
  const chooseAvgDays = (n) => {
    setAvgDays(n);
    AsyncStorage.setItem(AVG_PERIOD_KEY, String(n)).catch(() => {});
  };
  const customDays = parseInt(customDaysInput, 10);
  const canSaveCustomDays = customDays >= 1 && customDays <= 3650;
  const [slotFilter, setSlotFilter] = useState('All');
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  // Reading whose Edit / Hide / Delete sheet is open.
  const [actionItem, setActionItem] = useState(null);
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
  // Carbs saved without a reading that the user chose to show here, listed after
  // the day's readings. Kept out of `entries`, so averages, reminders and
  // reports only ever see readings. They have no slot, so only "All" shows them.
  const carbsByDate = {};
  if (slotFilter === 'All') {
    carbLog.filter((r) => r.inLogbook).forEach((r) => {
      const date = toLocalIso(new Date(r.at));
      carbsByDate[date] = carbsByDate[date] || [];
      carbsByDate[date].push({ id: r.id, carbRecord: r });
    });
  }
  const doctorVisitSet = new Set(doctorVisits);
  // A visit date with no logs that day still gets its own (empty) section, so
  // its divider shows up as a timeline anchor even without readings attached.
  const dateKeys = Array.from(new Set([...Object.keys(byDate), ...Object.keys(carbsByDate), ...doctorVisits])).sort((a, b) =>
    b.localeCompare(a)
  );
  const sections = dateKeys.map((dateStr) => ({
    dateStr,
    data: [...(byDate[dateStr] || []), ...(carbsByDate[dateStr] || [])],
  }));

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

  // Dynamic slot average over the chosen period (today counts as day 1).
  const avgCutoff = (() => {
    if (!avgDays) return '';
    const d = new Date();
    d.setDate(d.getDate() - (avgDays - 1));
    return toLocalIso(d);
  })();
  const inAvgPeriod = (e) => !avgCutoff || e.date >= avgCutoff;
  const slotMatches = entries.filter(
    (e) => e.slot === selectedAvgSlot && e.reading && !e.isExtremeLow && !e.isExtremeHigh && inAvgPeriod(e)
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

  const openCarbRecord = (record) => {
    Alert.alert(
      carbLogTitle(record),
      `${formatClock(record.at)} · ${record.carbs} g carbs\n\n${describeRecordFoods(record)}`,
      [
        { text: 'Close', style: 'cancel' },
        {
          // Stays in the Carbs page's saved list.
          text: 'Remove from logbook',
          onPress: () => onChangeCarbLog(carbLog.map((r) => (r.id === record.id ? { ...r, inLogbook: false } : r))),
        },
      ],
      { cancelable: true }
    );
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

  // Hero card extras for the selected slot: share of readings in the slot's
  // target range, and the last 7 days' readings as a mini bar chart.
  const slotAll = entries.filter(
    (e) => e.slot === selectedAvgSlot && e.reading !== '' && e.reading != null && !isNaN(e.reading)
  );
  const slotInPeriod = slotAll.filter(inAvgPeriod);
  const inRangePct = slotInPeriod.length
    ? Math.round((slotInPeriod.filter((e) => classifyEntry(e, targets) === 'in').length / slotInPeriod.length) * 100)
    : null;
  const weekBars = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const iso = toLocalIso(d);
    const dayVals = slotAll.filter((e) => e.date === iso).map((e) => Number(e.reading));
    if (!dayVals.length) return { key: iso, height: 6, empty: true, today: i === 6 };
    const v = dayVals.reduce((a, b) => a + b, 0) / dayVals.length;
    const pct = Math.min(1, Math.max(0.1, (v - 40) / 220));
    return { key: iso, height: Math.round(pct * 48), empty: false, today: i === 6 };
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
          <View style={styles.heroPillRow}>
            <TouchableOpacity style={styles.heroPill} onPress={() => setPickerOpen(true)}>
              <Text style={styles.heroPillText} numberOfLines={1}>{selectedAvgSlot} avg</Text>
              <Feather name="chevron-down" size={14} color={COLORS.onAccent} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.heroPill}
              onPress={() => setPeriodPickerOpen(true)}
              accessibilityLabel={`Average period: ${periodLabel(avgDays)}. Change`}
            >
              <Feather name="calendar" size={12} color={COLORS.onAccent} />
              <Text style={styles.heroPillText} numberOfLines={1}>{periodLabel(avgDays)}</Text>
              <Feather name="chevron-down" size={14} color={COLORS.onAccent} />
            </TouchableOpacity>
          </View>
          <View style={styles.heroBody}>
            <View style={styles.heroLeft}>
              <View style={styles.rowBaseline}>
                <Text style={styles.heroValue}>{avgValue}</Text>
                {avgValue !== '—' && <Text style={styles.heroUnit}> mg/dL</Text>}
              </View>
              <Text style={styles.heroSub}>
                {inRangePct !== null
                  ? `${inRangePct}% in range · ${slotInPeriod.length} reading${slotInPeriod.length === 1 ? '' : 's'}`
                  : avgDays
                  ? `No readings in the last ${periodLabel(avgDays)}`
                  : 'No readings for this slot yet'}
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
        renderSectionHeader={({ section: { dateStr } }) => (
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
              {byDate[dateStr] && (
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
          if (item.carbRecord) {
            const record = item.carbRecord;
            const foods = record.label ? record.items.map((x) => x.name).join(', ') : '';
            return (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.7}
                onPress={() => openCarbRecord(record)}
                accessibilityHint="Shows the foods, with an option to remove it from the logbook."
              >
                <View style={[styles.slotTag, { backgroundColor: COLORS.accentSoft }]}>
                  <Feather name="pie-chart" size={16} color={COLORS.accent} />
                </View>
                <View style={styles.cardMain}>
                  <Text style={styles.cardTitle} numberOfLines={1}>{carbLogTitle(record)}</Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {formatClock(record.at)}
                    {foods ? ` · ${foods}` : ''}
                  </Text>
                </View>
                <View style={[styles.cardRight, styles.carbCardRight]}>
                  <Text style={[styles.cardValue, { color: COLORS.accent }]}>{record.carbs} g</Text>
                  <Text style={[styles.cardStatus, { color: COLORS.accent }]}>CARBS</Text>
                </View>
              </TouchableOpacity>
            );
          }
          const status = getReadingStatus(
            item.reading,
            item.isExtremeLow,
            item.isExtremeHigh,
            targetForSlot(targets, item.slot)
          );
          const doseMeta = [];
          if (item.time) doseMeta.push(item.time);
          if (item.am) doseMeta.push(`${item.am}u AM`);
          if (item.pm) doseMeta.push(`${item.pm}u PM`);
          if (item.extra) doseMeta.push(`${item.extra}u Ext`);

          return (
            <TouchableOpacity
              style={[styles.card, item.hidden && styles.cardHidden]}
              activeOpacity={0.7}
              onPress={() => onEditEntry(item)}
              onLongPress={() => setActionItem(item)}
              accessibilityHint="Opens the reading to edit. Long-press for more actions."
            >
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
                    <Text style={styles.cardNote} numberOfLines={1}>{item.note}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.cardRight}>
                <Text style={[styles.cardValue, { color: status.color }]}>{item.reading}</Text>
                <Text style={[styles.cardStatus, { color: status.color }]}>{status.text}</Text>
              </View>

              <TouchableOpacity
                style={styles.moreBtn}
                onPress={() => setActionItem(item)}
                hitSlop={{ top: 6, bottom: 6, left: 4, right: 6 }}
                accessibilityLabel="More actions"
              >
                {item.hidden ? (
                  <Feather name="eye-off" size={15} color={COLORS.muted} />
                ) : (
                  <Feather name="more-vertical" size={18} color={COLORS.muted} />
                )}
              </TouchableOpacity>
            </TouchableOpacity>
          );
        }}
      />

      {/* Edit / Hide / Delete for one reading */}
      <Modal visible={!!actionItem} transparent animationType="slide" onRequestClose={() => setActionItem(null)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setActionItem(null)}>
          <Pressable style={styles.actionSheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            {actionItem && (
              <>
                <Text style={styles.actionSheetTitle} numberOfLines={1}>
                  {actionItem.slot} · {actionItem.reading} mg/dL
                </Text>
                <Text style={styles.actionSheetSub}>
                  {formatDateHeader(actionItem.date)}
                  {actionItem.time ? ` · ${actionItem.time}` : ''}
                </Text>
                {[
                  { key: 'edit', icon: 'edit-2', label: 'Edit reading', color: COLORS.ink },
                  {
                    key: 'hide',
                    icon: actionItem.hidden ? 'eye' : 'eye-off',
                    label: actionItem.hidden ? 'Show in reports & trends' : 'Hide from reports & trends',
                    color: COLORS.ink,
                  },
                  { key: 'delete', icon: 'trash-2', label: 'Delete reading', color: COLORS.danger },
                ].map((a) => (
                  <TouchableOpacity
                    key={a.key}
                    style={styles.actionRow}
                    onPress={() => {
                      const item = actionItem;
                      setActionItem(null);
                      if (a.key === 'edit') onEditEntry(item);
                      else if (a.key === 'hide') onToggleHideEntry(item.id);
                      else handleDeletePress(item.id);
                    }}
                  >
                    <View style={[styles.actionIcon, a.key === 'delete' && styles.actionIconDanger]}>
                      <Feather name={a.icon} size={17} color={a.color} />
                    </View>
                    <Text style={[styles.actionLabel, { color: a.color }]}>{a.label}</Text>
                  </TouchableOpacity>
                ))}
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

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

      {/* Avg period picker */}
      <OptionSheet
        visible={periodPickerOpen}
        title="Average over"
        options={AVG_PERIOD_OPTIONS}
        selected={isPresetDays(avgDays) ? String(avgDays) : 'custom'}
        onSelect={(opt) => {
          setPeriodPickerOpen(false);
          if (opt.key === 'custom') {
            setCustomDaysInput(isPresetDays(avgDays) ? '' : String(avgDays));
            setCustomDaysOpen(true);
          } else {
            chooseAvgDays(parseInt(opt.key, 10));
          }
        }}
        onClose={() => setPeriodPickerOpen(false)}
      />

      {/* Custom number of days */}
      <Modal visible={customDaysOpen} transparent animationType="fade" onRequestClose={() => setCustomDaysOpen(false)}>
        <Pressable style={styles.customDaysBackdrop} onPress={() => setCustomDaysOpen(false)}>
          <Pressable style={styles.customDaysCard} onPress={() => {}}>
            <Text style={styles.customDaysTitle}>Average over the last…</Text>
            <View style={styles.customDaysRow}>
              <TextInput
                style={styles.customDaysInput}
                value={customDaysInput}
                onChangeText={(v) => setCustomDaysInput(v.replace(/[^0-9]/g, '').slice(0, 4))}
                keyboardType="number-pad"
                placeholder="45"
                placeholderTextColor={COLORS.placeholder}
                autoFocus
                accessibilityLabel="Number of days"
              />
              <Text style={styles.customDaysUnit}>days</Text>
            </View>
            <View style={styles.customDaysActions}>
              <TouchableOpacity style={styles.customDaysCancel} onPress={() => setCustomDaysOpen(false)}>
                <Text style={styles.customDaysCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.customDaysSave, !canSaveCustomDays && styles.customDaysSaveDisabled]}
                disabled={!canSaveCustomDays}
                onPress={() => {
                  chooseAvgDays(customDays);
                  setCustomDaysOpen(false);
                }}
              >
                <Text style={[styles.customDaysSaveText, !canSaveCustomDays && styles.customDaysSaveTextDisabled]}>
                  Apply
                </Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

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
  hero: { backgroundColor: COLORS.hero, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16, gap: 4 },
  heroBody: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  heroLeft: { flex: 1, gap: 4 },
  heroPillRow: { flexDirection: 'row', gap: 6 },
  customDaysBackdrop: { flex: 1, backgroundColor: COLORS.scrim, alignItems: 'center', justifyContent: 'center', padding: 24 },
  customDaysCard: { width: '100%', maxWidth: 340, backgroundColor: COLORS.surface, borderRadius: 22, padding: 20, gap: 14 },
  customDaysTitle: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  customDaysRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  customDaysInput: { flex: 1, height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.accent, paddingHorizontal: 14, fontSize: 22, fontWeight: '800', color: COLORS.ink },
  customDaysUnit: { fontSize: 16, fontWeight: '700', color: COLORS.muted },
  customDaysActions: { flexDirection: 'row', gap: 10 },
  customDaysCancel: { flex: 1, height: 48, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  customDaysCancelText: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  customDaysSave: { flex: 1, height: 48, borderRadius: 14, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  customDaysSaveDisabled: { backgroundColor: COLORS.track },
  customDaysSaveText: { fontSize: 15, fontWeight: '700', color: COLORS.onAccent },
  customDaysSaveTextDisabled: { color: COLORS.muted },
  heroPill: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  heroPillText: { flexShrink: 1, color: COLORS.onAccent, fontSize: 12, fontWeight: '600' },
  rowBaseline: { flexDirection: 'row', alignItems: 'baseline' },
  heroValue: { fontSize: 34, fontWeight: '800', color: COLORS.onAccent, letterSpacing: -1 },
  heroUnit: { fontSize: 13, fontWeight: '600', color: COLORS.heroMuted },
  heroSub: { fontSize: 12, fontWeight: '500', color: COLORS.heroMuted },
  heroBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 48, marginLeft: 12 },
  heroBar: { width: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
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

  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, paddingLeft: 10, paddingRight: 2, paddingVertical: 7, marginBottom: 6, gap: 10 },
  cardHidden: { opacity: 0.45 },
  slotTag: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  slotTagText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  cardMain: { flex: 1, minWidth: 0, gap: 1 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { flexShrink: 1, fontSize: 14.5, fontWeight: '700', color: COLORS.ink },
  sourceBadge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  sourceBadgeAcc: { backgroundColor: COLORS.acc },
  sourceBadgeFree: { backgroundColor: COLORS.free },
  sourceBadgeText: { fontSize: 10, fontWeight: '800', color: COLORS.onAccent },
  carbChip: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: COLORS.accentSoft, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  carbChipText: { fontSize: 10.5, fontWeight: '800', color: COLORS.accent },
  cardMeta: { fontSize: 12, fontWeight: '500', color: COLORS.muted },
  cardNoteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  cardNoteIcon: { marginTop: 2 },
  cardNote: { flex: 1, fontSize: 11.5, fontWeight: '500', color: COLORS.muted, fontStyle: 'italic' },
  cardRight: { alignItems: 'flex-end' },
  carbCardRight: { paddingRight: 10 },
  cardValue: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  cardStatus: { fontSize: 9.5, fontWeight: '700', letterSpacing: 0.3, marginTop: 1 },
  moreBtn: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },

  sheetBackdrop: { flex: 1, backgroundColor: COLORS.scrim, justifyContent: 'flex-end' },
  actionSheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D5DBD9', marginBottom: 12 },
  actionSheetTitle: { fontSize: 18, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.3 },
  actionSheetSub: { fontSize: 13, color: COLORS.muted, marginTop: 2, marginBottom: 10 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  actionIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: COLORS.chip, alignItems: 'center', justifyContent: 'center' },
  actionIconDanger: { backgroundColor: '#FDECEA' },
  actionLabel: { fontSize: 15, fontWeight: '600' },
});
