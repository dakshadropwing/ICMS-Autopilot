const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require(require.resolve('typescript', { paths: [path.dirname(require.resolve('next/package.json'))] }));

function load(file) {
  const output = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, Intl, Number });
  return exports;
}
const m = load(path.resolve(__dirname, '../src/app/(portal)/components/vendorComparisonModel.ts'));
const opt = (o = {}) => ({ carrier_code: 'DHL', courier_name: 'DHL Express', service_name: 'Express', service_tier: 'EXPRESS', vendor_cost: 1000, currency: 'INR', transit: '3-5 Business Days', restrictions: [], rate_age_days: 4, rate_stale: false, requires_approval: false, labels: [], recommended: false, ...o });
// Values built inside the vm realm have another prototype; compare their JSON shape.
const j = (v) => JSON.parse(JSON.stringify(v));
const none = { carrier_code: null, courier_name: null, service_name: null };

test('missing values read as Unavailable, never as zero or an estimate', () => {
  assert.equal(m.formatMoney(null), 'Unavailable');
  assert.equal(m.formatMoney(undefined), 'Unavailable');
  assert.equal(m.formatMoney(0), '₹0.00');
  assert.equal(m.formatText(null), 'Unavailable');
  assert.equal(m.formatText('  '), 'Unavailable');
  assert.equal(m.rateAgeText(opt({ rate_age_days: null })), 'Unavailable');
  assert.equal(m.rateAgeText(opt({ rate_age_days: 1 })), 'Updated 1 day ago');
  assert.equal(m.restrictionsText(opt()), 'None on record');
});

test('badges only reflect the labels the server supplied', () => {
  assert.deepEqual(j(m.badgesFor(opt())), []);
  assert.deepEqual(j(m.badgesFor(opt({ labels: ['fastest', 'lowest_cost'], recommended: true }))).map((b) => b.key), ['recommended', 'lowest_cost', 'fastest']);
});

test('selection survives a refresh while the option is still offered and is reported lost otherwise', () => {
  const options = [opt(), opt({ carrier_code: 'FEDEX', service_name: 'Economy' })];
  assert.deepEqual(j(m.reconcileSelection(m.optionKey(options[1]), options)), { key: 'FEDEX::Economy', lost: false });
  assert.deepEqual(j(m.reconcileSelection('UPS::Express', options)), { key: null, lost: true });
  assert.deepEqual(j(m.reconcileSelection(null, options)), { key: null, lost: false });
});

test('confirm needs a selection, an assignable shipment, a change, and stale acknowledgement', () => {
  const base = { option: opt(), assignable: true, ackStale: false, busy: false, current: none };
  assert.equal(m.canConfirm(base), true);
  assert.equal(m.canConfirm({ ...base, option: null }), false);
  assert.equal(m.canConfirm({ ...base, assignable: false }), false);
  assert.equal(m.canConfirm({ ...base, busy: true }), false);
  assert.equal(m.canConfirm({ ...base, current: { carrier_code: 'DHL', courier_name: 'DHL Express', service_name: 'Express' } }), false);
  assert.equal(m.canConfirm({ ...base, option: opt({ rate_stale: true }) }), false);
  assert.equal(m.canConfirm({ ...base, option: opt({ rate_stale: true }), ackStale: true }), true);
});

test('review summary states what is replaced and flags stale or approval-gated options', () => {
  const lines = m.reviewSummary(opt({ rate_stale: true, rate_age_days: 300, requires_approval: true }), { carrier_code: 'FEDEX', courier_name: 'FedEx', service_name: 'Economy' });
  assert.ok(lines.some((l) => l.startsWith('Replaces FedEx')));
  assert.ok(lines.some((l) => l.includes('may be outdated')));
  assert.ok(lines.some((l) => l.includes('Margin approval')));
  assert.ok(m.reviewSummary(opt(), none).includes('No vendor is assigned yet'));
});
