import { Gender, VisitType } from '@prisma/client';
import { z } from 'zod';
import { normalizePhone } from '../../utils/phone.js';
import { emptyStringToNull } from '../../utils/validation.js';

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(
    emptyStringToNull,
    z.string().trim().max(maxLength).nullable()
  );

const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

const optionalDateOfBirthSchema = z.preprocess(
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
      { message: 'Date of birth must be a valid YYYY-MM-DD date' }
    )
    .transform((val) => new Date(`${val}T00:00:00.000Z`))
    .nullable()
);

const phoneSchema = z
  .string()
  .trim()
  .min(6, 'Phone number is too short')
  .max(30, 'Phone number is too long')
  .refine(
    (val) => normalizePhone(val).length >= 7,
    'Phone number must contain at least 7 digits'
  );

const optionalPhoneSchema = z.preprocess(
  emptyStringToNull,
  phoneSchema.nullable()
);

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name must be at least 2 characters').max(150),
  phone: phoneSchema,
  alternatePhone: optionalPhoneSchema.optional().default(null),
  email: z.preprocess(
    emptyStringToNull,
    z.string().trim().email('Please enter a valid email address').max(150).nullable()
  ).optional().default(null),
  gender: z.preprocess(
    emptyStringToNull,
    z.nativeEnum(Gender).nullable()
  ).optional().default(null),
  dateOfBirth: optionalDateOfBirthSchema.optional().default(null),
  age: z.preprocess(
    emptyStringToNull,
    z.coerce.number().int().min(0).max(130).nullable()
  ).optional().default(null),
  address: optionalTrimmedString(400).optional().default(null),
  city: optionalTrimmedString(100).optional().default(null),
  pincode: optionalTrimmedString(12).optional().default(null),
  occupation: optionalTrimmedString(100).optional().default(null),
  referredBy: optionalTrimmedString(120).optional().default(null),
  preferredFrame: optionalTrimmedString(200).optional().default(null),
  preferredLens: optionalTrimmedString(200).optional().default(null),
  preferredColor: optionalTrimmedString(80).optional().default(null),
});

export const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(2, 'Customer name must be at least 2 characters').max(150).optional(),
    phone: phoneSchema.optional(),
    alternatePhone: optionalPhoneSchema.optional(),
    email: z.preprocess(
      emptyStringToNull,
      z.string().trim().email('Please enter a valid email address').max(150).nullable()
    ).optional(),
    gender: z.preprocess(
      emptyStringToNull,
      z.nativeEnum(Gender).nullable()
    ).optional(),
    dateOfBirth: optionalDateOfBirthSchema.optional(),
    age: z.preprocess(
      emptyStringToNull,
      z.coerce.number().int().min(0).max(130).nullable()
    ).optional(),
    address: optionalTrimmedString(400).optional(),
    city: optionalTrimmedString(100).optional(),
    pincode: optionalTrimmedString(12).optional(),
    occupation: optionalTrimmedString(100).optional(),
    referredBy: optionalTrimmedString(120).optional(),
    preferredFrame: optionalTrimmedString(200).optional(),
    preferredLens: optionalTrimmedString(200).optional(),
    preferredColor: optionalTrimmedString(80).optional(),
  })
  .strict();

export const checkDuplicateSchema = z
  .object({
    name: z.string().trim().max(150).optional().default(''),
    phone: z.string().trim().max(30).optional().default(''),
    excludeCustomerId: z.string().uuid().optional(),
  })
  .refine(
    (data) => data.name.length >= 2 || normalizePhone(data.phone).length >= 5,
    {
      message: 'Provide at least a name (2+ characters) or phone (5+ digits) to check duplicates',
    }
  );

export const listCustomersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  archived: z.enum(['active', 'archived', 'all']).default('active'),
});

export const searchCustomersQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  limit: z.coerce.number().int().min(1).max(30).default(15),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
});

export const createCustomerNoteSchema = z.object({
  content: z.string().trim().min(1, 'Note content is required').max(2000),
  isPinned: z.boolean().optional().default(false),
});

export const updateCustomerNoteSchema = z.object({
  content: z.string().trim().min(1).max(2000).optional(),
  isPinned: z.boolean().optional(),
});

export const customerNoteParamsSchema = z.object({
  id: z.string().uuid('Invalid customer ID'),
  noteId: z.string().uuid('Invalid note ID'),
});

export const createCustomerVisitSchema = z.object({
  visitType: z.nativeEnum(VisitType).default(VisitType.CONSULTATION),
  visitDate: z
    .string()
    .datetime({ offset: true })
    .optional()
    .transform((val) => (val ? new Date(val) : new Date())),
  summary: z.string().trim().min(1, 'Visit summary is required').max(1000),
  prescriptionId: z.preprocess(
    emptyStringToNull,
    z.string().uuid('Invalid prescription ID').nullable()
  ).optional().default(null),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export type CheckDuplicateInput = z.infer<typeof checkDuplicateSchema>;
