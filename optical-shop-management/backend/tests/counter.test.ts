import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '..');

await import('dotenv/config');

const baseDbUrl = process.env.DATABASE_URL;
if (!baseDbUrl) {
  throw new Error('DATABASE_URL must be set to run backend integration tests');
}

const TEST_SCHEMA = `counter_test_${Date.now()}`;
const isolatedUrl = new URL(baseDbUrl);
isolatedUrl.searchParams.set('schema', TEST_SCHEMA);
isolatedUrl.searchParams.set('pgbouncer', 'true');
process.env.DATABASE_URL = isolatedUrl.toString();
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ||
  'test-session-secret-with-at-least-32-characters-12345';
process.env.FRONTEND_URL = 'http://localhost:5173';

const bootstrapPrisma = new PrismaClient({
  datasources: { db: { url: baseDbUrl } },
});

async function setupIsolatedSchema(): Promise<void> {
  await bootstrapPrisma.$executeRawUnsafe(
    `DROP SCHEMA IF EXISTS "${TEST_SCHEMA}" CASCADE;`
  );
  await bootstrapPrisma.$executeRawUnsafe(
    `CREATE SCHEMA "${TEST_SCHEMA}";`
  );

  const migrationsDir = path.join(backendDir, 'prisma', 'migrations');
  const migrationFolders = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const folder of migrationFolders) {
    const sqlPath = path.join(migrationsDir, folder, 'migration.sql');
    if (!fs.existsSync(sqlPath)) continue;
    const sql = fs
      .readFileSync(sqlPath, 'utf8')
      .replace(/^\uFEFF/, '')
      .replace(
        /CREATE EXTENSION IF NOT EXISTS pg_trgm;/g,
        'CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;'
      )
      .replace(/gin_trgm_ops/g, 'public.gin_trgm_ops');

    await bootstrapPrisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          `SET LOCAL search_path TO "${TEST_SCHEMA}", public;`
        );
        const statements = sql
          .split(/;\s*(?:\r?\n|$)/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const stmt of statements) {
          await tx.$executeRawUnsafe(stmt);
        }
      },
      { timeout: 30000 }
    );
  }
}

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/prisma.js');

function extractSessionCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  const match = setCookieHeader.match(/optical_session=[^;]+/);
  assert.ok(match, 'Expected optical_session cookie in Set-Cookie');
  return match[0];
}

