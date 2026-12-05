/**
 * End-to-End API Integration Test Script
 *
 * Prerequisites:
 *   1. Local MongoDB running at mongodb://127.0.0.1:27017/pharmacy_management
 *   2. Backend server running via `npm run server` or `npm start` on http://localhost:5000
 *
 * Run:
 *   npm run test:api
 */

import assert from 'assert';

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:5000/api';

const request = async (method, path, body = null, token = null) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json();
  return { status: response.status, data };
};

const runIntegrationTests = async () => {
  const uniqueTag = Date.now().toString().slice(-6);
  console.log(`Starting end-to-end API integration tests against ${BASE_URL}...\n`);

  // 1. Health Check
  const health = await request('GET', '/health');
  assert.strictEqual(health.status, 200);
  assert.strictEqual(health.data.success, true);
  console.log('1. Health check passed');

  // 2. Admin Setup (or Login if admin already exists)
  const adminEmail = process.env.TEST_ADMIN_EMAIL || 'admin@pharmacy.local';
  const adminPassword = process.env.TEST_ADMIN_PASSWORD || 'Admin@12345';

  let authRes = await request('POST', '/auth/setup-admin', {
    name: 'Pharmacy Admin',
    email: adminEmail,
    password: adminPassword,
  });

  if (authRes.status === 403) {
    authRes = await request('POST', '/auth/login', {
      email: adminEmail,
      password: adminPassword,
    });
  }

  assert.strictEqual(authRes.data.success, true, `Auth failed: ${authRes.data.message}`);
  const token = authRes.data.data.token;
  assert.ok(token, 'JWT token should be returned');
  console.log('2. Admin setup / login passed');

  // 3. Verify /auth/me
  const me = await request('GET', '/auth/me', null, token);
  assert.strictEqual(me.status, 200);
  assert.strictEqual(me.data.data.email, adminEmail);
  console.log('3. Authenticated /me check passed');

  // 4. Category CRUD
  const catRes = await request(
    'POST',
    '/categories',
    { name: `Analgesics-${uniqueTag}`, description: 'Pain relief medicines' },
    token
  );
  assert.strictEqual(catRes.status, 201);
  const categoryId = catRes.data.data._id;
  console.log('4. Category creation passed');

  // 5. Medicine CRUD
  const barcode = `8901234${uniqueTag}`;
  const medRes = await request(
    'POST',
    '/medicines',
    {
      name: `Paracetamol 500mg ${uniqueTag}`,
      genericName: 'Acetaminophen',
      category: categoryId,
      manufacturer: 'HealthCare Pharma',
      barcode,
      baseUnit: 'tablet',
      salePrice: 5,
      reorderLevel: 20,
      shelfLocation: 'A-01',
    },
    token
  );
  assert.strictEqual(medRes.status, 201);
  const medicineId = medRes.data.data._id;
  console.log('5. Medicine creation passed');

  // 6. Supplier CRUD
  const supRes = await request(
    'POST',
    '/suppliers',
    {
      name: `MedSupply Distributors ${uniqueTag}`,
      contactPerson: 'Ali Raza',
      phone: '+92-300-1234567',
      email: `supply${uniqueTag}@example.com`,
      address: 'Lahore, Pakistan',
    },
    token
  );
  assert.strictEqual(supRes.status, 201);
  const supplierId = supRes.data.data._id;
  console.log('6. Supplier creation passed');

  // 7. Customer CRUD
  const custRes = await request(
    'POST',
    '/customers',
    {
      name: `Sara Khan ${uniqueTag}`,
      phone: '+92-321-7654321',
      email: `sara${uniqueTag}@example.com`,
      address: 'Model Town, Lahore',
    },
    token
  );
  assert.strictEqual(custRes.status, 201);
  const customerId = custRes.data.data._id;
  console.log('7. Customer creation passed');

  // 8. Purchase Creation (creates earliest-expiring batch B1 with 20 tablets)
  const purRes = await request(
    'POST',
    '/purchases',
    {
      supplier: supplierId,
      paidAmount: 40,
      paymentMethod: 'cash',
      items: [
        {
          medicine: medicineId,
          purchaseQuantity: 2,
          purchaseUnit: 'strip',
          conversionFactor: 10,
          batchNumber: `B-EARLY-${uniqueTag}`,
          expiryDate: '2027-03-01',
          purchasePrice: 30,
          salePrice: 5,
        },
      ],
    },
    token
  );
  assert.strictEqual(purRes.status, 201);
  assert.strictEqual(purRes.data.data.totalAmount, 60);
  assert.strictEqual(purRes.data.data.remainingAmount, 20);
  assert.strictEqual(purRes.data.data.paymentStatus, 'partial');
  const earlyBatchId = purRes.data.data.items[0].stockBatch._id;
  console.log('8. Purchase creation & batch generation passed');

  // 9. Opening Stock (creates later-expiring batch B2 with 30 tablets, no purchase invoice)
  const openRes = await request(
    'POST',
    '/stock-batches/opening-stock',
    {
      medicine: medicineId,
      batchNumber: `B-LATE-${uniqueTag}`,
      expiryDate: '2027-12-01',
      purchasePrice: 3,
      salePrice: 5,
      quantity: 30,
    },
    token
  );
  assert.strictEqual(openRes.status, 201);
  assert.strictEqual(openRes.data.data.purchase, null);
  console.log('9. Opening stock creation passed');

  // 10. Stock Adjustment (decrease 5 from early batch -> 15 remaining; reject negative)
  const adjRes = await request(
    'POST',
    '/stock-adjustments',
    {
      medicine: medicineId,
      stockBatch: earlyBatchId,
      adjustmentType: 'decrease',
      quantity: 5,
      reason: 'Damaged blister pack during handling',
    },
    token
  );
  assert.strictEqual(adjRes.status, 201);
  assert.strictEqual(adjRes.data.data.newQuantity, 15);

  const negAdjRes = await request(
    'POST',
    '/stock-adjustments',
    {
      medicine: medicineId,
      stockBatch: earlyBatchId,
      adjustmentType: 'decrease',
      quantity: 999,
      reason: 'Should fail negative check',
    },
    token
  );
  assert.strictEqual(negAdjRes.status, 400);
  console.log('10. Stock adjustment & negative inventory prevention passed');

  // 11. POS Sale & FEFO Verification (sell 25 tablets -> 15 from B-EARLY, 10 from B-LATE)
  const saleRes = await request(
    'POST',
    '/sales',
    {
      customer: customerId,
      discount: 10,
      paidAmount: 100,
      paymentMethod: 'cash',
      items: [{ barcode, quantity: 25 }],
    },
    token
  );
  assert.strictEqual(saleRes.status, 201);
  assert.strictEqual(saleRes.data.data.subtotal, 125);
  assert.strictEqual(saleRes.data.data.grandTotal, 115);
  assert.strictEqual(saleRes.data.data.dueAmount, 15);
  const allocs = saleRes.data.data.items[0].batchAllocations;
  assert.strictEqual(allocs.length, 2);
  assert.strictEqual(allocs[0].batchNumber, `B-EARLY-${uniqueTag}`);
  assert.strictEqual(allocs[0].quantityDeducted, 15);
  assert.strictEqual(allocs[1].batchNumber, `B-LATE-${uniqueTag}`);
  assert.strictEqual(allocs[1].quantityDeducted, 10);
  console.log('11. POS Sale & FEFO allocation passed');

  // 12. Dashboard & Reports
  const [dash, salesRep, purRep, stockRep] = await Promise.all([
    request('GET', '/dashboard/summary', null, token),
    request('GET', '/reports/sales', null, token),
    request('GET', '/reports/purchases', null, token),
    request('GET', '/reports/stock', null, token),
  ]);
  assert.strictEqual(dash.status, 200);
  assert.strictEqual(salesRep.status, 200);
  assert.strictEqual(purRep.status, 200);
  assert.strictEqual(stockRep.status, 200);
  console.log('12. Dashboard & all 3 report endpoints passed');

  console.log('\nAll end-to-end API integration tests passed successfully!');
};

runIntegrationTests().catch((error) => {
  console.error('\nIntegration test failed:', error.message);
  process.exit(1);
});
