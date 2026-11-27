import test from 'node:test';
import assert from 'node:assert/strict';
import { applyShoppingCatalogRevision, associateItemWithShop, buildSeedCatalog, findEquivalentCatalogItem, isItemShoppingEligible, migrateLegacyState, itemAvailableAtShop, normalizeItem, setItemShopAvailability } from '../js/domain/catalogService.js';

const foodSeed = {
  Protein: [['Chicken breast, cooked', 165, '']],
  Dairy: [['Butter', 717, '']],
  Fruit: [['Apple', 52, '']]
};
const shoppingSeed = {
  shops: [
    { id: 'butchers', name: 'Butchers', items: [{ id: 'chicken', name: 'Chicken', category: 'Meat' }] },
    { id: 'farm-shop', name: 'Farm Shop', items: [{ id: 'apples', name: 'Apples', category: 'Fruit' }] },
    { id: 'supermarket', name: 'Supermarket', items: [{ id: 'butter', name: 'Butter', category: 'Dairy' }] }
  ]
};

test('seed catalog shares shopping and nutrition items with preferred shops', () => {
  const catalog = buildSeedCatalog(foodSeed, shoppingSeed);
  const chicken = catalog.items.find(item => item.name === 'Chicken');
  assert.equal(chicken.caloriesPer100g, 165);
  assert.equal(chicken.preferredShopId, 'butchers');
  assert.equal(itemAvailableAtShop(chicken, 'butchers'), true);
});

test('legacy recipe food ids migrate to shared item ids', () => {
  const catalog = buildSeedCatalog(foodSeed, shoppingSeed);
  const state = migrateLegacyState({
    foods: [{ id: 'seed-food-1', name: 'Chicken breast, cooked', category: 'Protein', caloriesPer100g: 165, source: 'seed' }],
    recipes: [{ id: 'r', ingredients: [{ id: 'i', foodId: 'seed-food-1', grams: 200 }] }],
    planner: { weeks: {} },
    shopping: { shops: [] }
  }, catalog);
  const chicken = state.items.find(item => item.name === 'Chicken');
  assert.equal(state.recipes[0].ingredients[0].itemId, chicken.id);
  assert.equal('foodId' in state.recipes[0].ingredients[0], false);
});

test('availability is per shop and does not remove the preferred-shop relationship', () => {
  const catalog = buildSeedCatalog(foodSeed, shoppingSeed);
  const chicken = catalog.items.find(item => item.name === 'Chicken');
  const next = setItemShopAvailability(chicken, 'butchers', false);
  assert.equal(itemAvailableAtShop(next, 'butchers'), false);
  assert.equal(next.preferredShopId, 'butchers');
});

test('non-food items never retain calorie data', () => {
  const item = normalizeItem({ name: 'Kitchen Roll', category: 'Household', isFood: false, caloriesPer100g: 123, preferredShopId: 'supermarket' });
  assert.equal(item.caloriesPer100g, null);
});

test('adding an existing Grocery item to a shop makes that shop preferred without duplicating the item', () => {
  const item = normalizeItem({
    id: 'item-kitchen-roll',
    name: 'Kitchen Roll',
    category: 'Paper Goods',
    isFood: false,
    preferredShopId: 'supermarket',
    shops: [{ shopId: 'supermarket', available: true }]
  });
  const next = associateItemWithShop(item, 'farm-shop', { available: true, makePreferred: true });
  assert.equal(next.id, item.id);
  assert.equal(next.preferredShopId, 'farm-shop');
  assert.equal(itemAvailableAtShop(next, 'supermarket'), true);
  assert.equal(itemAvailableAtShop(next, 'farm-shop'), true);
});

test('nutrition preparation variants are kept in Groceries but hidden from Shopping by default', () => {
  const catalog = buildSeedCatalog({
    Protein: [['Chicken thigh, cooked', 209, ''], ['Turkey mince 5% fat', 149, '']]
  }, { shops: [{ id: 'butchers', name: 'Butchers', items: [] }] });
  const cooked = catalog.items.find(item => item.name === 'Chicken thigh, cooked');
  const mince = catalog.items.find(item => item.name === 'Turkey mince 5% fat');
  assert.equal(itemAvailableAtShop(cooked, 'butchers'), false);
  assert.equal(itemAvailableAtShop(mince, 'butchers'), true);
});

