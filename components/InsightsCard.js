import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';

const TYPE_STYLE = {
  low: { icon: 'arrow-down', color: COLORS.low, bg: COLORS.lowSoft },
  high: { icon: 'arrow-up', color: COLORS.high, bg: COLORS.highSoft },
  change: { icon: 'activity', color: COLORS.ink, bg: COLORS.track },
  good: { icon: 'check', color: COLORS.accent, bg: COLORS.accentSoft },
};

// "Patterns" card on the Trends page. `result` comes from buildInsights().
export default function InsightsCard({ result, periodLabel }) {
  const { enoughData, insights } = result;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Patterns</Text>
        <Text style={styles.period}>{periodLabel}</Text>
      </View>

      {insights.map((item) => {
        const look = TYPE_STYLE[item.type];
        return (
          <View key={item.key} style={styles.row}>
            <View style={[styles.icon, { backgroundColor: look.bg }]}>
              <Feather name={look.icon} size={17} color={look.color} />
            </View>
            <View style={styles.textCol}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowDetail}>{item.detail}</Text>
            </View>
          </View>
        );
      })}

      {insights.length === 0 && (
        <Text style={styles.empty}>
          {enoughData
            ? 'No clear patterns in this period.'
            : 'Not enough readings in this period yet. Log a few more or choose a longer period.'}
        </Text>
      )}

      {insights.length > 0 && (
        <Text style={styles.caption}>
          Based only on the readings you logged. Talk to your doctor before changing your insulin.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 22, padding: 16, marginBottom: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  title: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  period: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  icon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  textCol: { flex: 1 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  rowDetail: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  empty: { fontSize: 13, color: COLORS.muted, lineHeight: 18, marginTop: 10 },
  caption: { fontSize: 11, color: COLORS.muted, lineHeight: 15, marginTop: 14 },
});
