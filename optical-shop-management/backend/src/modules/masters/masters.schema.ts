import { z } from 'zod';
import { emptyStringToNull } from '../../utils/validation.js';

export const NAME_MASTER_ITEM_TYPES = ['FRAME', 'LENS'] as const;
export const POWER_TYPES = ['SPH', 'CYL', 'ADD'] as const;

export type NameMasterItemType = (typeof NAME_MASTER_ITEM_TYPES)[number];
export type PowerMasterType = (typeof POWER_TYPES)[number];

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(
    emptyStringToNull,
    z.string().trim().max(maxLength).nullable()
  );

const optionalStockQtySchema = z.preprocess(
  emptyStringToNull,
  z.coerce
    .number({ invalid_type_error: 'Stock quantity must be a whole number' })
    .int('Stock quantity must be a whole number')
    .min(0, 'Stock quantity cannot be negative')
    .max(1_000_000, 'Stock quantity is too large')
    .nullable()
);

const optionalMoneyNullableSchema = z.preprocess(
  emptyStringToNull,
  z.coerce
    .number({ invalid_type_error: 'Amount must be a valid number' })
    .finite('Amount must be finite')
    .min(0, 'Amount cannot be negative')
    .max(10_000_000, 'Amount exceeds maximum allowed limit')
    .nullable()
);

const optionalMoneyDefaultZeroSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return 0;
    if (typeof val === 'string' && val.trim() === '') return 0;
    return val;
  },
  z.coerce
    .number({ invalid_type_error: 'Amount must be a valid number' })
    .finite('Amount must be finite')
    .min(0, 'Amount cannot be negative')
    .max(10_000_000, 'Amount exceeds maximum allowed limit')
);

const optionalTaxRateDefaultZeroSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return 0;
    if (typeof val === 'string' && val.trim() === '') return 0;
    return val;
  },
  z.coerce
    .number({ invalid_type_error: 'Tax rate must be a valid number' })
    .finite('Tax rate must be finite')
    .min(0, 'Tax rate cannot be negative')
    .max(100, 'Tax rate cannot exceed 100%')
);

const booleanQueryParam = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .optional()
    .default(defaultValue ? 'true' : 'false')
    .transform((v) => v === 'true');

export const listMasterItemsQuerySchema = z.object({
  itemType: z.enum(NAME_MASTER_ITEM_TYPES).optional(),
  search: z.string().trim().max(120).optional().default(''),
  startsWith: z.string().trim().max(30).optional().default(''),
  companyName: z.string().trim().max(120).optional().default(''),
  includeFinished: booleanQueryParam(false),
  onlyFinished: booleanQueryParam(false),
});

export const listCompaniesQuerySchema = z.object({
  itemType: z.enum(NAME_MASTER_ITEM_TYPES).optional(),
});

export const createMasterItemSchema = z.object({
  itemType: z.enum(NAME_MASTER_ITEM_TYPES),
  companyName: optionalTrimmedString(120).optional().default(null),
  name: z.string().trim().min(1, 'Item name is required').max(200),
  stockQty: optionalStockQtySchema.optional().default(null),
  defaultColor: optionalTrimmedString(80).optional().default(null),
  hsnSac: optionalTrimmedString(30).optional().default(null),
  salePrice: optionalMoneyNullableSchema.optional().default(null),
  defaultDiscount: optionalMoneyDefaultZeroSchema.optional().default(0),
  taxRate: optionalTaxRateDefaultZeroSchema.optional().default(0),
});

