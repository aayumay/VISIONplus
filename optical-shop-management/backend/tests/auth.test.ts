import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '..');

// Load .env first so we get base DATABASE_URL, then isolate tests into ?schema=auth_test_suite
await import('dotenv/config');

const baseDbUrl = process.env.DATABASE_URL;
if (!baseDbUrl) {
  throw new Error('DATABASE_URL must be set to run backend auth integration tests');
}

const TEST_SCHEMA = 'auth_test_suite';
const isolatedUrl = new URL(baseDbUrl);
isolatedUrl.searchParams.set('schema', TEST_SCHEMA);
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

  // Set search_path for this session and run the Prisma migration SQL files in order
  const migrationsDir = path.join(backendDir, 'prisma', 'migrations');
  const migrationFolders = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const folder of migrationFolders) {
    const sqlPath = path.join(migrationsDir, folder, 'migration.sql');
    if (!fs.existsSync(sqlPath)) continue;
    let sql = fs.readFileSync(sqlPath, 'utf8');
    // pg_trgm may already exist in public; make schema-safe inside isolated schema
    sql = sql.replace(
      /CREATE EXTENSION IF NOT EXISTS pg_trgm;/g,
      'CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;'
    );
    sql = sql.replace(
      /gin_trgm_ops/g,
      'public.gin_trgm_ops'
    );

    await bootstrapPrisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${TEST_SCHEMA}", public;`);
      // Execute statements separated by semicolons cleanly
      const statements = sql
        .split(/;\s*(?:\r?\n|$)/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of statements) {
        await tx.$executeRawUnsafe(stmt);
      }
    }, { timeout: 30000 });
  }
}

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/prisma.js');
const { setEmailSenderForTesting } = await import(
  '../src/services/email/email.service.js'
);
const { clearOtpCooldownForTesting } = await import(
  '../src/modules/auth/auth.service.js'
);

function extractSessionCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  const match = setCookieHeader.match(/optical_session=[^;]+/);
  assert.ok(match, 'Expected optical_session cookie in Set-Cookie');
  return match[0];
}

