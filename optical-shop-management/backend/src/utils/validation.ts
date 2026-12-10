import { z } from 'zod';

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid resource ID format'),
});

export function emptyStringToNull(val: unknown): unknown {
  if (typeof val === 'string' && val.trim() === '') {
    return null;
  }
  return val;
}