test('shopping seed can preserve preferred shop and explicit unavailable state', () => {
  const catalog = buildSeedCatalog({ Dairy: [['Skimmed milk', 34, '']] }, {
    shops: [
      { id: 'farm-shop', name: 'Farm Shop', items: [{ id: 'milk', name: 'Skimmed milk', preferredShopId: 'supermarket', available: false }] },
      { id: 'supermarket', name: 'Supermarket', items: [] }
    ]
  });
  const milk = catalog.items.find(item => item.name === 'Skimmed milk');
  assert.equal(milk.preferredShopId, 'supermarket');
  assert.equal(itemAvailableAtShop(milk, 'farm-shop'), false);
});

test('catalog revision hides preparation variants and clears current selection without deleting frequency', () => {
  const state = {
    items: [
      { id: 'cooked', name: 'Carrot, cooked', shops: [{ shopId: 'farm-shop', available: true }] },
      { id: 'raw', name: 'Carrot, raw', shops: [{ shopId: 'farm-shop', available: true }] }
    ],
    recipes: [],
    planner: { weeks: {} },
    shopping: {
      shops: [{
        id: 'farm-shop',
        frequency: { cooked: 4 },
        current: { locked: false, quantities: { cooked: 2, raw: 1 }, collected: { cooked: true } }
      }]
    }
  };
  const next = applyShoppingCatalogRevision(state);
  assert.equal(itemAvailableAtShop(next.items[0], 'farm-shop'), false);
  assert.equal(itemAvailableAtShop(next.items[1], 'farm-shop'), true);
  assert.equal(next.shopping.shops[0].current.quantities.cooked, undefined);
  assert.equal(next.shopping.shops[0].current.quantities.raw, 1);
  assert.equal(next.shopping.shops[0].frequency.cooked, 4);
});

test('shopping eligibility excludes preparation variants without excluding normal products', () => {
  assert.equal(isItemShoppingEligible({ name: 'Chicken thigh, cooked' }), false);
  assert.equal(isItemShoppingEligible({ name: 'Egg, whole boiled' }), false);
  assert.equal(isItemShoppingEligible({ name: 'Sweet potato, baked' }), false);
  assert.equal(isItemShoppingEligible({ name: 'Stock, prepared' }), false);
  assert.equal(isItemShoppingEligible({ name: 'Baked beans in tomato sauce' }), true);
  assert.equal(itemAvailableAtShop({ name: 'Chicken thigh, cooked', shops: [{ shopId: 'butchers', available: true }] }, 'butchers'), false);
});

test('catalog name matching ignores punctuation, hyphens and word order', () => {
  const items = [{ id: 'gf', name: 'Gluten-Free Pasta' }, { id: 'jacobs', name: "Jacob's Crackers" }];
  assert.equal(findEquivalentCatalogItem(items, 'Pasta gluten free')?.id, 'gf');
  assert.equal(findEquivalentCatalogItem(items, 'Jacobs crackers')?.id, 'jacobs');
});

test('catalog revision adds newly introduced seed items once without duplicating equivalent local names', () => {
  const state = {
    items: [{ id: 'local-gf', name: 'Spaghetti Gluten-Free', shops: [{ shopId: 'supermarket', available: true }] }],
    recipes: [],
    planner: { weeks: {} },
    shopping: { shops: [{ id: 'supermarket', frequency: {}, current: { locked: false, quantities: {}, collected: {} } }] }
  };
  const seedCatalog = {
    items: [
      { id: 'item-spaghetti-gluten-free', name: 'Spaghetti Gluten Free', introducedInRevision: 3, shops: [{ shopId: 'supermarket', available: true }] },
      { id: 'item-jacobs-crackers', name: 'Jacobs Crackers', introducedInRevision: 3, shops: [{ shopId: 'supermarket', available: true }] }
    ]
  };
  const next = applyShoppingCatalogRevision(state, seedCatalog);
  assert.equal(next.items.filter(item => /spaghetti/i.test(item.name)).length, 1);
  assert.equal(next.items.some(item => item.id === 'item-jacobs-crackers'), true);
});

test('normalizing an item preserves its remembered shopping size', () => {
  const item = normalizeItem({ name: 'Milk', defaultShoppingSize: '2L', preferredShopId: 'supermarket' });
  assert.equal(item.defaultShoppingSize, '2L');
});

