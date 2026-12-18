import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { NotFoundError } from '../../utils/errors.js';
import type { UpdateSettingsInput } from './settings.schema.js';

export async function getShopBranding(
  shopId: string
): Promise<{ shopName: string | null }> {
  const settings = await prisma.shopSettings.findUnique({
    where: { shopId },
    select: { shopName: true },
  });
  return { shopName: settings?.shopName ?? null };
}

export async function getShopSettings(shopId: string) {
  const settings = await prisma.shopSettings.findUnique({
    where: { shopId },
  });
  if (!settings) {
    throw new NotFoundError('Shop settings have not been initialized.');
  }
  return {
    ...settings,
    createdAt: settings.createdAt.toISOString(),
    updatedAt: settings.updatedAt.toISOString(),
  };
}

export async function updateShopSettings(
  input: UpdateSettingsInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.shopSettings.findUnique({
      where: { shopId },
    });
    if (!existing) {
      throw new NotFoundError('Shop settings have not been initialized.');
    }

    const beforeData = {
      ...existing,
      createdAt: existing.createdAt.toISOString(),
      updatedAt: existing.updatedAt.toISOString(),
    };

    const updated = await tx.shopSettings.update({
      where: { id: existing.id },
      data: {
        ...(input.shopName !== undefined ? { shopName: input.shopName } : {}),
        ...(input.tagline !== undefined ? { tagline: input.tagline } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.alternatePhone !== undefined
          ? { alternatePhone: input.alternatePhone }
          : {}),
        ...(input.email !== undefined
          ? { email: input.email ? input.email.toLowerCase() : null }
          : {}),
        ...(input.addressLine1 !== undefined
          ? { addressLine1: input.addressLine1 }
          : {}),
        ...(input.addressLine2 !== undefined
          ? { addressLine2: input.addressLine2 }
          : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
        ...(input.terms !== undefined ? { terms: input.terms } : {}),
        ...(input.watermarkText !== undefined
          ? { watermarkText: input.watermarkText }
          : {}),
        ...(input.signatureText !== undefined
          ? { signatureText: input.signatureText }
          : {}),
        ...(input.defaultReviewMonths !== undefined
          ? { defaultReviewMonths: input.defaultReviewMonths }
          : {}),
        ...(input.customerCodePrefix !== undefined
          ? { customerCodePrefix: input.customerCodePrefix }
          : {}),
        ...(input.rxCodePrefix !== undefined
          ? { rxCodePrefix: input.rxCodePrefix }
          : {}),
        ...(input.invoicePrefix !== undefined
          ? { invoicePrefix: input.invoicePrefix }
          : {}),
      },
    });

    if (input.shopName !== undefined) {
      await tx.shop.update({
        where: { id: shopId },
        data: { name: input.shopName },
      });
    }

    const afterData = {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };

    await tx.auditLog.create({
      data: {
        shopId,
        entityType: 'ShopSettings',
        entityId: updated.id,
        action: 'UPDATE',
        actorId,
        beforeData: beforeData as unknown as Prisma.InputJsonValue,
        afterData: afterData as unknown as Prisma.InputJsonValue,
        ipAddress: ipAddress ?? null,
      },
    });

    return afterData;
  });
}
