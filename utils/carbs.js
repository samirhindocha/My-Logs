// Carb counter helpers: plate maths and the carb counter's own saved data
// (custom foods, saved meals, recently used foods).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FOODS } from '../constants/foods';

export const CUSTOM_FOODS_KEY = '@my_logs_custom_foods_v1';
export const SAVED_MEALS_KEY = '@my_logs_saved_meals_v1';
export const RECENT_FOODS_KEY = '@my_logs_recent_foods_v1';
// The user's own carb values for foods, { [foodId]: carbs per 100 g }.
export const CARB_OVERRIDES_KEY = '@my_logs_carb_overrides_v1';
// Ids of foods the user starred; they're listed first in the food search.
export const FAVOURITE_FOODS_KEY = '@my_logs_favourite_foods_v1';
// Carbs saved on their own, without a reading, newest first:
// { id, at (ISO time), label, carbs, items, inLogbook }. items is empty when the
// amount was typed in; inLogbook also lists the record in the Logbook.
export const CARB_LOG_KEY = '@my_logs_carb_log_v1';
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

// Swaps in the carbs the user set for a food, keeping the original as
// defaultCarbs so it can be shown and restored. Fiber and sugar stay as they
// were; net carbs never go below 0 anyway.
export const applyCarbOverride = (food, overrides = {}) => {
  if (!food) return food;
  const custom = overrides[food.id];
  if (custom == null || custom === food.carbs) return food;
  return { ...food, carbs: custom, carbsEdited: true, defaultCarbs: food.carbs };
};

export const applyCarbOverrides = (foods, overrides = {}) => foods.map((f) => applyCarbOverride(f, overrides));

// Finds a food by id in the built-in list or the user's own foods, with the
// user's carb value applied.
export const findFood = (foodId, customFoods = [], overrides = {}) =>
  applyCarbOverride(customFoods.find((x) => x.id === foodId) || FOODS.find((x) => x.id === foodId) || null, overrides);

// Sets (or, with null, clears) the user's carbs per 100 g for one food.
export const setCarbOverride = (overrides, foodId, per100g) => {
  const next = { ...overrides };
  if (per100g == null) delete next[foodId];
  else next[foodId] = round1(per100g);
  return next;
};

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

export const SIZES = ['small', 'medium', 'large'];
const SIZE_SCALE = { small: 0.75, medium: 1, large: 1.25 };

// Gives every food a small, medium and large size. Returns one group per kind
// of serving (katori, cup, piece…): { label, sizes: { small, medium, large } },
// each size being a [label, grams] serving. The listed serving is the medium
// one and keeps its label; the other two are estimated from its weight unless
// the food lists its own (e.g. roti: small 30 g, large 60 g).
export const servingSizeGroups = (food) => {
  const servings = food?.servings?.length ? food.servings : [['serving', 100]];
  const listed = {};
  const units = [];
  servings.forEach((s) => {
    // "small", "medium (pulp)" are sizes; "small bowl" is a kind of serving.
    const m = /^(small|medium|large)(\s*\(.*\))?$/i.exec(s[0].trim());
    if (m) listed[m[1].toLowerCase()] = s;
    else units.push(s);
  });

  const scaled = (grams, size) => {
    const g = grams * SIZE_SCALE[size];
    return g < 20 ? round1(g) : Math.round(g);
  };
  const makeGroup = (label, medium, own = {}) => {
    // "small 10 pieces" or "small small bowl" would read wrong.
    const awkward = /\d|½|tbsp|tsp|^(small|medium|large)\b/i.test(label);
    const name = (size) => (!label ? size : awkward ? `${size} portion` : `${size} ${label}`);
    return {
      label: label || 'piece',
      sizes: {
        small: own.small || [name('small'), scaled(medium[1], 'small')],
        medium,
        large: own.large || [name('large'), scaled(medium[1], 'large')],
      },
    };
  };

  const hasListed = Object.keys(listed).length > 0;
  // A lone "small"/"large" next to one other serving is a size of that serving.
  if (hasListed && !listed.medium && units.length) {
    return units.map((s, i) => makeGroup(s[0], s, i === 0 ? listed : {}));
  }
  const groups = units.map((s) => makeGroup(s[0], s));
  if (hasListed) {
    const known = listed.small ? 'small' : 'large';
    const medium = listed.medium || ['medium', round1(listed[known][1] / SIZE_SCALE[known])];
    groups.unshift(makeGroup('', medium, listed));
  }
  return groups;
};

