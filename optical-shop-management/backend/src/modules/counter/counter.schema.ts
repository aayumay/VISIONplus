import { InvoiceItemType, RxType } from '@prisma/client';
import { z } from 'zod';
import { normalizePhone } from '../../utils/phone.js';
import { emptyStringToNull } from '../../utils/validation.js';

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(
    emptyStringToNull,
    z.string().trim().max(maxLength).nullable()
  );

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
      { message: 'Date must be a valid YYYY-MM-DD calendar date' }
    )
    .transform((val) => new Date(`${val}T00:00:00.000Z`))
    .nullable()
);

const optionalNullableNumber = z.preprocess(
  emptyStringToNull,
  z.coerce.number().finite().nullable()
);

const optionalNullableInt = z.preprocess(
  emptyStringToNull,
  z.coerce.number().int().nullable()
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

export const counterLookupQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
});

export const counterPrescriptionInputSchema = z.object({
  rxType: z.nativeEnum(RxType).optional().default(RxType.SPECTACLES),
  prescriptionDate: optionalDateOnlySchema.optional().default(null),
  doctorName: optionalTrimmedString(120).optional().default(null),
  odSph: optionalNullableNumber.optional().default(null),
  odCyl: optionalNullableNumber.optional().default(null),
  odAxis: optionalNullableInt.optional().default(null),
  odAdd: optionalNullableNumber.optional().default(null),
  odVa: optionalTrimmedString(24).optional().default(null),
  osSph: optionalNullableNumber.optional().default(null),
  osCyl: optionalNullableNumber.optional().default(null),
  osAxis: optionalNullableInt.optional().default(null),
  osAdd: optionalNullableNumber.optional().default(null),
  osVa: optionalTrimmedString(24).optional().default(null),
  pd: optionalNullableNumber.optional().default(null),
  nearPd: optionalNullableNumber.optional().default(null),
  lensRecommendation: optionalTrimmedString(300).optional().default(null),
  notes: optionalTrimmedString(2000).optional().default(null),
});

export const counterItemInputSchema = z.object({
  masterItemId: z
    .preprocess(emptyStringToNull, z.string().uuid('Invalid master item ID').nullable())
    .optional()
    .default(null),
  itemType: z.nativeEnum(InvoiceItemType).default(InvoiceItemType.OTHER),
  description: z
    .string()
    .trim()
    .min(1, 'Item description is required')
    .max(300),
  color: optionalTrimmedString(80).optional().default(null),
  hsnSac: optionalTrimmedString(30).optional().default(null),
  quantity: z.coerce
    .number({ invalid_type_error: 'Quantity must be a whole number' })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(1000),
  unitPrice: moneySchema,
  discountPercent: percentSchema('Discount percentage').optional(),
  discount: moneySchema.optional(),
  discountAmount: moneySchema.optional(),
  taxRate: percentSchema('Tax rate').default(0),
});

export const counterCheckoutSchema = z.object({
  customerId: z
    .preprocess(emptyStringToNull, z.string().uuid('Invalid customer ID').nullable())
    .optional()
    .default(null),
  customer: z.object({
    name: z
      .string()
      .trim()
      .min(2, 'Customer name must be at least 2 characters')
      .max(150),
    phone: z
      .string()
      .trim()
      .min(6, 'Mobile number is too short')
      .max(30)
      .refine(
        (val) => normalizePhone(val).length >= 7,
        'Mobile number must contain at least 7 digits'
      ),
    address: optionalTrimmedString(400).optional().default(null),
    state: optionalTrimmedString(100).optional().default(null),
    preferredFrame: optionalTrimmedString(200).optional().default(null),
    preferredLens: optionalTrimmedString(200).optional().default(null),
    preferredColor: optionalTrimmedString(80).optional().default(null),
  }),
  prescription: counterPrescriptionInputSchema.nullable().optional().default(null),
  items: z.array(counterItemInputSchema).max(100).optional().default([]),
  billDate: optionalDateOnlySchema.optional().default(null),
  deliveryDate: optionalDateOnlySchema.optional().default(null),
  remark: optionalTrimmedString(1000).optional().default(null),
  paidAmount: moneySchema.optional().default(0),
  paymentMode: z.enum(['CASH', 'UPI', 'CARD']).optional().default('CASH'),
  paymentReference: optionalTrimmedString(120).optional().default(null),
});

export type CounterLookupQuery = z.infer<typeof counterLookupQuerySchema>;
export type CounterPrescriptionInput = z.infer<
  typeof counterPrescriptionInputSchema
>;
export type CounterCheckoutInput = z.infer<typeof counterCheckoutSchema>;
