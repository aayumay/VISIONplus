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

const TEST_SCHEMA = `staff_billing_test_${Date.now()}`;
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
    let sql = fs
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

describe('RBAC, Staff Deactivation, Customer/Rx Validation & Billing', () => {
  let server: http.Server;
  let baseUrl = '';
  let ownerCookie = '';
  let optomCookie = '';
  let staffCookie = '';
  let staffUserId = '';
  let customerId = '';
  let rxId = '';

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

    // Bootstrap shop owner
    const regRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Primary Owner',
        ownerEmail: 'owner@visionplus-test.in',
        ownerPhone: '9876543210',
        password: 'OwnerPassword@123',
        shopName: 'Vision+ Billing Test',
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

  it('enforces OWNER-only staff creation/RBAC and revokes active sessions on deactivation', async () => {
    // Reject creating an extra OWNER via /api/staff
    const ownerAttempt = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        name: 'Rogue Owner',
        email: 'rogue@visionplus-test.in',
        role: 'OWNER',
        password: 'Password@123',
      }),
    });
    assert.equal(ownerAttempt.status, 400);

    // Create OPTOMETRIST & STAFF
    const createOptom = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        name: 'Dr. Priya',
        username: 'priya.optom',
        email: 'priya@visionplus-test.in',
        phone: '9876500001',
        role: 'OPTOMETRIST',
        password: 'StaffPassword@123',
      }),
    });
    assert.equal(createOptom.status, 201);

    const createStaff = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        name: 'Counter Staff',
        username: 'counter.staff',
        email: 'staff@visionplus-test.in',
        phone: '9876500002',
        role: 'STAFF',
        password: 'StaffPassword@123',
      }),
    });
    assert.equal(createStaff.status, 201);
    const staffPayload = (await createStaff.json()) as {
      member: { id: string; username: string };
    };
    staffUserId = staffPayload.member.id;
    assert.equal(staffPayload.member.username, 'counter.staff');

    // Login as OPTOMETRIST and STAFF
    const optomLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'priya@visionplus-test.in',
        password: 'StaffPassword@123',
      }),
    });
    assert.equal(optomLogin.status, 200);
    optomCookie = extractSessionCookie(optomLogin.headers.get('set-cookie'));

    const staffLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'staff@visionplus-test.in',
        password: 'StaffPassword@123',
      }),
    });
    assert.equal(staffLogin.status, 200);
    staffCookie = extractSessionCookie(staffLogin.headers.get('set-cookie'));

    // Non-owners are blocked (403) from /api/staff and /api/settings
    assert.equal(
      (await fetch(`${baseUrl}/api/staff`, { headers: { Cookie: optomCookie } }))
        .status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/staff`, { headers: { Cookie: staffCookie } }))
        .status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/settings`, {
          headers: { Cookie: staffCookie },
        })
      ).status,
      403
    );

    // Deactivating staff revokes their active session immediately
    const deactivateRes = await fetch(`${baseUrl}/api/staff/${staffUserId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactivateRes.status, 200);

    const revokedCheck = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: staffCookie },
    });
    assert.equal(revokedCheck.status, 401);
  });

  it('handles Customer CRUD, duplicate warning, customerCode immutability, and Prescription optical validation + AuditLog', async () => {
    const createCust = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: optomCookie,
      },
      body: JSON.stringify({
        name: 'Amit Kumar',
        phone: '+91 91234 56789',
        city: 'Hajipur',
      }),
    });
    assert.equal(createCust.status, 201);
    const custBody = (await createCust.json()) as {
      customer: { id: string; customerCode: string; normalizedPhone: string };
    };
    customerId = custBody.customer.id;
    assert.equal(custBody.customer.customerCode, 'CUS-0001');
    assert.equal(custBody.customer.normalizedPhone, '919123456789');

    // Duplicate check matches normalizedPhone
    const dupRes = await fetch(`${baseUrl}/api/customers/check-duplicate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: optomCookie,
      },
      body: JSON.stringify({ name: 'Sunita Devi', phone: '9123456789' }),
    });
    assert.equal(dupRes.status, 200);
    const dupBody = (await dupRes.json()) as {
      hasDuplicates: boolean;
      matches: Array<{ id: string }>;
    };
    assert.equal(dupBody.hasDuplicates, true);
    assert.equal(dupBody.matches[0]?.id, customerId);

    // Modifying customerCode must be rejected
    const codePatch = await fetch(`${baseUrl}/api/customers/${customerId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ customerCode: 'CUS-9999' }),
    });
    assert.equal(codePatch.status, 400);

    // Optical validation rejects non-0.25 step and CYL without AXIS
    const badStepRx = await fetch(`${baseUrl}/api/prescriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: optomCookie,
      },
      body: JSON.stringify({
        customerId,
        rxType: 'SPECTACLES',
        prescriptionDate: '2026-12-09',
        odSph: -1.1,
      }),
    });
    assert.equal(badStepRx.status, 400);

    const badCylAxisRx = await fetch(`${baseUrl}/api/prescriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: optomCookie,
      },
      body: JSON.stringify({
        customerId,
        rxType: 'SPECTACLES',
        prescriptionDate: '2026-12-09',
        odSph: -1.25,
        odCyl: -0.5,
      }),
    });
    assert.equal(badCylAxisRx.status, 400);

    // Valid Rx creation
    const createRx = await fetch(`${baseUrl}/api/prescriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: optomCookie,
      },
      body: JSON.stringify({
        customerId,
        rxType: 'SPECTACLES',
        prescriptionDate: '2026-12-09',
        odSph: -1.25,
        odCyl: -0.5,
        odAxis: 90,
        osSph: -1.0,
        pd: 63.0,
        nearPd: 60.0,
      }),
    });
    assert.equal(createRx.status, 201);
    const rxBody = (await createRx.json()) as {
      prescription: { id: string; prescriptionCode: string; nearPd: string };
    };
    rxId = rxBody.prescription.id;
    assert.equal(rxBody.prescription.prescriptionCode, 'RX-0001');
    assert.equal(rxBody.prescription.nearPd, '60.0');

    // Editing Rx writes beforeData/afterData AuditLog
    const editRx = await fetch(`${baseUrl}/api/prescriptions/${rxId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: optomCookie,
      },
      body: JSON.stringify({
        odSph: -1.5,
        editReason: 'Refraction check update',
      }),
    });
    assert.equal(editRx.status, 200);

    const rxDetail = await fetch(`${baseUrl}/api/prescriptions/${rxId}`, {
      headers: { Cookie: optomCookie },
    });
    const detailBody = (await rxDetail.json()) as {
      auditLogs: Array<{
        action: string;
        beforeData: { odSph: string } | null;
        afterData: { odSph: string } | null;
      }>;
    };
    const updateLog = detailBody.auditLogs.find((l) => l.action === 'UPDATE');
    assert.ok(updateLog);
    assert.equal(updateLog.beforeData?.odSph, '-1.25');
    assert.equal(updateLog.afterData?.odSph, '-1.50');
  });

  it('creates invoices with exact Decimal math, records partial payments, preserves snapshots, and supports cancel', async () => {
    const createInvRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        customerId,
        prescriptionId: rxId,
        discountAmount: 200,
        items: [
          {
            itemType: 'FRAME',
            description: 'Titan Frame',
            quantity: 1,
            unitPrice: 2000,
            taxRate: 12,
          },
          {
            itemType: 'LENS',
            description: 'Blue-Cut 1.60 Lens',
            quantity: 1,
            unitPrice: 1500,
            taxRate: 12,
          },
        ],
        initialPayment: {
          amount: 1000,
          method: 'CASH',
        },
      }),
    });
    assert.equal(createInvRes.status, 201);
    const invPayload = (await createInvRes.json()) as {
      invoice: {
        id: string;
        invoiceNumber: string;
        subtotal: string;
        discountAmount: string;
        taxAmount: string;
        totalAmount: string;
        amountPaid: string;
        balanceDue: string;
        status: string;
        customerSnapshot: { name: string };
        shopSnapshot: { shopName: string };
      };
    };

    const inv = invPayload.invoice;
    assert.equal(inv.invoiceNumber, 'SALE001');
    assert.equal(inv.subtotal, '3500.00');
    assert.equal(inv.discountAmount, '200.00');
    assert.equal(inv.taxAmount, '420.00');
    assert.equal(inv.totalAmount, '3720.00');
    assert.equal(inv.amountPaid, '1000.00');
    assert.equal(inv.balanceDue, '2720.00');
    assert.equal(inv.status, 'PARTIAL');

    // Partial UPI payment
    const pay2Res = await fetch(`${baseUrl}/api/invoices/${inv.id}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        amount: 1720,
        method: 'UPI',
        reference: 'UPI-REF-991',
      }),
    });
    assert.equal(pay2Res.status, 201);
    const pay2Body = (await pay2Res.json()) as {
      invoice: { amountPaid: string; balanceDue: string; status: string };
    };
    assert.equal(pay2Body.invoice.amountPaid, '2720.00');
    assert.equal(pay2Body.invoice.balanceDue, '1000.00');
    assert.equal(pay2Body.invoice.status, 'PARTIAL');

    // Overpayment rejected
    const overPay = await fetch(`${baseUrl}/api/invoices/${inv.id}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ amount: 1500, method: 'CASH' }),
    });
    assert.equal(overPay.status, 400);

    // Final payment settles invoice to PAID
    const pay3Res = await fetch(`${baseUrl}/api/invoices/${inv.id}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ amount: 1000, method: 'CARD' }),
    });
    assert.equal(pay3Res.status, 201);
    const pay3Body = (await pay3Res.json()) as {
      invoice: { amountPaid: string; balanceDue: string; status: string };
    };
    assert.equal(pay3Body.invoice.amountPaid, '3720.00');
    assert.equal(pay3Body.invoice.balanceDue, '0.00');
    assert.equal(pay3Body.invoice.status, 'PAID');

    // Edit Customer name and Shop name; invoice snapshots must remain unchanged
    await fetch(`${baseUrl}/api/customers/${customerId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ name: 'Amit Kumar Renamed' }),
    });
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ shopName: 'Vision+ Renamed Shop' }),
    });

    const snapshotCheck = await fetch(`${baseUrl}/api/invoices/${inv.id}`, {
      headers: { Cookie: ownerCookie },
    });
    const snapshotBody = (await snapshotCheck.json()) as {
      invoice: {
        customerSnapshot: { name: string };
        shopSnapshot: { shopName: string };
      };
    };
    assert.equal(snapshotBody.invoice.customerSnapshot.name, 'Amit Kumar');
    assert.equal(
      snapshotBody.invoice.shopSnapshot.shopName,
      'Vision+ Billing Test'
    );

    // Second invoice + cancel
    const inv2Res = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        customerId,
        items: [
          {
            itemType: 'SERVICE',
            description: 'Frame Adjustment',
            quantity: 1,
            unitPrice: 200,
            taxRate: 0,
          },
        ],
      }),
    });
    assert.equal(inv2Res.status, 201);
    const inv2Body = (await inv2Res.json()) as {
      invoice: { id: string; invoiceNumber: string };
    };
    assert.equal(inv2Body.invoice.invoiceNumber, 'SALE002');

    const cancelRes = await fetch(
      `${baseUrl}/api/invoices/${inv2Body.invoice.id}/cancel`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerCookie,
        },
        body: JSON.stringify({ reason: 'Test cancellation' }),
      }
    );
    assert.equal(cancelRes.status, 200);
    const cancelBody = (await cancelRes.json()) as {
      invoice: { status: string; cancelReason: string };
    };
    assert.equal(cancelBody.invoice.status, 'CANCELLED');
    assert.equal(cancelBody.invoice.cancelReason, 'Test cancellation');

    const pctInvRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        customerId,
        items: [
          {
            itemType: 'LENS',
            description: 'Percentage Discount Lens',
            quantity: 2,
            unitPrice: 1000,
            discountPercent: 12.5,
            taxRate: 12,
          },
        ],
      }),
    });
    assert.equal(pctInvRes.status, 201);
    const pctInvBody = (await pctInvRes.json()) as {
      invoice: {
        subtotal: string;
        discountAmount: string;
        taxAmount: string;
        totalAmount: string;
        items: Array<{
          discountPercent: string;
          discountAmount: string;
          lineTotal: string;
        }>;
      };
    };
    assert.equal(pctInvBody.invoice.subtotal, '2000.00');
    assert.equal(pctInvBody.invoice.discountAmount, '250.00');
    assert.equal(pctInvBody.invoice.taxAmount, '210.00');
    assert.equal(pctInvBody.invoice.totalAmount, '1960.00');
    assert.equal(pctInvBody.invoice.items[0]?.discountPercent, '12.50');
    assert.equal(pctInvBody.invoice.items[0]?.discountAmount, '250.00');
    assert.equal(pctInvBody.invoice.items[0]?.lineTotal, '1960.00');

    const putSettingsRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({
        watermarkText: 'VISION CUSTOM WM',
        signatureText: 'VISION AUTH SIGN',
        terms: 'Line One\nLine Two\nLine Three',
      }),
    });
    assert.equal(putSettingsRes.status, 200);
    const putSettingsBody = (await putSettingsRes.json()) as {
      settings: {
        watermarkText: string | null;
        signatureText: string | null;
        terms: string | null;
      };
    };
    assert.equal(putSettingsBody.settings.watermarkText, 'VISION CUSTOM WM');
    assert.equal(putSettingsBody.settings.signatureText, 'VISION AUTH SIGN');
    assert.equal(
      putSettingsBody.settings.terms,
      'Line One\nLine Two\nLine Three'
    );

    const stockItemRes = await fetch(`${baseUrl}/api/masters/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        itemType: 'FRAME',
        companyName: 'RayBan',
        name: 'Wayfarer EditTest',
        stockQty: 3,
        salePrice: 1000,
      }),
    });
    assert.equal(stockItemRes.status, 201);
    const stockItemId = ((await stockItemRes.json()) as { item: { id: string } })
      .item.id;

    const editableInvRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customerId,
        items: [
          {
            masterItemId: stockItemId,
            itemType: 'FRAME',
            description: 'RayBan Wayfarer EditTest',
            quantity: 2,
            unitPrice: 1000,
            discountPercent: 0,
            taxRate: 0,
          },
        ],
        initialPayment: { amount: 500, method: 'CASH' },
      }),
    });
    assert.equal(editableInvRes.status, 201);
    const editableInvId = (
      (await editableInvRes.json()) as { invoice: { id: string } }
    ).invoice.id;

    const patchCancelledRes = await fetch(`${baseUrl}/api/invoices/${inv.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        items: [
          {
            description: 'Blocked Edit',
            quantity: 1,
            unitPrice: 100,
            discountPercent: 0,
            taxRate: 0,
          },
        ],
      }),
    });
    assert.equal(patchCancelledRes.status, 400);

    const dupInvNumRes = await fetch(
      `${baseUrl}/api/invoices/${editableInvId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          invoiceNumber: 'SALE001',
          items: [
            {
              masterItemId: stockItemId,
              itemType: 'FRAME',
              description: 'Dup Test',
              quantity: 2,
              unitPrice: 1000,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }
    );
    assert.equal(dupInvNumRes.status, 409);

    const oversellPatchRes = await fetch(
      `${baseUrl}/api/invoices/${editableInvId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          items: [
            {
              masterItemId: stockItemId,
              itemType: 'FRAME',
              description: 'RayBan Wayfarer EditTest',
              quantity: 5,
              unitPrice: 1000,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }
    );
    assert.equal(oversellPatchRes.status, 400);

    const editToZeroStockRes = await fetch(
      `${baseUrl}/api/invoices/${editableInvId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          invoiceNumber: 'SALE076-EDITED',
          invoiceDate: '2026-12-18',
          deliveryDate: '2026-12-22',
          remark: 'Edited full snapshot',
          shopSnapshot: {
            shopName: 'VISION + EDITED',
            gstin: 'No Need G.S.T.',
            address: 'Custom Address Line',
            email: 'edited@vision.in',
            phone: '9431404913 6207995932',
            alternatePhone: null,
            state: 'Bihar',
            terms: 'Policy A\nPolicy B\nPolicy C',
            watermarkText: 'EDITED WM',
            signatureText: 'EDITED SIGN',
          },
          customerSnapshot: {
            name: 'EDITED CUSTOMER',
            phone: '9988776655',
            address: 'New Customer Address',
          },
          items: [
            {
              masterItemId: stockItemId,
              itemType: 'FRAME',
              description: 'RayBan Wayfarer EditTest',
              hsnSac: '9003',
              qty: 3,
              price: 1000,
              discountPercent: 10,
              taxRate: 12,
            },
          ],
        }),
      }
    );
    assert.equal(editToZeroStockRes.status, 200);
    const editZeroBody = (await editToZeroStockRes.json()) as {
      invoice: {
        invoiceNumber: string;
        totalAmount: string;
        amountPaid: string;
        balanceDue: string;
        status: string;
        remark: string;
        shopSnapshot: {
          terms: string;
          watermarkText: string;
          signatureText: string;
        };
        customerSnapshot: { name: string; address: string };
        items: Array<{ discountPercent: string; discountAmount: string }>;
      };
    };
    assert.equal(editZeroBody.invoice.invoiceNumber, 'SALE076-EDITED');
    assert.equal(editZeroBody.invoice.totalAmount, '3024.00');
    assert.equal(editZeroBody.invoice.balanceDue, '2524.00');
    assert.equal(editZeroBody.invoice.status, 'PARTIAL');
    assert.equal(editZeroBody.invoice.remark, 'Edited full snapshot');
    assert.equal(
      editZeroBody.invoice.shopSnapshot.terms,
      'Policy A\nPolicy B\nPolicy C'
    );
    assert.equal(editZeroBody.invoice.shopSnapshot.watermarkText, 'EDITED WM');
    assert.equal(
      editZeroBody.invoice.shopSnapshot.signatureText,
      'EDITED SIGN'
    );
    assert.equal(editZeroBody.invoice.customerSnapshot.name, 'EDITED CUSTOMER');
    assert.equal(editZeroBody.invoice.items[0]?.discountPercent, '10.00');

    const restoreStockPatchRes = await fetch(
      `${baseUrl}/api/invoices/${editableInvId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          items: [
            {
              masterItemId: stockItemId,
              itemType: 'FRAME',
              description: 'RayBan Wayfarer EditTest',
              quantity: 1,
              unitPrice: 400,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }
    );
    assert.equal(restoreStockPatchRes.status, 200);
    const restoredBody = (await restoreStockPatchRes.json()) as {
      invoice: { totalAmount: string; balanceDue: string; status: string };
    };
    assert.equal(restoredBody.invoice.totalAmount, '400.00');
    assert.equal(restoredBody.invoice.balanceDue, '0.00');
    assert.equal(restoredBody.invoice.status, 'PAID');

    const mastersAfterRestore = await fetch(
      `${baseUrl}/api/masters/items?itemType=FRAME`,
      { headers: { Cookie: ownerCookie } }
    );
    const mastersAfterBody = (await mastersAfterRestore.json()) as {
      items: Array<{ id: string; stockQty: number; isActive: boolean }>;
    };
    const matchedMaster = mastersAfterBody.items.find(
      (m) => m.id === stockItemId
    );
    assert.equal(matchedMaster?.stockQty, 2);
    assert.equal(matchedMaster?.isActive, true);

    const createActiveStaffRes = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Active Counter Staff',
        username: 'active.staff',
        email: 'active-staff@visionplus-test.in',
        phone: '9876500099',
        role: 'STAFF',
        password: 'StaffPassword@123',
      }),
    });
    assert.equal(createActiveStaffRes.status, 201);

    const staffLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'active-staff@visionplus-test.in',
        password: 'StaffPassword@123',
      }),
    });
    assert.equal(staffLoginRes.status, 200);
    const staffCookieForPatch = extractSessionCookie(
      staffLoginRes.headers.get('set-cookie')
    );
    const staffPatchForbidden = await fetch(
      `${baseUrl}/api/invoices/${editableInvId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: staffCookieForPatch,
        },
        body: JSON.stringify({
          items: [
            {
              description: 'Staff Attempt',
              quantity: 1,
              unitPrice: 100,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }
    );
    assert.equal(staffPatchForbidden.status, 403);

    const shopBRegRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Second Shop Owner',
        ownerEmail: 'owner-b@visionplus-test.in',
        ownerPhone: '9876509999',
        password: 'OwnerPassword@123',
        shopName: 'Shop B Optical',
        shopPhone: '9876509999',
        addressLine1: '22 Station Road',
        city: 'Patna',
        state: 'Bihar',
        pincode: '800001',
      }),
    });
    assert.equal(shopBRegRes.status, 201);
    const shopBCookie = extractSessionCookie(
      shopBRegRes.headers.get('set-cookie')
    );

    const shopBStaffAttempt = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: shopBCookie },
      body: JSON.stringify({
        name: 'Shop B Staff Same Username',
        username: 'priya.optom',
        email: 'priya.shopb@visionplus-test.in',
        phone: '9876508888',
        role: 'STAFF',
        password: 'StaffPassword@123',
      }),
    });
    assert.equal(shopBStaffAttempt.status, 201);

    const shopBCustomerList = await fetch(`${baseUrl}/api/customers`, {
      headers: { Cookie: shopBCookie },
    });
    assert.equal(shopBCustomerList.status, 200);
    const shopBCustBody = (await shopBCustomerList.json()) as {
      customers: unknown[];
    };
    assert.equal(shopBCustBody.customers.length, 0);

    const crossShopCustGet = await fetch(
      `${baseUrl}/api/customers/${customerId}`,
      { headers: { Cookie: shopBCookie } }
    );
    assert.equal(crossShopCustGet.status, 404);

    const crossShopInvGet = await fetch(`${baseUrl}/api/invoices/${inv.id}`, {
      headers: { Cookie: shopBCookie },
    });
    assert.equal(crossShopInvGet.status, 404);

    const crossShopInvPatch = await fetch(
      `${baseUrl}/api/invoices/${editableInvId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: shopBCookie },
        body: JSON.stringify({
          items: [
            {
              description: 'Cross Shop Hijack',
              quantity: 1,
              unitPrice: 100,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }
    );
    assert.equal(crossShopInvPatch.status, 404);
  });
});