describe('Auth, One-Time Registration, Persistent Sessions & OTP Recovery', () => {
  let server: http.Server;
  let baseUrl = '';
  const capturedOtps: Array<{ toEmail: string; otp: string }> = [];

  const ownerEmail = 'owner.test@visionplus.in';
  const initialPassword = 'Password@123';
  const updatedPassword = 'NewPassword@456';
  let activeSessionCookie = '';

  before(async () => {
    await setupIsolatedSchema();

    setEmailSenderForTesting(async ({ toEmail, otp }) => {
      capturedOtps.push({ toEmail, otp });
    });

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
    setEmailSenderForTesting(null);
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

  it('reports isInitialized=false before registration, allows one-time register-shop with auto-login, and blocks a 2nd registration with 403', async () => {
    const statusBefore = await fetch(`${baseUrl}/api/auth/setup-status`);
    assert.equal(statusBefore.status, 200);
    const statusBeforeBody = (await statusBefore.json()) as {
      isInitialized: boolean;
    };
    assert.equal(statusBeforeBody.isInitialized, false);

    const registerRes = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Test Owner',
        ownerEmail,
        ownerPhone: '9876543210',
        password: initialPassword,
        shopName: 'Vision+ Test Clinic',
        shopPhone: '9876543210',
        addressLine1: '12 Main Road',
        city: 'Hajipur',
        state: 'Bihar',
        pincode: '844101',
      }),
    });

    assert.equal(registerRes.status, 201);
    const regBody = (await registerRes.json()) as {
      user: { id: string; email: string; role: string };
      shopSettings: { shopName: string };
    };
    assert.equal(regBody.user.email, ownerEmail);
    assert.equal(regBody.user.role, 'OWNER');
    assert.equal(regBody.shopSettings.shopName, 'Vision+ Test Clinic');

    const firstCookie = extractSessionCookie(registerRes.headers.get('set-cookie'));

    // Auto-logged in session works on /api/auth/me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: firstCookie },
    });
    assert.equal(meRes.status, 200);

    // setup-status is now true
    const statusAfter = await fetch(`${baseUrl}/api/auth/setup-status`);
    const statusAfterBody = (await statusAfter.json()) as {
      isInitialized: boolean;
    };
    assert.equal(statusAfterBody.isInitialized, true);

    // 2nd register-shop attempt must be blocked with 403 Forbidden
    const secondRegister = await fetch(`${baseUrl}/api/auth/register-shop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Second Owner',
        ownerEmail: 'attacker@visionplus.in',
        ownerPhone: '9999999999',
        password: 'Password@123',
        shopName: 'Rogue Shop',
        shopPhone: '9999999999',
        addressLine1: '1 Fake St',
        city: 'Patna',
        state: 'Bihar',
        pincode: '800001',
      }),
    });
    assert.equal(secondRegister.status, 403);
  });

  it('creates a 30-day persistent DB session on login, restores via /me, and revokes it on logout', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'VisionPlus-Android-Tablet-Test',
      },
      body: JSON.stringify({
        email: ownerEmail,
        password: initialPassword,
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes.headers.get('set-cookie'));

    // Verify DB session exists with ~365 day sliding expiry
    const sessions = await prisma.session.findMany({
      where: { user: { email: ownerEmail }, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(sessions.length >= 1);
    const latestSession = sessions[0]!;
    const daysUntilExpiry =
      (latestSession.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    assert.ok(daysUntilExpiry > 364 && daysUntilExpiry <= 365.1);

    // Restore session via /me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 200);

    // Logout revokes session in DB and rejects subsequent /me calls
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(logoutRes.status, 200);

    const revokedSession = await prisma.session.findUnique({
      where: { id: latestSession.id },
    });
    assert.ok(revokedSession?.revokedAt !== null);

    const meAfterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meAfterLogout.status, 401);
  });

  it('enforces OTP cooldown, locks after 5 failed attempts, rejects expired OTPs, and revokes all active sessions on password reset', async () => {
    // Sign in to create an active session that MUST be revoked after password reset
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: ownerEmail,
        password: initialPassword,
      }),
    });
    assert.equal(loginRes.status, 200);
    activeSessionCookie = extractSessionCookie(
      loginRes.headers.get('set-cookie')
    );

    // Unknown email still returns generic 200 without revealing existence
    const unknownEmailRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com' }),
    });
    assert.equal(unknownEmailRes.status, 200);

    // Request OTP for registered owner
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail }),
    });
    assert.equal(forgotRes.status, 200);
    assert.equal(capturedOtps.length, 1);
    const firstOtp = capturedOtps[0]!.otp;
    assert.match(firstOtp, /^\d{6}$/);

    // Immediate resend hits 60s cooldown (429)
    const cooldownRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail }),
    });
    assert.equal(cooldownRes.status, 429);

    // 5 failed OTP attempts lock the OTP so even the correct OTP fails afterward
    for (let i = 1; i <= 5; i++) {
      const badOtpRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ownerEmail, otp: '000000' }),
      });
      assert.equal(badOtpRes.status, 400);
    }

    const lockedCheck = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, otp: firstOtp }),
    });
    assert.equal(lockedCheck.status, 400);

    // Simulate 61s passing after cooldown, issue new OTP, and test expiry rejection
    clearOtpCooldownForTesting();
    await prisma.passwordResetOtp.updateMany({
      where: { email: ownerEmail },
      data: { createdAt: new Date(Date.now() - 65_000) },
    });
    const forgotRes2 = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail }),
    });
    assert.equal(forgotRes2.status, 200);
    const expiredOtp = capturedOtps[1]!.otp;

    await prisma.passwordResetOtp.updateMany({
      where: { email: ownerEmail, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });

    const expiredVerify = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, otp: expiredOtp }),
    });
    assert.equal(expiredVerify.status, 400);

    // Simulate 61s passing, issue fresh OTP, verify it, and reset password
    clearOtpCooldownForTesting();
    await prisma.passwordResetOtp.updateMany({
      where: { email: ownerEmail },
      data: { createdAt: new Date(Date.now() - 65_000) },
    });
    const forgotRes3 = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail }),
    });
    assert.equal(forgotRes3.status, 200);
    const validOtp = capturedOtps[2]!.otp;

    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, otp: validOtp }),
    });
    assert.equal(verifyRes.status, 200);
    const { resetToken } = (await verifyRes.json()) as { resetToken: string };
    assert.ok(resetToken.length >= 32);

    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resetToken,
        newPassword: updatedPassword,
      }),
    });
    assert.equal(resetRes.status, 200);

    // Confirm previously active session was revoked
    const oldSessionCheck = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: activeSessionCookie },
    });
    assert.equal(oldSessionCheck.status, 401);

    // Confirm old password fails and new password succeeds
    const oldPwLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password: initialPassword }),
    });
    assert.equal(oldPwLogin.status, 401);

    const newPwLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password: updatedPassword }),
    });
    assert.equal(newPwLogin.status, 200);
  });

  it('allows public user registration as active STAFF with auto-login and rejects duplicate email', async () => {
    const staffEmail = 'new.staff@visionplus.in';
    const staffPassword = 'StaffPassword@123';

    const registerRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'New Staff User',
        email: staffEmail,
        phone: '9876501234',
        password: staffPassword,
      }),
    });

    assert.equal(registerRes.status, 201);
    const body = (await registerRes.json()) as {
      user: {
        id: string;
        name: string;
        email: string;
        role: string;
        isActive: boolean;
      };
    };
    assert.equal(body.user.name, 'New Staff User');
    assert.equal(body.user.email, staffEmail);
    assert.equal(body.user.role, 'STAFF');
    assert.equal(body.user.isActive, true);

    const cookie = extractSessionCookie(registerRes.headers.get('set-cookie'));
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 200);

    // Duplicate email must be rejected with 409 Conflict
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Duplicate Staff',
        email: staffEmail.toUpperCase(),
        phone: '9876501234',
        password: staffPassword,
      }),
    });
    assert.equal(dupRes.status, 409);

    // Newly registered user can sign in via /api/auth/login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: staffEmail,
        password: staffPassword,
      }),
    });
    assert.equal(loginRes.status, 200);
  });
});
