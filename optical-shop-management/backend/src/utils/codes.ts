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

async function getNextSequenceValue(
  tx: Prisma.TransactionClient,
  sequenceName: 'customer_code_seq' | 'rx_code_seq' | 'invoice_number_seq'
): Promise<string> {
  const schema = getDatabaseSchemaName();
  const rows = await tx.$queryRawUnsafe<Array<{ val: string }>>(
    `SELECT nextval('"${schema}"."${sequenceName}"')::text AS val`
  );
  const val = rows[0]?.val;
  if (!val) {
    throw new Error(`Failed to generate next value from sequence ${sequenceName}`);
  }
  return val;
}

export async function generateCustomerCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const [settings, seqVal] = await Promise.all([
    tx.shopSettings.findFirst({ select: { customerCodePrefix: true } }),
    getNextSequenceValue(tx, 'customer_code_seq'),
  ]);
  const prefix = settings?.customerCodePrefix?.trim() || 'CUS';
  return `${prefix}-${seqVal.padStart(4, '0')}`;
}

export async function generatePrescriptionCode(
  tx: Prisma.TransactionClient
): Promise<string> {
  const [settings, seqVal] = await Promise.all([
    tx.shopSettings.findFirst({ select: { rxCodePrefix: true } }),
    getNextSequenceValue(tx, 'rx_code_seq'),
  ]);
  const prefix = settings?.rxCodePrefix?.trim() || 'RX';
  return `${prefix}-${seqVal.padStart(4, '0')}`;
}

export async function generateInvoiceNumber(
  tx: Prisma.TransactionClient
): Promise<string> {
  const seqVal = await getNextSequenceValue(tx, 'invoice_number_seq');
  return `INV-${seqVal.padStart(4, '0')}`;
}

export async function previewNextInvoiceNumber(): Promise<string> {
  const schema = getDatabaseSchemaName();
  const rows = await prisma.$queryRawUnsafe<
    Array<{ last_value: bigint | number | string; is_called: boolean }>
  >(`SELECT last_value, is_called FROM "${schema}"."invoice_number_seq"`);
  const row = rows[0];
  if (!row) {
    return 'INV-0001';
  }
  const lastVal = Number(row.last_value);
  const nextVal = row.is_called ? lastVal + 1 : lastVal;
  return `INV-${String(nextVal).padStart(4, '0')}`;
}
