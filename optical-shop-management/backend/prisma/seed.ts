import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import argon2 from 'argon2';
import { z } from 'zod';
import { ensureMasterDefaultsSeeded } from '../src/modules/masters/masters.service.js';

const prisma = new PrismaClient();
const runtimeProcess = (globalThis as typeof globalThis & {
  process: { env: Record<string, string | undefined>; exitCode?: number };
}).process;

const seedEnvSchema = z.object({
  SEED_OWNER_NAME: z.string().trim().min(1).default('Shop Owner'),
  SEED_OWNER_EMAIL: z.string().trim().email().default('owner@visionoptical.in'),
  SEED_OWNER_PASSWORD: z.string().min(8).default('ChangeMe123!'),
  SEED_OWNER_PHONE: z.string().trim().min(5).default('+91 9876543210'),
});

async function main(): Promise<void> {
  const seedEnv = seedEnvSchema.parse(runtimeProcess.env);
  const normalizedEmail = seedEnv.SEED_OWNER_EMAIL.toLowerCase();

  const passwordHash = await argon2.hash(seedEnv.SEED_OWNER_PASSWORD, {
    type: argon2.argon2id,
  });

  await prisma.$transaction(async (tx) => {
    const existingOwner = await tx.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, shopId: true, email: true, role: true },
    });

    const existingSettings = existingOwner
      ? await tx.shopSettings.findUnique({
          where: { shopId: existingOwner.shopId },
          select: { id: true, shopId: true, shopName: true },
        })
      : await tx.shopSettings.findFirst({
          select: { id: true, shopId: true, shopName: true },
        });

    const shopId = existingOwner
      ? existingOwner.shopId
      : existingSettings
        ? existingSettings.shopId
        : (
            await tx.shop.create({
              data: { name: 'Vision+Opticals' },
              select: { id: true },
            })
          ).id;

    const owner = existingOwner
      ? existingOwner
      : await tx.user.create({
          data: {
            shopId,
            name: seedEnv.SEED_OWNER_NAME,
            email: normalizedEmail,
            phone: seedEnv.SEED_OWNER_PHONE,
            passwordHash,
            role: Role.OWNER,
            isActive: true,
          },
          select: {
            id: true,
            shopId: true,
            email: true,
            role: true,
          },
        });

    const shopSettings =
      existingSettings ??
      (await tx.shopSettings.create({
        data: {
          shopId,
          shopName: 'Vision+Opticals',
          tagline: 'Precision Eye Care & Eyewear',
          phone: '6207995932',
          email: 'voptplus@gmail.com',
          addressLine1: 'Dr. HN Gupta Complex, Gandhi Chowk, Hospital Road',
          addressLine2: 'First Floor, Beside ATM',
          city: 'Hajipur',
          state: 'Bihar',
          pincode: '844101',
          ownerId: owner.id,
          defaultReviewMonths: 12,
          customerCodePrefix: 'CUS',
          rxCodePrefix: 'RX',
        },
        select: { id: true, shopId: true, shopName: true },
      }));

    await ensureMasterDefaultsSeeded(shopId, tx);

    console.info(`Seed complete: Owner=${owner.email} (${owner.role}), Shop=${shopSettings.shopName}`);
  });
}

main()
  .catch((error: unknown) => {
    console.error('Database seed failed:', error);
    runtimeProcess.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
