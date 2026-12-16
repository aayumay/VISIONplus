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

const TEST_SCHEMA = `masters_stock_test_${Date.now()}`;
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

describe('Name Master Module, Stock Countdown & Optional Integration', () => {
  let server: http.Server;
  let baseUrl = '';
  let ownerCookie = '';
  let customerId = '';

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
        ownerName: 'Master Owner',
        ownerEmail: 'master@visionplus-test.in',
        ownerPhone: '9876543210',
        password: 'OwnerPassword@123',
        shopName: 'Vision+ Master Test',
        shopPhone: '9876543210',
        addressLine1: '101 Gandhi Chowk',
        city: 'Hajipur',
        state: 'Bihar',
        pincode: '844101',
      }),
    });
    assert.equal(regRes.status, 201);
    ownerCookie = extractSessionCookie(regRes.headers.get('set-cookie'));

    const custRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Rohan Verma',
        phone: '9876501234',
        preferredFrame: 'Titan Rimless 402',
        preferredColor: 'MAGENTA',
      }),
    });
    assert.equal(custRes.status, 201);
    const custBody = (await custRes.json()) as {
      customer: { id: string; preferredFrame: string; preferredColor: string };
    };
    customerId = custBody.customer.id;
    assert.equal(custBody.customer.preferredFrame, 'Titan Rimless 402');
    assert.equal(custBody.customer.preferredColor, 'MAGENTA');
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

  it('auto-seeds default colors & powers and supports custom power range generation', async () => {
    const colorsRes = await fetch(`${baseUrl}/api/masters/colors`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(colorsRes.status, 200);
    const colorsBody = (await colorsRes.json()) as {
      colors: Array<{ name: string }>;
    };
    assert.equal(colorsBody.colors.length, 8);
    assert.ok(colorsBody.colors.some((c) => c.name === 'MAGENTA'));
    assert.ok(colorsBody.colors.some((c) => c.name === 'PHOTO GREY'));

    const powersRes = await fetch(`${baseUrl}/api/masters/powers`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(powersRes.status, 200);
    const powersBody = (await powersRes.json()) as {
      powers: Array<{ label: string; numericValue: number }>;
    };
    assert.equal(powersBody.powers.length, 41);
    assert.ok(powersBody.powers.some((p) => p.label === '-6.00'));
    assert.ok(powersBody.powers.some((p) => p.label === '0.00'));
    assert.ok(powersBody.powers.some((p) => p.label === '+4.00'));

    const genRes = await fetch(`${baseUrl}/api/masters/powers/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        from: 4.25,
        to: 5.0,
        step: 0.25,
        powerType: 'SPH',
      }),
    });
    assert.equal(genRes.status, 201);
    const genBody = (await genRes.json()) as { createdCount: number };
    assert.equal(genBody.createdCount, 4);
  });

  it('handles NameMasterItem CRUD, stock countdown to 0, auto-deactivation, cancel reversal, and permanent purge', async () => {
    const invalidPctMaster = await fetch(`${baseUrl}/api/masters/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        itemType: 'LENS',
        name: 'Invalid Discount Lens',
        defaultDiscount: 120,
      }),
    });
    assert.equal(invalidPctMaster.status, 400);

    const createTracked = await fetch(`${baseUrl}/api/masters/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        itemType: 'LENS',
        companyName: 'Essilor',
        name: 'BRC 1.60',
        stockQty: 2,
        defaultColor: 'MAGENTA',
        hsnSac: '9001',
        salePrice: 1800,
        defaultDiscount: 15,
        taxRate: 12,
      }),
    });
    assert.equal(createTracked.status, 201);
    const trackedBody = (await createTracked.json()) as {
      item: { id: string; stockQty: number; isActive: boolean };
    };
    const lensId = trackedBody.item.id;
    assert.equal(trackedBody.item.stockQty, 2);
    assert.equal(trackedBody.item.isActive, true);

    const createUntracked = await fetch(`${baseUrl}/api/masters/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        itemType: 'FRAME',
        companyName: 'Titan',
        name: 'Rimless 402',
        stockQty: null,
        salePrice: 2200,
      }),
    });
    assert.equal(createUntracked.status, 201);
    const untrackedBody = (await createUntracked.json()) as {
      item: { id: string; stockQty: number | null };
    };
    const frameId = untrackedBody.item.id;
    assert.equal(untrackedBody.item.stockQty, null);

    const companiesRes = await fetch(
      `${baseUrl}/api/masters/companies?itemType=FRAME`,
      { headers: { Cookie: ownerCookie } }
    );
    assert.equal(companiesRes.status, 200);
    const companiesBody = (await companiesRes.json()) as { companies: string[] };
    assert.deepEqual(companiesBody.companies, ['Titan']);

    const oversellRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customerId,
        items: [
          {
            masterItemId: lensId,
            itemType: 'LENS',
            description: 'Essilor BRC 1.60\nMAGENTA',
            quantity: 3,
            unitPrice: 1800,
            taxRate: 12,
          },
        ],
      }),
    });
    assert.equal(oversellRes.status, 400);
    const oversellBody = (await oversellRes.json()) as {
      error: { message: string };
    };
    assert.ok(oversellBody.error.message.includes('only 2 available'));

    const billRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customerId,
        items: [
          {
            masterItemId: lensId,
            itemType: 'LENS',
            description: 'Essilor BRC 1.60\nMAGENTA',
            hsnSac: '9001',
            quantity: 2,
            unitPrice: 1800,
            taxRate: 12,
          },
          {
            masterItemId: frameId,
            itemType: 'FRAME',
            description: 'Titan Rimless 402',
            quantity: 1,
            unitPrice: 2200,
            taxRate: 12,
          },
        ],
      }),
    });
    assert.equal(billRes.status, 201);
    const billBody = (await billRes.json()) as {
      invoice: {
        id: string;
        items: Array<{ masterItemId: string | null; description: string }>;
      };
    };
    const invoiceId = billBody.invoice.id;

    const activeLensesRes = await fetch(
      `${baseUrl}/api/masters/items?itemType=LENS`,
      { headers: { Cookie: ownerCookie } }
    );
    const activeLensesBody = (await activeLensesRes.json()) as {
      items: Array<{ id: string }>;
      counts: { finishedLenses: number };
    };
    assert.equal(
      activeLensesBody.items.some((i) => i.id === lensId),
      false
    );
    assert.equal(activeLensesBody.counts.finishedLenses, 1);

    const activeFramesRes = await fetch(
      `${baseUrl}/api/masters/items?itemType=FRAME`,
      { headers: { Cookie: ownerCookie } }
    );
    const activeFramesBody = (await activeFramesRes.json()) as {
      items: Array<{ id: string; usageCount: number; stockQty: number | null }>;
    };
    const billedFrame = activeFramesBody.items.find((i) => i.id === frameId);
    assert.ok(billedFrame);
    assert.equal(billedFrame.usageCount, 1);
    assert.equal(billedFrame.stockQty, null);

    const cancelRes = await fetch(`${baseUrl}/api/invoices/${invoiceId}/cancel`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ reason: 'Restock check' }),
    });
    assert.equal(cancelRes.status, 200);

    const restoredRes = await fetch(
      `${baseUrl}/api/masters/items?itemType=LENS`,
      { headers: { Cookie: ownerCookie } }
    );
    const restoredBody = (await restoredRes.json()) as {
      items: Array<{ id: string; stockQty: number; isActive: boolean }>;
    };
    const restoredLens = restoredBody.items.find((i) => i.id === lensId);
    assert.ok(restoredLens);
    assert.equal(restoredLens.stockQty, 2);
    assert.equal(restoredLens.isActive, true);

    const zeroOutRes = await fetch(`${baseUrl}/api/masters/items/${lensId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ stockQty: 0 }),
    });
    assert.equal(zeroOutRes.status, 200);
    const zeroOutBody = (await zeroOutRes.json()) as {
      item: { isActive: boolean; stockQty: number };
    };
    assert.equal(zeroOutBody.item.stockQty, 0);
    assert.equal(zeroOutBody.item.isActive, false);

    const purgeRes = await fetch(
      `${baseUrl}/api/masters/items/purge-finished?itemType=LENS`,
      { method: 'DELETE', headers: { Cookie: ownerCookie } }
    );
    assert.equal(purgeRes.status, 200);
    const purgeBody = (await purgeRes.json()) as { purgedCount: number };
    assert.equal(purgeBody.purgedCount, 1);

    const invoiceAfterPurgeRes = await fetch(
      `${baseUrl}/api/invoices/${invoiceId}`,
      { headers: { Cookie: ownerCookie } }
    );
    assert.equal(invoiceAfterPurgeRes.status, 200);
    const invoiceAfterPurgeBody = (await invoiceAfterPurgeRes.json()) as {
      invoice: {
        items: Array<{ masterItemId: string | null; description: string }>;
      };
    };
    const purgedInvoiceItem = invoiceAfterPurgeBody.invoice.items.find(
      (i) => i.description === 'Essilor BRC 1.60\nMAGENTA'
    );
    assert.ok(purgedInvoiceItem);
    assert.equal(purgedInvoiceItem.masterItemId, null);
  });
});
