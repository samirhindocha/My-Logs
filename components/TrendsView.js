import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SLOTS, COLORS } from '../constants/theme';
import { getReadingStatus } from '../utils/storage';
import { DEFAULT_TARGETS, classifyEntry, targetForSlot } from '../utils/targets';
import { buildInsights } from '../utils/insights';
import BottomNav from './BottomNav';
import OptionSheet from './OptionSheet';
import LabsCard from './LabsCard';
import InsightsCard from './InsightsCard';

const PERIOD_OPTIONS = [
  { label: 'Last 5 days', days: 5 },
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 15 days', days: 15 },
  { label: 'Last 1 month', days: 30 },
  { label: 'Last 2 months', days: 60 },
  { label: 'Last 3 months', days: 90 },
];

// Y-axis lines: the target limits first, then round numbers wherever a label still fits.
const MIN_LEVEL_GAP = 28; // mg/dL, about one label height on the chart
const getYAxisLevels = ({ before, after }) =>
  [before.low, before.high, after.high, after.low, 250, 200, 100].reduce(
    (levels, v) => (levels.every((l) => Math.abs(l - v) >= MIN_LEVEL_GAP) ? [...levels, v] : levels),
    []
  );
const Y_AXIS_WIDTH = 30;

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Date -> "9 Nov"
const formatShortDate = (d) => `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;

const formatAxisDate = (dateStr) => {
  const parts = (dateStr || '').split('-');
  if (parts.length < 3) return dateStr || '';
  return `${parts[2]}/${parts[1]}`;
};

export default function TrendsView({
  entries = [],
  labRecords = [],
  targets = DEFAULT_TARGETS,
  onAddLabRecord,
  onDeleteLabRecord,
  onNavigate,
  onGoEntry,
}) {
  const [selectedPeriod, setSelectedPeriod] = useState(PERIOD_OPTIONS.find((p) => p.days === 90)); // Default: Last 3 months
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [plotWidth, setPlotWidth] = useState(0);

  // Filter entries within selected period range
  const now = new Date();
  const cutoffDate = new Date();
  cutoffDate.setDate(now.getDate() - selectedPeriod.days);
  const cutoffStr = cutoffDate.toISOString().split('T')[0];

  const periodEntries = entries.filter((e) => e.date >= cutoffStr && !e.hidden);

  // All valid numeric glucose readings plotted chronologically
  const allReadings = periodEntries
    .filter((e) => e.reading && !isNaN(e.reading) && !e.isExtremeLow && !e.isExtremeHigh)
    .sort((a, b) => {
      if (a.date === b.date) {
        return (a.time || '').localeCompare(b.time || '');
      }
      return a.date.localeCompare(b.date);
    });

  // Estimated HbA1c from the period's average glucose (ADAG formula).
  const validReadingValues = allReadings.map((e) => Number(e.reading));
  const avgGlucose = validReadingValues.length
    ? validReadingValues.reduce((a, b) => a + b, 0) / validReadingValues.length
    : null;
  const estimatedA1c = avgGlucose !== null ? ((avgGlucose + 46.7) / 28.7).toFixed(1) : null;

  // Insulin split averages
  const amDoses = periodEntries.map((e) => Number(e.am)).filter((v) => v > 0);
  const pmDoses = periodEntries.map((e) => Number(e.pm)).filter((v) => v > 0);
  const avgMorning = amDoses.length
    ? (amDoses.reduce((a, b) => a + b, 0) / amDoses.length).toFixed(1)
    : '0.0';
  const avgEvening = pmDoses.length
    ? (pmDoses.reduce((a, b) => a + b, 0) / pmDoses.length).toFixed(1)
    : '0.0';

  // Average by time slot
  const slotAverages = SLOTS.filter((s) => s.name !== 'Custom').map((slot) => {
    const matching = periodEntries.filter(
      (e) => e.slot === slot.name && e.reading && !e.isExtremeLow && !e.isExtremeHigh
    );
    const avg = matching.length
      ? Math.round(matching.reduce((acc, curr) => acc + Number(curr.reading), 0) / matching.length)
      : null;
    return { name: slot.name, avg, count: matching.length };
  });

  // Chart coordinate calculation (bounded to 20 - 350 mg/dL to prevent top/bottom dot cutoffs)
  const chartHeight = 140;
  const yMin = 20;
  const yMax = 350;
  const getY = (val) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return chartHeight - ((clamped - yMin) / (yMax - yMin)) * chartHeight;
  };

  const yAxisLevels = getYAxisLevels(targets);
  const sameTargets = targets.before.low === targets.after.low && targets.before.high === targets.after.high;
  const targetBands = sameTargets ? [targets.before] : [targets.after, targets.before];

  // X axis runs along the real calendar timeline, from the start of the selected
  // period through to today — so the plot always extends up to "today", even if
  // the most recent reading was logged a few days ago.
  const periodStartMs = cutoffDate.getTime();
  const todayMs = now.getTime();
  const totalRangeMs = Math.max(1, todayMs - periodStartMs);
  const getX = (dateStr) => {
    const t = new Date(dateStr).getTime();
    const usableWidth = Math.max(0, plotWidth - 12);
    const ratio = Math.min(1, Math.max(0, (t - periodStartMs) / totalRangeMs));
    return 6 + ratio * usableWidth;
  };

  const chartPoints = allReadings.map((item) => {
    const y = getY(Number(item.reading));
    return {
      x: getX(item.date),
      y: Math.max(8, Math.min(chartHeight - 8, y)),
      reading: item.reading,
      slot: item.slot,
      date: item.date,
    };
  });

  // Line segments connecting consecutive readings (pure-View rotated bars, no SVG dependency).
  // RN rotates a View around its own center, so each bar is centered on the segment's midpoint.
  const LINE_THICKNESS = 1.5;
  const lineSegments = chartPoints.slice(1).map((pt, i) => {
    const prev = chartPoints[i];
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const midX = (prev.x + pt.x) / 2;
    const midY = (prev.y + pt.y) / 2;
    return { left: midX - length / 2, top: midY - LINE_THICKNESS / 2, length, angle };
  });

  // Bottom axis labels: evenly-spaced dates spanning the period start through today.
  const xAxisLabels = Array.from({ length: 5 }, (_, i) => {
    const t = periodStartMs + (i / 4) * totalRangeMs;
    const dateStr = new Date(t).toISOString().split('T')[0];
    return { x: getX(dateStr), text: formatAxisDate(dateStr) };
  });

  // Share of all numeric readings in the period that sit in their slot's target range.
  const periodLevels = periodEntries
    .filter((e) => e.reading !== '' && e.reading != null && !isNaN(e.reading))
    .map((e) => classifyEntry(e, targets));
  const inRangePct = periodLevels.length
    ? Math.round((periodLevels.filter((l) => l === 'in').length / periodLevels.length) * 100)
    : null;
  const insights = buildInsights(entries, targets, { cutoff: cutoffStr, days: selectedPeriod.days });
  const rangeSubtitle = `${formatShortDate(cutoffDate)} – ${formatShortDate(now)}`;

  return (
    <View style={styles.flexOne}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerDate}>{rangeSubtitle}</Text>
          <Text style={styles.headerTitle}>Trends</Text>
        </View>
        <TouchableOpacity style={styles.periodBtn} onPress={() => setPeriodPickerOpen(true)}>
          <Text style={styles.periodBtnText}>{selectedPeriod.label.replace('Last ', '')}</Text>
          <Feather name="chevron-down" size={15} color={COLORS.ink} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* All readings chart */}
        <View style={styles.card}>
          <View style={styles.chartHeader}>
            <Text style={styles.cardTitle}>All readings</Text>
            <Text style={styles.unitText}>mg/dL{sameTargets ? ` · target ${targets.before.low}–${targets.before.high}` : ''}</Text>
          </View>
          {!sameTargets && (
            <Text style={styles.unitText}>
              Target {targets.before.low}–{targets.before.high} · after meals {targets.after.low}–{targets.after.high}
            </Text>
          )}

          <View style={styles.chartRow}>
            <View style={[styles.yAxisLabels, { height: chartHeight }]}>
              {yAxisLevels.map((level) => (
                <Text key={level} style={[styles.axisLabelY, { top: getY(level) - 7 }]}>
                  {level}
                </Text>
              ))}
            </View>

            <View
              style={[styles.chartArea, { height: chartHeight }]}
              onLayout={(e) => setPlotWidth(e.nativeEvent.layout.width)}
            >
              {/* Target range bands; the after-meal one is lighter when it differs */}
              {targetBands.map((band, i) => (
                <View
                  key={i}
                  style={[
                    styles.rangeBand,
                    { top: getY(band.high), height: getY(band.low) - getY(band.high) },
                    i < targetBands.length - 1 && styles.rangeBandLight,
                  ]}
                />
              ))}

              {yAxisLevels.map((level) => (
                <View key={level} style={[styles.gridLine, { top: getY(level) }]} />
              ))}

              {lineSegments.map((seg, i) => (
                <View
                  key={i}
                  style={[
                    styles.lineSegment,
                    {
                      left: seg.left,
                      top: seg.top,
                      width: seg.length,
                      transform: [{ rotate: `${seg.angle}deg` }],
                    },
                  ]}
                />
              ))}

              {chartPoints.map((pt, i) => {
                const dotStatus = getReadingStatus(pt.reading, false, false, targetForSlot(targets, pt.slot));
                return (
                  <View key={i} style={[styles.dotContainer, { left: pt.x - 6, top: pt.y - 6 }]}>
                    <View style={[styles.chartDot, { backgroundColor: dotStatus.color }]} />
                  </View>
                );
              })}

              {chartPoints.length === 0 && (
                <View style={styles.noDataBox}>
                  <Text style={styles.noDataText}>No readings logged in this period</Text>
                </View>
              )}
            </View>
          </View>

          {xAxisLabels.length > 0 && (
            <View style={[styles.xAxisRow, { marginLeft: Y_AXIS_WIDTH + 6 }]}>
              {xAxisLabels.map((lbl, i) => (
                <Text key={i} style={[styles.axisLabelX, { left: lbl.x - 20 }]}>
                  {lbl.text}
                </Text>
              ))}
            </View>
          )}

          <View style={styles.legendRow}>
            {[
              { label: 'Low', color: COLORS.low },
              { label: 'In range', color: COLORS.accent },
              { label: 'High', color: COLORS.high },
            ].map((l) => (
              <View key={l.label} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: l.color }]} />
                <Text style={styles.legendText}>{l.label}</Text>
              </View>
            ))}
          </View>
        </View>

        <InsightsCard result={insights} periodLabel={selectedPeriod.label} />

        {/* Summary tiles */}
        <View style={styles.tileRow}>
          <View style={[styles.tile, styles.tileHero]}>
            <Text style={[styles.tileLabel, styles.tileLabelHero]}>Est. HbA1c</Text>
            <Text style={[styles.tileValue, styles.tileValueHero]}>{estimatedA1c ? `${estimatedA1c}%` : '—'}</Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>In range</Text>
            <Text style={[styles.tileValue, { color: COLORS.accent }]}>{inRangePct !== null ? `${inRangePct}%` : '—'}</Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>Avg glucose</Text>
            <Text style={styles.tileValue}>{avgGlucose !== null ? Math.round(avgGlucose) : '—'}</Text>
          </View>
        </View>
        <Text style={styles.a1cCaption}>
          HbA1c is estimated from this period's average glucose (ADAG: (avg + 46.7) ÷ 28.7). It is not a lab result — use "3 months" for a more meaningful estimate.
        </Text>

        {/* Lab HbA1c and weight (not tied to the selected period) */}
        <LabsCard records={labRecords} entries={entries} onAdd={onAddLabRecord} onDelete={onDeleteLabRecord} />

        {/* Average by time slot */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Average by time slot</Text>
          <View style={styles.slotsAvgList}>
            {slotAverages.map((slot) => {
              const status = getReadingStatus(slot.avg, false, false, targetForSlot(targets, slot.name));
              const barPercent = slot.avg ? Math.min(100, Math.max(8, (slot.avg / 280) * 100)) : 0;
              return (
                <View key={slot.name} style={styles.slotRow}>
                  <View style={styles.slotNameCol}>
                    <Text style={styles.slotNameText} numberOfLines={1}>{slot.name}</Text>
                    <Text style={styles.slotCountText}>{slot.count} reading{slot.count === 1 ? '' : 's'}</Text>
                  </View>
                  <View style={styles.barBackground}>
                    {slot.avg ? (
                      <View style={[styles.barFill, { width: `${barPercent}%`, backgroundColor: status.color }]} />
                    ) : null}
                  </View>
                  <Text style={[styles.slotAvgValue, slot.avg && { color: status.color }]}>{slot.avg || '—'}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Insulin split */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Insulin split</Text>
          <View style={styles.insulinSplitRow}>
            <View style={styles.insulinCol}>
              <Text style={styles.insulinVal}>
                {avgMorning}
                <Text style={styles.insulinUnit}> u</Text>
              </Text>
              <Text style={styles.insulinSub}>Morning avg</Text>
            </View>
            <View style={styles.insulinDivider} />
            <View style={styles.insulinCol}>
              <Text style={styles.insulinVal}>
                {avgEvening}
                <Text style={styles.insulinUnit}> u</Text>
              </Text>
              <Text style={styles.insulinSub}>Evening avg</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <OptionSheet
        visible={periodPickerOpen}
        title="Select period"
        options={PERIOD_OPTIONS.map((p) => ({ key: p.days, label: p.label }))}
        selected={selectedPeriod.days}
        onSelect={(opt) => {
          setSelectedPeriod(PERIOD_OPTIONS.find((p) => p.days === opt.key));
          setPeriodPickerOpen(false);
        }}
        onClose={() => setPeriodPickerOpen(false)}
      />

      <BottomNav active="trends" onNavigate={onNavigate} onAdd={onGoEntry} />
    </View>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerDate: { fontSize: 13, fontWeight: '500', color: COLORS.muted },
  headerTitle: { fontSize: 28, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.6, marginTop: 2 },
  periodBtn: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  periodBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  scrollContent: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 100 },

  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 22, padding: 16, marginBottom: 12, overflow: 'hidden' },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  unitText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  chartRow: { flexDirection: 'row', marginVertical: 6 },
  yAxisLabels: { width: Y_AXIS_WIDTH, position: 'relative', marginRight: 6 },
  axisLabelY: { position: 'absolute', left: 0, right: 0, fontSize: 10, fontWeight: '600', color: COLORS.muted, textAlign: 'right' },
  chartArea: { position: 'relative', flex: 1, overflow: 'hidden' },
  lineSegment: { position: 'absolute', height: 1.5, backgroundColor: 'rgba(16,24,40,0.35)' },
  xAxisRow: { position: 'relative', height: 14 },
  axisLabelX: { position: 'absolute', width: 40, top: 0, fontSize: 10, fontWeight: '600', color: COLORS.muted, textAlign: 'center' },
  rangeBand: { position: 'absolute', left: 0, right: 0, backgroundColor: COLORS.accentSoft, borderRadius: 6 },
  rangeBandLight: { opacity: 0.5 },
  gridLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(16,24,40,0.06)' },
  dotContainer: { position: 'absolute', width: 12, height: 12, alignItems: 'center', justifyContent: 'center' },
  chartDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: COLORS.surface },
  noDataBox: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  noDataText: { fontSize: 12.5, color: COLORS.muted, fontWeight: '600' },
  legendRow: { flexDirection: 'row', gap: 14, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11.5, fontWeight: '600', color: COLORS.muted },

  tileRow: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, padding: 12 },
  tileHero: { backgroundColor: COLORS.hero, borderColor: COLORS.hero },
  tileLabel: { fontSize: 11.5, fontWeight: '600', color: COLORS.muted },
  tileLabelHero: { color: COLORS.heroMuted },
  tileValue: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5, color: COLORS.ink, marginTop: 2 },
  tileValueHero: { color: COLORS.onAccent },
  a1cCaption: { fontSize: 11, color: COLORS.muted, lineHeight: 15, marginTop: 8, marginBottom: 12, paddingHorizontal: 2 },

  slotsAvgList: { marginTop: 12, gap: 12 },
  slotRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  slotNameCol: { width: 112 },
  slotNameText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  slotCountText: { fontSize: 10.5, fontWeight: '500', color: COLORS.muted, marginTop: 1 },
  barBackground: { flex: 1, height: 10, backgroundColor: COLORS.track, borderRadius: 5, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  slotAvgValue: { width: 36, textAlign: 'right', fontSize: 13.5, fontWeight: '800', color: COLORS.muted },

  insulinSplitRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  insulinCol: { flex: 1 },
  insulinVal: { fontSize: 24, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.5 },
  insulinUnit: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  insulinSub: { fontSize: 12, fontWeight: '600', color: COLORS.muted, marginTop: 2 },
  insulinDivider: { width: 1, height: 36, backgroundColor: COLORS.border, marginHorizontal: 16 },
});
