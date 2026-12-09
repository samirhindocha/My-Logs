import React from 'react';
import { StyleSheet, Text, View, Modal, TouchableOpacity, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';

// Bottom sheet with a single-choice list. `options` are strings, or
// { key, label } objects when the stored value differs from what's shown.
export default function OptionSheet({ visible, title, options, selected, onSelect, onClose }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
              <Feather name="x" size={18} color={COLORS.ink} />
            </TouchableOpacity>
          </View>
          {options.map((opt) => {
            const key = typeof opt === 'string' ? opt : opt.key;
            const label = typeof opt === 'string' ? opt : opt.label;
            const isActive = key === selected;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.option, isActive && styles.optionActive]}
                onPress={() => onSelect(opt)}
              >
                <Text style={[styles.optionText, isActive && styles.optionTextActive]}>{label}</Text>
                {isActive && <Feather name="check" size={18} color={COLORS.accent} />}
              </TouchableOpacity>
            );
          })}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: COLORS.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D5DBD9', marginBottom: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { fontSize: 20, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.3 },
  closeBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.chip, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 14, borderRadius: 14, marginTop: 4 },
  optionActive: { backgroundColor: COLORS.accentSoft },
  optionText: { fontSize: 15, fontWeight: '600', color: COLORS.ink },
  optionTextActive: { fontWeight: '700', color: COLORS.accent },
});
