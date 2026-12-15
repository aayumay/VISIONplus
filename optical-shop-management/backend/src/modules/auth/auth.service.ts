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
  hashSessionToken,
  SESSION_TTL_MS,
} from './auth.cookies.js';
import type {
  LoginInput,
  RegisterInput,
  RegisterShopInput,
} from './auth.schema.js';

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const RESET_TOKEN_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes

const otpCooldownByEmail = new Map<string, number>();

export function clearOtpCooldownForTesting(): void {
  otpCooldownByEmail.clear();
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

export async function getSetupStatus(): Promise<{ isInitialized: boolean }> {
  const ownerCount = await prisma.user.count({
    where: { role: Role.OWNER },
  });
  return { isInitialized: ownerCount > 0 };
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
    shopName: string;
    city: string;
    state: string;
    pincode: string;
    logoKey: string | null;
  };
  rawToken: string;
}> {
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
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Prevent concurrent race conditions during one-time shop bootstrap
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(90421)`;

      const existingOwner = await tx.user.findFirst({
        where: { role: Role.OWNER },
        select: { id: true },
      });

      if (existingOwner) {
        throw new ForbiddenError(
          'Shop is already registered. Public owner registration is disabled.'
        );
      }

      const existingEmail = await tx.user.findUnique({
        where: { email: normalizedOwnerEmail },
        select: { id: true },
      });

      if (existingEmail) {
        throw new ConflictError('An account with this email already exists');
      }

      const owner = await tx.user.create({
        data: {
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

      const existingSettings = await tx.shopSettings.findFirst({
        select: { id: true },
      });

      const shopData = {
        shopName: input.shopName,
        phone: input.shopPhone,
        email: normalizedShopEmail,
        addressLine1: input.addressLine1,
        addressLine2: input.addressLine2,
        city: input.city,
        state: input.state,
        pincode: input.pincode,
        gstin: input.gstin,
        ownerId: owner.id,
        ...(savedLogoKey ? { logoKey: savedLogoKey } : {}),
      };

      const shopSettings = existingSettings
        ? await tx.shopSettings.update({
            where: { id: existingSettings.id },
            data: shopData,
            select: {
              id: true,
              shopName: true,
              city: true,
              state: true,
              pincode: true,
              logoKey: true,
            },
          })
        : await tx.shopSettings.create({
            data: {
              ...shopData,
              tagline: 'Precision Eye Care & Eyewear',
              defaultReviewMonths: 12,
              customerCodePrefix: 'CUS',
              rxCodePrefix: 'RX',
            },
            select: {
              id: true,
              shopName: true,
              city: true,
              state: true,
              pincode: true,
              logoKey: true,
            },
          });

      await createSessionRecord(tx, {
        userId: owner.id,
        tokenHash,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt,
      });

      await tx.auditLog.create({
        data: {
          entityType: 'ShopSettings',
          entityId: shopSettings.id,
          action: 'SHOP_REGISTERED',
          actorId: owner.id,
          ipAddress: meta.ipAddress ?? null,
          afterData: {
            ownerId: owner.id,
            ownerEmail: owner.email,
            shopName: shopSettings.shopName,
            city: shopSettings.city,
            state: shopSettings.state,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      await ensureMasterDefaultsSeeded(tx);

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

/**
 * Self-register a new active STAFF user and immediately start a persistent session.
 */
export async function registerUser(
  input: RegisterInput,
  meta: { userAgent?: string; ipAddress?: string }
): Promise<{ user: AuthenticatedUser; rawToken: string }> {
  const normalizedEmail = input.email.toLowerCase();
  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  });

  const rawToken = generateRawSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const user = await prisma.$transaction(async (tx) => {
    const existingEmail = await tx.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existingEmail) {
      throw new ConflictError('An account with this email already exists');
    }

    const createdUser = await tx.user.create({
      data: {
        name: input.name,
        email: normalizedEmail,
        phone: input.phone,
        passwordHash,
        role: Role.STAFF,
        isActive: true,
        lastLoginAt: now,
      },
      select: userPublicSelect,
    });

    await createSessionRecord(tx, {
      userId: createdUser.id,
      tokenHash,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt,
    });

    await tx.auditLog.create({
      data: {
        entityType: 'User',
        entityId: createdUser.id,
        action: 'USER_REGISTERED',
        actorId: createdUser.id,
        ipAddress: meta.ipAddress ?? null,
        afterData: {
          email: createdUser.email,
          role: createdUser.role,
          isActive: createdUser.isActive,
        },
      },
    });

    return createdUser;
  });

  return { user, rawToken };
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
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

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
    select: { id: true, name: true, email: true, isActive: true },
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

  // Record cooldown timestamp regardless of whether email exists (prevents enumeration)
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

    await tx.user.update({
      where: { id: otpRecord.userId },
      data: { passwordHash: newPasswordHash },
    });

    await tx.passwordResetOtp.update({
      where: { id: otpRecord.id },
      data: {
        usedAt: now,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
      },
    });

    // Revoke ALL active sessions for this user across all devices
    await tx.session.updateMany({
      where: {
        userId: otpRecord.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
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
