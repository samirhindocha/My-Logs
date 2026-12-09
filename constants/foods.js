// Built-in food list for the carb counter. Values are per 100 g of the food as
// eaten (cooked where it applies) and are typical figures, not exact for every
// recipe — users can add their own foods with the carbs from a label.
//
// Each food: { id, name, cat, carbs, fiber, sugar, servings: [[label, grams], ...] }
// The first serving is the default when the food is added.

export const FOOD_CATEGORIES = [
  'Grains & breads',
  'Dal & curry',
  'Vegetables',
  'Fruits',
  'Dairy',
  'Snacks & sweets',
  'Drinks',
];

const f = (id, name, cat, carbs, fiber, sugar, servings) => ({ id, name, cat, carbs, fiber, sugar, servings });

export const FOODS = [
  // Grains & breads
  f('roti', 'Chapati (roti)', 'Grains & breads', 43, 4.9, 1, [['medium', 40], ['small', 30], ['large', 60]]),
  f('paratha', 'Plain paratha', 'Grains & breads', 45, 4, 1, [['piece', 80]]),
  f('aloo_paratha', 'Aloo paratha', 'Grains & breads', 35, 3.5, 1.5, [['piece', 120]]),
  f('thepla', 'Thepla', 'Grains & breads', 40, 4, 1, [['piece', 40]]),
  f('bhakri', 'Bhakri (jowar / bajra)', 'Grains & breads', 46, 5, 1, [['piece', 50]]),
  f('naan', 'Naan', 'Grains & breads', 50, 2, 3, [['piece', 90]]),
  f('rice', 'Steamed white rice', 'Grains & breads', 28, 0.4, 0.1, [['katori', 120], ['½ cup', 80], ['cup', 160]]),
  f('brown_rice', 'Brown rice', 'Grains & breads', 23, 1.8, 0.4, [['katori', 120], ['½ cup', 80], ['cup', 160]]),
  f('jeera_rice', 'Jeera rice / pulao', 'Grains & breads', 30, 1, 0.5, [['cup', 150], ['katori', 120]]),
  f('biryani', 'Veg biryani', 'Grains & breads', 25, 1.5, 1.5, [['cup', 150], ['plate', 250]]),
  f('khichdi', 'Khichdi', 'Grains & breads', 20, 2, 0.5, [['katori', 150], ['plate', 250]]),
  f('idli', 'Idli', 'Grains & breads', 22, 1, 0.3, [['piece', 40]]),
  f('dosa', 'Plain dosa', 'Grains & breads', 33, 1.5, 0.5, [['piece', 80]]),
  f('masala_dosa', 'Masala dosa', 'Grains & breads', 28, 2, 1, [['piece', 160]]),
  f('upma', 'Upma', 'Grains & breads', 22, 1.5, 1, [['katori', 150]]),
  f('poha', 'Poha', 'Grains & breads', 23, 1.5, 2, [['cup', 150], ['plate', 200]]),
  f('bread_white', 'White bread', 'Grains & breads', 49, 2.7, 5, [['slice', 25]]),
  f('bread_brown', 'Whole wheat bread', 'Grains & breads', 41, 7, 6, [['slice', 28]]),
  f('oats', 'Oats porridge (water)', 'Grains & breads', 12, 1.7, 0.5, [['bowl', 250]]),
  f('cornflakes', 'Cornflakes', 'Grains & breads', 84, 3, 8, [['cup', 30]]),
  f('pasta', 'Pasta, cooked', 'Grains & breads', 31, 1.8, 0.6, [['cup', 140]]),

  // Dal & curry
  f('toor_dal', 'Toor dal', 'Dal & curry', 12, 3, 1, [['katori', 150]]),
  f('moong_dal', 'Moong dal', 'Dal & curry', 11, 3, 1, [['katori', 150]]),
  f('rajma', 'Rajma curry', 'Dal & curry', 15, 5, 1.5, [['katori', 150]]),
  f('chole', 'Chole', 'Dal & curry', 18, 6, 2, [['katori', 150]]),
  f('sambar', 'Sambar', 'Dal & curry', 8, 2, 2, [['katori', 150]]),
  f('kadhi', 'Kadhi', 'Dal & curry', 7, 0.5, 3, [['katori', 150]]),
  f('paneer_curry', 'Paneer curry', 'Dal & curry', 7, 1, 3, [['katori', 150]]),
  f('mix_veg', 'Mixed veg sabzi', 'Dal & curry', 9, 3, 3, [['katori', 150]]),
  f('aloo_sabzi', 'Aloo sabzi', 'Dal & curry', 17, 2, 1, [['katori', 150]]),
  f('chicken_curry', 'Chicken curry', 'Dal & curry', 4, 1, 2, [['katori', 150]]),
  f('egg', 'Boiled egg', 'Dal & curry', 1.1, 0, 1.1, [['egg', 50]]),

  // Vegetables
  f('potato', 'Potato, boiled', 'Vegetables', 20, 1.8, 0.9, [['medium', 150]]),
  f('sweet_potato', 'Sweet potato, boiled', 'Vegetables', 20.7, 3, 6.5, [['medium', 130]]),
  f('corn', 'Sweet corn, boiled', 'Vegetables', 21, 2.4, 4.5, [['cup', 150]]),
  f('salad', 'Salad (cucumber, tomato, onion)', 'Vegetables', 5, 1.5, 3, [['bowl', 100]]),

  // Fruits
  f('banana', 'Banana', 'Fruits', 23, 2.6, 12, [['medium', 118], ['small', 100]]),
  f('apple', 'Apple', 'Fruits', 14, 2.4, 10, [['medium', 180]]),
  f('mango', 'Mango', 'Fruits', 15, 1.6, 14, [['cup', 165]]),
  f('orange', 'Orange', 'Fruits', 12, 2.4, 9, [['medium', 130]]),
  f('papaya', 'Papaya', 'Fruits', 11, 1.7, 8, [['cup', 145]]),
  f('grapes', 'Grapes', 'Fruits', 18, 0.9, 16, [['cup', 150]]),
  f('guava', 'Guava', 'Fruits', 14, 5.4, 9, [['medium', 100]]),
  f('watermelon', 'Watermelon', 'Fruits', 7.6, 0.4, 6, [['cup', 150]]),
  f('pomegranate', 'Pomegranate', 'Fruits', 19, 4, 14, [['½ cup', 87]]),
  f('dates', 'Dates', 'Fruits', 75, 8, 63, [['date', 8]]),

  // Dairy
  f('milk', 'Milk (toned)', 'Dairy', 4.8, 0, 4.8, [['glass', 200], ['cup', 150]]),
  f('curd', 'Curd (dahi)', 'Dairy', 4, 0, 4, [['katori', 100]]),
  f('buttermilk', 'Buttermilk (chaas)', 'Dairy', 4, 0, 4, [['glass', 200]]),
  f('paneer', 'Paneer', 'Dairy', 3.6, 0, 2.6, [['50 g', 50]]),
  f('lassi', 'Sweet lassi', 'Dairy', 14, 0, 13, [['glass', 250]]),

  // Snacks & sweets
  f('samosa', 'Samosa', 'Snacks & sweets', 32, 2.5, 2, [['piece', 80]]),
  f('dhokla', 'Dhokla', 'Snacks & sweets', 22, 1.5, 3, [['piece', 30]]),
  f('khakhra', 'Khakhra', 'Snacks & sweets', 60, 7, 2, [['piece', 15]]),
  f('namkeen', 'Namkeen / chakli', 'Snacks & sweets', 55, 4, 2, [['small bowl', 30]]),
  f('biscuit', 'Marie biscuit', 'Snacks & sweets', 75, 2, 22, [['biscuit', 7]]),
  f('peanuts', 'Peanuts, roasted', 'Snacks & sweets', 16, 8.5, 4, [['handful', 30]]),
  f('almonds', 'Almonds', 'Snacks & sweets', 22, 12.5, 4.4, [['10 nuts', 12]]),
  f('popcorn', 'Popcorn, plain', 'Snacks & sweets', 78, 15, 0.9, [['cup', 8]]),
  f('gulab_jamun', 'Gulab jamun', 'Snacks & sweets', 50, 0.5, 40, [['piece', 40]]),
  f('jalebi', 'Jalebi', 'Snacks & sweets', 64, 0.5, 45, [['piece', 30]]),
  f('rasgulla', 'Rasgulla', 'Snacks & sweets', 37, 0, 33, [['piece', 50]]),

  // Drinks
  f('tea_sugar', 'Tea with milk & sugar', 'Drinks', 8, 0, 7.5, [['cup', 150]]),
  f('tea_plain', 'Tea with milk, no sugar', 'Drinks', 2, 0, 2, [['cup', 150]]),
  f('coffee_sugar', 'Coffee with milk & sugar', 'Drinks', 8, 0, 7.5, [['cup', 150]]),
  f('cola', 'Cola', 'Drinks', 10.6, 0, 10.6, [['can', 330], ['glass', 250]]),
  f('orange_juice', 'Orange juice', 'Drinks', 10.4, 0.2, 8.4, [['glass', 250]]),
  f('coconut_water', 'Coconut water', 'Drinks', 3.7, 1.1, 2.6, [['glass', 250]]),
];
