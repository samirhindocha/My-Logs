import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  BackHandler,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SLOTS, COLORS } from '../constants/theme';
import {
  round1,
  plateTotals,
  itemCarbs,
  describePortion,
  makePlateItem,
  findFood,
  loadCarbData,
  saveCustomFoods,
  saveSavedMeals,
  saveRecentFoodIds,
  saveCarbOverrides,
  saveFavouriteFoodIds,
  carbLogTitle,
  describeRecordFoods,
  formatClock,
  toggleFavourite,
  setCarbOverride,
  pushRecent,
} from '../utils/carbs';
import BottomNav, { BOTTOM_NAV_HEIGHT } from './BottomNav';
import OptionSheet from './OptionSheet';
import FoodSearchModal from './FoodSearchModal';
import PortionSheet from './PortionSheet';

const MEAL_SLOTS = SLOTS.filter((s) => s.name !== 'Custom').map((s) => s.name);
const ITEM_COLORS = [COLORS.accent, COLORS.free, COLORS.low, '#7C8A86', '#7A5AF8', COLORS.high];
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatShortToday = () => {
  const d = new Date();
  return `${WEEKDAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
};

// "Today, 1:05 PM" or "Tue, 3 Mar, 1:05 PM" (with the year when it isn't this one).
const formatSavedAt = (iso) => {
  const d = new Date(iso);
  const now = new Date();
  const time = formatClock(iso);
  if (d.toDateString() === now.toDateString()) return `Today, ${time}`;
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${WEEKDAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_SHORT[d.getMonth()]}${year}, ${time}`;
};

const CARB_LOG_PREVIEW = 5;
const EMPTY_SAVE_FORM = { id: null, label: '', amount: '', items: [], keepMeal: false, inLogbook: false };

// The slot a meal eaten now most likely goes with (the reading taken before it).
export const guessMealSlot = (date = new Date()) => {
  const h = date.getHours();
  if (h < 11) return 'Fasting';
  if (h < 17) return 'Before Lunch';
  return 'Before Dinner';
};