describe('Single-Screen Counter Lookup & Atomic Checkout', () => {
  let server: http.Server;
  let baseUrl = '';
  let ownerCookie = '';

  before(async () => {
    await setupIsolatedSchema();

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        assert.ok(address && typeof address === 'object');
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });

    const regRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Counter Owner',
        ownerEmail: 'counter@visionplus-test.in',
        ownerPhone: '9876543210',
        password: 'OwnerPassword@123',
        shopName: 'Vision+ Counter Test',
        shopPhone: '9876543210',
        addressLine1: '101 Gandhi Chowk',
        city: 'Hajipur',
        state: 'Bihar',
        pincode: '844101',
        gstin: '10ABCDE1234F1Z5',
      }),
    });
    assert.equal(regRes.status, 201);
    ownerCookie = extractSessionCookie(regRes.headers.get('set-cookie'));
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
    await prisma.$disconnect();
    await bootstrapPrisma.$executeRawUnsafe(
      `DROP SCHEMA IF EXISTS "${TEST_SCHEMA}" CASCADE;`
    );
    await bootstrapPrisma.$disconnect();
  });

  it('supports context preview, customer-only save without Rx/items, lookup, full atomic checkout, and rollback on stock error', async () => {
    const ctxRes = await fetch(`${baseUrl}/api/counter/context`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(ctxRes.status, 200);
    const ctxBody = (await ctxRes.json()) as {
      shop: { state: string; hasGstin: boolean };
      nextInvoiceNumber: string;
    };
    assert.equal(ctxBody.shop.state, 'Bihar');
    assert.equal(ctxBody.shop.hasGstin, true);
    assert.equal(ctxBody.nextInvoiceNumber, 'SALE001');

    const saveCustOnlyRes = await fetch(`${baseUrl}/api/counter/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customer: {
          name: 'Meera Kumari',
          phone: '9876500111',
          address: 'Station Road',
          preferredFrame: 'Titan Rimless',
        },
        prescription: {
          odSph: null,
          osSph: null,
        },
        items: [],
      }),
    });
    assert.equal(saveCustOnlyRes.status, 201);
    const custOnlyBody = (await saveCustOnlyRes.json()) as {
      customer: { id: string; customerCode: string };
      prescription: unknown;
      invoice: unknown;
    };
    assert.equal(custOnlyBody.customer.customerCode, 'CUS-0001');
    assert.equal(custOnlyBody.prescription, null);
    assert.equal(custOnlyBody.invoice, null);

    const frameRes = await fetch(`${baseUrl}/api/masters/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        itemType: 'FRAME',
        companyName: 'Titan',
        name: 'AirLite 101',
        stockQty: 1,
        defaultColor: 'BLACK',
        hsnSac: '9003',
        salePrice: 2000,
        defaultDiscount: 10,
        taxRate: 12,
      }),
    });
    assert.equal(frameRes.status, 201);
    const frameBody = (await frameRes.json()) as { item: { id: string } };
    const frameId = frameBody.item.id;

    const checkoutRes = await fetch(`${baseUrl}/api/counter/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customerId: custOnlyBody.customer.id,
        customer: {
          name: 'Meera Kumari',
          phone: '9876500111',
          address: 'Station Road, Hajipur',
          state: 'Bihar',
        },
        prescription: {
          odSph: -1.5,
          odCyl: -0.5,
          odAxis: 90,
          odAdd: 1.5,
          odVa: '6/6',
          osSph: -1.25,
          osVa: '6/6',
          pd: 62.5,
        },
        items: [
          {
            masterItemId: frameId,
            itemType: 'FRAME',
            description: 'Titan AirLite 101',
            color: 'BLACK',
            hsnSac: '9003',
            quantity: 1,
            unitPrice: 2000,
            discountPercent: 10,
            taxRate: 12,
          },
        ],
        deliveryDate: '2026-12-20',
        remark: 'Deliver after 5 PM',
        paidAmount: 1000,
        paymentMode: 'UPI',
      }),
    });
    assert.equal(checkoutRes.status, 201);
    const checkoutBody = (await checkoutRes.json()) as {
      customer: { id: string; address: string };
      prescription: { id: string; prescriptionCode: string; odSph: string };
      invoice: {
        invoiceNumber: string;
        subtotal: string;
        discountAmount: string;
        taxAmount: string;
        totalAmount: string;
        amountPaid: string;
        balanceDue: string;
        status: string;
        items: Array<{ discountPercent: string; discountAmount: string }>;
      };
      taxSplit: { cgstAmount: string; sgstAmount: string; igstAmount: string };
    };

    assert.equal(checkoutBody.prescription.prescriptionCode, 'RX-0001');
    assert.equal(checkoutBody.prescription.odSph, '-1.50');
    assert.equal(checkoutBody.invoice.invoiceNumber, 'SALE001');
    assert.equal(checkoutBody.invoice.subtotal, '2000.00');
    assert.equal(checkoutBody.invoice.discountAmount, '200.00');
    assert.equal(checkoutBody.invoice.taxAmount, '216.00');
    assert.equal(checkoutBody.invoice.totalAmount, '2016.00');
    assert.equal(checkoutBody.invoice.amountPaid, '1000.00');
    assert.equal(checkoutBody.invoice.balanceDue, '1016.00');
    assert.equal(checkoutBody.invoice.status, 'PARTIAL');
    assert.equal(checkoutBody.invoice.items[0]?.discountPercent, '10.00');
    assert.equal(checkoutBody.invoice.items[0]?.discountAmount, '200.00');
    assert.equal(checkoutBody.taxSplit.cgstAmount, '108.00');
    assert.equal(checkoutBody.taxSplit.sgstAmount, '108.00');

    const lookupRes = await fetch(
      `${baseUrl}/api/counter/lookup?q=9876500111`,
      { headers: { Cookie: ownerCookie } }
    );
    assert.equal(lookupRes.status, 200);
    const lookupBody = (await lookupRes.json()) as {
      customers: Array<{
        id: string;
        prescriptionsCount: number;
        invoicesCount: number;
        pendingDue: string;
        latestPrescription: { prescriptionCode: string } | null;
      }>;
    };
    assert.equal(lookupBody.customers.length, 1);
    assert.equal(lookupBody.customers[0]?.prescriptionsCount, 1);
    assert.equal(lookupBody.customers[0]?.invoicesCount, 1);
    assert.equal(lookupBody.customers[0]?.pendingDue, '1016.00');
    assert.equal(
      lookupBody.customers[0]?.latestPrescription?.prescriptionCode,
      'RX-0001'
    );

    const failRollbackRes = await fetch(`${baseUrl}/api/counter/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customer: {
          name: 'Rollback Ghost',
          phone: '9998887776',
        },
        prescription: {
          odSph: -2.0,
        },
        items: [
          {
            masterItemId: frameId,
            itemType: 'FRAME',
            description: 'Titan AirLite 101',
            quantity: 1,
            unitPrice: 2000,
            discountAmount: 0,
            taxRate: 12,
          },
        ],
      }),
    });
    assert.equal(failRollbackRes.status, 400);

    const invalidPctRes = await fetch(`${baseUrl}/api/counter/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customer: {
          name: 'Invalid Pct Customer',
          phone: '9998881112',
        },
        items: [
          {
            itemType: 'FRAME',
            description: 'Over Discounted Frame',
            quantity: 1,
            unitPrice: 1000,
            discountPercent: 120,
            taxRate: 12,
          },
        ],
      }),
    });
    assert.equal(invalidPctRes.status, 400);

    const ghostLookup = await fetch(
      `${baseUrl}/api/counter/lookup?q=9998887776`,
      { headers: { Cookie: ownerCookie } }
    );
    const ghostBody = (await ghostLookup.json()) as { customers: unknown[] };
    assert.equal(ghostBody.customers.length, 0);
  });
});
