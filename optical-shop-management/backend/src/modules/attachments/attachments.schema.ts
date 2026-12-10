import { AttachmentCategory } from '@prisma/client';
import { z } from 'zod';
import { emptyStringToNull } from '../../utils/validation.js';

export const createAttachmentBodySchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  prescriptionId: z
    .preprocess(
      emptyStringToNull,
      z.string().uuid('Invalid prescription ID').nullable()
    )
    .optional()
    .default(null),
  category: z
    .nativeEnum(AttachmentCategory)
    .optional()
    .default(AttachmentCategory.PRESCRIPTION_SCAN),
  notes: z
    .preprocess(emptyStringToNull, z.string().trim().max(500).nullable())
    .optional()
    .default(null),
});

export const getAttachmentFileQuerySchema = z.object({
  download: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((val) => val === 'true'),
});
