const assert = require('assert');
const { computeIncenseProgress, FOOT_HEIGHT, FULL_BODY_HEIGHT } = require('../src/renderer/incense.js');

const baseTime = 1700000000000;
const durationMs = 60 * 60 * 1000; // 1 hour

const bundle = {
  active: true,
  litAt: baseTime,
  durationMs,
  deityId: 'caishen',
  sticks: [
    { xOffset: -20, angle: -0.075, lengthFactor: 1.0, seed: 1 },
    { xOffset: 0, angle: 0.0, lengthFactor: 1.0, seed: 2 },
    { xOffset: 20, angle: 0.075, lengthFactor: 1.0, seed: 3 }
  ]
};

// 1. No incense state
const empty = computeIncenseProgress(null, baseTime);
assert.strictEqual(empty.hasIncense, false);
assert.strictEqual(empty.sticks.length, 0);

// 2. 0% elapsed
const p0 = computeIncenseProgress(bundle, baseTime);
assert.strictEqual(p0.hasIncense, true);
assert.strictEqual(p0.progress, 0);
assert.strictEqual(p0.remainingRatio, 1);
assert.strictEqual(p0.isBurnedOut, false);
assert.strictEqual(p0.sticks.length, 3);
assert.strictEqual(p0.sticks[1].footHeight, FOOT_HEIGHT);
assert.strictEqual(p0.sticks[1].bodyHeight, FULL_BODY_HEIGHT);
assert.strictEqual(p0.sticks[1].isLit, true);

// 3. 35% elapsed
const p35 = computeIncenseProgress(bundle, baseTime + durationMs * 0.35);
assert(Math.abs(p35.progress - 0.35) < 1e-9, `Expected 0.35, got ${p35.progress}`);
assert(Math.abs(p35.remainingRatio - 0.65) < 1e-9);
assert.strictEqual(p35.isBurnedOut, false);
assert(Math.abs(p35.sticks[1].bodyHeight - FULL_BODY_HEIGHT * 0.65) < 1e-9);
assert.strictEqual(p35.sticks[1].footHeight, FOOT_HEIGHT, 'Bamboo foot height must remain constant!');

// 4. 100% elapsed
const p100 = computeIncenseProgress(bundle, baseTime + durationMs);
assert.strictEqual(p100.progress, 1);
assert.strictEqual(p100.remainingRatio, 0);
assert.strictEqual(p100.isBurnedOut, true);
assert.strictEqual(p100.sticks[0].bodyHeight, 0);
assert.strictEqual(p100.sticks[0].footHeight, FOOT_HEIGHT);
assert.strictEqual(p100.sticks[0].isLit, false);
assert.strictEqual(p100.sticks[0].ashLength, 0);

// 5. 150% elapsed (clamped)
const p150 = computeIncenseProgress(bundle, baseTime + durationMs * 1.5);
assert.strictEqual(p150.progress, 1);
assert.strictEqual(p150.remainingRatio, 0);
assert.strictEqual(p150.remainingMs, 0);
assert.strictEqual(p150.isBurnedOut, true);

console.log('ALL_INCENSE_MATH_TESTS_PASSED', {
  p0_bodyHeight: p0.sticks[1].bodyHeight,
  p35_bodyHeight: p35.sticks[1].bodyHeight,
  p100_bodyHeight: p100.sticks[1].bodyHeight,
  p150_clampedProgress: p150.progress
});
