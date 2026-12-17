'use strict';

// ART-09 client checks using the real PWA choice, route, shopping and session code.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const book = require(path.join(ROOT, 'chef', 'book.js'));
const cooking = require(path.join(ROOT, 'chef', 'cooking.js'));
const BORSH = 'd97933ab8a0ace1a744abb65935229a6b53dcbdd';
const KURNIK = 'ea2351a01a09807cf7b7c22c4ce5eebbb17f228d';

function control(ref, id) {
  const catalog = JSON.parse(execFileSync('git', ['show', ref + ':data.json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  }));
  return catalog.find(recipe => recipe.id === id);
}

const borsch = control(BORSH, 14);
const kurnik = control(KURNIK, 15);

test('control recipes 014 and 015 parse, project choices and keep independent shopping rows', () => {
  for (const recipe of [borsch, kurnik]) {
    assert.equal(book.validateRecipe(recipe).structured, true);
    const choices = book.choiceGroups(recipe);
    assert.ok(choices.length > 0);
    const defaults = book.choiceSelection(recipe, {});
    const projected = book.projectIngredients(recipe, defaults, recipe.basePortions);
    assert.ok(projected.some(row => row.name === 'Соль'));
    const routes = cooking.legacyRoutes(recipe);
    assert.deepEqual(routes.map(route => route.title), ['Духовка', 'Аэрогриль']);
  }

  const selected = {
    chicken: 'chicken_breast',
    mushrooms: 'oyster_mushrooms',
    cheese: 'russian_cheese',
    nutmeg: 'nutmeg',
  };
  const half = book.projectIngredients(kurnik, selected, 4).filter(row => row.choiceGroupId);
  assert.deepEqual(half.map(row => [row.choiceGroupId, row.name, row.quantity, row.iconKey]), [
    ['chicken', 'Куриная грудка', '300 г', 'chicken'],
    ['mushrooms', 'Вешенки', '200 г', 'mushrooms'],
    ['cheese', 'Сыр российский', '85 г', 'cheese'],
    ['nutmeg', 'Мускатный орех', 'по вкусу', 'nutmeg'],
  ]);
  const shopping = book.replaceContribution(
    [{ title: 'Ручная покупка', checked: true }],
    kurnik,
    selected,
    8,
  );
  assert.deepEqual(shopping[0], { title: 'Ручная покупка', checked: true });
  const titles = shopping.map(row => row.title);
  assert.ok(titles.includes('Куриная грудка — 600 г'));
  assert.ok(titles.includes('Вешенки — 400 г'));
  assert.ok(titles.includes('Сыр российский — 170 г'));
  assert.ok(titles.includes('Мускатный орех — по вкусу'));
  assert.ok(!titles.some(title => /Филе куриного бедра|Шампиньоны|Сыр гауда/.test(title)));
  assert.ok(shopping.some(row => row.contributionKey === 'choice:chicken:chicken_breast'));

  const borschOptional = book.projectIngredients(borsch, {
    optional_sugar: 'opt_sugar',
    optional_greens: 'opt_greens',
  }, 8).filter(row => row.choiceGroupId);
  assert.deepEqual(borschOptional.map(row => row.name), ['Сахар', 'Свежая зелень']);
});

test('015 choices combine with alternative step routes, timers and a real cooking session', () => {
  const routes = cooking.legacyRoutes(kurnik);
  const oven = routes.find(route => route.title === 'Духовка');
  const air = routes.find(route => route.title === 'Аэрогриль');
  const ovenSteps = cooking.steps(kurnik, {}, oven.id);
  const airSteps = cooking.steps(kurnik, {}, air.id);
  assert.ok(ovenSteps.some(step => step.id === '15-4-1'));
  assert.ok(!ovenSteps.some(step => step.id === '15-5-1'));
  assert.ok(airSteps.some(step => step.id === '15-5-1'));
  assert.ok(!airSteps.some(step => step.id === '15-4-1'));
  assert.ok(ovenSteps.some(step => step.id === '15-1-1'));
  assert.ok(ovenSteps.some(step => step.id === '15-6-1'));
  assert.deepEqual(ovenSteps.find(step => step.id === '15-4-1').timers,
    [{ label: 'Выпекание в духовке', minSeconds: 1500, maxSeconds: 1800 }]);
  assert.deepEqual(airSteps.find(step => step.id === '15-5-1').timers,
    [{ label: 'Выпекание в аэрогриле', minSeconds: 1200, maxSeconds: 1500 }]);

  const choices = {
    chicken: 'chicken_breast',
    mushrooms: 'oyster_mushrooms',
    cheese: 'russian_cheese',
    nutmeg: 'nutmeg',
  };
  const session = cooking.newSession(
    kurnik,
    { choices, legacyRoute: oven.id, portions: 8 },
    'a'.repeat(64),
    '11111111-1111-4111-8111-111111111111',
    1000,
  );
  assert.equal(session.stepId, '15-1-1');
  assert.equal(session.settings.legacyRoute, oven.id);
  assert.deepEqual(session.settings.choices, choices);
  const selected = session.products.filter(row => row.iconKey);
  assert.deepEqual(selected.map(row => [row.name, row.iconKey]), [
    ['Куриная грудка', 'chicken'],
    ['Вешенки', 'mushrooms'],
    ['Сыр российский', 'cheese'],
    ['Мускатный орех', 'nutmeg'],
  ]);
  assert.ok(session.products.some(row => row.name === 'Сливочное масло'));
});

test('shared icon rules resolve every variant and reject wrong or ambiguous keys', () => {
  const rules = {
    chicken: ['Филе куриного бедра', 'Куриная грудка'],
    mushrooms: ['Шампиньоны', 'Вешенки'],
    cheese: ['Сыр гауда', 'Сыр российский'],
    nutmeg: ['Мускатный орех'],
  };
  assert.equal(book.validIconRules(rules), true);
  for (const [key, aliases] of Object.entries(rules)) {
    for (const alias of aliases) {
      assert.equal(book.sharedIconPath(alias, rules, key), 'recipes/product-icons/' + key + '.webp');
    }
  }
  assert.equal(book.sharedIconPath('Куриная грудка', rules, 'beef'), null);
  assert.equal(book.validIconRules({
    chicken: ['Куриная грудка'],
    other: ['куриная грудка'],
  }), false);
});

test('combined choices+methods is parsed independently by PWA and remains a server-blocked contract', () => {
  const mixed = JSON.parse(JSON.stringify(kurnik));
  mixed.methodGroups = [{
    id: 'appliance',
    required: true,
    defaultOptionId: 'oven',
    options: [{ id: 'oven', title: 'Духовка' }],
  }];
  mixed.conditionalInstructions = { version: 1 };
  // PWA accepts both structures separately, but it has no conditionalInstructions
  // projection; the server integration test keeps publication blocked.
  assert.equal(book.validateRecipe(mixed).structured, true);
  assert.equal(book.choiceGroups(mixed).length, 4);
  assert.equal(book.methodGroups(mixed).length, 1);
});
