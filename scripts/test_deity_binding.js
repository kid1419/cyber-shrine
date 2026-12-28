const assert = require('assert');
const { getAllDeities, getDeityById } = require('../src/renderer/deities.js');

// 1. Default plaques bound to built-in deities
const defaults = getAllDeities([], {});
assert.strictEqual(defaults.find((d) => d.id === 'caishen').plaque, '八方来财');
assert.strictEqual(defaults.find((d) => d.id === 'mazu').plaque, '风调雨顺');
assert.strictEqual(defaults.find((d) => d.id === 'caishen').hasPlaqueOverride, false);

// 2. Built-in deity plaque override
const overrides = { caishen: '财源广进', mazu: '   ' };
const overriddenCaishen = getDeityById('caishen', [], overrides);
assert.strictEqual(overriddenCaishen.plaque, '财源广进');
assert.strictEqual(overriddenCaishen.defaultPlaque, '八方来财');
assert.strictEqual(overriddenCaishen.hasPlaqueOverride, true);

// Blank override falls back to default plaque
const fallbackMazu = getDeityById('mazu', [], overrides);
assert.strictEqual(fallbackMazu.plaque, '风调雨顺');
assert.strictEqual(fallbackMazu.hasPlaqueOverride, false);

// 3. Reset override restores default
const resetCaishen = getDeityById('caishen', [], {});
assert.strictEqual(resetCaishen.plaque, '八方来财');
assert.strictEqual(resetCaishen.hasPlaqueOverride, false);

// 4. Custom deity carries its own bound name & plaque
const customList = [
  {
    id: 'custom_123',
    name: '财源仙尊',
    plaque: '稳赚不赔',
    isCustom: true,
    assetPath: 'file:///tmp/custom.png'
  }
];
const foundCustom = getDeityById('custom_123', customList, {});
assert.strictEqual(foundCustom.name, '财源仙尊');
assert.strictEqual(foundCustom.plaque, '稳赚不赔');
assert.strictEqual(foundCustom.isCustom, true);
assert.strictEqual(foundCustom.hasPlaqueOverride, false);

console.log('ALL_DEITY_BINDING_TESTS_PASSED', {
  builtinCount: defaults.length,
  customPlaque: foundCustom.plaque,
  overridePlaque: overriddenCaishen.plaque
});
