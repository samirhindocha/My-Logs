import React, { useEffect, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { FOODS, FOOD_CATEGORIES } from '../constants/foods';
import { round1, buildCustomFood, applyCarbOverrides, favouritesFirst } from '../utils/carbs';
import PortionSheet from './PortionSheet';

const CHIPS = ['All', 'Recent', 'My foods', ...FOOD_CATEGORIES];
const FAV_COLOR = '#E8A317'; // warm gold for a starred food

const defaultServingCarbs = (food) => {
  const [, g] = food.servings[0];
  return round1((food.carbs * g) / 100);
};

const servingText = (food) => {
  const [label, g] = food.servings[0];
  if (food.perServingOnly) return `per ${label}`;
  return `${label} · ${g} g · ${round1(food.carbs)} g per 100 g`;
};

// Full-screen food search for the carb counter. Tapping a food opens the
// portion sheet; the round "+" adds one default serving straight away.
export default function FoodSearchModal({
  visible,
  onClose,
  customFoods = [],
  recentFoodIds = [],
  carbOverrides = {},
  onChangeFoodCarbs,
  favouriteFoodIds = [],
  onToggleFavourite,
  plateCount,
  plateCarbs,
  onAddFood,
  onCreateCustomFood,
  onDeleteCustomFood,
}) {
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState('All');
  // Kept as an id so the sheet shows the food's latest carbs after an edit.
  const [portionFoodId, setPortionFoodId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [justAdded, setJustAdded] = useState({});

  useEffect(() => {
    if (visible) {
      setQuery('');
      setChip(recentFoodIds.length ? 'Recent' : 'All');
      setJustAdded({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const allFoods = useMemo(
    () => applyCarbOverrides([...customFoods, ...FOODS], carbOverrides),
    [customFoods, carbOverrides]
  );
  const portionFood = portionFoodId ? allFoods.find((f) => f.id === portionFoodId) || null : null;
  const setPortionFood = (food) => setPortionFoodId(food ? food.id : null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list;
    if (q) {
      // A search looks through every food, whatever chip is selected. It also
      // matches the category ("fruit" lists every fruit), from 3 letters and at
      // the start of a word so short queries don't pull in whole categories.
      // Name matches come first.
      const byName = allFoods.filter((food) => food.name.toLowerCase().includes(q));
      const byCat =
        q.length >= 3
          ? allFoods.filter(
              (food) =>
                !byName.includes(food) &&
                (food.cat || '').toLowerCase().split(/[^a-z]+/).some((word) => word.startsWith(q))
            )
          : [];
      list = [...byName, ...byCat];
    } else if (chip === 'Recent') {
      list = recentFoodIds.map((id) => allFoods.find((food) => food.id === id)).filter(Boolean);
    } else if (chip === 'My foods') {
      list = allFoods.filter((food) => food.custom);
    } else if (chip === 'All') {
      list = allFoods;
    } else {
      list = allFoods.filter((food) => food.cat === chip);
    }
    // Starred foods always come first.
    return favouritesFirst(list, favouriteFoodIds);
  }, [query, chip, allFoods, recentFoodIds, favouriteFoodIds]);

  const quickAdd = (food) => {
    const [label, g] = food.servings[0];
    onAddFood(food, { serving: label, grams: g, qty: 1 });
    setJustAdded((prev) => ({ ...prev, [food.id]: (prev[food.id] || 0) + 1 }));
  };

  const confirmDelete = (food) => {
    if (!food.custom) return;
    Alert.alert('Delete food', `Remove "${food.name}" from your foods?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDeleteCustomFood(food.id) },
    ]);
  };

  const emptyText = query.trim()
    ? `No food matches "${query.trim()}". Add it as your own food below.`
    : chip === 'Recent'
    ? 'Foods you add will show up here.'
    : chip === 'My foods'
    ? 'No foods of your own yet. Add one with its carbs from the label.'
    : 'Nothing here.';

  return (
    // Android back inside a Modal comes here (not BackHandler), so close the
    // top-most layer first.
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={() => {
        if (portionFood) setPortionFood(null);
        else if (formOpen) setFormOpen(false);
        else onClose();
      }}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconBtn} onPress={onClose} accessibilityLabel="Back to plate">
            <Feather name="chevron-left" size={22} color={COLORS.ink} />
          </TouchableOpacity>
          <View style={styles.searchBox}>
            <Feather name="search" size={18} color={COLORS.accent} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search food"
              placeholderTextColor={COLORS.placeholder}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search food"
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery('')} style={styles.clearBtn} accessibilityLabel="Clear search">
                <Feather name="x" size={14} color={COLORS.muted} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
            {CHIPS.map((c) => {
              const active = !query.trim() && chip === c;
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    setQuery('');
                    setChip(c);
                  }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{c}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <Text style={styles.listHeading}>
                {query.trim() ? `${results.length} result${results.length === 1 ? '' : 's'}` : chip}
              </Text>
              <Text style={styles.listHint}>carbs / serving</Text>
            </View>
          }
          ListEmptyComponent={<Text style={styles.emptyText}>{emptyText}</Text>}
          ListFooterComponent={
            <TouchableOpacity style={styles.customBtn} onPress={() => setFormOpen(true)}>
              <Feather name="plus" size={16} color={COLORS.accent} />
              <Text style={styles.customBtnText}>Add your own food with its carbs</Text>
            </TouchableOpacity>
          }
          renderItem={({ item }) => {
            const added = justAdded[item.id];
            const isFav = favouriteFoodIds.includes(item.id);
            return (
              <View style={styles.row}>
                <TouchableOpacity
                  style={styles.starBtn}
                  onPress={() => onToggleFavourite && onToggleFavourite(item.id)}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 4 }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isFav }}
                  accessibilityLabel={isFav ? `Remove ${item.name} from favourites` : `Add ${item.name} to favourites`}
                >
                  <Ionicons name={isFav ? 'star' : 'star-outline'} size={20} color={isFav ? FAV_COLOR : COLORS.placeholder} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.rowMain}
                  onPress={() => setPortionFood(item)}
                  onLongPress={() => confirmDelete(item)}
                >
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
                    {item.custom && (
                      <View style={styles.mineBadge}>
                        <Text style={styles.mineBadgeText}>MINE</Text>
                      </View>
                    )}
                    {item.carbsEdited && (
                      <View style={styles.editedBadge}>
                        <Text style={styles.editedBadgeText}>EDITED</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.rowSub} numberOfLines={1}>{servingText(item)}</Text>
                </TouchableOpacity>
                <Text style={styles.rowCarbs}>{defaultServingCarbs(item)} g</Text>
                <TouchableOpacity
                  style={[styles.addBtn, added && styles.addBtnDone]}
                  onPress={() => quickAdd(item)}
                  accessibilityLabel={`Add one ${item.servings[0][0]} of ${item.name}`}
                >
                  {added ? (
                    <Text style={styles.addedCount}>{added}</Text>
                  ) : (
                    <Feather name="plus" size={18} color={COLORS.accent} />
                  )}
                </TouchableOpacity>
              </View>
            );
          }}
        />

        <View style={styles.footer}>
          <TouchableOpacity style={styles.plateBar} onPress={onClose}>
            <Text style={styles.plateLabel}>Plate</Text>
            <Text style={styles.plateValue}>
              {plateCount} item{plateCount === 1 ? '' : 's'} · {plateCarbs} g
            </Text>
            <View style={styles.doneBtn}>
              <Text style={styles.doneText}>Done</Text>
            </View>
          </TouchableOpacity>
        </View>

        <PortionSheet
          visible={!!portionFood}
          food={portionFood}
          onChangeCarbs={onChangeFoodCarbs}
          onClose={() => setPortionFood(null)}
          onConfirm={(portion) => {
            onAddFood(portionFood, portion);
            setJustAdded((prev) => ({ ...prev, [portionFood.id]: (prev[portionFood.id] || 0) + 1 }));
            setPortionFood(null);
          }}
        />

        <CustomFoodForm
          visible={formOpen}
          initialName={query.trim()}
          onClose={() => setFormOpen(false)}
          onSave={(data) => {
            const food = buildCustomFood(data);
            onCreateCustomFood(food);
            setFormOpen(false);
            setQuery('');
            setChip('My foods');
            setPortionFood(food);
          }}
        />
      </View>
    </Modal>
  );
}

// Overlay form for a food that isn't in the list: name, serving, and the
// carbs (and optionally fiber) in one serving, e.g. from a pack's label.
function CustomFoodForm({ visible, initialName, onClose, onSave }) {
  const [name, setName] = useState('');
  const [servingLabel, setServingLabel] = useState('');
  const [grams, setGrams] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fiber, setFiber] = useState('');

  useEffect(() => {
    if (visible) {
      setName(initialName || '');
      setServingLabel('');
      setGrams('');
      setCarbs('');
      setFiber('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  if (!visible) return null;

  const numeric = (setter) => (v) => setter(v.replace(/[^0-9.]/g, ''));
  const canSave = name.trim().length > 0 && parseFloat(carbs) >= 0 && carbs !== '';

  const handleSave = () => {
    if (!canSave) {
      Alert.alert('Missing details', 'Enter a name and the carbs in one serving.');
      return;
    }
    onSave({ name, servingLabel, grams, carbs, fiber });
  };

  const Field = ({ label, value, onChangeText, placeholder, keyboardType, flex }) => (
    <View style={[styles.formField, flex && { flex }]}>
      <Text style={styles.formLabel}>{label}</Text>
      <TextInput
        style={styles.formInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.placeholder}
        keyboardType={keyboardType}
      />
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.formSheet}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formContent}>
          <View style={styles.formTitleRow}>
            <Text style={styles.formTitle}>Add your own food</Text>
            <TouchableOpacity style={styles.iconBtn} onPress={onClose} accessibilityLabel="Close">
              <Feather name="x" size={19} color={COLORS.ink} />
            </TouchableOpacity>
          </View>
          {Field({ label: 'Name', value: name, onChangeText: setName, placeholder: 'e.g. Mom\'s handvo' })}
          <View style={styles.formRow}>
            {Field({ label: 'Serving', value: servingLabel, onChangeText: setServingLabel, placeholder: 'piece, bowl…', flex: 1 })}
            {Field({ label: 'Weight (optional)', value: grams, onChangeText: numeric(setGrams), placeholder: 'grams', keyboardType: 'numeric', flex: 1 })}
          </View>
          <View style={styles.formRow}>
            {Field({ label: 'Carbs per serving', value: carbs, onChangeText: numeric(setCarbs), placeholder: 'g', keyboardType: 'numeric', flex: 1 })}
            {Field({ label: 'Fiber (optional)', value: fiber, onChangeText: numeric(setFiber), placeholder: 'g', keyboardType: 'numeric', flex: 1 })}
          </View>
          <Text style={styles.formHelp}>
            Use the "Total carbohydrate" from the pack label. Add the serving's weight to be able to count it in grams too.
          </Text>
          <TouchableOpacity style={[styles.formSave, !canSave && styles.formSaveDisabled]} onPress={handleSave}>
            <Text style={[styles.formSaveText, !canSave && styles.formSaveTextDisabled]}>Save food</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  searchBox: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: COLORS.surface, borderWidth: 1.5, borderColor: COLORS.accent },
  searchInput: { flex: 1, fontSize: 15, color: COLORS.ink, paddingVertical: 0 },
  clearBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.track, alignItems: 'center', justifyContent: 'center' },

  chipRow: { paddingHorizontal: 16, gap: 8, paddingBottom: 10 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, justifyContent: 'center' },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  chipTextActive: { color: COLORS.onAccent },

  listContent: { paddingHorizontal: 16, paddingBottom: 20 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 2, marginBottom: 8 },
  listHeading: { fontSize: 12, fontWeight: '700', color: COLORS.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  listHint: { fontSize: 12, color: COLORS.muted },
  emptyText: { textAlign: 'center', color: COLORS.muted, fontSize: 14, paddingVertical: 28, paddingHorizontal: 12 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, paddingVertical: 8, paddingLeft: 6, paddingRight: 8, marginBottom: 8 },
  starBtn: { width: 30, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -4 },
  rowMain: { flex: 1, minWidth: 0, paddingVertical: 4 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowName: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: COLORS.ink },
  mineBadge: { backgroundColor: COLORS.free, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  mineBadgeText: { fontSize: 9, fontWeight: '800', color: COLORS.onAccent, letterSpacing: 0.4 },
  editedBadge: { backgroundColor: COLORS.accentSoft, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  editedBadgeText: { fontSize: 9, fontWeight: '800', color: COLORS.accent, letterSpacing: 0.4 },
  rowSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  rowCarbs: { minWidth: 44, textAlign: 'right', fontSize: 15, fontWeight: '800', color: COLORS.ink },
  addBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: COLORS.accentSoft, alignItems: 'center', justifyContent: 'center' },
  addBtnDone: { backgroundColor: COLORS.accent },
  addedCount: { fontSize: 15, fontWeight: '800', color: COLORS.onAccent },

  customBtn: { minHeight: 52, marginTop: 4, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBD3D0', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  customBtnText: { fontSize: 14, fontWeight: '700', color: COLORS.accent },

  footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border },
  plateBar: { height: 54, borderRadius: 16, backgroundColor: COLORS.hero, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, gap: 10 },
  plateLabel: { fontSize: 13, color: COLORS.heroMuted },
  plateValue: { flex: 1, fontSize: 15, fontWeight: '700', color: COLORS.onAccent },
  doneBtn: { height: 40, paddingHorizontal: 18, borderRadius: 12, backgroundColor: COLORS.accent, justifyContent: 'center' },
  doneText: { fontSize: 14, fontWeight: '700', color: COLORS.onAccent },

  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 30, elevation: 30 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.scrim },
  formSheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%' },
  formContent: { padding: 20, gap: 12 },
  formTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  formTitle: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
  formRow: { flexDirection: 'row', gap: 10 },
  formField: { gap: 6 },
  formLabel: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  formInput: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg, paddingHorizontal: 12, fontSize: 15, fontWeight: '600', color: COLORS.ink },
  formHelp: { fontSize: 12, color: COLORS.muted, lineHeight: 17 },
  formSave: { height: 52, borderRadius: 16, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  formSaveDisabled: { backgroundColor: COLORS.track },
  formSaveText: { fontSize: 16, fontWeight: '700', color: COLORS.onAccent },
  formSaveTextDisabled: { color: COLORS.muted },
});
