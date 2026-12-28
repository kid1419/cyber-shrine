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

// 6. Per-deity independent burn timelines: Caishen lit at 13:00 (60m), Mazu lit at 13:30 (60m)
const t1300 = new Date('2026-12-28T13:00:00+08:00').getTime();
const t1330 = new Date('2026-12-28T13:30:00+08:00').getTime();
const t1345 = new Date('2026-12-28T13:45:00+08:00').getTime();
const t1410 = new Date('2026-12-28T14:10:00+08:00').getTime();
const incenseByDeity = {
  caishen: { active: true, litAt: t1300, durationMs, deityId: 'caishen' },
  mazu: { active: true, litAt: t1330, durationMs, deityId: 'mazu' }
};

// At 13:45: Caishen has 25% left (15 min), Mazu has 75% left (45 min), GPT has none
const c1345 = computeIncenseProgress(incenseByDeity.caishen, t1345);
const m1345 = computeIncenseProgress(incenseByDeity.mazu, t1345);
const g1345 = computeIncenseProgress(incenseByDeity.gpt, t1345);
assert(Math.abs(c1345.remainingRatio - 0.25) < 1e-9);
assert(Math.abs(m1345.remainingRatio - 0.75) < 1e-9);
assert(c1345.sticks[1].bodyHeight < m1345.sticks[1].bodyHeight, 'Caishen stick must be shorter than Mazu stick at 13:45');
assert.strictEqual(c1345.isBurnedOut, false);
assert.strictEqual(m1345.isBurnedOut, false);
assert.strictEqual(g1345.hasIncense, false);

// At 14:10: Caishen burned out (14:00), Mazu still lit with 20 min left (33.3%)
const c1410 = computeIncenseProgress(incenseByDeity.caishen, t1410);
const m1410 = computeIncenseProgress(incenseByDeity.mazu, t1410);
assert.strictEqual(c1410.isBurnedOut, true);
assert.strictEqual(c1410.remainingMs, 0);
assert.strictEqual(m1410.isBurnedOut, false);
assert.strictEqual(m1410.remainingMs, 20 * 60 * 1000);

console.log('ALL_INCENSE_MATH_TESTS_PASSED', {
  p0_bodyHeight: p0.sticks[1].bodyHeight,
  p35_bodyHeight: p35.sticks[1].bodyHeight,
  p100_bodyHeight: p100.sticks[1].bodyHeight,
  p150_clampedProgress: p150.progress,
  c1345_remainingMin: c1345.remainingMs / 60000,
  m1345_remainingMin: m1345.remainingMs / 60000,
  c1410_burnedOut: c1410.isBurnedOut,
  m1410_remainingMin: m1410.remainingMs / 60000
});