// Which group and size a serving is, or null if the food has no such serving.
export const findServingSize = (groups, label, grams) => {
  for (let group = 0; group < groups.length; group += 1) {
    const size = SIZES.find((s) => groups[group].sizes[s][0] === label && groups[group].sizes[s][1] === grams);
    if (size) return { group, size };
  }
  return null;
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

export const loadCarbLog = () => readJson(CARB_LOG_KEY, []);

export const loadCarbData = async () => ({
  customFoods: await readJson(CUSTOM_FOODS_KEY, []),
  savedMeals: await readJson(SAVED_MEALS_KEY, []),
  recentFoodIds: await readJson(RECENT_FOODS_KEY, []),
  carbOverrides: await readJson(CARB_OVERRIDES_KEY, {}),
  favouriteFoodIds: await readJson(FAVOURITE_FOODS_KEY, []),
  carbLog: await loadCarbLog(),
});

export const saveCustomFoods = (list) => AsyncStorage.setItem(CUSTOM_FOODS_KEY, JSON.stringify(list));
export const saveSavedMeals = (list) => AsyncStorage.setItem(SAVED_MEALS_KEY, JSON.stringify(list));
export const saveRecentFoodIds = (list) => AsyncStorage.setItem(RECENT_FOODS_KEY, JSON.stringify(list));
export const saveCarbOverrides = (map) => AsyncStorage.setItem(CARB_OVERRIDES_KEY, JSON.stringify(map));
export const saveFavouriteFoodIds = (list) => AsyncStorage.setItem(FAVOURITE_FOODS_KEY, JSON.stringify(list));
export const saveCarbLog = (list) => AsyncStorage.setItem(CARB_LOG_KEY, JSON.stringify(list));

// The user's label, or the food names when there is none.
export const carbLogTitle = (record) =>
  record.label || record.items.map((it) => it.name).join(', ') || 'Carbs';

// The foods of a saved record, one per line.
export const describeRecordFoods = (record) =>
  record.items.map((it) => `• ${it.name} — ${describePortion(it)} — ${itemCarbs(it)} g`).join('\n') ||
  'Carbs were typed in, not counted from foods.';

// "1:05 PM"
export const formatClock = (iso) => {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const toggleFavourite = (ids, foodId) =>
  ids.includes(foodId) ? ids.filter((id) => id !== foodId) : [...ids, foodId];

// Favourites first, otherwise keeping the list's own order.
export const favouritesFirst = (foods, favouriteIds = []) => {
  if (!favouriteIds.length) return foods;
  const fav = new Set(favouriteIds);
  return [...foods.filter((f) => fav.has(f.id)), ...foods.filter((f) => !fav.has(f.id))];
};

export const pushRecent = (recentIds, foodId) => [foodId, ...recentIds.filter((id) => id !== foodId)].slice(0, MAX_RECENT);

// For backups: everything the carb counter keeps besides the readings.
export const exportCarbData = loadCarbData;

export const restoreCarbData = async (data) => {
  if (!data) return;
  if (Array.isArray(data.customFoods)) await saveCustomFoods(data.customFoods);
  if (Array.isArray(data.savedMeals)) await saveSavedMeals(data.savedMeals);
  if (Array.isArray(data.recentFoodIds)) await saveRecentFoodIds(data.recentFoodIds);
  if (data.carbOverrides && typeof data.carbOverrides === 'object') await saveCarbOverrides(data.carbOverrides);
  if (Array.isArray(data.favouriteFoodIds)) await saveFavouriteFoodIds(data.favouriteFoodIds);
  if (Array.isArray(data.carbLog)) await saveCarbLog(data.carbLog);
};
