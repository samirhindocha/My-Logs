import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, TextInput, BackHandler, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { SIZES, findServingSize, formatQty, round1, servingSizeGroups } from '../utils/carbs';

const QTY_PRESETS = [0.5, 1, 1.5, 2, 3];
const GRAMS = 'g'; // size meaning "type the weight in grams"

// Bottom sheet for choosing how much of a food is on the plate. Drawn as an
// overlay inside its parent (not a Modal) so it can sit on top of the food
// search Modal. `initial` ({ serving, grams, qty }) pre-fills it when editing a
// plate item; onConfirm gets { serving, grams, qty } with grams per serving.
// onChangeCarbs(foodId, carbsPer100g | null), when given, lets the user set
// their own carbs for the food (null restores the listed value).
export default function PortionSheet({ visible, food, initial, isEditing, onConfirm, onRemove, onClose, onChangeCarbs }) {
  const servings = food?.servings?.length ? food.servings : [['serving', 100]];
  const allowGrams = !!food && !food.perServingOnly;

  const groups = servingSizeGroups(food);

  const [groupIdx, setGroupIdx] = useState(0);
  const [size, setSize] = useState('medium');
  const [qty, setQty] = useState(1);
  const [gramsInput, setGramsInput] = useState('');
  const [carbEditOpen, setCarbEditOpen] = useState(false);
  const [carbInput, setCarbInput] = useState('');

  useEffect(() => {
    if (!visible || !food) return;
    // Starts on the food's default serving, or the one being edited.
    const start =
      (initial && findServingSize(groups, initial.serving, initial.grams)) ||
      findServingSize(groups, servings[0][0], servings[0][1]) ||
      { group: 0, size: 'medium' };
    setGroupIdx(start.group);
    setSize(start.size);
    if (initial && initial.serving === 'g') {
      setSize(GRAMS);
      setGramsInput(String(round1(initial.grams * initial.qty)));
      setQty(1);
    } else if (initial) {
      setQty(initial.qty || 1);
      setGramsInput('');
    } else {
      setQty(1);
      setGramsInput('');
    }
    setCarbEditOpen(false);
    // Keyed on the id: the food object is rebuilt when its carbs are edited,
    // and that shouldn't reset the chosen portion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, food?.id]);

  // Android back closes the sheet before anything underneath.
  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  if (!visible || !food) return null;

  const inGrams = size === GRAMS;
  const group = groups[groupIdx] || groups[0];
  const [servingLabel, servingGrams] = group.sizes[inGrams ? 'medium' : size];
  const typedGrams = parseFloat(gramsInput) || 0;
  const totalGrams = inGrams ? typedGrams : servingGrams * qty;
  const per = (v) => round1(((v || 0) * totalGrams) / 100);
  const carbs = per(food.carbs);
  const fiber = per(food.fiber);
  const sugar = per(food.sugar);
  const net = round1(Math.max(0, carbs - fiber));
  const pct = (v) => (carbs > 0 ? Math.min(100, (v / carbs) * 100) : 0);
  const canConfirm = totalGrams > 0;

  const handleConfirm = () => {
    if (!canConfirm) return;
    if (inGrams) onConfirm({ serving: 'g', grams: typedGrams, qty: 1 });
    else onConfirm({ serving: servingLabel, grams: servingGrams, qty });
  };

  // Carbs are edited per the food's first serving (what the search list shows)
  // and stored per 100 g like everything else.
  const [baseLabel, baseGrams] = servings[0];
  const baseServingCarbs = round1((food.carbs * baseGrams) / 100);
  const baseText = food.perServingOnly ? baseLabel : `${baseLabel} (${baseGrams} g)`;
  const openCarbEdit = () => {
    setCarbInput(String(baseServingCarbs));
    setCarbEditOpen(true);
  };
  const typedCarbs = parseFloat(carbInput);
  const canSaveCarbs = carbInput.trim() !== '' && typedCarbs >= 0;
  const saveCarbs = () => {
    if (!canSaveCarbs) return;
    onChangeCarbs(food.id, (typedCarbs * 100) / baseGrams);
    setCarbEditOpen(false);
  };
  const resetCarbs = () => {
    onChangeCarbs(food.id, null);
    setCarbEditOpen(false);
  };

  const sizeOptions = SIZES.map((s) => {
    const g = group.sizes[s][1];
    return {
      key: s,
      label: s[0].toUpperCase() + s.slice(1),
      sub: food.perServingOnly ? `${round1((food.carbs * g) / 100)} g carbs` : `${g} g`,
    };
  });
  if (allowGrams) sizeOptions.push({ key: GRAMS, label: 'Grams', sub: 'type weight' });

  return (
    <View style={styles.overlay}>
      <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
          <View style={styles.titleRow}>
            <View style={styles.titleCol}>
              <Text style={styles.title} numberOfLines={2}>{food.name}</Text>
              <Text style={styles.subtitle}>
                {food.perServingOnly
                  ? `${food.carbs} g carbs per ${servings[0][0]}`
                  : `${food.carbs} g carbs per 100 g`}
                {food.carbsEdited ? ' · your value' : ''}
              </Text>
              {onChangeCarbs && !carbEditOpen && (
                <TouchableOpacity style={styles.editCarbsLink} onPress={openCarbEdit} hitSlop={{ top: 8, bottom: 8 }}>
                  <Feather name="edit-2" size={12} color={COLORS.accent} />
                  <Text style={styles.editCarbsText}>Edit carbs</Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
              <Feather name="x" size={19} color={COLORS.ink} />
            </TouchableOpacity>
          </View>

          {carbEditOpen && (
            <View style={styles.carbEditCard}>
              <Text style={styles.carbEditLabel}>Carbs in 1 {baseText}</Text>
              <View style={styles.carbEditRow}>
                <TextInput
                  style={styles.carbEditInput}
                  value={carbInput}
                  onChangeText={(v) => setCarbInput(v.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={COLORS.placeholder}
                  autoFocus
                  selectTextOnFocus
                  accessibilityLabel={`Carbs in grams per ${baseText}`}
                />
                <Text style={styles.gramsUnit}>g</Text>
                <TouchableOpacity
                  style={[styles.carbSaveBtn, !canSaveCarbs && styles.confirmBtnDisabled]}
                  disabled={!canSaveCarbs}
                  onPress={saveCarbs}
                >
                  <Text style={[styles.carbSaveText, !canSaveCarbs && styles.confirmTextDisabled]}>Save</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.carbEditHint}>
                Used for this food from now on, in search and on the plate.
                {food.carbsEdited
                  ? ` Listed value: ${round1((food.defaultCarbs * baseGrams) / 100)} g.`
                  : ''}
              </Text>
              <View style={styles.carbEditActions}>
                {food.carbsEdited && (
                  <TouchableOpacity onPress={resetCarbs} hitSlop={{ top: 8, bottom: 8 }}>
                    <Text style={styles.carbResetText}>Reset to listed value</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => setCarbEditOpen(false)} hitSlop={{ top: 8, bottom: 8 }}>
                  <Text style={styles.carbCancelText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {groups.length > 1 && (
            <>
              <Text style={styles.label}>Serving</Text>
              <View style={styles.presetRow}>
                {groups.map((gr, i) => {
                  const active = !inGrams && groupIdx === i;
                  return (
                    <TouchableOpacity
                      key={gr.label}
                      style={[styles.preset, active && styles.presetActive]}
                      onPress={() => {
                        setGroupIdx(i);
                        if (inGrams) setSize('medium');
                      }}
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.presetText, active && styles.presetTextActive]} numberOfLines={1}>{gr.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          <Text style={styles.label}>Size · {group.label}</Text>
          <View style={styles.sizeGrid}>
            {sizeOptions.map((opt) => {
              const active = size === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.sizeBtn, active && styles.sizeBtnActive]}
                  onPress={() => setSize(opt.key)}
                  accessibilityState={{ selected: active }}
                >
                  <Text style={styles.sizeLabel} numberOfLines={1}>{opt.label}</Text>
                  {opt.sub ? <Text style={styles.sizeSub}>{opt.sub}</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>

          {inGrams ? (
            <>
              <Text style={styles.label}>Weight</Text>
              <View style={styles.gramsRow}>
                <TextInput
                  style={styles.gramsInput}
                  value={gramsInput}
                  onChangeText={(v) => setGramsInput(v.replace(/[^0-9.]/g, ''))}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor={COLORS.placeholder}
                  autoFocus
                />
                <Text style={styles.gramsUnit}>g</Text>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.label}>How many</Text>
              <View style={styles.qtyRow}>
                <TouchableOpacity
                  style={styles.qtyBtn}
                  onPress={() => setQty((q) => Math.max(0.5, q - 0.5))}
                  accessibilityLabel="Fewer"
                >
                  <Feather name="minus" size={20} color={COLORS.ink} />
                </TouchableOpacity>
                <View style={styles.qtyCenter}>
                  <Text style={styles.qtyValue}>{formatQty(qty)}</Text>
                  {!food.perServingOnly && <Text style={styles.qtySub}>{round1(totalGrams)} g total</Text>}
                </View>
                <TouchableOpacity
                  style={[styles.qtyBtn, styles.qtyBtnAccent]}
                  onPress={() => setQty((q) => Math.min(20, q + 0.5))}
                  accessibilityLabel="More"
                >
                  <Feather name="plus" size={20} color={COLORS.onAccent} />
                </TouchableOpacity>
              </View>
              <View style={[styles.presetRow, styles.qtyPresets]}>
                {QTY_PRESETS.map((q) => (
                  <TouchableOpacity
                    key={q}
                    style={[styles.preset, qty === q && styles.presetActive]}
                    onPress={() => setQty(q)}
                  >
                    <Text style={[styles.presetText, qty === q && styles.presetTextActive]}>{formatQty(q)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          <View style={styles.resultCard}>
            <View style={styles.resultTop}>
              <Text style={styles.resultLabel}>Carbs</Text>
              <Text style={styles.resultValue}>
                {carbs}
                <Text style={styles.resultUnit}> g</Text>
              </Text>
            </View>
            {[
              { label: 'Fiber', value: fiber, color: '#7C8A86' },
              { label: 'Sugar', value: sugar, color: COLORS.high },
              { label: 'Net carbs', value: net, color: COLORS.accent },
            ].map((r) => (
              <View key={r.label} style={styles.nutriRow}>
                <Text style={styles.nutriLabel}>{r.label}</Text>
                <View style={styles.nutriTrack}>
                  <View style={[styles.nutriFill, { width: `${pct(r.value)}%`, backgroundColor: r.color }]} />
                </View>
                <Text style={styles.nutriValue}>{r.value} g</Text>
              </View>
            ))}
          </View>

          <View style={styles.footerRow}>
            {isEditing && (
              <TouchableOpacity style={styles.removeBtn} onPress={onRemove} accessibilityLabel="Remove from plate">
                <Feather name="trash-2" size={19} color={COLORS.danger} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.confirmBtn, !canConfirm && styles.confirmBtnDisabled]}
              disabled={!canConfirm}
              onPress={handleConfirm}
            >
              <Feather name={isEditing ? 'check' : 'plus'} size={18} color={canConfirm ? COLORS.onAccent : COLORS.muted} />
              <Text style={[styles.confirmText, !canConfirm && styles.confirmTextDisabled]}>
                {isEditing ? `Update · ${carbs} g` : `Add ${carbs} g to plate`}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 20, elevation: 20 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.scrim },
  sheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '88%', paddingTop: 10 },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: '#D5DBD9', alignSelf: 'center' },
  sheetContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 22 },

  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  titleCol: { flex: 1 },
  title: { fontSize: 21, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.3 },
  subtitle: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  editCarbsLink: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginTop: 6 },
  editCarbsText: { fontSize: 13, fontWeight: '700', color: COLORS.accent },
  carbEditCard: { backgroundColor: COLORS.accentSoft, borderRadius: 16, padding: 12, marginTop: 14, gap: 8 },
  carbEditLabel: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  carbEditRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  carbEditInput: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: COLORS.accent, backgroundColor: COLORS.surface, paddingHorizontal: 14, fontSize: 20, fontWeight: '800', color: COLORS.ink },
  carbSaveBtn: { height: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  carbSaveText: { fontSize: 15, fontWeight: '700', color: COLORS.onAccent },
  carbEditHint: { fontSize: 12, color: COLORS.muted, lineHeight: 16 },
  carbEditActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  carbResetText: { fontSize: 13, fontWeight: '700', color: COLORS.danger },
  carbCancelText: { fontSize: 13, fontWeight: '700', color: COLORS.muted, marginLeft: 'auto' },
  closeBtn: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },

  label: { fontSize: 13, fontWeight: '600', color: COLORS.muted, marginTop: 16, marginBottom: 8 },
  sizeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sizeBtn: { minWidth: '30%', flexGrow: 1, height: 56, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  sizeBtnActive: { borderColor: COLORS.accent, backgroundColor: COLORS.accentSoft },
  sizeLabel: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  sizeSub: { fontSize: 12, color: COLORS.muted, marginTop: 1 },

  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qtyBtn: { width: 52, height: 52, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg, alignItems: 'center', justifyContent: 'center' },
  qtyBtnAccent: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  qtyCenter: { flex: 1, alignItems: 'center' },
  qtyValue: { fontSize: 34, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.8 },
  qtySub: { fontSize: 12, color: COLORS.muted },
  presetRow: { flexDirection: 'row', gap: 6 },
  qtyPresets: { marginTop: 10 },
  preset: { flex: 1, height: 38, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  presetActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  presetText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  presetTextActive: { color: COLORS.onAccent },

  gramsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  gramsInput: { flex: 1, height: 56, borderRadius: 16, borderWidth: 1.5, borderColor: COLORS.accent, paddingHorizontal: 16, fontSize: 24, fontWeight: '800', color: COLORS.ink },
  gramsUnit: { fontSize: 18, fontWeight: '700', color: COLORS.muted },

  resultCard: { backgroundColor: COLORS.bg, borderRadius: 18, padding: 14, marginTop: 16, gap: 10 },
  resultTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  resultLabel: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  resultValue: { fontSize: 30, fontWeight: '800', color: COLORS.accent, letterSpacing: -0.6 },
  resultUnit: { fontSize: 16, fontWeight: '700' },
  nutriRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nutriLabel: { width: 72, fontSize: 13, color: COLORS.muted },
  nutriTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: COLORS.border, overflow: 'hidden' },
  nutriFill: { height: 6, borderRadius: 3 },
  nutriValue: { width: 56, textAlign: 'right', fontSize: 13, fontWeight: '700', color: COLORS.ink },

  footerRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  removeBtn: { width: 54, height: 54, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  confirmBtn: { flex: 1, height: 54, borderRadius: 16, backgroundColor: COLORS.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  confirmBtnDisabled: { backgroundColor: COLORS.track },
  confirmText: { fontSize: 16, fontWeight: '700', color: COLORS.onAccent },
  confirmTextDisabled: { color: COLORS.muted },
});
