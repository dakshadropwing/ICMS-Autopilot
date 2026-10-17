const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require(require.resolve('typescript', { paths: [path.dirname(require.resolve('next/package.json'))] }));

// Use the app's installed compiler without adding a test-runner dependency.
function loadModel(file) {
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: (name) => loadModel(path.resolve(path.dirname(file), `${name}.ts`)), Intl, Date, Map, Number });
  return exports;
}
const model = loadModel(path.resolve(__dirname, '../src/app/(portal)/components/crm/quoteModel.ts'));
const quote = (overrides = {}) => ({ id: 1, status: 'requested', quote_number: 'QA-001', destination_country: 'Canada', courier_name: 'DHL', service_name: 'Express', currency: 'INR', final_total: 1000, created_at: '2026-10-05T00:00:00', ...overrides });

test('accepted without shipment remains bookable; converted quotes belong only to booked', () => {
  const accepted = quote({ status: 'accepted' });
  const booked = quote({ id: 2, status: 'accepted', converted_shipment_id: 80 });
  assert.equal(model.quoteState(accepted), 'accepted');
  assert.equal(model.quoteStatus(booked).label, 'Booked');
  assert.equal(model.filterQuotes([accepted, booked], 'accepted', '', '', 'newest', []).length, 1);
  assert.equal(model.filterQuotes([accepted, booked], 'booked', '', '', 'newest', [])[0].id, 2);
});

test('search combines lead names, carrier and status without changing source order', () => {
  const records = [quote({ id: 1, lead_id: 7 }), quote({ id: 2, status: 'sent', lead_id: 7 }), quote({ id: 3, status: 'sent', courier_name: 'UPS', lead_id: 7 })];
  const leads = [{ id: 7, full_name: 'Priya Rao', company_name: 'North Studio' }];
  const matches = model.filterQuotes(records, 'sent', '  NORTH  ', 'DHL', 'newest', leads);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 2);
  assert.equal(records[0].id, 1);
});

test('open values exclude booked/rejected quotes and keep currencies separate', () => {
  const values = model.openQuoteValues([quote(), quote({ currency: 'USD', final_total: 50 }), quote({ status: 'rejected', final_total: 9999 }), quote({ converted_shipment_id: 2, final_total: 9999 })]);
  assert.equal(values.length, 2);
  assert.equal(values[0], model.quoteMoney(1000, 'INR'));
  assert.equal(values[1], model.quoteMoney(50, 'USD'));
});

test('discount preview exposes a loss and avoids an infinite margin at zero price', () => {
  const breakdown = { subtotal_before_discount: 1000, total_vendor_cost: 800 };
  const loss = model.quotePricePreview(breakdown, 300);
  assert.equal(loss.total, 700);
  assert.equal(loss.margin, -100);
  assert.ok(loss.percentage < 0);
  assert.equal(model.quotePricePreview(breakdown, 1000).percentage, null);
});

test('new quote retains the incoming lead; booking requires real address details', () => {
  assert.equal(model.quotePayload(model.quoteForm(undefined, 7)).lead_id, 7);
  const booking = model.quoteBookingForm(quote());
  assert.equal(booking.sender_name, '');
  assert.equal(booking.sender_address, '');
  assert.equal(booking.receiver_name, '');
  assert.equal(booking.receiver_country, 'Canada');
  assert.equal(booking.payment_mode, 'cash_on_pickup');
});
