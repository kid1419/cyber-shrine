const assert = require('assert');
const { classifyJiaobei, createTracker, randomFace } = require('../src/renderer/jiaobei.js');

// 1. Deterministic classification for all 4 face pairs
assert.strictEqual(classifyJiaobei('flat', 'convex').type, 'sheng');
assert.strictEqual(classifyJiaobei('convex', 'flat').type, 'sheng');
assert.strictEqual(classifyJiaobei('flat', 'flat').type, 'xiao');
assert.strictEqual(classifyJiaobei('convex', 'convex').type, 'yin');
assert.strictEqual(classifyJiaobei('flat', 'convex').title, '圣杯');
assert.strictEqual(classifyJiaobei('flat', 'flat').title, '笑杯');
assert.strictEqual(classifyJiaobei('convex', 'convex').title, '阴杯');

// 2. Tracker streak increment, reset, bestStreak, history cap (10), and reset()
const tracker = createTracker();
tracker.record(classifyJiaobei('flat', 'convex'));
tracker.record(classifyJiaobei('convex', 'flat'));
tracker.record(classifyJiaobei('flat', 'convex'));
let st = tracker.getState();
assert.strictEqual(st.shengStreak, 3);
assert.strictEqual(st.bestStreak, 3);
assert.strictEqual(st.counts.sheng, 3);

tracker.record(classifyJiaobei('flat', 'flat'));
st = tracker.getState();
assert.strictEqual(st.shengStreak, 0);
assert.strictEqual(st.bestStreak, 3);
assert.strictEqual(st.counts.xiao, 1);

for (let i = 0; i < 12; i++) {
  tracker.record(classifyJiaobei('convex', 'convex'));
}
st = tracker.getState();
assert.strictEqual(st.history.length, 10);
assert.strictEqual(st.counts.yin, 12);

st = tracker.reset();
assert.strictEqual(st.shengStreak, 0);
assert.strictEqual(st.bestStreak, 0);
assert.strictEqual(st.counts.sheng, 0);
assert.strictEqual(st.counts.xiao, 0);
assert.strictEqual(st.counts.yin, 0);
assert.strictEqual(st.history.length, 0);

// 3. Statistical sanity over 10,000 simulated tosses (sheng ~50%, xiao ~25%, yin ~25%)
const dist = { sheng: 0, xiao: 0, yin: 0 };
const N = 10000;
for (let i = 0; i < N; i++) {
  const res = classifyJiaobei(randomFace(), randomFace());
  dist[res.type] += 1;
}
const ratios = {
  sheng: dist.sheng / N,
  xiao: dist.xiao / N,
  yin: dist.yin / N
};
assert.ok(ratios.sheng > 0.46 && ratios.sheng < 0.54, `sheng ratio out of range: ${ratios.sheng}`);
assert.ok(ratios.xiao > 0.22 && ratios.xiao < 0.28, `xiao ratio out of range: ${ratios.xiao}`);
assert.ok(ratios.yin > 0.22 && ratios.yin < 0.28, `yin ratio out of range: ${ratios.yin}`);

console.log('ALL_JIAOBEI_TESTS_PASSED', ratios);
