import { Role } from '@prisma/client';
import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';

export interface SendOtpEmailParams {
  toEmail: string;
  recipientName: string;
  otp: string;
  shopId?: string;
}

export type EmailSenderFn = (params: SendOtpEmailParams) => Promise<void>;

let customEmailSender: EmailSenderFn | null = null;

export function setEmailSenderForTesting(sender: EmailSenderFn | null): void {
  customEmailSender = sender;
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

export async function sendPasswordResetOtpEmail(
  params: SendOtpEmailParams
): Promise<void> {
  if (customEmailSender) {
    await customEmailSender(params);
    return;
  }

  const smtpUser = env.SMTP_USER?.trim();
  const smtpPass = env.SMTP_PASS?.replace(/\s+/g, '');

  if (!smtpUser || !smtpPass) {
    if (env.isProduction) {
      throw new AppError(
        503,
        'EMAIL_NOT_CONFIGURED',
        'Password reset email delivery is not configured on this server.'
      );
    }

    console.warn(
      `[DEV EMAIL] SMTP_USER/SMTP_PASS not set; skipping email delivery for ${params.toEmail}.`
    );
    return;
  }

  const [shopSettings, owner] = params.shopId
    ? await Promise.all([
        prisma.shopSettings.findUnique({
          where: { shopId: params.shopId },
          select: { shopName: true, email: true },
        }),
        prisma.user.findFirst({
          where: { shopId: params.shopId, role: Role.OWNER, isActive: true },
          orderBy: { createdAt: 'asc' },
          select: { email: true },
        }),
      ])
    : [null, null];

  const rawShopName = shopSettings?.shopName?.trim() || 'Optical Shop';
  const cleanShopName = sanitizeDisplayName(rawShopName) || 'Optical Shop';
  const replyTo =
    shopSettings?.email?.trim() || owner?.email?.trim() || undefined;
  const fromHeader = `"${cleanShopName}" <${smtpUser}>`;
  const safeShopNameHtml = escapeHtml(rawShopName);
  const safeRecipientHtml = escapeHtml(params.recipientName);

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  try {
    await transporter.sendMail({
      from: fromHeader,
      ...(replyTo ? { replyTo } : {}),
      to: params.toEmail,
      subject: `${cleanShopName} — Password Reset Verification Code`,
      text: [
        `Hello ${params.recipientName},`,
        '',
        `Your ${cleanShopName} password reset code is: ${params.otp}`,
        '',
        'This code expires in 5 minutes and can be used once.',
        'If you did not request a password reset, you can safely ignore this email.',
      ].join('\n'),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #111315; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #E5E7EB; border-radius: 12px;">
          <p style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #2A9D8F; font-weight: 600; margin: 0 0 8px;">${safeShopNameHtml}</p>
          <h2 style="font-size: 18px; margin: 0 0 12px;">Password Reset Code</h2>
          <p style="font-size: 14px; color: #6B7280; margin: 0 0 20px;">Hello ${safeRecipientHtml}, enter this 6-digit verification code to reset your password:</p>
          <div style="background: #F6F8F9; border: 1px solid #E5E7EB; border-radius: 8px; padding: 16px; text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 0.25em; font-family: monospace; color: #111315;">
            ${params.otp}
          </div>
          <p style="font-size: 12px; color: #6B7280; margin: 20px 0 0;">This code expires in <strong>5 minutes</strong>. If you did not request this reset, please ignore this email.</p>
        </div>
      `,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown SMTP error';
    console.error('Gmail SMTP delivery error:', message);
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Unable to send verification code email. Please try again later.'
    );
  }
}
