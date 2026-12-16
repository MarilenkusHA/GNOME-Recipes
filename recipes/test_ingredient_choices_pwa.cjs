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