test('revision 4 updates existing shopping items without losing identity or availability preferences', () => {
  const catalog = buildSeedCatalog({ Dairy: [['Butter', 717, '']], Fruit: [['Apple', 52, '']] }, { shops: [
    { id: 'farm-shop', items: [{ id: 'apples', name: 'Apples', category: 'Fruit', introducedInRevision: 4, categoryOverride: true }] },
    { id: 'supermarket', items: [
      { id: 'apples', name: 'Apples', category: 'Fruit', preferredShopId: 'farm-shop', introducedInRevision: 4, categoryOverride: true },
      { id: 'butter', name: 'Salted Butter', renameFrom: 'Butter', nutritionName: 'Butter', category: 'Dairy', introducedInRevision: 4, categoryOverride: true }
    ] }
  ] });
  const state = { items: [
    { id: 'item-butter', name: 'Butter', category: 'Dairy', caloriesPer100g: 717, shops: [{ shopId: 'supermarket', available: true }] },
    { id: 'local-apples', name: 'Apples', category: 'Other', preferredShopId: 'farm-shop', shops: [{ shopId: 'farm-shop', available: false }] }
  ], recipes: [{ ingredients: [{ itemId: 'item-butter' }] }], shopping: { shops: [{ id: 'supermarket', frequency: { 'item-butter': 2 }, current: { quantities: { 'item-butter': 1 } } }] } };
  const next = applyShoppingCatalogRevision(state, catalog);
  assert.equal(next.items.length, 2);
  assert.equal(next.items[0].name, 'Salted Butter');
  assert.equal(next.items[0].id, 'item-butter');
  assert.equal(next.items[1].category, 'Fruit');
  assert.equal(itemAvailableAtShop(next.items[1], 'farm-shop'), false);
  assert.equal(itemAvailableAtShop(next.items[1], 'supermarket'), true);
  assert.equal(next.items[1].preferredShopId, 'farm-shop');
  assert.deepEqual(next.recipes, state.recipes);
  assert.deepEqual(next.shopping, state.shopping);
  assert.deepEqual(applyShoppingCatalogRevision(next, catalog), next);
});

test('shopping category override wins over nutrition category', () => {
  const catalog = buildSeedCatalog({ 'Snack & Sweet': [['Ice cream, vanilla', 207, '']] }, { shops: [
    { id: 'supermarket', items: [{ name: 'Ice cream, vanilla', category: 'Frozen', categoryOverride: true, introducedInRevision: 4 }] }
  ] });
  assert.equal(catalog.items[0].category, 'Frozen');
  assert.equal(catalog.items[0].caloriesPer100g, 207);
});

test('revision 5 retires generic nuts without losing historical references', () => {
  const state = { items: [
    { id: 'generic', name: 'Nuts', category: 'Nuts', shops: [{ shopId: 'health-food-shop', available: true }] },
    { id: 'custom', name: 'Mixed seeds', category: 'Nuts & Seeds' }
  ], recipes: [], shopping: { shops: [{ id: 'health-food-shop', frequency: { generic: 3 }, current: { quantities: { generic: 1 }, collected: {}, sizes: {} } }] } };
  const catalog = { items: [], retiredItemNames: ['Nuts'] };
  const next = applyShoppingCatalogRevision(state, catalog);
  assert.equal(isItemShoppingEligible(next.items[0]), false);
  assert.equal(next.items[1].category, 'Seeds');
  assert.equal(next.shopping.shops[0].frequency.generic, 3);
  assert.equal(next.shopping.shops[0].current.quantities.generic, undefined);
  assert.equal(applyShoppingCatalogRevision({ items: [state.items[0]] }, catalog).items.length, 0);
});

test('revision 5 shares named nuts and seeds and keeps vitamins out of food ingredients', () => {
  const catalog = buildSeedCatalog({ Nuts: [['Almonds', 579, '']] }, { shops: [
    { id: 'farm-shop', items: [
      { name: 'Almonds', category: 'Nuts', categoryOverride: true, introducedInRevision: 5, preferredShopId: 'health-food-shop' },
      { name: 'Vitamin D', category: 'Vitamins', isFood: false, introducedInRevision: 5 }
    ] },
    { id: 'health-food-shop', items: [{ name: 'Almonds', category: 'Nuts', introducedInRevision: 5 }] }
  ] });
  const state = { items: [{ id: 'local-almonds', name: 'Almonds', category: 'Nuts & Seeds', preferredShopId: 'health-food-shop', shops: [{ shopId: 'health-food-shop', available: true }] }] };
  const next = applyShoppingCatalogRevision(state, catalog);
  assert.equal(next.items.length, 2);
  assert.equal(next.items[0].id, 'local-almonds');
  assert.equal(next.items[0].category, 'Nuts');
  assert.equal(itemAvailableAtShop(next.items[0], 'farm-shop'), true);
  assert.equal(itemAvailableAtShop(next.items[0], 'health-food-shop'), true);
  assert.equal(next.items[1].isFood, false);
  assert.equal(next.items[1].caloriesPer100g, null);
  assert.equal(itemAvailableAtShop(next.items[1], 'farm-shop'), true);
});

