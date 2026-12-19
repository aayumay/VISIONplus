import crypto from 'node:crypto';
import { Prisma, Role } from '@prisma/client';
import argon2 from 'argon2';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { sendPasswordResetOtpEmail } from '../../services/email/email.service.js';
import { localStorageService } from '../../services/storage/local.storage.js';
import type { AuthenticatedUser } from '../../types/express.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../utils/errors.js';
import {
  getCanonicalExtensionForMime,
  hasValidMagicBytes,
} from '../attachments/attachments.upload.js';
import { ensureMasterDefaultsSeeded } from '../masters/masters.service.js';
import {
  generateRawSessionToken,
  getSessionTtlMs,
  hashSessionToken,
} from './auth.cookies.js';
import type {
  LoginInput,
  LogoutAllInput,
  RegisterShopInput,
} from './auth.schema.js';

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const RESET_TOKEN_EXPIRY_MS = 10 * 60 * 1000;

const otpCooldownByEmail = new Map<string, number>();

interface RegistrationConfigOverride {
  allowShopRegistration: boolean;
  shopInviteCode?: string;
}

let registrationConfigOverrideForTesting: RegistrationConfigOverride | null =
  null;

export function setRegistrationConfigForTesting(
  config: RegistrationConfigOverride | null
): void {
  registrationConfigOverrideForTesting = config;
}

export function clearOtpCooldownForTesting(): void {
  otpCooldownByEmail.clear();
}

function getRegistrationPolicy(): {
  allowShopRegistration: boolean;
  shopInviteCode?: string;
} {
  if (registrationConfigOverrideForTesting) {
    return registrationConfigOverrideForTesting;
  }
  return {
    allowShopRegistration: env.allowShopRegistration,
    shopInviteCode: env.SHOP_INVITE_CODE,
  };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a, 'utf8').digest();
  const bHash = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

function assertShopRegistrationEnabled(): void {
  const policy = getRegistrationPolicy();
  if (!policy.allowShopRegistration) {
    throw new ForbiddenError(
      'New shop registration is disabled on this server.'
    );
  }
}

export function requireShopRegistrationEnabled(
  _req: unknown,
  _res: unknown,
  next: (err?: unknown) => void
): void {
  try {
    assertShopRegistrationEnabled();
    next();
  } catch (err) {
    next(err);
  }
}

function assertShopRegistrationAllowed(inviteCode?: string | null): void {
  assertShopRegistrationEnabled();
  const policy = getRegistrationPolicy();
  if (policy.shopInviteCode) {
    const provided = inviteCode?.trim() ?? '';
    if (!provided || !timingSafeStringEqual(provided, policy.shopInviteCode)) {
      throw new ForbiddenError('Invalid or missing shop invite code.');
    }
  }
}

function hashOtpCode(otp: string): string {
  return crypto
    .createHmac('sha256', env.SESSION_SECRET)
    .update(otp, 'utf8')
    .digest('hex');
}

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'hex');
  const bBuf = Buffer.from(bHex, 'hex');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

const userPublicSelect = {
  id: true,
  shopId: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

async function createSessionRecord(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    tokenHash: string;
    userAgent?: string;
    ipAddress?: string;
    expiresAt: Date;
  }
): Promise<void> {
  await tx.session.create({
    data: {
      userId: params.userId,
      tokenHash: params.tokenHash,
      userAgent: params.userAgent ?? null,
      ipAddress: params.ipAddress ?? null,
      expiresAt: params.expiresAt,
    },
  });
}

export async function getSetupStatus(): Promise<{
  isInitialized: boolean;
  registrationEnabled: boolean;
  inviteRequired: boolean;
}> {
  const shopCount = await prisma.shop.count();
  const policy = getRegistrationPolicy();
  return {
    isInitialized: shopCount > 0,
    registrationEnabled: policy.allowShopRegistration,
    inviteRequired: Boolean(policy.shopInviteCode),
  };
}

