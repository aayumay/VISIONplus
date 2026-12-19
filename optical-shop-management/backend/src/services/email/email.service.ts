import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';

export interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface SendOtpEmailParams {
  toEmail: string;
  recipientName: string;
  otp: string;
  shopId?: string;
}

export interface EmailRuntimeConfig {
  brevoApiKey?: string;
  mailFromEmail?: string;
  mailFromName: string;
  isProduction: boolean;
}

export type EmailSenderFn = (params: SendOtpEmailParams) => Promise<void>;

const BREVO_EMAIL_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const BREVO_REQUEST_TIMEOUT_MS = 10000;

let customEmailSender: EmailSenderFn | null = null;
let testEmailConfigOverride: EmailRuntimeConfig | null = null;

export function setEmailSenderForTesting(sender: EmailSenderFn | null): void {
  customEmailSender = sender;
}

export function setEmailConfigForTesting(
  config: Partial<EmailRuntimeConfig> | null
): void {
  if (!config) {
    testEmailConfigOverride = null;
    return;
  }
  testEmailConfigOverride = {
    brevoApiKey: config.brevoApiKey?.trim() || undefined,
    mailFromEmail: config.mailFromEmail?.trim() || undefined,
    mailFromName: config.mailFromName?.trim() || 'Vision+ Optician',
    isProduction: config.isProduction ?? false,
  };
}

function getEmailConfig(): EmailRuntimeConfig {
  if (testEmailConfigOverride) {
    return testEmailConfigOverride;
  }
  return {
    brevoApiKey: env.BREVO_API_KEY?.trim() || undefined,
    mailFromEmail: env.MAIL_FROM_EMAIL?.trim() || undefined,
    mailFromName: env.MAIL_FROM_NAME?.trim() || 'Vision+ Optician',
    isProduction: env.isProduction,
  };
}

function redactSecret(text: string, secret?: string): string {
  if (!secret) return text;
  return text.split(secret).join('[REDACTED]');
}

function sanitizeDisplayName(displayName: string): string {
  return displayName.replace(/[\r\n<>"]/g, '').trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendEmail(params: SendEmailParams): Promise<void> {
  const { brevoApiKey, mailFromEmail, mailFromName, isProduction } =
    getEmailConfig();

  if (!brevoApiKey || !mailFromEmail) {
    if (isProduction) {
      console.error('Brevo email config missing');
      throw new AppError(
        503,
        'EMAIL_NOT_CONFIGURED',
        'Password reset email delivery is not configured on this server.'
      );
    }

    const fallbackContent = params.text ?? params.html;
    console.warn(
      `[DEV EMAIL] Brevo config missing; logging email instead of sending.\nTo: ${params.to}\nSubject: ${params.subject}\n${fallbackContent}`
    );
    return;
  }

  const payload = {
    sender: {
      name: mailFromName,
      email: mailFromEmail,
    },
    to: [{ email: params.to }],
    subject: params.subject,
    htmlContent: params.html,
    ...(params.text ? { textContent: params.text } : {}),
  };

  try {
    const response = await fetch(BREVO_EMAIL_ENDPOINT, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': brevoApiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(BREVO_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const rawBody = await response.text().catch(() => '');
      const safeBody = redactSecret(rawBody, brevoApiKey);
      console.error(
        `Brevo email delivery error (HTTP ${response.status}):`,
        safeBody
      );
      throw new AppError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'Unable to send verification code email. Please try again later.'
      );
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    const rawMessage =
      error instanceof Error ? error.message : 'Unknown Brevo request error';
    console.error(
      'Brevo email delivery request failed:',
      redactSecret(rawMessage, brevoApiKey)
    );
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Unable to send verification code email. Please try again later.'
    );
  }
}

export async function sendPasswordResetOtpEmail(
  params: SendOtpEmailParams
): Promise<void> {
  if (customEmailSender) {
    await customEmailSender(params);
    return;
  }

  const shopSettings = params.shopId
    ? await prisma.shopSettings.findUnique({
        where: { shopId: params.shopId },
        select: { shopName: true },
      })
    : null;

  const rawShopName = shopSettings?.shopName?.trim() || 'Optical Shop';
  const cleanShopName = sanitizeDisplayName(rawShopName) || 'Optical Shop';
  const safeShopNameHtml = escapeHtml(rawShopName);
  const safeRecipientHtml = escapeHtml(params.recipientName);

  const subject = `${cleanShopName} — Password Reset Verification Code`;
  const text = [
    `Hello ${params.recipientName},`,
    '',
    `Your ${cleanShopName} password reset code is: ${params.otp}`,
    '',
    'This code expires in 5 minutes and can be used once.',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #111315; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #E5E7EB; border-radius: 12px;">
          <p style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #2A9D8F; font-weight: 600; margin: 0 0 8px;">${safeShopNameHtml}</p>
          <h2 style="font-size: 18px; margin: 0 0 12px;">Password Reset Code</h2>
          <p style="font-size: 14px; color: #6B7280; margin: 0 0 20px;">Hello ${safeRecipientHtml}, enter this 6-digit verification code to reset your password:</p>
          <div style="background: #F6F8F9; border: 1px solid #E5E7EB; border-radius: 8px; padding: 16px; text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 0.25em; font-family: monospace; color: #111315;">
            ${params.otp}
          </div>
          <p style="font-size: 12px; color: #6B7280; margin: 20px 0 0;">This code expires in <strong>5 minutes</strong>. If you did not request this reset, please ignore this email.</p>
        </div>
      `;

  await sendEmail({
    to: params.toEmail,
    subject,
    html,
    text,
  });
}
