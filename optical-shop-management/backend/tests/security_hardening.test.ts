import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '..');

await import('dotenv/config');

const baseDbUrl = process.env.DATABASE_URL;
if (!baseDbUrl) {
  throw new Error('DATABASE_URL must be set to run security hardening tests');
}

const TEST_SCHEMA = `sec_hardening_test_${Date.now()}`;
const isolatedUrl = new URL(baseDbUrl);
isolatedUrl.searchParams.set('schema', TEST_SCHEMA);
isolatedUrl.searchParams.set('pgbouncer', 'true');
process.env.DATABASE_URL = isolatedUrl.toString();
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ||
  'test-session-secret-with-at-least-32-characters-12345';
process.env.FRONTEND_URL = 'https://app.visionoptical.test';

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
const { env } = await import('../src/config/env.js');
const { requireAllowedOriginInProduction, setCsrfConfigForTesting } =
  await import('../src/middleware/csrfOrigin.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');
const { clearRateLimitersForTesting } = await import(
  '../src/modules/auth/auth.rateLimit.js'
);
const {
  clearOtpCooldownForTesting,
  setRegistrationConfigForTesting,
} = await import('../src/modules/auth/auth.service.js');
const { setEmailSenderForTesting } = await import(
  '../src/services/email/email.service.js'
);

function extractSessionCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  const match = setCookieHeader.match(/optical_session=[^;]+/);
  assert.ok(match, 'Expected optical_session cookie');
  return match[0];
}