export async function registerShop(
  input: RegisterShopInput,
  meta: {
    logoFile?: Express.Multer.File;
    userAgent?: string;
    ipAddress?: string;
  }
): Promise<{
  user: AuthenticatedUser;
  shopSettings: {
    id: string;
    shopId: string;
    shopName: string;
    city: string;
    state: string;
    pincode: string;
    logoKey: string | null;
  };
  rawToken: string;
}> {
  assertShopRegistrationAllowed(input.inviteCode);
  let savedLogoKey: string | null = null;

  if (meta.logoFile) {
    if (
      meta.logoFile.mimetype !== 'image/jpeg' &&
      meta.logoFile.mimetype !== 'image/png'
    ) {
      throw new BadRequestError('Shop logo must be a JPG or PNG image');
    }

    if (!hasValidMagicBytes(meta.logoFile.buffer, meta.logoFile.mimetype)) {
      throw new BadRequestError(
        'Logo file contents do not match declared JPG or PNG format'
      );
    }

    const ext = getCanonicalExtensionForMime(meta.logoFile.mimetype);
    savedLogoKey = `logos/${crypto.randomUUID()}${ext}`;
    await localStorageService.saveFile(savedLogoKey, meta.logoFile.buffer);
  }

  const normalizedOwnerEmail = input.ownerEmail.toLowerCase();
  const normalizedShopEmail = input.shopEmail
    ? input.shopEmail.toLowerCase()
    : normalizedOwnerEmail;
  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  });

  const rawToken = generateRawSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + getSessionTtlMs(Role.OWNER));

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existingEmail = await tx.user.findUnique({
        where: { email: normalizedOwnerEmail },
        select: { id: true },
      });

      if (existingEmail) {
        throw new ConflictError('An account with this email already exists');
      }

      const shop = await tx.shop.create({
        data: {
          name: input.shopName,
        },
        select: { id: true },
      });

      const owner = await tx.user.create({
        data: {
          shopId: shop.id,
          name: input.ownerName,
          email: normalizedOwnerEmail,
          phone: input.ownerPhone,
          passwordHash,
          role: Role.OWNER,
          isActive: true,
          lastLoginAt: now,
        },
        select: userPublicSelect,
      });

      const shopSettings = await tx.shopSettings.create({
        data: {
          shopId: shop.id,
          shopName: input.shopName,
          tagline: 'Precision Eye Care & Eyewear',
          phone: input.shopPhone,
          email: normalizedShopEmail,
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          gstin: input.gstin,
          terms: '( Any Branded Glasses once ordered not cancel after 1 hour )',
          ownerId: owner.id,
          defaultReviewMonths: 12,
          customerCodePrefix: 'CUS',
          rxCodePrefix: 'RX',
          invoicePrefix: 'SALE',
          ...(savedLogoKey ? { logoKey: savedLogoKey } : {}),
        },
        select: {
          id: true,
          shopId: true,
          shopName: true,
          city: true,
          state: true,
          pincode: true,
          logoKey: true,
        },
      });

      await ensureMasterDefaultsSeeded(shop.id, tx);

      await createSessionRecord(tx, {
        userId: owner.id,
        tokenHash,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt,
      });

      await tx.auditLog.create({
        data: {
          shopId: shop.id,
          entityType: 'ShopSettings',
          entityId: shopSettings.id,
          action: 'SHOP_REGISTERED',
          actorId: owner.id,
          ipAddress: meta.ipAddress ?? null,
          afterData: {
            shopId: shop.id,
            ownerId: owner.id,
            ownerEmail: owner.email,
            shopName: shopSettings.shopName,
            city: shopSettings.city,
            state: shopSettings.state,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return { user: owner, shopSettings };
    });

    return { ...result, rawToken };
  } catch (error) {
    if (savedLogoKey) {
      await localStorageService.deleteFile(savedLogoKey).catch(() => undefined);
    }
    throw error;
  }
}

