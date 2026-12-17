'use strict';

// Exercise the real PWA choice parser from chef/book.js against the shared
// server fixtures. The registry check mirrors fetchBook's manifest-backed
// icon verification without inventing a second parser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const book = require(path.join(root, 'chef', 'book.js'));
const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'ingredient-choices', 'cases.json'), 'utf8'),
);
const iconRegistry = JSON.parse(
  fs.readFileSync(path.join(root, 'recipes', 'product-icons', 'index.json'), 'utf8'),
);

function pwaAccepts(recipe) {
  try {
    const groups = book.choiceGroups(recipe);
    for (const group of groups) {
      for (const option of group.options) {
        if (!Object.prototype.hasOwnProperty.call(iconRegistry, option.iconKey)) return false;
        if (!fs.existsSync(path.join(root, 'recipes', 'product-icons', option.iconKey + '.webp'))) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

test('real PWA parser matches shared fixture expectations', () => {
  for (const item of fixture.cases) {
    assert.equal(
      pwaAccepts(item.recipe),
      item.expected.pwa,
      item.id + ': PWA parser result differs from the pinned contract',
    );
  }
});

test('all published recipes remain accepted by the PWA choice parser', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
  for (const recipe of catalog) {
    assert.equal(pwaAccepts(recipe), true, 'recipe ' + recipe.id);
  }
});

test('published recipe 014 preserves optional choices without product-name markers', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
  const recipe = catalog.find(item => item.id === 14);
  assert.ok(recipe, 'recipe 14 missing');
  assert.equal(book.validateRecipe(recipe).structured, true);

  const groups = Object.fromEntries(book.choiceGroups(recipe).map(group => [group.id, group]));
  const expected = {
    optional_pepper: ['opt_pepper', 'pepper', 'bell_pepper', 'Красный сладкий перец', '150 г'],
    optional_vinegar: ['opt_vinegar', 'vinegar', 'vinegar', 'Уксус 9%', '15 мл'],
    optional_sugar: ['opt_sugar', 'sugar', 'sugar', 'Сахар', '1–2 ч. л.'],
  };
  for (const [groupId, fields] of Object.entries(expected)) {
    const group = groups[groupId];
    assert.ok(group, groupId);
    assert.equal(group.mode, 'optional');
    assert.equal(group.default, null);
    assert.equal(group.options.length, 1);
    const option = group.options[0];
    assert.deepEqual(
      [option.id, option.productId, option.iconKey, option.name, option.quantity],
      fields,
    );
    assert.ok(!option.name.toLowerCase().includes('по желанию'));
  }

  const defaults = book.choiceSelection(recipe, {});
  for (const groupId of Object.keys(expected)) {
    assert.equal(defaults[groupId], null);
  }
  const baseRows = book.projectIngredients(recipe, {}, recipe.basePortions);
  assert.ok(!baseRows.some(row => Object.hasOwn(expected, row.choiceGroupId)));

  const selected = {
    optional_pepper: 'opt_pepper',
    optional_vinegar: 'opt_vinegar',
    optional_sugar: 'opt_sugar',
  };
  const optionalRows = book.projectIngredients(recipe, selected, recipe.basePortions)
    .filter(row => Object.hasOwn(expected, row.choiceGroupId));
  assert.deepEqual(
    optionalRows.map(row => [row.choiceGroupId, row.name, row.quantity, row.iconKey]),
    [
      ['optional_pepper', 'Красный сладкий перец', '150 г', 'bell_pepper'],
      ['optional_vinegar', 'Уксус 9%', '15 мл', 'vinegar'],
      ['optional_sugar', 'Сахар', '1–2 ч. л.', 'sugar'],
    ],
  );
});