describe('Security Hardening & Auth Controls', () => {
  let server: http.Server;
  let baseUrl = '';
  let ownerCookie = '';
  let staffCookie = '';
  let staffUserId = '';
  let ownerEmail = 'sec.owner@visionplus.in';
  let staffEmail = 'sec.staff@visionplus.in';

  before(async () => {
    await setupIsolatedSchema();
    setEmailSenderForTesting(async () => undefined);
    await clearRateLimitersForTesting();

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
    setRegistrationConfigForTesting(null);
    setCsrfConfigForTesting(null);
    setEmailSenderForTesting(null);
    clearOtpCooldownForTesting();
    await clearRateLimitersForTesting();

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

  it('enforces ALLOW_SHOP_REGISTRATION and timing-safe SHOP_INVITE_CODE', async () => {
    const basePayload = {
      ownerName: 'Sec Owner',
      ownerEmail,
      ownerPhone: '9876543210',
      password: 'OwnerPassword1',
      shopName: 'Security Opticals',
      shopPhone: '9876543210',
      addressLine1: '10 Main Market',
      city: 'Patna',
      state: 'Bihar',
      pincode: '800001',
    };

    setRegistrationConfigForTesting({ allowShopRegistration: false });
    const lockedRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload),
    });
    assert.equal(lockedRes.status, 403);

    setRegistrationConfigForTesting({
      allowShopRegistration: true,
      shopInviteCode: 'INVITE-SECRET-99',
    });

    const missingCodeRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload),
    });
    assert.equal(missingCodeRes.status, 403);

    const wrongCodeRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...basePayload, inviteCode: 'WRONG-CODE' }),
    });
    assert.equal(wrongCodeRes.status, 403);

    const okRegRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...basePayload, inviteCode: 'INVITE-SECRET-99' }),
    });
    assert.equal(okRegRes.status, 201);
    ownerCookie = extractSessionCookie(okRegRes.headers.get('set-cookie'));

    setRegistrationConfigForTesting(null);
    await clearRateLimitersForTesting();
  });

  it('enforces password complexity on registration, staff creation, and password reset', async () => {
    const weakRegRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Weak Pass',
        ownerEmail: 'weak@visionplus.in',
        ownerPhone: '9876543211',
        password: 'onlyletters',
        shopName: 'Weak Shop',
        shopPhone: '9876543211',
        addressLine1: '10 Main Market',
        city: 'Patna',
        state: 'Bihar',
        pincode: '800001',
      }),
    });
    assert.equal(weakRegRes.status, 400);

    const digitsOnlyStaffRes = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Staff Member',
        email: staffEmail,
        role: 'STAFF',
        password: '12345678',
      }),
    });
    assert.equal(digitsOnlyStaffRes.status, 400);

    const validStaffRes = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Staff Member',
        email: staffEmail,
        role: 'STAFF',
        password: 'StaffPassword1',
      }),
    });
    assert.equal(validStaffRes.status, 201);
    const staffCreatedBody = (await validStaffRes.json()) as {
      member: { id: string };
    };
    staffUserId = staffCreatedBody.member.id;

    const weakResetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resetToken: 'a'.repeat(64),
        newPassword: 'onlyletters',
      }),
    });
    assert.equal(weakResetRes.status, 400);
    await clearRateLimitersForTesting();
  });

  it('caps STAFF session TTL to 14 days, supports logout-all, and rejects deactivated users immediately', async () => {
    const staffLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: staffEmail,
        password: 'StaffPassword1',
      }),
    });
    assert.equal(staffLoginRes.status, 200);
    staffCookie = extractSessionCookie(staffLoginRes.headers.get('set-cookie'));

    const staffSessions = await prisma.session.findMany({
      where: { userId: staffUserId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    assert.equal(staffSessions.length, 1);
    const staffDays =
      (staffSessions[0]!.expiresAt.getTime() - Date.now()) /
      (1000 * 60 * 60 * 24);
    assert.ok(staffDays > 13 && staffDays <= 14.1);

    const staffShopLogoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: staffCookie },
      body: JSON.stringify({ scope: 'shop' }),
    });
    assert.equal(staffShopLogoutAllRes.status, 403);

    const staffSelfLogoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: staffCookie },
      body: JSON.stringify({ scope: 'self' }),
    });
    assert.equal(staffSelfLogoutAllRes.status, 200);

    const staffAfterSelfLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: staffCookie },
    });
    assert.equal(staffAfterSelfLogout.status, 401);

    const staffLogin2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: staffEmail,
        password: 'StaffPassword1',
      }),
    });
    assert.equal(staffLogin2.status, 200);
    staffCookie = extractSessionCookie(staffLogin2.headers.get('set-cookie'));

    const ownerShopLogoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ scope: 'shop' }),
    });
    assert.equal(ownerShopLogoutAllRes.status, 200);

    const [ownerAfterShopLogout, staffAfterShopLogout] = await Promise.all([
      fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: ownerCookie } }),
      fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: staffCookie } }),
    ]);
    assert.equal(ownerAfterShopLogout.status, 401);
    assert.equal(staffAfterShopLogout.status, 401);

    const [ownerReLogin, staffReLogin] = await Promise.all([
      fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: ownerEmail,
          password: 'OwnerPassword1',
        }),
      }),
      fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: staffEmail,
          password: 'StaffPassword1',
        }),
      }),
    ]);
    ownerCookie = extractSessionCookie(ownerReLogin.headers.get('set-cookie'));
    staffCookie = extractSessionCookie(staffReLogin.headers.get('set-cookie'));

    const deactivateRes = await fetch(`${baseUrl}/api/staff/${staffUserId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactivateRes.status, 200);

    const staffAfterDeactivate = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: staffCookie },
    });
    assert.equal(staffAfterDeactivate.status, 401);
  });

  it('enforces max 5/15m rate limits on register-shop and password recovery endpoints', async () => {
    await clearRateLimitersForTesting();
    setRegistrationConfigForTesting({ allowShopRegistration: false });

    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/auth/register-shop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 403);
    }
    const regRateLimited = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(regRateLimited.status, 429);
    setRegistrationConfigForTesting(null);

    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `unknown.${i}@example.com` }),
      });
      assert.equal(res.status, 200);
    }
    const forgotRateLimited = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'unknown.6@example.com' }),
    });
    assert.equal(forgotRateLimited.status, 429);

    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'unknown@example.com', otp: '123456' }),
      });
      assert.equal(res.status, 400);
    }
    const verifyRateLimited = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'unknown@example.com', otp: '123456' }),
    });
    assert.equal(verifyRateLimited.status, 429);

    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resetToken: 'b'.repeat(64),
          newPassword: 'ValidPassword1',
        }),
      });
      assert.equal(res.status, 400);
    }
    const resetRateLimited = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resetToken: 'b'.repeat(64),
        newPassword: 'ValidPassword1',
      }),
    });
    assert.equal(resetRateLimited.status, 429);
    await clearRateLimitersForTesting();
  });

  it('rejects cross-origin and missing-Origin mutations in production CSRF check and hides schema metadata in production errors', async () => {
    setCsrfConfigForTesting({
      isProduction: true,
      allowedOrigins: ['https://app.visionoptical.test'],
    });

    const csrfApp = express();
    csrfApp.use('/api', requireAllowedOriginInProduction);
    csrfApp.get('/api/ok', (_req, res) => res.json({ ok: true }));
    csrfApp.post('/api/mutate', (_req, res) => res.json({ ok: true }));
    csrfApp.post('/api/p2002', () => {
      throw new Prisma.PrismaClientKnownRequestError('Unique failed', {
        code: 'P2002',
        clientVersion: '6.6.0',
        meta: { target: ['shop_id', 'phone'] },
      });
    });
    csrfApp.use(errorHandler);

    const csrfServer = await new Promise<http.Server>((resolve) => {
      const s = csrfApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = csrfServer.address();
    assert.ok(addr && typeof addr === 'object');
    const csrfUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const getRes = await fetch(`${csrfUrl}/api/ok`);
      assert.equal(getRes.status, 200);

      const missingOriginRes = await fetch(`${csrfUrl}/api/mutate`, {
        method: 'POST',
      });
      assert.equal(missingOriginRes.status, 403);

      const evilOriginRes = await fetch(`${csrfUrl}/api/mutate`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example.com' },
      });
      assert.equal(evilOriginRes.status, 403);

      const allowedOriginRes = await fetch(`${csrfUrl}/api/mutate`, {
        method: 'POST',
        headers: { Origin: 'https://app.visionoptical.test' },
      });
      assert.equal(allowedOriginRes.status, 200);

      const allowedRefererRes = await fetch(`${csrfUrl}/api/mutate`, {
        method: 'POST',
        headers: { Referer: 'https://app.visionoptical.test/counter' },
      });
      assert.equal(allowedRefererRes.status, 200);

      const prevIsProd = env.isProduction;
      Object.assign(env, { isProduction: true });
      try {
        const p2002Res = await fetch(`${csrfUrl}/api/p2002`, {
          method: 'POST',
          headers: { Origin: 'https://app.visionoptical.test' },
        });
        assert.equal(p2002Res.status, 409);
        const p2002Body = (await p2002Res.json()) as {
          error: { code: string; details?: unknown };
        };
        assert.equal(p2002Body.error.code, 'UNIQUE_CONSTRAINT_VIOLATION');
        assert.equal('details' in p2002Body.error, false);
      } finally {
        Object.assign(env, { isProduction: prevIsProd });
      }
    } finally {
      setCsrfConfigForTesting(null);
      await new Promise<void>((resolve, reject) =>
        csrfServer.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });

  it('recomputes invoice totals server-side and excludes /api/ping from global 200 req/min rate limit', async () => {
    await clearRateLimitersForTesting();

    const checkoutRes = await fetch(`${baseUrl}/api/counter/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        customer: { name: 'Invoice Tamper Check', phone: '9800001111' },
        items: [
          {
            itemType: 'FRAME',
            description: 'Test Frame',
            quantity: 2,
            unitPrice: 500,
            discountPercent: 10,
            taxRate: 12,
          },
        ],
        paidAmount: 200,
        paymentMode: 'CASH',
      }),
    });
    assert.equal(checkoutRes.status, 201);
    const checkoutData = (await checkoutRes.json()) as {
      invoice: {
        id: string;
        subtotal: string;
        discountAmount: string;
        taxAmount: string;
        totalAmount: string;
        amountPaid: string;
        balanceDue: string;
      };
    };
    assert.equal(checkoutData.invoice.subtotal, '1000.00');
    assert.equal(checkoutData.invoice.discountAmount, '100.00');
    assert.equal(checkoutData.invoice.taxAmount, '108.00');
    assert.equal(checkoutData.invoice.totalAmount, '1008.00');
    assert.equal(checkoutData.invoice.amountPaid, '200.00');
    assert.equal(checkoutData.invoice.balanceDue, '808.00');

    const patchRes = await fetch(
      `${baseUrl}/api/invoices/${checkoutData.invoice.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          amountPaid: 999999,
          paidAmount: 999999,
          totalAmount: 1,
          balanceDue: 0,
          items: [
            {
              itemType: 'FRAME',
              description: 'Test Frame',
              quantity: 1,
              unitPrice: 1000,
              discountPercent: 0,
              taxRate: 0,
            },
          ],
        }),
      }
    );
    assert.equal(patchRes.status, 200);
    const patchedData = (await patchRes.json()) as {
      invoice: {
        totalAmount: string;
        amountPaid: string;
        balanceDue: string;
        status: string;
      };
    };
    assert.equal(patchedData.invoice.totalAmount, '1000.00');
    assert.equal(patchedData.invoice.amountPaid, '200.00');
    assert.equal(patchedData.invoice.balanceDue, '800.00');
    assert.equal(patchedData.invoice.status, 'PARTIAL');

    await clearRateLimitersForTesting();
    const pingResponses = await Promise.all(
      Array.from({ length: 205 }, () => fetch(`${baseUrl}/api/ping`))
    );
    for (const pingRes of pingResponses) {
      assert.equal(pingRes.status, 200);
    }

    for (let batch = 0; batch < 4; batch++) {
      const okResponses = await Promise.all(
        Array.from({ length: 50 }, () =>
          fetch(`${baseUrl}/api/auth/setup-status`)
        )
      );
      for (const okRes of okResponses) {
        assert.equal(okRes.status, 200);
      }
    }
    const throttledRes = await fetch(`${baseUrl}/api/auth/setup-status`);
    assert.equal(throttledRes.status, 429);
    await clearRateLimitersForTesting();
  });
});