test('revision 6 adds approved products to their assigned shop without duplicating existing groceries', () => {
  const shoppingSeed = {"shops":[{"id":"butchers","items":[{"id":"beef-dripping","name":"Beef Dripping","category":"Fat & Oil","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"butchers"}]},{"id":"farm-shop","items":[{"id":"chicken-stock","name":"Chicken Stock","category":"Pantry","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"farm-shop"}]},{"id":"health-food-shop","items":[{"id":"pink-himalayan-salt","name":"Pink Himalayan Salt","category":"Salt / Seasoning","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"health-food-shop"}]},{"id":"supermarket","items":[{"id":"dijon-mustard","name":"Dijon Mustard","category":"Sauce & Condiment","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"tartare-sauce","name":"Tartare Sauce","category":"Sauce & Condiment","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"lime-pickle","name":"Lime Pickle","category":"Sauce & Condiment","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"hot-chilli-sauce","name":"Hot Chilli Sauce","category":"Sauce & Condiment","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"bottled-lemon-juice","name":"Bottled Lemon Juice","category":"Pantry","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"chopped-red-chillies-in-a-jar","name":"Chopped Red Chillies in a Jar","category":"Sauce & Condiment","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"pickled-jalapenos","name":"Pickled Jalapeños","category":"Sauce & Condiment","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"pickled-gherkins","name":"Pickled Gherkins","category":"Sauce & Condiment","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"duck-fat","name":"Duck Fat","category":"Fat & Oil","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"beef-stock-cubes","name":"Beef Stock Cubes","category":"Pantry","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"panko-breadcrumbs","name":"Panko Breadcrumbs","category":"Pantry","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"tinned-sweetcorn","name":"Tinned Sweetcorn","category":"Tinned","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"tinned-pineapple","name":"Tinned Pineapple","category":"Tinned","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"dried-black-beans","name":"Dried Black Beans","category":"Beans & Pulses","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"teff-flour","name":"Teff Flour","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"gram-flour","name":"Gram Flour","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"potato-flour","name":"Potato Flour","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"sorghum-flour","name":"Sorghum Flour","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"buckwheat-flour","name":"Buckwheat Flour","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"icing-sugar","name":"Icing Sugar","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"demerara-sugar","name":"Demerara Sugar","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"golden-syrup","name":"Golden Syrup","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"baking-powder","name":"Baking Powder","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"cocoa-powder","name":"Cocoa Powder","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"bicarbonate-of-soda","name":"Bicarbonate of Soda","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"},{"id":"tapioca-flour","name":"Tapioca Flour","category":"Baking","categoryOverride":true,"introducedInRevision":6,"preferredShopId":"supermarket"}]}]};
  const catalog = buildSeedCatalog({}, shoppingSeed);
  assert.equal(catalog.items.length, 29);
  const existing = { id: 'local-dijon', name: 'Dijon Mustard', category: 'Other', preferredShopId: 'supermarket', shops: [{ shopId: 'supermarket', available: true }] };
  const state = { items: [existing], recipes: [], shopping: { shops: [] } };
  const next = applyShoppingCatalogRevision(state, catalog);
  assert.equal(next.items.length, 29);
  assert.equal(next.items.find(item => item.name === 'Dijon Mustard').id, 'local-dijon');
  for (const shop of shoppingSeed.shops) {
    for (const source of shop.items) {
      const item = next.items.find(entry => entry.name === source.name);
      assert.equal(item.preferredShopId, shop.id);
      assert.equal(item.category, source.category);
      assert.equal(itemAvailableAtShop(item, shop.id), true);
      assert.equal(item.shops.length, 1);
    }
  }
  assert.deepEqual(applyShoppingCatalogRevision(next, catalog), next);
});
