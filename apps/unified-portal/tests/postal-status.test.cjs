const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require(require.resolve('typescript', { paths: [path.dirname(require.resolve('next/package.json'))] }));

// Use the app's installed compiler without adding a test-runner dependency.
function load(file) {
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, {
    exports, Map, Set, Promise, Intl, Date, Number, RegExp, process: { env: {} },
    require: (name) => load(path.resolve(path.dirname(file), `${name}.ts`)),
  });
  return exports;
}
const { getPostalInputStatus, mergeLookupIntoAddress } = load(path.resolve(__dirname, '../src/lib/postalStatus.ts'));
const j = (v) => JSON.parse(JSON.stringify(v)); // values built in the vm realm have another prototype

test('empty, incomplete, invalid and valid are told apart per country', () => {
  const s = (code, country) => getPostalInputStatus(code, country).status;
  assert.equal(s('', 'United States'), 'empty');
  assert.equal(s('   ', 'United States'), 'empty');
  assert.equal(s('9021', 'United States'), 'incomplete');
  assert.equal(s('90210', 'United States'), 'valid');
  assert.equal(s('10001-1234', 'United States'), 'valid');
  assert.equal(s('9021A', 'United States'), 'invalid');
  assert.equal(s('00000', 'United States'), 'invalid');
  assert.equal(s('SW1A', 'United Kingdom'), 'incomplete');
  assert.equal(s('SW1A 1AA', 'United Kingdom'), 'valid');
  assert.equal(s('XX', 'United Kingdom'), 'incomplete');
  assert.equal(s('12345678', 'United Kingdom'), 'invalid');
  assert.equal(s('M5V', 'Canada'), 'incomplete');
  assert.equal(s('M5V 2T6', 'Canada'), 'valid');
  assert.equal(s('0189', 'Singapore'), 'incomplete');
  assert.equal(s('018956', 'Singapore'), 'valid');
  assert.equal(s('2000', 'Australia'), 'valid');
  assert.equal(s('200', 'Australia'), 'incomplete');
  assert.equal(s('1011', 'Germany'), 'incomplete');
  assert.equal(s('10115', 'Germany'), 'valid');
});

test('feedback messages say what is wrong', () => {
  assert.match(getPostalInputStatus('9021', 'United States').message, /Keep typing.*5 characters \(4 so far\)/);
  assert.match(getPostalInputStatus('9021A', 'United States').message, /valid 5-digit US ZIP/);
  assert.match(getPostalInputStatus('', 'Canada').message, /required/);
});

test('an unlisted country falls back to the generic format check', () => {
  assert.equal(getPostalInputStatus('A', 'Kenya').status, 'invalid');
  assert.equal(getPostalInputStatus('00100', 'Kenya').status, 'valid');
  assert.equal(getPostalInputStatus('bad!code', 'Kenya').status, 'invalid');
});

test('a lookup fills blank or previously auto-filled city/state but keeps what the customer typed', () => {
  const none = { city: '', state: '' };
  // blank -> filled
  assert.deepEqual(j(mergeLookupIntoAddress({ city: '', state: '' }, none, { city: 'Beverly Hills', state: 'California' })),
    { city: 'Beverly Hills', state: 'California', keptCity: false, keptState: false });
  // still the previous auto-fill -> refreshed for the new pincode
  assert.deepEqual(j(mergeLookupIntoAddress({ city: 'Beverly Hills', state: 'California' }, { city: 'Beverly Hills', state: 'California' }, { city: 'New York', state: 'New York' })),
    { city: 'New York', state: 'New York', keptCity: false, keptState: false });
  // customer-typed city is kept (and reported), state refreshed
  assert.deepEqual(j(mergeLookupIntoAddress({ city: 'My Town', state: 'California' }, { city: 'Beverly Hills', state: 'California' }, { city: 'New York', state: 'New York' })),
    { city: 'My Town', state: 'New York', keptCity: true, keptState: false });
  // customer value equal to the lookup is not reported as "kept"
  assert.deepEqual(j(mergeLookupIntoAddress({ city: 'New York', state: '' }, none, { city: 'New York', state: 'New York' })),
    { city: 'New York', state: 'New York', keptCity: false, keptState: false });
  // lookup without a city/state changes nothing
  assert.deepEqual(j(mergeLookupIntoAddress({ city: 'X', state: 'Y' }, none, {})), { city: 'X', state: 'Y', keptCity: false, keptState: false });
});
