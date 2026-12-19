import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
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

const TEST_SCHEMA = `tenant_iso_test_${Date.now()}`;
const isolatedUrl = new URL(baseDbUrl);
isolatedUrl.searchParams.set('schema', TEST_SCHEMA);
isolatedUrl.searchParams.set('pgbouncer', 'true');
process.env.DATABASE_URL = isolatedUrl.toString();
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ||
  'test-session-secret-with-at-least-32-characters-12345';
process.env.FRONTEND_URL = 'http://localhost:5173';
const tempUploadDir = fs.mkdtempSync(
  path.join(os.tmpdir(), 'vision-tenant-uploads-')
);
process.env.UPLOAD_DIR = tempUploadDir;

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

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

describe('Strict Multi-Tenant Cross-Shop Isolation', () => {
  let server: http.Server;
  let baseUrl = '';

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
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  });

  it('isolates shop sequences, masters, customers, prescriptions, invoices, attachments, dashboard, and settings between Shop A and Shop B', async () => {
    const regARes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Alpha Owner',
        ownerEmail: 'alpha@opticals.in',
        ownerPhone: '9811111111',
        password: 'AlphaPassword@123',
        shopName: 'Alpha Opticals',
        shopPhone: '9811111111',
        addressLine1: '10 Alpha Market',
        city: 'Delhi',
        state: 'Delhi',
        pincode: '110001',
      }),
    });
    assert.equal(regARes.status, 201);
    const bodyA = (await regARes.json()) as {
      user: { id: string; shopId: string };
    };
    const cookieA = extractSessionCookie(regARes.headers.get('set-cookie'));

    const regBRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Beta Owner',
        ownerEmail: 'beta@opticals.in',
        ownerPhone: '9822222222',
        password: 'BetaPassword@123',
        shopName: 'Beta Eye Care',
        shopPhone: '9822222222',
        addressLine1: '20 Beta Plaza',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
      }),
    });
    assert.equal(regBRes.status, 201);
    const bodyB = (await regBRes.json()) as {
      user: { id: string; shopId: string };
    };
    const cookieB = extractSessionCookie(regBRes.headers.get('set-cookie'));
    assert.notEqual(bodyA.user.shopId, bodyB.user.shopId);

    const [colorsARes, colorsBRes, powersARes, powersBRes] = await Promise.all([
      fetch(`${baseUrl}/api/masters/colors`, { headers: { Cookie: cookieA } }),
      fetch(`${baseUrl}/api/masters/colors`, { headers: { Cookie: cookieB } }),
      fetch(`${baseUrl}/api/masters/powers`, { headers: { Cookie: cookieA } }),
      fetch(`${baseUrl}/api/masters/powers`, { headers: { Cookie: cookieB } }),
    ]);
    assert.equal(colorsARes.status, 200);
    assert.equal(colorsBRes.status, 200);
    assert.equal(powersARes.status, 200);
    assert.equal(powersBRes.status, 200);
    const colorsAData = (await colorsARes.json()) as { colors: unknown[] };
    const colorsBData = (await colorsBRes.json()) as { colors: unknown[] };
    const powersAData = (await powersARes.json()) as { powers: unknown[] };
    const powersBData = (await powersBRes.json()) as { powers: unknown[] };
    assert.equal(colorsAData.colors.length, 8);
    assert.equal(colorsBData.colors.length, 8);
    assert.equal(powersAData.powers.length, 41);
    assert.equal(powersBData.powers.length, 41);

    const masterARes = await fetch(`${baseUrl}/api/masters/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        itemType: 'FRAME',
        companyName: 'AlphaBrand',
        name: 'Alpha Frame 901',
        stockQty: 5,
        salePrice: 2000,
      }),
    });
    assert.equal(masterARes.status, 201);
    const masterAData = (await masterARes.json()) as { item: { id: string } };

    const checkoutARes = await fetch(`${baseUrl}/api/counter/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        customer: {
          name: 'Aarav Sharma',
          phone: '9911001100',
          address: 'Sector 18',
          state: 'Delhi',
        },
        prescription: {
          rxType: 'SPECTACLES',
          odSph: -1.5,
          osSph: -1.25,
        },
        items: [
          {
            masterItemId: masterAData.item.id,
            itemType: 'FRAME',
            description: 'Alpha Frame 901',
            quantity: 1,
            unitPrice: 2000,
            discountAmount: 0,
            taxRate: 0,
          },
        ],
        paidAmount: 500,
        paymentMode: 'CASH',
      }),
    });
    assert.equal(checkoutARes.status, 201);
    const checkoutA = (await checkoutARes.json()) as {
      customer: { id: string; customerCode: string };
      prescription: { id: string; prescriptionCode: string };
      invoice: {
        id: string;
        invoiceNumber: string;
        shopSnapshot: { shopName: string };
      };
    };
    assert.equal(checkoutA.customer.customerCode, 'CUS-0001');
    assert.equal(checkoutA.prescription.prescriptionCode, 'RX-0001');
    assert.equal(checkoutA.invoice.invoiceNumber, 'SALE001');
    assert.equal(checkoutA.invoice.shopSnapshot.shopName, 'Alpha Opticals');

    const formData = new FormData();
    formData.append('customerId', checkoutA.customer.id);
    formData.append('category', 'PRESCRIPTION_SCAN');
    formData.append(
      'file',
      new Blob([TINY_PNG_BYTES], { type: 'image/png' }),
      'rx-alpha.png'
    );
    const attachARes = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: formData,
    });
    assert.equal(attachARes.status, 201);
    const attachAData = (await attachARes.json()) as {
      attachment: { id: string };
    };

    const ctxBRes = await fetch(`${baseUrl}/api/counter/context`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(ctxBRes.status, 200);
    const ctxB = (await ctxBRes.json()) as {
      shop: { shopName: string };
      nextInvoiceNumber: string;
    };
    assert.equal(ctxB.shop.shopName, 'Beta Eye Care');
    assert.equal(ctxB.nextInvoiceNumber, 'SALE001');

    const checkoutBRes = await fetch(`${baseUrl}/api/counter/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({
        customer: {
          name: 'Bhavna Mehta',
          phone: '9922002200',
          address: 'Andheri West',
          state: 'Maharashtra',
        },
        prescription: {
          rxType: 'SPECTACLES',
          odSph: -2.0,
          osSph: -2.0,
        },
        items: [
          {
            itemType: 'LENS',
            description: 'Beta Lens 1.60',
            quantity: 1,
            unitPrice: 1200,
            discountAmount: 0,
            taxRate: 0,
          },
        ],
        paidAmount: 1200,
        paymentMode: 'UPI',
      }),
    });
    assert.equal(checkoutBRes.status, 201);
    const checkoutB = (await checkoutBRes.json()) as {
      customer: { id: string; customerCode: string };
      prescription: { id: string; prescriptionCode: string };
      invoice: {
        id: string;
        invoiceNumber: string;
        shopSnapshot: { shopName: string };
      };
    };
    assert.equal(checkoutB.customer.customerCode, 'CUS-0001');
    assert.equal(checkoutB.prescription.prescriptionCode, 'RX-0001');
    assert.equal(checkoutB.invoice.invoiceNumber, 'SALE001');
    assert.equal(checkoutB.invoice.shopSnapshot.shopName, 'Beta Eye Care');

    const [
      custBGetA,
      invBGetA,
      rxBGetA,
      attBFileA,
      attBDelA,
      masterBPatchA,
      payBInvA,
      staffBUpdateA,
    ] = await Promise.all([
      fetch(`${baseUrl}/api/customers/${checkoutA.customer.id}`, {
        headers: { Cookie: cookieB },
      }),
      fetch(`${baseUrl}/api/invoices/${checkoutA.invoice.id}`, {
        headers: { Cookie: cookieB },
      }),
      fetch(`${baseUrl}/api/prescriptions/${checkoutA.prescription.id}`, {
        headers: { Cookie: cookieB },
      }),
      fetch(`${baseUrl}/api/attachments/${attachAData.attachment.id}/file`, {
        headers: { Cookie: cookieB },
      }),
      fetch(`${baseUrl}/api/attachments/${attachAData.attachment.id}`, {
        method: 'DELETE',
        headers: { Cookie: cookieB },
      }),
      fetch(`${baseUrl}/api/masters/items/${masterAData.item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieB },
        body: JSON.stringify({ name: 'Hacked' }),
      }),
      fetch(`${baseUrl}/api/invoices/${checkoutA.invoice.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieB },
        body: JSON.stringify({ amount: 100, method: 'CASH' }),
      }),
      fetch(`${baseUrl}/api/staff/${bodyA.user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieB },
        body: JSON.stringify({ name: 'Hacked Owner' }),
      }),
    ]);

    assert.equal(custBGetA.status, 404);
    assert.equal(invBGetA.status, 404);
    assert.equal(rxBGetA.status, 404);
    assert.equal(attBFileA.status, 404);
    assert.equal(attBDelA.status, 404);
    assert.equal(masterBPatchA.status, 404);
    assert.equal(payBInvA.status, 404);
    assert.equal(staffBUpdateA.status, 404);

    const [
      custSearchB,
      counterLookupB,
      invListB,
      mastersListB,
      dashStatsB,
      settingsB,
    ] = await Promise.all([
      fetch(`${baseUrl}/api/customers/search?q=Aarav`, {
        headers: { Cookie: cookieB },
      }),
      fetch(`${baseUrl}/api/counter/lookup?q=9911001100`, {
        headers: { Cookie: cookieB },
      }),
      fetch(`${baseUrl}/api/invoices`, { headers: { Cookie: cookieB } }),
      fetch(`${baseUrl}/api/masters/items`, { headers: { Cookie: cookieB } }),
      fetch(`${baseUrl}/api/dashboard/stats`, { headers: { Cookie: cookieB } }),
      fetch(`${baseUrl}/api/settings`, { headers: { Cookie: cookieB } }),
    ]);

    const searchDataB = (await custSearchB.json()) as { customers: unknown[] };
    const lookupDataB = (await counterLookupB.json()) as {
      customers: unknown[];
    };
    const invDataB = (await invListB.json()) as {
      invoices: Array<{ id: string }>;
    };
    const mastersDataB = (await mastersListB.json()) as { items: unknown[] };
    const dashDataB = (await dashStatsB.json()) as {
      totalCustomers: number;
      totalPrescriptions: number;
    };
    const settingsDataB = (await settingsB.json()) as {
      settings: { shopName: string };
    };

    assert.equal(searchDataB.customers.length, 0);
    assert.equal(lookupDataB.customers.length, 0);
    assert.equal(invDataB.invoices.length, 1);
    assert.equal(invDataB.invoices[0]?.id, checkoutB.invoice.id);
    assert.equal(mastersDataB.items.length, 0);
    assert.equal(dashDataB.totalCustomers, 1);
    assert.equal(dashDataB.totalPrescriptions, 1);
    assert.equal(settingsDataB.settings.shopName, 'Beta Eye Care');

    const crossMasterInvoiceB = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({
        customerId: checkoutB.customer.id,
        items: [
          {
            masterItemId: masterAData.item.id,
            itemType: 'FRAME',
            description: 'Cross shop frame attempt',
            quantity: 1,
            unitPrice: 1000,
            taxRate: 0,
          },
        ],
      }),
    });
    assert.equal(crossMasterInvoiceB.status, 400);

    const attADownload = await fetch(
      `${baseUrl}/api/attachments/${attachAData.attachment.id}/file`,
      { headers: { Cookie: cookieA } }
    );
    assert.equal(attADownload.status, 200);

    const [invBPatchA, invBCancelA] = await Promise.all([
      fetch(`${baseUrl}/api/invoices/${checkoutA.invoice.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieB },
        body: JSON.stringify({
          remark: 'Cross-shop tamper attempt',
          items: [
            {
              itemType: 'FRAME',
              description: 'Tampered',
              quantity: 1,
              unitPrice: 1,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }),
      fetch(`${baseUrl}/api/invoices/${checkoutA.invoice.id}/cancel`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieB },
        body: JSON.stringify({ reason: 'Cross-shop cancel attempt' }),
      }),
    ]);
    assert.equal(invBPatchA.status, 404);
    assert.equal(invBCancelA.status, 404);

    const invAPatchWithBMaster = await fetch(
      `${baseUrl}/api/invoices/${checkoutA.invoice.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({
          items: [
            {
              masterItemId: (
                await (
                  await fetch(`${baseUrl}/api/masters/items`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Cookie: cookieB },
                    body: JSON.stringify({
                      itemType: 'FRAME',
                      name: 'Beta Protected Frame',
                      stockQty: 5,
                      salePrice: 1500,
                    }),
                  })
                ).json() as { item: { id: string } }
              ).item.id,
              itemType: 'FRAME',
              description: 'Cross-shop stock injection',
              quantity: 1,
              unitPrice: 1500,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }
    );
    assert.equal(invAPatchWithBMaster.status, 400);
  });
});
