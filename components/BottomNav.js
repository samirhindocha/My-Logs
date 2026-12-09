import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';

const LEFT_TABS = [
  { id: 'log', label: 'Logbook', icon: 'book-open' },
  { id: 'trends', label: 'Trends', icon: 'trending-up' },
];
const RIGHT_TABS = [
  { id: 'carbs', label: 'Carbs', icon: 'pie-chart' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

// Bottom tab bar shared by the main pages: Logbook, Trends, Carbs and
// Settings, with a raised "+" button in the middle for a new reading.
// onNavigate(id) switches page; onAdd opens a new reading.
export default function BottomNav({ active, onNavigate, onAdd }) {
  const renderTab = ({ id, label, icon }) => {
    const isActive = active === id;
    return (
      <TouchableOpacity
        key={id}
        style={styles.tab}
        onPress={isActive ? undefined : () => onNavigate(id)}
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
      >
        <Feather name={icon} size={21} color={isActive ? COLORS.accent : COLORS.muted} />
        <Text style={[styles.tabText, isActive && styles.tabTextActive]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.bar}>
      {LEFT_TABS.map(renderTab)}
      <View style={styles.fabSlot}>
        <TouchableOpacity style={styles.fab} onPress={onAdd} accessibilityLabel="New reading">
          <Feather name="plus" size={28} color={COLORS.onAccent} />
        </TouchableOpacity>
      </View>
      {RIGHT_TABS.map(renderTab)}
    </View>
  );
}

// Space a page should leave at its bottom so content isn't hidden under the bar.
export const BOTTOM_NAV_HEIGHT = 72;

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: BOTTOM_NAV_HEIGHT,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  tab: { flex: 1, height: 56, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabText: { fontSize: 11, fontWeight: '600', color: COLORS.muted },
  tabTextActive: { fontWeight: '700', color: COLORS.accent },
  fabSlot: { width: 72, alignItems: 'center' },
  fab: {
    width: 58,
    height: 58,
    marginTop: -30,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.accent,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
});
