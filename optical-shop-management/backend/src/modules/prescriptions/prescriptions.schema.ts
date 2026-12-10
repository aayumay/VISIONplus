import { RxType } from '@prisma/client';
import { z } from 'zod';
import { emptyStringToNull } from '../../utils/validation.js';

function isQuarterStep(val: number): boolean {
  const scaled = Math.round(val * 100);
  return Math.abs(val * 100 - scaled) < 1e-6 && scaled % 25 === 0;
}

function hasAtMostOneDecimal(val: number): boolean {
  const scaled = Math.round(val * 10);
  return Math.abs(val * 10 - scaled) < 1e-6;
}

const optionalOpticalPowerSchema = z.preprocess(
  emptyStringToNull,
  z.coerce
    .number({ invalid_type_error: 'Power must be a valid number' })
    .finite('Power must be finite')
    .min(-25, 'Power cannot be less than -25.00')
    .max(25, 'Power cannot exceed +25.00')
    .refine(isQuarterStep, 'Power must be in 0.25 diopter increments')
    .nullable()
);

const optionalAxisSchema = z.preprocess(
  emptyStringToNull,
  z.coerce
    .number({ invalid_type_error: 'Axis must be a valid integer' })
    .int('Axis must be a whole integer between 1 and 180')
    .min(1, 'Axis must be between 1 and 180')
    .max(180, 'Axis must be between 1 and 180')
    .nullable()
);

const optionalPdSchema = z.preprocess(
  emptyStringToNull,
  z.coerce
    .number({ invalid_type_error: 'PD must be a valid number' })
    .finite('PD must be finite')
    .min(15, 'PD must be at least 15.0 mm')
    .max(85, 'PD cannot exceed 85.0 mm')
    .refine(hasAtMostOneDecimal, 'PD can have at most 1 decimal place')
    .nullable()
);

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(
    emptyStringToNull,
    z.string().trim().max(maxLength).nullable()
  );

const prismBaseSchema = z.preprocess(
  emptyStringToNull,
  z.enum(['IN', 'OUT', 'UP', 'DOWN']).nullable()
);

const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

const dateOnlySchema = z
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
  .transform((val) => new Date(`${val}T00:00:00.000Z`));

const optionalDateOnlySchema = z.preprocess(
  emptyStringToNull,
  dateOnlySchema.nullable()
);

export function validateCylAxisDependency(
  cyl: number | null | undefined,
  axis: number | null | undefined,
  axisField: 'odAxis' | 'osAxis',
  ctx: z.RefinementCtx
): void {
  const hasNonZeroCyl = cyl !== null && cyl !== undefined && cyl !== 0;

  if (hasNonZeroCyl && (axis === null || axis === undefined)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [axisField],
      message: 'Axis (1–180) is required when CYL is non-zero',
    });
  }

  if (!hasNonZeroCyl && axis !== null && axis !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [axisField],
      message: 'Axis must be empty/null when CYL is empty or 0',
    });
  }
}

export const createPrescriptionSchema = z
  .object({
    customerId: z.string().uuid('Invalid customer ID'),
    rxType: z.nativeEnum(RxType).default(RxType.SPECTACLES),
    prescriptionDate: dateOnlySchema,
    nextReviewDate: optionalDateOnlySchema.optional().default(null),
    doctorName: optionalTrimmedString(120).optional().default(null),
    odSph: optionalOpticalPowerSchema.optional().default(null),
    odCyl: optionalOpticalPowerSchema.optional().default(null),
    odAxis: optionalAxisSchema.optional().default(null),
    odAdd: optionalOpticalPowerSchema.optional().default(null),
    odPrism: optionalOpticalPowerSchema.optional().default(null),
    odPrismBase: prismBaseSchema.optional().default(null),
    odVa: optionalTrimmedString(24).optional().default(null),
    osSph: optionalOpticalPowerSchema.optional().default(null),
    osCyl: optionalOpticalPowerSchema.optional().default(null),
    osAxis: optionalAxisSchema.optional().default(null),
    osAdd: optionalOpticalPowerSchema.optional().default(null),
    osPrism: optionalOpticalPowerSchema.optional().default(null),
    osPrismBase: prismBaseSchema.optional().default(null),
    osVa: optionalTrimmedString(24).optional().default(null),
    pd: optionalPdSchema.optional().default(null),
    nearPd: optionalPdSchema.optional().default(null),
    odPd: optionalPdSchema.optional().default(null),
    osPd: optionalPdSchema.optional().default(null),
    lensRecommendation: optionalTrimmedString(300).optional().default(null),
    notes: optionalTrimmedString(2000).optional().default(null),
  })
  .superRefine((data, ctx) => {
    validateCylAxisDependency(data.odCyl, data.odAxis, 'odAxis', ctx);
    validateCylAxisDependency(data.osCyl, data.osAxis, 'osAxis', ctx);
  });

export const updatePrescriptionSchema = z
  .object({
    rxType: z.nativeEnum(RxType).optional(),
    prescriptionDate: dateOnlySchema.optional(),
    nextReviewDate: optionalDateOnlySchema.optional(),
    doctorName: optionalTrimmedString(120).optional(),
    odSph: optionalOpticalPowerSchema.optional(),
    odCyl: optionalOpticalPowerSchema.optional(),
    odAxis: optionalAxisSchema.optional(),
    odAdd: optionalOpticalPowerSchema.optional(),
    odPrism: optionalOpticalPowerSchema.optional(),
    odPrismBase: prismBaseSchema.optional(),
    odVa: optionalTrimmedString(24).optional(),
    osSph: optionalOpticalPowerSchema.optional(),
    osCyl: optionalOpticalPowerSchema.optional(),
    osAxis: optionalAxisSchema.optional(),
    osAdd: optionalOpticalPowerSchema.optional(),
    osPrism: optionalOpticalPowerSchema.optional(),
    osPrismBase: prismBaseSchema.optional(),
    osVa: optionalTrimmedString(24).optional(),
    pd: optionalPdSchema.optional(),
    nearPd: optionalPdSchema.optional(),
    odPd: optionalPdSchema.optional(),
    osPd: optionalPdSchema.optional(),
    lensRecommendation: optionalTrimmedString(300).optional(),
    notes: optionalTrimmedString(2000).optional(),
    editReason: z.preprocess(
      emptyStringToNull,
      z.string().trim().max(500).nullable()
    ).optional(),
  })
  .strict();

export const cylAxisMergedSchema = z
  .object({
    odCyl: z.number().nullable(),
    odAxis: z.number().int().nullable(),
    osCyl: z.number().nullable(),
    osAxis: z.number().int().nullable(),
  })
  .superRefine((data, ctx) => {
    validateCylAxisDependency(data.odCyl, data.odAxis, 'odAxis', ctx);
    validateCylAxisDependency(data.osCyl, data.osAxis, 'osAxis', ctx);
  });

export const upcomingReviewsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type UpdatePrescriptionInput = z.infer<typeof updatePrescriptionSchema>;
