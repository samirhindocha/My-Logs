// Carb counter helpers: plate maths and the carb counter's own saved data
// (custom foods, saved meals, recently used foods).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FOODS } from '../constants/foods';

export const CUSTOM_FOODS_KEY = '@my_logs_custom_foods_v1';
export const SAVED_MEALS_KEY = '@my_logs_saved_meals_v1';
export const RECENT_FOODS_KEY = '@my_logs_recent_foods_v1';
const MAX_RECENT = 15;

export const round1 = (n) => Math.round(n * 10) / 10;

// "½", "1", "1½", "2"…
export const formatQty = (q) => {
  const whole = Math.floor(q);
  const half = q - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
};

// A plate item is self-contained (it keeps the food's per-100 g values), so a
// reading's saved meal still adds up if the food list changes later:
// { key, foodId, name, serving, grams, qty, carbs, fiber, sugar }
// grams = grams in ONE serving; carbs/fiber/sugar = per 100 g.
export const makePlateItem = (food, servingLabel, grams, qty) => ({
  key: `${food.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  foodId: food.id,
  name: food.name,
  serving: servingLabel,
  grams,
  qty,
  carbs: food.carbs,
  fiber: food.fiber || 0,
  sugar: food.sugar || 0,
});

export const itemGrams = (item) => item.grams * item.qty;
export const itemCarbs = (item) => round1((item.carbs * item.grams * item.qty) / 100);

// "2 × medium (40 g)" or "120 g"
export const describePortion = (item, perServingOnly = false) => {
  if (item.serving === 'g') return `${round1(item.grams * item.qty)} g`;
  const base = `${formatQty(item.qty)} × ${item.serving}`;
  return perServingOnly ? base : `${base} · ${round1(itemGrams(item))} g`;
};

export const plateTotals = (items = []) => {
  let carbs = 0;
  let fiber = 0;
  let sugar = 0;
  items.forEach((it) => {
    const g = itemGrams(it) / 100;
    carbs += it.carbs * g;
    fiber += it.fiber * g;
    sugar += it.sugar * g;
  });
  return { carbs: round1(carbs), fiber: round1(fiber), sugar: round1(sugar), net: round1(Math.max(0, carbs - fiber)) };
};

// Finds a food by id in the built-in list or the user's own foods.
export const findFood = (foodId, customFoods = []) =>
  customFoods.find((x) => x.id === foodId) || FOODS.find((x) => x.id === foodId) || null;

// Builds a custom food from the "Add your own food" form. With the serving's
// weight known it is stored per 100 g like the built-in foods; without it the
// food is stored "per serving" (one serving counted as a nominal 100 g).
export const buildCustomFood = ({ name, servingLabel, grams, carbs, fiber }) => {
  const g = parseFloat(grams);
  const c = parseFloat(carbs);
  const fb = parseFloat(fiber) || 0;
  const hasGrams = g > 0;
  const scale = hasGrams ? 100 / g : 1;
  return {
    id: `custom_${Date.now()}`,
    name: name.trim(),
    cat: 'My foods',
    custom: true,
    perServingOnly: !hasGrams,
    carbs: round1(c * scale),
    fiber: round1(fb * scale),
    sugar: 0,
    servings: [[servingLabel.trim() || 'serving', hasGrams ? g : 100]],
  };
};

const readJson = async (key, fallback) => {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    console.warn(`Could not read ${key}:`, err);
    return fallback;
  }
};

export const loadCarbData = async () => ({
  customFoods: await readJson(CUSTOM_FOODS_KEY, []),
  savedMeals: await readJson(SAVED_MEALS_KEY, []),
  recentFoodIds: await readJson(RECENT_FOODS_KEY, []),
});

export const saveCustomFoods = (list) => AsyncStorage.setItem(CUSTOM_FOODS_KEY, JSON.stringify(list));
export const saveSavedMeals = (list) => AsyncStorage.setItem(SAVED_MEALS_KEY, JSON.stringify(list));
export const saveRecentFoodIds = (list) => AsyncStorage.setItem(RECENT_FOODS_KEY, JSON.stringify(list));

export const pushRecent = (recentIds, foodId) => [foodId, ...recentIds.filter((id) => id !== foodId)].slice(0, MAX_RECENT);

// For backups: everything the carb counter keeps besides the readings.
export const exportCarbData = loadCarbData;

export const restoreCarbData = async (data) => {
  if (!data) return;
  if (Array.isArray(data.customFoods)) await saveCustomFoods(data.customFoods);
  if (Array.isArray(data.savedMeals)) await saveSavedMeals(data.savedMeals);
  if (Array.isArray(data.recentFoodIds)) await saveRecentFoodIds(data.recentFoodIds);
};
