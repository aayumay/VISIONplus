import {
  InvoiceItemType,
  InvoiceStatus,
  PaymentMethod,
} from '@prisma/client';
import { z } from 'zod';
import { emptyStringToNull } from '../../utils/validation.js';

const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

const optionalDateOnlySchema = z.preprocess(
  emptyStringToNull,
  z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!dateOnlyRegex.test(val)) return false;
        const d = new Date(`${val}T00:00:00.000Z`);
        return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(val);
      },
      { message: 'Due date must be a valid YYYY-MM-DD date' }
    )
    .transform((val) => new Date(`${val}T00:00:00.000Z`))
    .nullable()
);

const moneySchema = z.coerce
  .number({ invalid_type_error: 'Amount must be a valid number' })
  .finite('Amount must be finite')
  .min(0, 'Amount cannot be negative')
  .max(10_000_000, 'Amount exceeds maximum allowed limit');

const percentSchema = (label: string) =>
  z.coerce
    .number({ invalid_type_error: `${label} must be a valid number` })
    .finite(`${label} must be finite`)
    .min(0, `${label} cannot be negative`)
    .max(100, `${label} cannot exceed 100%`);

export const invoiceItemInputSchema = z.object({
  masterItemId: z
    .preprocess(
      emptyStringToNull,
      z.string().uuid('Invalid master item ID').nullable()
    )
    .optional()
    .default(null),
  itemType: z.nativeEnum(InvoiceItemType).default(InvoiceItemType.OTHER),
  description: z
    .string()
    .trim()
    .min(1, 'Item description is required')
    .max(300),
  hsnSac: z
    .preprocess(emptyStringToNull, z.string().trim().max(30).nullable())
    .optional()
    .default(null),
  quantity: z.coerce
    .number({ invalid_type_error: 'Quantity must be an integer' })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(1000),
  unitPrice: moneySchema,
  discountPercent: percentSchema('Discount percentage').optional(),
  discount: moneySchema.optional(),
  discountAmount: moneySchema.optional(),
  taxRate: percentSchema('Tax rate').default(0),
});

export const recordPaymentSchema = z.object({
  amount: z.coerce
    .number({ invalid_type_error: 'Payment amount must be a valid number' })
    .finite('Payment amount must be finite')
    .positive('Payment amount must be greater than 0')
    .max(10_000_000),
  method: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH),
  reference: z
    .preprocess(emptyStringToNull, z.string().trim().max(120).nullable())
    .optional()
    .default(null),
  notes: z
    .preprocess(emptyStringToNull, z.string().trim().max(300).nullable())
    .optional()
    .default(null),
});

export const createInvoiceSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  prescriptionId: z
    .preprocess(
      emptyStringToNull,
      z.string().uuid('Invalid prescription ID').nullable()
    )
    .optional()
    .default(null),
  invoiceDate: optionalDateOnlySchema.optional().default(null),
  dueDate: optionalDateOnlySchema.optional().default(null),
  deliveryDate: optionalDateOnlySchema.optional().default(null),
  customerState: z
    .preprocess(emptyStringToNull, z.string().trim().max(100).nullable())
    .optional()
    .default(null),
  discountAmount: moneySchema.default(0),
  notes: z
    .preprocess(emptyStringToNull, z.string().trim().max(1000).nullable())
    .optional()
    .default(null),
  remark: z
    .preprocess(emptyStringToNull, z.string().trim().max(1000).nullable())
    .optional()
    .default(null),
  items: z
    .array(invoiceItemInputSchema)
    .min(1, 'At least one line item is required')
    .max(100),
  initialPayment: recordPaymentSchema.nullable().optional().default(null),
});

export const cancelInvoiceSchema = z.object({
  reason: z
    .preprocess(emptyStringToNull, z.string().trim().max(500).nullable())
    .optional()
    .default(null),
});

export const listInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(InvoiceStatus).optional(),
});

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type CancelInvoiceInput = z.infer<typeof cancelInvoiceSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
