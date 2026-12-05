import assert from 'assert';
import { generateInvoiceNumber, formatDateStamp } from '../utils/generateInvoice.js';
import {
  roundCurrency,
  convertToBaseUnits,
  calculateLineTotal,
  calculatePurchaseTotals,
  calculateSaleTotals,
} from '../utils/calculateTotals.js';
import { selectFefoBatches } from '../utils/fefoSelector.js';
import { notFoundMiddleware } from '../middleware/notFoundMiddleware.js';
import { AppError, errorMiddleware } from '../middleware/errorMiddleware.js';

let passed = 0;

const runTest = (name, fn) => {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
};

// 1. Invoice generation tests
runTest('generateInvoiceNumber creates formatted prefix-date-hex strings', () => {
  const fixedDate = new Date('2026-11-29T10:00:00Z');
  assert.strictEqual(formatDateStamp(fixedDate), '20261129');
  const inv = generateInvoiceNumber('PUR', fixedDate);
  assert.match(inv, /^PUR-20261129-[0-9A-F]{6}$/);
});

// 2. Currency & unit conversion tests
runTest('roundCurrency and convertToBaseUnits handle precision and conversions', () => {
  assert.strictEqual(roundCurrency(10.005), 10.01);
  assert.strictEqual(convertToBaseUnits(5, 10), 50); // 5 boxes * 10 tablets
  assert.strictEqual(calculateLineTotal(3, 12.5), 37.5);
  assert.throws(() => convertToBaseUnits(0, 10));
  assert.throws(() => calculateLineTotal(-2, 10));
});

// 3. Purchase total calculations
runTest('calculatePurchaseTotals computes paid, partial, and unpaid statuses accurately', () => {
  const items = [{ lineTotal: 100.5 }, { lineTotal: 49.5 }];
  const paidFull = calculatePurchaseTotals(items, 150);
  assert.strictEqual(paidFull.totalAmount, 150);
  assert.strictEqual(paidFull.remainingAmount, 0);
  assert.strictEqual(paidFull.paymentStatus, 'paid');

  const partial = calculatePurchaseTotals(items, 50);
  assert.strictEqual(partial.remainingAmount, 100);
  assert.strictEqual(partial.paymentStatus, 'partial');

  const unpaid = calculatePurchaseTotals(items, 0);
  assert.strictEqual(unpaid.remainingAmount, 150);
  assert.strictEqual(unpaid.paymentStatus, 'unpaid');

  assert.throws(() => calculatePurchaseTotals(items, 200));
});

// 4. Sale total calculations
runTest('calculateSaleTotals handles discounts, partial payments, and cash change', () => {
  const items = [{ lineTotal: 80 }, { lineTotal: 20 }];
  const cashWithChange = calculateSaleTotals(items, 10, 100);
  assert.strictEqual(cashWithChange.subtotal, 100);
  assert.strictEqual(cashWithChange.grandTotal, 90);
  assert.strictEqual(cashWithChange.paidAmount, 90);
  assert.strictEqual(cashWithChange.dueAmount, 0);
  assert.strictEqual(cashWithChange.changeAmount, 10);
  assert.strictEqual(cashWithChange.paymentStatus, 'paid');

  const partialSale = calculateSaleTotals(items, 10, 40);
  assert.strictEqual(partialSale.dueAmount, 50);
  assert.strictEqual(partialSale.paymentStatus, 'partial');

  assert.throws(() => calculateSaleTotals(items, 150, 0));
});

// 5. FEFO selection tests (excludes expired batches, picks earliest expiry first)
runTest('selectFefoBatches excludes expired/inactive batches and picks earliest expiry first', () => {
  const refDate = new Date('2026-11-29T00:00:00Z');
  const batches = [
    { batchNumber: 'B-EXPIRED', expiryDate: '2026-10-01T00:00:00Z', remainingQuantity: 100, status: 'active' },
    { batchNumber: 'B-LATER', expiryDate: '2027-06-01T00:00:00Z', remainingQuantity: 50, status: 'active' },
    { batchNumber: 'B-EARLIEST', expiryDate: '2027-01-15T00:00:00Z', remainingQuantity: 20, status: 'active' },
    { batchNumber: 'B-INACTIVE', expiryDate: '2026-12-10T00:00:00Z', remainingQuantity: 40, status: 'inactive' },
  ];

  const { allocations, totalAvailable } = selectFefoBatches(batches, 35, refDate);
  assert.strictEqual(totalAvailable, 70);
  assert.strictEqual(allocations.length, 2);
  assert.strictEqual(allocations[0].batch.batchNumber, 'B-EARLIEST');
  assert.strictEqual(allocations[0].quantityDeducted, 20);
  assert.strictEqual(allocations[1].batch.batchNumber, 'B-LATER');
  assert.strictEqual(allocations[1].quantityDeducted, 15);
});

runTest('selectFefoBatches throws when non-expired stock is insufficient', () => {
  const refDate = new Date('2026-11-29T00:00:00Z');
  const batches = [
    { batchNumber: 'B-EXPIRED', expiryDate: '2026-01-01T00:00:00Z', remainingQuantity: 500, status: 'active' },
    { batchNumber: 'B-VALID', expiryDate: '2027-01-01T00:00:00Z', remainingQuantity: 10, status: 'active' },
  ];

  assert.throws(() => selectFefoBatches(batches, 15, refDate), /Insufficient non-expired stock/);
});

// 6. Middleware unit tests
runTest('notFoundMiddleware and errorMiddleware format standardized JSON error responses', () => {
  const createMockRes = () => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };
    return res;
  };

  const res404 = createMockRes();
  notFoundMiddleware({ method: 'GET', originalUrl: '/api/unknown' }, res404);
  assert.strictEqual(res404.statusCode, 404);
  assert.strictEqual(res404.body.success, false);

  const resDup = createMockRes();
  errorMiddleware({ code: 11000, keyValue: { barcode: '12345' } }, {}, resDup, () => {});
  assert.strictEqual(resDup.statusCode, 409);
  assert.strictEqual(resDup.body.success, false);
  assert.match(resDup.body.message, /barcode/);

  const resCustom = createMockRes();
  errorMiddleware(new AppError('Medicine not found', 404), {}, resCustom, () => {});
  assert.strictEqual(resCustom.statusCode, 404);
  assert.strictEqual(resCustom.body.message, 'Medicine not found');
});

console.log(`\nAll ${passed} unit tests passed successfully.`);