export async function loginUser(
  input: LoginInput,
  meta: { userAgent?: string; ipAddress?: string }
): Promise<{ user: AuthenticatedUser; rawToken: string }> {
  const normalizedEmail = input.email.toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      ...userPublicSelect,
      passwordHash: true,
    },
  });

  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const isPasswordValid = await argon2.verify(user.passwordHash, input.password);
  if (!isPasswordValid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  if (!user.isActive) {
    throw new ForbiddenError(
      'Account is deactivated. Please contact the shop owner.'
    );
  }

  const rawToken = generateRawSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + getSessionTtlMs(user.role));

  const updatedUser = await prisma.$transaction(async (tx) => {
    const loggedIn = await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
      select: userPublicSelect,
    });

    await createSessionRecord(tx, {
      userId: user.id,
      tokenHash,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt,
    });

    await tx.auditLog.create({
      data: {
        shopId: user.shopId,
        entityType: 'User',
        entityId: user.id,
        action: 'LOGIN',
        actorId: user.id,
        ipAddress: meta.ipAddress ?? null,
        afterData: {
          email: user.email,
          role: user.role,
          lastLoginAt: loggedIn.lastLoginAt?.toISOString() ?? null,
        },
      },
    });

    return loggedIn;
  });

  return { user: updatedUser, rawToken };
}

export async function logoutSession(rawToken: unknown): Promise<void> {
  if (typeof rawToken !== 'string' || rawToken.length < 16) {
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  await prisma.session.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

export async function logoutAllSessions(params: {
  actorId: string;
  actorRole: Role;
  shopId: string;
  scope: LogoutAllInput['scope'];
  ipAddress?: string;
}): Promise<{ revokedCount: number }> {
  if (params.scope === 'shop' && params.actorRole !== Role.OWNER) {
    throw new ForbiddenError(
      'Only the shop owner can sign out all shop users.'
    );
  }

  return prisma.$transaction(async (tx) => {
    const deleted =
      params.scope === 'shop'
        ? await tx.session.deleteMany({
            where: { user: { shopId: params.shopId } },
          })
        : await tx.session.deleteMany({
            where: { userId: params.actorId },
          });

    await tx.auditLog.create({
      data: {
        shopId: params.shopId,
        entityType: params.scope === 'shop' ? 'Shop' : 'User',
        entityId: params.scope === 'shop' ? params.shopId : params.actorId,
        action:
          params.scope === 'shop' ? 'LOGOUT_ALL_SHOP' : 'LOGOUT_ALL_SELF',
        actorId: params.actorId,
        ipAddress: params.ipAddress ?? null,
        afterData: {
          scope: params.scope,
          revokedSessionsCount: deleted.count,
        },
      },
    });

    return { revokedCount: deleted.count };
  });
}

export async function getCurrentUser(
  userId: string
): Promise<AuthenticatedUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: userPublicSelect,
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError('User session is no longer valid');
  }

  return user;
}

export async function requestPasswordResetOtp(emailInput: string): Promise<{
  message: string;
  cooldownSeconds: number;
}> {
  const normalizedEmail = emailInput.trim().toLowerCase();
  const nowMs = Date.now();
  const lastRequestedAt = otpCooldownByEmail.get(normalizedEmail);

  if (lastRequestedAt && nowMs - lastRequestedAt < OTP_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil(
      (OTP_COOLDOWN_MS - (nowMs - lastRequestedAt)) / 1000
    );
    throw new AppError(
      429,
      'OTP_COOLDOWN',
      `Please wait ${retryAfterSeconds} seconds before requesting another code.`,
      { retryAfterSeconds }
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      shopId: true,
      name: true,
      email: true,
      isActive: true,
    },
  });

  if (user && user.isActive) {
    const latestOtp = await prisma.passwordResetOtp.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    if (
      latestOtp &&
      nowMs - latestOtp.createdAt.getTime() < OTP_COOLDOWN_MS
    ) {
      const retryAfterSeconds = Math.ceil(
        (OTP_COOLDOWN_MS - (nowMs - latestOtp.createdAt.getTime())) / 1000
      );
      otpCooldownByEmail.set(normalizedEmail, latestOtp.createdAt.getTime());
      throw new AppError(
        429,
        'OTP_COOLDOWN',
        `Please wait ${retryAfterSeconds} seconds before requesting another code.`,
        { retryAfterSeconds }
      );
    }
  }

  otpCooldownByEmail.set(normalizedEmail, nowMs);

  if (user && user.isActive) {
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = hashOtpCode(otp);
    const now = new Date(nowMs);
    const expiresAt = new Date(nowMs + OTP_EXPIRY_MS);

    await prisma.$transaction(async (tx) => {
      await tx.passwordResetOtp.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });

      await tx.passwordResetOtp.create({
        data: {
          userId: user.id,
          email: normalizedEmail,
          otpHash,
          attempts: 0,
          expiresAt,
        },
      });
    });

    await sendPasswordResetOtpEmail({
      toEmail: user.email,
      recipientName: user.name,
      otp,
      shopId: user.shopId,
    });
  }

  return {
    message:
      'If an active account exists for that email, a 6-digit verification code has been sent.',
    cooldownSeconds: 60,
  };
}