export const updateMasterItemSchema = z
  .object({
    itemType: z.enum(NAME_MASTER_ITEM_TYPES).optional(),
    companyName: optionalTrimmedString(120).optional(),
    name: z.string().trim().min(1, 'Item name is required').max(200).optional(),
    stockQty: optionalStockQtySchema.optional(),
    defaultColor: optionalTrimmedString(80).optional(),
    hsnSac: optionalTrimmedString(30).optional(),
    salePrice: optionalMoneyNullableSchema.optional(),
    defaultDiscount: optionalMoneyDefaultZeroSchema.optional(),
    taxRate: optionalTaxRateDefaultZeroSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const deleteQuerySchema = z.object({
  permanent: booleanQueryParam(false),
});

export const purgeFinishedQuerySchema = z.object({
  itemType: z.enum(NAME_MASTER_ITEM_TYPES).optional(),
});

export const listColorsQuerySchema = z.object({
  search: z.string().trim().max(80).optional().default(''),
  startsWith: z.string().trim().max(20).optional().default(''),
  includeInactive: booleanQueryParam(false),
});

export const createColorSchema = z.object({
  name: z.string().trim().min(1, 'Color name is required').max(80),
});

export const updateColorSchema = z
  .object({
    name: z.string().trim().min(1, 'Color name is required').max(80).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const listPowersQuerySchema = z.object({
  powerType: z.enum(POWER_TYPES).optional(),
  sign: z.enum(['all', 'plano', 'minus', 'plus']).optional().default('all'),
  search: z.string().trim().max(24).optional().default(''),
  startsWith: z.string().trim().max(24).optional().default(''),
  includeInactive: booleanQueryParam(false),
});

export const createPowerSchema = z
  .object({
    numericValue: z.coerce
      .number({ invalid_type_error: 'Power must be a valid number' })
      .finite('Power must be finite')
      .min(-30, 'Power cannot be less than -30.00')
      .max(30, 'Power cannot exceed +30.00')
      .optional(),
    label: z.string().trim().min(1).max(24).optional(),
    powerType: z.enum(POWER_TYPES).default('SPH'),
  })
  .superRefine((data, ctx) => {
    if (data.numericValue === undefined && !data.label) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['numericValue'],
        message: 'Power value is required',
      });
      return;
    }
    if (data.numericValue === undefined && data.label) {
      const parsed = Number(data.label);
      if (!Number.isFinite(parsed) || parsed < -30 || parsed > 30) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['label'],
          message: 'Power must be a valid number between -30.00 and +30.00',
        });
      }
    }
  });

export const updatePowerSchema = z
  .object({
    numericValue: z.coerce
      .number({ invalid_type_error: 'Power must be a valid number' })
      .finite('Power must be finite')
      .min(-30, 'Power cannot be less than -30.00')
      .max(30, 'Power cannot exceed +30.00')
      .optional(),
    label: z.string().trim().min(1).max(24).optional(),
    powerType: z.enum(POWER_TYPES).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const generatePowersSchema = z
  .object({
    from: z.coerce.number().finite().min(-25).max(25),
    to: z.coerce.number().finite().min(-25).max(25),
    step: z.coerce.number().finite().min(0.1).max(5).default(0.25),
    powerType: z.enum(POWER_TYPES).default('SPH'),
  })
  .superRefine((data, ctx) => {
    if (data.from > data.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['from'],
        message: 'Start power must be less than or equal to end power',
      });
      return;
    }
    const count = Math.floor((data.to - data.from + 1e-9) / data.step) + 1;
    if (count > 250) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'Range cannot generate more than 250 powers at once',
      });
    }
  });

export type ListMasterItemsQuery = z.infer<typeof listMasterItemsQuerySchema>;
export type ListCompaniesQuery = z.infer<typeof listCompaniesQuerySchema>;
export type CreateMasterItemInput = z.infer<typeof createMasterItemSchema>;
export type UpdateMasterItemInput = z.infer<typeof updateMasterItemSchema>;
export type ListColorsQuery = z.infer<typeof listColorsQuerySchema>;
export type CreateColorInput = z.infer<typeof createColorSchema>;
export type UpdateColorInput = z.infer<typeof updateColorSchema>;
export type ListPowersQuery = z.infer<typeof listPowersQuerySchema>;
export type CreatePowerInput = z.infer<typeof createPowerSchema>;
export type UpdatePowerInput = z.infer<typeof updatePowerSchema>;
export type GeneratePowersInput = z.infer<typeof generatePowersSchema>;
