import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import { uuidParamSchema } from '../../utils/validation.js';
import { createStaffSchema, updateStaffSchema } from './staff.schema.js';
import {
  createStaffMember,
  listStaffMembers,
  updateStaffMember,
} from './staff.service.js';

export async function listStaffHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const staff = await listStaffMembers(req.user.shopId);
  res.status(200).json({ staff });
}

export async function createStaffHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const input = createStaffSchema.parse(req.body);
  const member = await createStaffMember(
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(201).json({ member });
}

export async function updateStaffHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const input = updateStaffSchema.parse(req.body);
  const member = await updateStaffMember(
    id,
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(200).json({ member });
}
