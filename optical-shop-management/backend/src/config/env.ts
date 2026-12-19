import 'dotenv/config';
import { z } from 'zod';

const emptyToUndefined = (val: unknown) => {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (val) => val.startsWith('postgresql://') || val.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string'
    ),
  FRONTEND_URL: z
    .string()
    .min(1, 'FRONTEND_URL is required')
    .default('http://localhost:5173'),
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters long'),
  UPLOAD_DIR: z.string().trim().min(1).default('./uploads'),
  SERVE_FRONTEND: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((val) => val === 'true'),
  ALLOW_SHOP_REGISTRATION: z
    .enum(['true', 'false'])
    .optional(),
  SHOP_INVITE_CODE: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  BREVO_API_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  MAIL_FROM_EMAIL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .email('MAIL_FROM_EMAIL must be a valid email address')
      .optional()
  ),
  MAIL_FROM_NAME: z.preprocess(
    emptyToUndefined,
    z.string().trim().default('Vision+ Optician')
  ),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:');
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

const isProduction = parsed.data.NODE_ENV === 'production';
const allowShopRegistration =
  parsed.data.ALLOW_SHOP_REGISTRATION !== undefined
    ? parsed.data.ALLOW_SHOP_REGISTRATION === 'true'
    : !isProduction;

export const env = {
  ...parsed.data,
  isProduction,
  IS_PROD: isProduction,
  allowShopRegistration,
  corsOrigins: parsed.data.FRONTEND_URL.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
} as const;

export type Env = typeof env;