export async function verifyPasswordResetOtp(
  emailInput: string,
  otp: string
): Promise<{ resetToken: string; expiresInSeconds: number }> {
  const normalizedEmail = emailInput.trim().toLowerCase();
  const now = new Date();

  const record = await prisma.passwordResetOtp.findFirst({
    where: {
      email: normalizedEmail,
      usedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record || record.attempts >= OTP_MAX_ATTEMPTS) {
    throw new BadRequestError('Invalid or expired verification code.');
  }

  const candidateHash = hashOtpCode(otp);
  const isMatch = timingSafeHexEqual(record.otpHash, candidateHash);

  if (!isMatch) {
    const nextAttempts = record.attempts + 1;
    const locked = nextAttempts >= OTP_MAX_ATTEMPTS;

    await prisma.passwordResetOtp.update({
      where: { id: record.id },
      data: {
        attempts: nextAttempts,
        ...(locked ? { expiresAt: now } : {}),
      },
    });

    const attemptsRemaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    throw new BadRequestError(
      locked
        ? 'Maximum verification attempts exceeded. Please request a new code.'
        : `Invalid verification code. ${attemptsRemaining} attempt(s) remaining.`,
      { attemptsRemaining, locked }
    );
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  const resetTokenHash = hashResetToken(resetToken);
  const resetTokenExpiresAt = new Date(now.getTime() + RESET_TOKEN_EXPIRY_MS);

  await prisma.passwordResetOtp.update({
    where: { id: record.id },
    data: {
      resetTokenHash,
      resetTokenExpiresAt,
    },
  });

  return {
    resetToken,
    expiresInSeconds: Math.floor(RESET_TOKEN_EXPIRY_MS / 1000),
  };
}

export async function resetPasswordWithToken(
  resetToken: string,
  newPassword: string,
  ipAddress?: string
): Promise<void> {
  const resetTokenHash = hashResetToken(resetToken);
  const now = new Date();
  const newPasswordHash = await argon2.hash(newPassword, {
    type: argon2.argon2id,
  });

  await prisma.$transaction(async (tx) => {
    const otpRecord = await tx.passwordResetOtp.findUnique({
      where: { resetTokenHash },
    });

    if (
      !otpRecord ||
      otpRecord.usedAt !== null ||
      !otpRecord.resetTokenExpiresAt ||
      otpRecord.resetTokenExpiresAt <= now ||
      otpRecord.attempts >= OTP_MAX_ATTEMPTS
    ) {
      throw new BadRequestError('Reset token is invalid or has expired.');
    }

    const updatedUser = await tx.user.update({
      where: { id: otpRecord.userId },
      data: { passwordHash: newPasswordHash },
      select: { shopId: true },
    });

    await tx.passwordResetOtp.update({
      where: { id: otpRecord.id },
      data: {
        usedAt: now,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
      },
    });

    await tx.session.deleteMany({
      where: {
        userId: otpRecord.userId,
      },
    });

    await tx.auditLog.create({
      data: {
        shopId: updatedUser.shopId,
        entityType: 'User',
        entityId: otpRecord.userId,
        action: 'PASSWORD_RESET',
        actorId: otpRecord.userId,
        ipAddress: ipAddress ?? null,
        afterData: {
          sessionsRevokedAt: now.toISOString(),
        },
      },
    });
  });
}
