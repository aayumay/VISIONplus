import { Role } from '@prisma/client';
import { z } from 'zod';
import { normalizePhone } from '../../utils/phone.js';
import { emptyStringToNull } from '../../utils/validation.js';

const optionalUsernameSchema = z.preprocess(
  emptyStringToNull,
  z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9._-]{3,40}$/,
      'Username must be 3–40 lowercase letters, numbers, dots, hyphens, or underscores'
    )
    .nullable()
);

const optionalPhoneSchema = z.preprocess(
  emptyStringToNull,
  z
    .string()
    .trim()
    .min(6, 'Phone number is too short')
    .max(30, 'Phone number is too long')
    .refine(
      (val) => normalizePhone(val).length >= 7,
      'Phone number must contain at least 7 digits'
    )
    .nullable()
);

export const staffRoleSchema = z.enum([Role.OPTOMETRIST, Role.STAFF], {
  errorMap: () => ({
    message: 'Role must be either OPTOMETRIST or STAFF',
  }),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(150),
  username: optionalUsernameSchema.optional().default(null),
  email: z.string().trim().email('Please enter a valid email address').max(150),
  phone: optionalPhoneSchema.optional().default(null),
  role: staffRoleSchema,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(128),
});

export const updateStaffSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(150)
      .optional(),
    username: optionalUsernameSchema.optional(),
    phone: optionalPhoneSchema.optional(),
    role: staffRoleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