// Carb counter: a plate of foods with a running carb total.
//
// mode "tab":    the Carbs page in the bottom bar. Footer: Save (on its own) / Log with reading.
// mode "picker": opened from the reading form. Footer: Remove carbs / Use N g.
//
// The plate is controlled by the parent (items / onChangeItems) so it survives
// switching pages. The counter's own saved data (custom foods, saved meals,
// recent foods) is loaded here.
export default function CarbCounterView({
  mode = 'tab',
  items = [],
  onChangeItems,
  slot,
  onChangeSlot,
  carbRatio,
  // tab mode
  onNavigate,
  onAdd,
  onLogWithReading,
  carbLog = [],
  onChangeCarbLog, // saves the list; resolves to false if that failed
  // picker mode
  onDone,
  onCancel,
  onClear,
}) {
  const isTab = mode === 'tab';
  const [customFoods, setCustomFoods] = useState([]);
  const [savedMeals, setSavedMeals] = useState([]);
  const [recentFoodIds, setRecentFoodIds] = useState([]);
  const [carbOverrides, setCarbOverrides] = useState({});
  const [favouriteFoodIds, setFavouriteFoodIds] = useState([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [editingKey, setEditingKey] = useState(null);
  const [slotPickerOpen, setSlotPickerOpen] = useState(false);
  const [mealsOpen, setMealsOpen] = useState(false);
  const [showAllLog, setShowAllLog] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  // What the save dialog holds; `id` is set when editing a saved record.
  const [saveForm, setSaveForm] = useState(EMPTY_SAVE_FORM);

  useEffect(() => {
    let alive = true;
    loadCarbData().then((data) => {
      if (!alive) return;
      setCustomFoods(data.customFoods);
      setSavedMeals(data.savedMeals);
      setRecentFoodIds(data.recentFoodIds);
      setCarbOverrides(data.carbOverrides || {});
      setFavouriteFoodIds(data.favouriteFoodIds || []);
    });
    return () => {
      alive = false;
    };
  }, []);

  // In picker mode Android back closes the counter. Registered once (onCancel
  // read through a ref) so sheets opened on top, which register later, get
  // the back press first.
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  useEffect(() => {
    if (isTab) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (onCancelRef.current) onCancelRef.current();
      return true;
    });
    return () => sub.remove();
  }, [isTab]);

  const totals = plateTotals(items);
  const ratio = parseFloat(carbRatio);
  const hasRatio = ratio > 0;
  const units = hasRatio ? round1(totals.carbs / ratio) : null;
  const isEmpty = items.length === 0;

  // ---- plate edits ----
  const addFood = (food, portion) => {
    onChangeItems([...items, makePlateItem(food, portion.serving, portion.grams, portion.qty)]);
    const nextRecent = pushRecent(recentFoodIds, food.id);
    setRecentFoodIds(nextRecent);
    saveRecentFoodIds(nextRecent);
  };

  const stepItem = (key, dir) => {
    const next = items
      .map((it) => {
        if (it.key !== key) return it;
        if (it.serving === 'g') return { ...it, grams: Math.max(0, it.grams + dir * 10) };
        return { ...it, qty: Math.max(0, it.qty + dir * 0.5) };
      })
      .filter((it) => (it.serving === 'g' ? it.grams * it.qty > 0 : it.qty > 0));
    onChangeItems(next);
  };

  const removeItem = (key) => onChangeItems(items.filter((it) => it.key !== key));

  const confirmClear = () => {
    if (isEmpty) return;
    Alert.alert('Clear plate', 'Remove all foods from the plate?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => onChangeItems([]) },
    ]);
  };

  const editingItem = items.find((it) => it.key === editingKey) || null;
  const editingFood = editingItem
    ? findFood(editingItem.foodId, customFoods, carbOverrides) || {
        id: editingItem.foodId,
        name: editingItem.name,
        carbs: editingItem.carbs,
        fiber: editingItem.fiber,
        sugar: editingItem.sugar,
        servings: editingItem.serving === 'g' ? [['100 g', 100]] : [[editingItem.serving, editingItem.grams]],
      }
    : null;

  // ---- the user's own carb values ----
  // Saved per food (carbs per 100 g); null restores the listed value. Foods
  // already on the plate keep the carbs they were added with.
  const changeFoodCarbs = (foodId, per100g) => {
    const next = setCarbOverride(carbOverrides, foodId, per100g);
    setCarbOverrides(next);
    saveCarbOverrides(next);
  };

  const toggleFavouriteFood = (foodId) => {
    const next = toggleFavourite(favouriteFoodIds, foodId);
    setFavouriteFoodIds(next);
    saveFavouriteFoodIds(next);
  };

  // ---- custom foods ----
  const createCustomFood = (food) => {
    const next = [food, ...customFoods];
    setCustomFoods(next);
    saveCustomFoods(next);
  };
  const deleteCustomFood = (id) => {
    const next = customFoods.filter((x) => x.id !== id);
    setCustomFoods(next);
    saveCustomFoods(next);
  };

  // ---- saved meals ----
  const addSavedMeal = (name, mealItems) => {
    const meal = { id: `meal_${Date.now()}`, name, items: mealItems };
    const next = [meal, ...savedMeals.filter((m) => m.name.toLowerCase() !== name.toLowerCase())];
    setSavedMeals(next);
    saveSavedMeals(next);
  };
  const mealToItems = (meal) =>
    meal.items.map((it, i) => ({ ...it, key: `${it.foodId}_${Date.now()}_${i}` }));
  const applySavedMeal = (meal) => {
    const apply = (replace) => {
      onChangeItems(replace ? mealToItems(meal) : [...items, ...mealToItems(meal)]);
      setMealsOpen(false);
    };
    if (isEmpty) {
      apply(true);
      return;
    }
    Alert.alert(meal.name, 'Your plate already has food on it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Add to plate', onPress: () => apply(false) },
      { text: 'Replace', style: 'destructive', onPress: () => apply(true) },
    ]);
  };
  const deleteMeal = (meal) => {
    Alert.alert('Delete meal', `Remove "${meal.name}" from saved meals?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          const next = savedMeals.filter((m) => m.id !== meal.id);
          setSavedMeals(next);
          saveSavedMeals(next);
        },
      },
    ]);
  };

  // ---- carbs saved on their own (no reading) ----
  // With food on the plate the plate is saved; with none, an amount is typed in.
  const openSaveCarbs = () => {
    setSaveForm({ ...EMPTY_SAVE_FORM, items: items.map(({ key, ...rest }) => rest) });
    setSaveOpen(true);
  };
  const editRecord = (record) => {
    setSaveForm({ ...EMPTY_SAVE_FORM, id: record.id, label: record.label, amount: String(record.carbs), items: record.items, inLogbook: !!record.inLogbook });
    setSaveOpen(true);
  };
  const formHasItems = saveForm.items.length > 0;
  const formCarbs = formHasItems ? plateTotals(saveForm.items).carbs : round1(parseFloat(saveForm.amount) || 0);
  const canSaveCarbs = formHasItems || formCarbs > 0;

  const submitSaveCarbs = async () => {
    if (!saveOpen || !canSaveCarbs) return;
    setSaveOpen(false);
    const { id, items: savedItems, keepMeal, inLogbook } = saveForm;
    const label = saveForm.label.trim();
    if (id) {
      const edited = carbLog.map((r) => (r.id === id ? { ...r, label, carbs: formCarbs, inLogbook } : r));
      if (!(await onChangeCarbLog(edited))) setSaveOpen(true);
      return;
    }
    const now = new Date();
    const record = { id: `carb_${now.getTime()}`, at: now.toISOString(), label, carbs: formCarbs, items: savedItems, inLogbook };
    if (!(await onChangeCarbLog([record, ...carbLog]))) {
      setSaveOpen(true);
      return;
    }
    if (keepMeal && savedItems.length) addSavedMeal(carbLogTitle(record), savedItems);
    if (savedItems.length) onChangeItems([]);
  };
  const deleteRecord = (record) => {
    Alert.alert('Delete saved carbs', `Remove "${carbLogTitle(record)}" (${record.carbs} g)?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onChangeCarbLog(carbLog.filter((r) => r.id !== record.id)) },
    ]);
  };
  const openRecord = (record) => {
    const buttons = [
      { text: 'Close', style: 'cancel' },
      { text: 'Edit', onPress: () => editRecord(record) },
    ];
    if (record.items.length) {
      buttons.push({
        text: 'Add to plate',
        onPress: () => applySavedMeal({ name: carbLogTitle(record), items: record.items }),
      });
    }
    Alert.alert(
      carbLogTitle(record),
      `${formatSavedAt(record.at)} · ${record.carbs} g carbs\n\n${describeRecordFoods(record)}`,
      buttons,
      { cancelable: true }
    );
  };
  const shownLog = showAllLog ? carbLog : carbLog.slice(0, CARB_LOG_PREVIEW);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        {!isTab && (
          <TouchableOpacity style={styles.iconBtn} onPress={onCancel} accessibilityLabel="Close carb counter">
            <Feather name="x" size={19} color={COLORS.ink} />
          </TouchableOpacity>
        )}
        <View style={styles.headerTitleCol}>
          <Text style={styles.headerDate}>{isTab ? formatShortToday() : slot || 'This reading'}</Text>
          <Text style={styles.headerTitle}>{isTab ? 'Carb counter' : 'Count carbs'}</Text>
        </View>
        <TouchableOpacity style={styles.iconBtn} onPress={() => setMealsOpen(true)} accessibilityLabel="Saved meals">
          <Feather name="bookmark" size={19} color={COLORS.ink} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Search entry */}
        <TouchableOpacity style={styles.searchBar} onPress={() => setSearchOpen(true)} activeOpacity={0.8}>
          <Feather name="search" size={18} color={COLORS.muted} />
          <Text style={styles.searchPlaceholder}>Add food — roti, rice, dal…</Text>
          <View style={styles.searchPlus}>
            <Feather name="plus" size={18} color={COLORS.accent} />
          </View>
        </TouchableOpacity>

        {/* Hero total */}
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <Text style={styles.heroLabel}>Total carbs on plate</Text>
            {isTab && (
              <TouchableOpacity style={styles.slotPill} onPress={() => setSlotPickerOpen(true)}>
                <Text style={styles.slotPillText}>{slot}</Text>
                <Feather name="chevron-down" size={14} color={COLORS.onAccent} />
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.heroValueRow}>
            <Text style={styles.heroValue}>{totals.carbs}</Text>
            <Text style={styles.heroUnit}>g</Text>
            <Text style={styles.heroCount}>
              {items.length} item{items.length === 1 ? '' : 's'}
            </Text>
          </View>
          <View style={styles.heroBar}>
            {isEmpty ? (
              <View style={styles.heroBarEmpty} />
            ) : (
              items.map((it, i) => (
                <View
                  key={it.key}
                  style={{ flex: Math.max(itemCarbs(it), 0.5), height: 8, backgroundColor: ITEM_COLORS[i % ITEM_COLORS.length] }}
                />
              ))
            )}
          </View>
          <View style={styles.tiles}>
            <View style={styles.tile}>
              <Text style={styles.tileLabel}>Fiber</Text>
              <Text style={styles.tileValue}>{totals.fiber} g</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.tileLabel}>Net carbs</Text>
              <Text style={styles.tileValue}>{totals.net} g</Text>
            </View>
            <View style={[styles.tile, styles.tileLight]}>
              <Text style={[styles.tileLabel, styles.tileLabelDark]}>{hasRatio ? 'Est. insulin' : 'Sugar'}</Text>
              <Text style={[styles.tileValue, styles.tileValueDark]}>{hasRatio ? `${units} u` : `${totals.sugar} g`}</Text>
            </View>
          </View>
          <Text style={styles.heroCaption}>
            {hasRatio
              ? `At 1 u per ${ratio} g carbs · an estimate, not a dose`
              : 'Set your carb ratio in Settings to see an insulin estimate'}
          </Text>
        </View>

        {/* Plate */}
        <View style={styles.plateHeader}>
          <Text style={styles.plateTitle}>Your plate</Text>
          {!isEmpty && (
            <TouchableOpacity onPress={confirmClear} style={styles.clearBtn}>
              <Text style={styles.clearText}>Clear all</Text>
            </TouchableOpacity>
          )}
        </View>

        {isEmpty ? (
          <TouchableOpacity style={styles.emptyPlate} onPress={() => setSearchOpen(true)}>
            <Feather name="pie-chart" size={22} color={COLORS.placeholder} />
            <Text style={styles.emptyTitle}>Plate is empty</Text>
            <Text style={styles.emptySub}>Search for a food or open a saved meal to start counting.</Text>
          </TouchableOpacity>
        ) : (
          items.map((it, i) => {
            const food = findFood(it.foodId, customFoods);
            return (
              <View key={it.key} style={styles.itemCard}>
                <View style={[styles.itemColor, { backgroundColor: ITEM_COLORS[i % ITEM_COLORS.length] }]} />
                <TouchableOpacity style={styles.itemMain} onPress={() => setEditingKey(it.key)}>
                  <Text style={styles.itemName} numberOfLines={1}>{it.name}</Text>
                  <Text style={styles.itemPortion} numberOfLines={1}>{describePortion(it, food?.perServingOnly)}</Text>
                </TouchableOpacity>
                <Text style={styles.itemCarbs}>{itemCarbs(it)} g</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => stepItem(it.key, -1)} accessibilityLabel={`Less ${it.name}`}>
                    <Feather name="minus" size={16} color={COLORS.ink} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => stepItem(it.key, 1)} accessibilityLabel={`More ${it.name}`}>
                    <Feather name="plus" size={16} color={COLORS.accent} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
        <Text style={styles.disclaimer}>
          Carb values are typical figures and vary by recipe and portion. Tap a food to change its size.
        </Text>

        {/* Carbs saved without a reading */}
        {isTab && (
          <>
            <View style={styles.plateHeader}>
              <Text style={styles.plateTitle}>Saved carbs</Text>
              {carbLog.length > CARB_LOG_PREVIEW && (
                <TouchableOpacity onPress={() => setShowAllLog(!showAllLog)} style={styles.clearBtn}>
                  <Text style={styles.clearText}>{showAllLog ? 'Show less' : `Show all ${carbLog.length}`}</Text>
                </TouchableOpacity>
              )}
            </View>
            {carbLog.length === 0 ? (
              <Text style={styles.logEmpty}>
                Nothing saved yet. Tap "Save" to keep a dish or a carb amount here without a reading.
              </Text>
            ) : (
              shownLog.map((record) => (
                <View key={record.id} style={styles.itemCard}>
                  <TouchableOpacity style={styles.itemMain} onPress={() => openRecord(record)}>
                    <Text style={styles.itemName} numberOfLines={1}>{carbLogTitle(record)}</Text>
                    <Text style={styles.itemPortion} numberOfLines={1}>
                      {formatSavedAt(record.at)}
                      {record.inLogbook ? ' · In logbook' : ''}
                      {record.label && record.items.length ? ` · ${record.items.map((x) => x.name).join(', ')}` : ''}
                    </Text>
                  </TouchableOpacity>
                  <Text style={styles.itemCarbs}>{record.carbs} g</Text>
                  <TouchableOpacity
                    style={styles.mealDelete}
                    onPress={() => deleteRecord(record)}
                    accessibilityLabel={`Delete ${carbLogTitle(record)}`}
                  >
                    <Feather name="trash-2" size={16} color={COLORS.danger} />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>

      {/* Footer */}
      <View style={[styles.footer, isTab && { marginBottom: BOTTOM_NAV_HEIGHT }]}>
        {isTab ? (
          <>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={openSaveCarbs}
              accessibilityLabel="Save carbs without a reading"
            >
              <Text style={styles.secondaryText}>Save</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, isEmpty && styles.primaryDisabled]}
              disabled={isEmpty}
              onPress={() => onLogWithReading(totals.carbs)}
            >
              <Text style={[styles.primaryText, isEmpty && styles.textDisabled]}>
                {isEmpty ? 'Add food to log carbs' : `Log ${totals.carbs} g with reading`}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            {onClear && (
              <TouchableOpacity style={styles.secondaryBtn} onPress={onClear}>
                <Text style={[styles.secondaryText, { color: COLORS.danger }]}>Remove carbs</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.primaryBtn, isEmpty && styles.primaryDisabled]}
              disabled={isEmpty}
              onPress={() => onDone(totals.carbs)}
            >
              <Text style={[styles.primaryText, isEmpty && styles.textDisabled]}>
                {isEmpty ? 'Add food to count' : `Use ${totals.carbs} g`}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      {isTab && <BottomNav active="carbs" onNavigate={onNavigate} onAdd={onAdd} />}

      <PortionSheet
        visible={!!editingItem}
        food={editingFood}
        initial={editingItem}
        isEditing
        onClose={() => setEditingKey(null)}
        onRemove={() => {
          removeItem(editingKey);
          setEditingKey(null);
        }}
        onChangeCarbs={editingFood && findFood(editingFood.id, customFoods) ? changeFoodCarbs : undefined}
        onConfirm={(portion) => {
          // Uses the food's current carbs, so an edit made in the sheet applies here too.
          onChangeItems(
            items.map((it) => (it.key === editingKey ? { ...it, ...portion, carbs: editingFood.carbs } : it))
          );
          setEditingKey(null);
        }}
      />

      <FoodSearchModal
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        customFoods={customFoods}
        recentFoodIds={recentFoodIds}
        carbOverrides={carbOverrides}
        onChangeFoodCarbs={changeFoodCarbs}
        favouriteFoodIds={favouriteFoodIds}
        onToggleFavourite={toggleFavouriteFood}
        plateCount={items.length}
        plateCarbs={totals.carbs}
        onAddFood={addFood}
        onCreateCustomFood={createCustomFood}
        onDeleteCustomFood={deleteCustomFood}
      />

      {isTab && (
        <OptionSheet
          visible={slotPickerOpen}
          title="Carbs go with which reading?"
          options={MEAL_SLOTS}
          selected={slot}
          onSelect={(opt) => {
            onChangeSlot(opt);
            setSlotPickerOpen(false);
          }}
          onClose={() => setSlotPickerOpen(false)}
        />
      )}

      {/* Saved meals */}
      <Modal visible={mealsOpen} transparent animationType="slide" onRequestClose={() => setMealsOpen(false)}>
        <View style={styles.sheetOverlay}>
          <TouchableOpacity style={styles.sheetScrim} activeOpacity={1} onPress={() => setMealsOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>Saved meals</Text>
              <TouchableOpacity style={styles.iconBtn} onPress={() => setMealsOpen(false)} accessibilityLabel="Close">
                <Feather name="x" size={19} color={COLORS.ink} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.sheetList}>
              {savedMeals.length === 0 ? (
                <Text style={styles.sheetEmpty}>
                  No saved meals yet. Build a plate you eat often on the Carbs page, tap "Save" and turn on "Also keep as a saved meal" to reuse it in one tap.
                </Text>
              ) : (
                savedMeals.map((meal) => {
                  const t = plateTotals(meal.items);
                  return (
                    <View key={meal.id} style={styles.mealRow}>
                      <TouchableOpacity style={styles.mealMain} onPress={() => applySavedMeal(meal)}>
                        <Text style={styles.mealName} numberOfLines={1}>{meal.name}</Text>
                        <Text style={styles.mealSub} numberOfLines={1}>
                          {meal.items.map((x) => x.name).join(', ')}
                        </Text>
                      </TouchableOpacity>
                      <Text style={styles.mealCarbs}>{t.carbs} g</Text>
                      <TouchableOpacity style={styles.mealDelete} onPress={() => deleteMeal(meal)} accessibilityLabel={`Delete ${meal.name}`}>
                        <Feather name="trash-2" size={16} color={COLORS.danger} />
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Save carbs without a reading, or edit a saved record */}
      <Modal visible={saveOpen} transparent animationType="fade" onRequestClose={() => setSaveOpen(false)}>
        <View style={styles.centerOverlay}>
          <View style={styles.nameCard}>
            <Text style={styles.nameTitle}>{saveForm.id ? 'Edit saved carbs' : 'Save carbs'}</Text>
            <Text style={styles.nameSub}>
              {formHasItems
                ? `${saveForm.items.length} item${saveForm.items.length === 1 ? '' : 's'} · ${formCarbs} g carbs`
                : 'Enter the carbs in grams'}
              {saveForm.id ? '' : ' · no reading needed'}
            </Text>
            {!formHasItems && (
              <TextInput
                style={styles.nameInput}
                value={saveForm.amount}
                onChangeText={(t) => {
                  const amount = t.replace(',', '.').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
                  setSaveForm((f) => ({ ...f, amount }));
                }}
                placeholder="Carbs (g)"
                placeholderTextColor={COLORS.placeholder}
                keyboardType="numeric"
                maxLength={5}
                autoFocus
                accessibilityLabel="Carbs in grams"
              />
            )}
            <TextInput
              style={styles.nameInput}
              value={saveForm.label}
              onChangeText={(label) => setSaveForm((f) => ({ ...f, label }))}
              placeholder="Label (optional), e.g. Evening snack"
              placeholderTextColor={COLORS.placeholder}
              autoFocus={formHasItems}
              onSubmitEditing={submitSaveCarbs}
              accessibilityLabel="Label"
            />
            <TouchableOpacity
              style={styles.keepRow}
              onPress={() => setSaveForm((f) => ({ ...f, inLogbook: !f.inLogbook }))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: saveForm.inLogbook }}
            >
              <Feather
                name={saveForm.inLogbook ? 'check-square' : 'square'}
                size={20}
                color={saveForm.inLogbook ? COLORS.accent : COLORS.muted}
              />
              <Text style={styles.keepText}>Also show in Logbook</Text>
            </TouchableOpacity>
            {formHasItems && !saveForm.id && (
              <TouchableOpacity
                style={styles.keepRow}
                onPress={() => setSaveForm((f) => ({ ...f, keepMeal: !f.keepMeal }))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: saveForm.keepMeal }}
              >
                <Feather
                  name={saveForm.keepMeal ? 'check-square' : 'square'}
                  size={20}
                  color={saveForm.keepMeal ? COLORS.accent : COLORS.muted}
                />
                <Text style={styles.keepText}>Also keep as a saved meal</Text>
              </TouchableOpacity>
            )}
            <View style={styles.nameBtnRow}>
              <TouchableOpacity style={styles.nameCancel} onPress={() => setSaveOpen(false)}>
                <Text style={styles.nameCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.nameSave, !canSaveCarbs && styles.primaryDisabled]}
                disabled={!canSaveCarbs}
                onPress={submitSaveCarbs}
              >
                <Text style={[styles.nameSaveText, !canSaveCarbs && styles.textDisabled]}>Save</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 },
  headerTitleCol: { flex: 1 },
  headerDate: { fontSize: 13, fontWeight: '500', color: COLORS.muted },
  headerTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, color: COLORS.ink, marginTop: 1 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 20 },

  searchBar: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6, borderRadius: 14, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  searchPlaceholder: { flex: 1, fontSize: 15, color: COLORS.muted },
  searchPlus: { width: 38, height: 38, borderRadius: 10, backgroundColor: COLORS.accentSoft, alignItems: 'center', justifyContent: 'center' },

  hero: { backgroundColor: COLORS.hero, borderRadius: 22, padding: 18, marginTop: 14, gap: 12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroLabel: { fontSize: 13, fontWeight: '500', color: COLORS.heroMuted },
  slotPill: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingLeft: 12, paddingRight: 10, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)' },
  slotPillText: { fontSize: 12, fontWeight: '700', color: COLORS.onAccent },
  heroValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  heroValue: { fontSize: 50, fontWeight: '800', color: COLORS.onAccent, letterSpacing: -1.5 },
  heroUnit: { fontSize: 20, fontWeight: '700', color: COLORS.heroMuted },
  heroCount: { marginLeft: 'auto', fontSize: 12, color: COLORS.heroMuted },
  heroBar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  heroBarEmpty: { flex: 1, height: 8, backgroundColor: 'rgba(255,255,255,0.12)' },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, borderRadius: 12, padding: 10, backgroundColor: 'rgba(255,255,255,0.08)' },
  tileLight: { backgroundColor: '#D6F5EC' },
  tileLabel: { fontSize: 11, color: COLORS.heroMuted },
  tileLabelDark: { color: '#2B5A52' },
  tileValue: { fontSize: 17, fontWeight: '800', color: COLORS.onAccent, marginTop: 1 },
  tileValueDark: { color: COLORS.hero },
  heroCaption: { fontSize: 11, color: COLORS.heroMuted, marginTop: -2 },

  plateHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 8 },
  plateTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  clearBtn: { height: 32, justifyContent: 'center', paddingHorizontal: 4 },
  clearText: { fontSize: 13, fontWeight: '600', color: COLORS.muted },

  emptyPlate: { alignItems: 'center', gap: 6, paddingVertical: 26, paddingHorizontal: 20, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBD3D0' },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  emptySub: { fontSize: 13, color: COLORS.muted, textAlign: 'center' },

  itemCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, paddingVertical: 8, paddingLeft: 12, paddingRight: 8, marginBottom: 8 },
  itemColor: { width: 6, height: 36, borderRadius: 3 },
  itemMain: { flex: 1, minWidth: 0, paddingVertical: 4 },
  itemName: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  itemPortion: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  itemCarbs: { minWidth: 46, textAlign: 'right', fontSize: 15, fontWeight: '800', color: COLORS.ink },
  stepper: { flexDirection: 'row', backgroundColor: COLORS.bg, borderRadius: 12 },
  stepBtn: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },

  disclaimer: { fontSize: 11.5, color: COLORS.muted, lineHeight: 16, marginTop: 6 },

  logEmpty: { fontSize: 13, color: COLORS.muted, lineHeight: 18 },

  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border },
  secondaryBtn: { height: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  primaryBtn: { flex: 1, height: 52, borderRadius: 16, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  primaryDisabled: { backgroundColor: COLORS.track },
  primaryText: { fontSize: 15, fontWeight: '800', color: COLORS.onAccent },
  textDisabled: { color: COLORS.muted },

  sheetOverlay: { flex: 1, justifyContent: 'flex-end' },
  sheetScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.scrim },
  sheet: { backgroundColor: COLORS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '75%', paddingTop: 16 },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 8 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
  sheetList: { paddingHorizontal: 20, paddingBottom: 24 },
  sheetEmpty: { fontSize: 14, color: COLORS.muted, lineHeight: 20, paddingVertical: 16 },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border, minHeight: 60 },
  mealMain: { flex: 1, minWidth: 0, paddingVertical: 10 },
  mealName: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  mealSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  mealCarbs: { fontSize: 15, fontWeight: '800', color: COLORS.accent },
  mealDelete: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },

  centerOverlay: { flex: 1, backgroundColor: COLORS.scrim, justifyContent: 'center', alignItems: 'center', padding: 20 },
  nameCard: { width: '100%', maxWidth: 340, backgroundColor: COLORS.surface, borderRadius: 24, padding: 20 },
  nameTitle: { fontSize: 20, fontWeight: '800', color: COLORS.ink },
  nameSub: { fontSize: 13, color: COLORS.muted, marginTop: 4, marginBottom: 14 },
  nameInput: { height: 48, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 14, fontSize: 15, fontWeight: '600', color: COLORS.ink, marginBottom: 16 },
  keepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginTop: -8, marginBottom: 8 },
  keepText: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  nameBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  nameCancel: { height: 44, paddingHorizontal: 16, justifyContent: 'center' },
  nameCancelText: { fontSize: 14, fontWeight: '700', color: COLORS.muted },
  nameSave: { height: 44, paddingHorizontal: 22, borderRadius: 14, backgroundColor: COLORS.accent, justifyContent: 'center' },
  nameSaveText: { fontSize: 14, fontWeight: '700', color: COLORS.onAccent },
});
