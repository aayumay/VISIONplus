import { z } from 'zod';
import { normalizePhone } from '../../utils/phone.js';
import { emptyStringToNull } from '../../utils/validation.js';

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .refine(
    (val) => /[a-zA-Z]/.test(val) && /\d/.test(val),
    'Password must contain at least 1 letter and 1 number'
  );

const phoneField = z
  .string()
  .trim()
  .min(6, 'Phone number is too short')
  .max(60, 'Phone number is too long')
  .refine(
    (val) => normalizePhone(val).length >= 7,
    'Phone number must contain at least 7 digits'
  );

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(150),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address')
    .max(150),
  phone: phoneField,
  password: strongPasswordSchema,
});

export const registerShopSchema = z.object({
  ownerName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(150),
  ownerEmail: z
    .string()
    .trim()
    .email('Enter a valid owner email address')
    .max(150),
  ownerPhone: phoneField,
  password: strongPasswordSchema,
  shopName: z
    .string()
    .trim()
    .min(2, 'Shop name must be at least 2 characters')
    .max(150),
  shopPhone: phoneField,
  shopEmail: z
    .preprocess(
      emptyStringToNull,
      z.string().trim().email('Enter a valid shop email').max(150).nullable()
    )
    .optional()
    .default(null),
  addressLine1: z
    .string()
    .trim()
    .min(2, 'Shop address is required')
    .max(200),
  addressLine2: z
    .preprocess(emptyStringToNull, z.string().trim().max(200).nullable())
    .optional()
    .default(null),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'State is required').max(100),
  pincode: z.string().trim().min(4, 'PIN code is required').max(12),
  gstin: z
    .preprocess(emptyStringToNull, z.string().trim().max(60).nullable())
    .optional()
    .default(null),
  inviteCode: z
    .preprocess(emptyStringToNull, z.string().trim().max(200).nullable())
    .optional()
    .default(null),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be a 6-digit number'),
});

export const resetPasswordSchema = z.object({
  resetToken: z
    .string()
    .trim()
    .min(16, 'Invalid or expired reset token'),
  newPassword: strongPasswordSchema,
});

export const logoutAllSchema = z.object({
  scope: z.enum(['self', 'shop']).optional().default('self'),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type RegisterShopInput = z.infer<typeof registerShopSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type LogoutAllInput = z.infer<typeof logoutAllSchema>;
