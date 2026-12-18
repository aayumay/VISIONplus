import { z } from 'zod';
import {
  emptyStringToNull,
  normalizeMultilineOptionalString,
} from '../../utils/validation.js';

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(emptyStringToNull, z.string().trim().max(maxLength).nullable());

export const updateSettingsSchema = z
  .object({
    shopName: z.string().trim().min(2).max(150).optional(),
    tagline: optionalTrimmedString(200).optional(),
    phone: z.string().trim().min(6).max(60).optional(),
    alternatePhone: optionalTrimmedString(60).optional(),
    email: z
      .preprocess(
        emptyStringToNull,
        z.string().trim().email('Invalid email address').max(150).nullable()
      )
      .optional(),
    addressLine1: z.string().trim().min(2).max(200).optional(),
    addressLine2: optionalTrimmedString(200).optional(),
    city: z.string().trim().min(2).max(100).optional(),
    state: z.string().trim().min(2).max(100).optional(),
    pincode: z.string().trim().min(4).max(12).optional(),
    gstin: optionalTrimmedString(60).optional(),
    terms: z
      .preprocess(
        normalizeMultilineOptionalString,
        z.string().max(600).nullable()
      )
      .optional(),
    watermarkText: optionalTrimmedString(150).optional(),
    signatureText: optionalTrimmedString(150).optional(),
    defaultReviewMonths: z.coerce.number().int().min(1).max(60).optional(),
    customerCodePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,6}$/, 'Prefix must be 2-6 uppercase letters')
      .optional(),
    rxCodePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,6}$/, 'Prefix must be 2-6 uppercase letters')
      .optional(),
    invoicePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^[A-Z0-9-]{2,10}$/,
        'Invoice prefix must be 2-10 uppercase letters, digits, or hyphen'
      )
      .optional(),
  })
  .strict();

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
