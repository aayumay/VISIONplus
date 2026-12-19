import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/test_db';
process.env.SESSION_SECRET ??=
  'test-session-secret-with-at-least-32-characters-12345';

const {
  sendEmail,
  sendPasswordResetOtpEmail,
  setEmailConfigForTesting,
  setEmailSenderForTesting,
} = await import('../src/services/email/email.service.js');
const { AppError } = await import('../src/utils/errors.js');

const originalFetch = globalThis.fetch;
const originalConsoleWarn = console.warn;
const originalConsoleError = console.error;

afterEach(() => {
  globalThis.fetch = originalFetch;
  console.warn = originalConsoleWarn;
  console.error = originalConsoleError;
  setEmailConfigForTesting(null);
  setEmailSenderForTesting(null);
});

describe('Brevo HTTP Email Service', () => {
  it('sends expected POST request with api-key header and JSON payload when configured', async () => {
    setEmailConfigForTesting({
      brevoApiKey: 'xkeysib-test-secret-key',
      mailFromEmail: 'sender@visionoptical.in',
      mailFromName: 'Vision+ Optician',
      isProduction: true,
    });

    const capturedCalls: Array<{
      url: string;
      init: RequestInit | undefined;
    }> = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedCalls.push({ url: String(input), init });
      return new Response(JSON.stringify({ messageId: '<msg-123>' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await sendEmail({
      to: 'customer@example.com',
      subject: 'Your Verification Code',
      html: '<p>OTP: 123456</p>',
      text: 'OTP: 123456',
    });

    assert.equal(capturedCalls.length, 1);
    const call = capturedCalls[0]!;
    assert.equal(call.url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(call.init?.method, 'POST');
    assert.ok(call.init?.signal instanceof AbortSignal);
    assert.deepEqual(call.init?.headers, {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': 'xkeysib-test-secret-key',
    });
    assert.deepEqual(JSON.parse(String(call.init?.body)), {
      sender: {
        name: 'Vision+ Optician',
        email: 'sender@visionoptical.in',
      },
      to: [{ email: 'customer@example.com' }],
      subject: 'Your Verification Code',
      htmlContent: '<p>OTP: 123456</p>',
      textContent: 'OTP: 123456',
    });
  });

  it('omits textContent when text is not provided', async () => {
    setEmailConfigForTesting({
      brevoApiKey: 'xkeysib-test-secret-key',
      mailFromEmail: 'sender@visionoptical.in',
      mailFromName: 'Vision+ Optician',
      isProduction: false,
    });

    let capturedBody: Record<string, unknown> | null = null;

    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    await sendEmail({
      to: 'customer@example.com',
      subject: 'HTML Only',
      html: '<p>Hello</p>',
    });

    assert.ok(capturedBody);
    assert.equal('textContent' in capturedBody, false);
  });

  it('throws clean error on non-2xx Brevo response without leaking api key', async () => {
    const apiKey = 'xkeysib-super-secret-value';
    setEmailConfigForTesting({
      brevoApiKey: apiKey,
      mailFromEmail: 'sender@visionoptical.in',
      mailFromName: 'Vision+ Optician',
      isProduction: true,
    });

    const loggedErrors: string[] = [];
    console.error = (...args: unknown[]) => {
      loggedErrors.push(args.map(String).join(' '));
    };

    globalThis.fetch = (async () => {
      return new Response(
        JSON.stringify({
          code: 'unauthorized',
          message: `Key not valid: ${apiKey}`,
        }),
        { status: 401 }
      );
    }) as typeof fetch;

    await assert.rejects(
      () =>
        sendEmail({
          to: 'user@example.com',
          subject: 'Reset',
          html: '<p>Reset</p>',
          text: 'Reset',
        }),
      (err: unknown) => {
        assert.ok(err instanceof AppError);
        assert.equal(err.statusCode, 502);
        assert.equal(err.code, 'EMAIL_DELIVERY_FAILED');
        assert.equal(err.message.includes(apiKey), false);
        return true;
      }
    );

    assert.equal(loggedErrors.length, 1);
    assert.match(loggedErrors[0]!, /HTTP 401/);
    assert.match(loggedErrors[0]!, /unauthorized/);
    assert.equal(loggedErrors[0]!.includes(apiKey), false);
  });

  it('throws clean error when fetch rejects and never leaks api key', async () => {
    const apiKey = 'xkeysib-network-secret';
    setEmailConfigForTesting({
      brevoApiKey: apiKey,
      mailFromEmail: 'sender@visionoptical.in',
      mailFromName: 'Vision+ Optician',
      isProduction: true,
    });

    const loggedErrors: string[] = [];
    console.error = (...args: unknown[]) => {
      loggedErrors.push(args.map(String).join(' '));
    };

    globalThis.fetch = (async () => {
      throw new Error(`network failure for ${apiKey}`);
    }) as typeof fetch;

    await assert.rejects(
      () =>
        sendEmail({
          to: 'user@example.com',
          subject: 'Reset',
          html: '<p>Reset</p>',
        }),
      (err: unknown) => {
        assert.ok(err instanceof AppError);
        assert.equal(err.statusCode, 502);
        assert.equal(err.code, 'EMAIL_DELIVERY_FAILED');
        assert.equal(err.message.includes(apiKey), false);
        return true;
      }
    );

    assert.equal(loggedErrors.length, 1);
    assert.equal(loggedErrors[0]!.includes(apiKey), false);
  });

  it('logs recipient, subject, and OTP content to console in dev/test when Brevo config is missing', async () => {
    setEmailConfigForTesting({
      brevoApiKey: undefined,
      mailFromEmail: undefined,
      mailFromName: 'Vision+ Optician',
      isProduction: false,
    });

    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
    };

    await sendPasswordResetOtpEmail({
      toEmail: 'dev.user@example.com',
      recipientName: 'Dev User',
      otp: '654321',
    });

    assert.equal(fetchCalled, false);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /dev\.user@example\.com/);
    assert.match(warnings[0]!, /Password Reset Verification Code/);
    assert.match(warnings[0]!, /654321/);
  });

  it('logs configuration error and throws in production when Brevo config is missing', async () => {
    setEmailConfigForTesting({
      brevoApiKey: undefined,
      mailFromEmail: 'sender@visionoptical.in',
      mailFromName: 'Vision+ Optician',
      isProduction: true,
    });

    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const loggedErrors: string[] = [];
    console.error = (...args: unknown[]) => {
      loggedErrors.push(args.map(String).join(' '));
    };

    await assert.rejects(
      () =>
        sendEmail({
          to: 'prod.user@example.com',
          subject: 'Reset',
          html: '<p>123456</p>',
          text: '123456',
        }),
      (err: unknown) => {
        assert.ok(err instanceof AppError);
        assert.equal(err.statusCode, 503);
        assert.equal(err.code, 'EMAIL_NOT_CONFIGURED');
        return true;
      }
    );

    assert.equal(fetchCalled, false);
    assert.equal(loggedErrors.length, 1);
    assert.match(loggedErrors[0]!, /Brevo email config missing/);
  });
});
