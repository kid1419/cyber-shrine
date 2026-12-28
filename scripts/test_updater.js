const assert = require('assert');
const { normalizeVersion, compareSemver, REPO_URL, RELEASES_PAGE } = require('../src/updater.js');

assert.strictEqual(normalizeVersion('v1.0.0'), '1.0.0');
assert.strictEqual(normalizeVersion('  V2.3.4-beta.1  '), '2.3.4');
assert.strictEqual(normalizeVersion('1.2'), '1.2');
assert.strictEqual(normalizeVersion(''), '0.0.0');

assert.strictEqual(compareSemver('1.0.0', '1.0.0'), 0);
assert.strictEqual(compareSemver('v1.0.0', '1.0.0'), 0);
assert.strictEqual(compareSemver('1.0.1', '1.0.0'), 1);
assert.strictEqual(compareSemver('v1.10.0', 'v1.2.0'), 1);
assert.strictEqual(compareSemver('2.0.0', '1.9.9'), 1);
assert.strictEqual(compareSemver('0.9.9', '1.0.0'), -1);
assert.strictEqual(compareSemver('1.2.0', '1.10.0'), -1);

assert.strictEqual(REPO_URL, 'https://github.com/kid1419/cyber-shrine');
assert.strictEqual(RELEASES_PAGE, 'https://github.com/kid1419/cyber-shrine/releases');

console.log('ALL_UPDATER_TESTS_PASSED');
