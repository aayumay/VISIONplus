import type { Prisma } from '@prisma/client';

async function getNextSequenceValue(
  tx: Prisma.TransactionClient,
  sequenceName: 'customer_code_seq' | 'rx_code_seq' | 'invoice_number_seq'
): Promise<string> {
  const rows = await tx.$queryRawUnsafe<Array<{ val: string }>>(
    `SELECT nextval('${sequenceName}')::text AS val`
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
