import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';

export function getDatabaseSchemaName(): string {
  try {
    const schema = new URL(env.DATABASE_URL).searchParams.get('schema')?.trim();
    if (schema && /^[a-zA-Z0-9_]+$/.test(schema)) {
      return schema;
    }
  } catch {
    return 'public';
  }
  return 'public';
}

export function formatInvoiceNumber(
  prefixRaw: string | null | undefined,
  seqVal: number
): string {
  const cleaned = prefixRaw?.trim().toUpperCase() || 'SALE';
  const minDigits = cleaned.endsWith('-') ? 4 : 3;
  return `${cleaned}${String(seqVal).padStart(minDigits, '0')}`;
}

export async function generateCustomerCode(
  tx: Prisma.TransactionClient,
  shopId: string
): Promise<string> {
  const [settings, updatedShop] = await Promise.all([
    tx.shopSettings.findUnique({
      where: { shopId },
      select: { customerCodePrefix: true },
    }),
    tx.shop.update({
      where: { id: shopId },
      data: { nextCustomerSeq: { increment: 1 } },
      select: { nextCustomerSeq: true },
    }),
  ]);
  const prefix = settings?.customerCodePrefix?.trim() || 'CUS';
  const seqVal = updatedShop.nextCustomerSeq - 1;
  return `${prefix}-${String(seqVal).padStart(4, '0')}`;
}

export async function generatePrescriptionCode(
  tx: Prisma.TransactionClient,
  shopId: string
): Promise<string> {
  const [settings, updatedShop] = await Promise.all([
    tx.shopSettings.findUnique({
      where: { shopId },
      select: { rxCodePrefix: true },
    }),
    tx.shop.update({
      where: { id: shopId },
      data: { nextRxSeq: { increment: 1 } },
      select: { nextRxSeq: true },
    }),
  ]);
  const prefix = settings?.rxCodePrefix?.trim() || 'RX';
  const seqVal = updatedShop.nextRxSeq - 1;
  return `${prefix}-${String(seqVal).padStart(4, '0')}`;
}

export async function generateInvoiceNumber(
  tx: Prisma.TransactionClient,
  shopId: string
): Promise<string> {
  const [settings, updatedShop] = await Promise.all([
    tx.shopSettings.findUnique({
      where: { shopId },
      select: { invoicePrefix: true },
    }),
    tx.shop.update({
      where: { id: shopId },
      data: { nextInvoiceSeq: { increment: 1 } },
      select: { nextInvoiceSeq: true },
    }),
  ]);
  const seqVal = updatedShop.nextInvoiceSeq - 1;
  return formatInvoiceNumber(settings?.invoicePrefix, seqVal);
}

export async function previewNextInvoiceNumber(shopId: string): Promise<string> {
  const [settings, shop] = await Promise.all([
    prisma.shopSettings.findUnique({
      where: { shopId },
      select: { invoicePrefix: true },
    }),
    prisma.shop.findUnique({
      where: { id: shopId },
      select: { nextInvoiceSeq: true },
    }),
  ]);
  const nextVal = shop?.nextInvoiceSeq ?? 1;
  return formatInvoiceNumber(settings?.invoicePrefix, nextVal);
}
