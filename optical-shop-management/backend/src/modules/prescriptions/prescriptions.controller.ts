import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import { uuidParamSchema } from '../../utils/validation.js';
import {
  createPrescriptionSchema,
  upcomingReviewsQuerySchema,
  updatePrescriptionSchema,
} from './prescriptions.schema.js';
import {
  createPrescription,
  getPrescriptionById,
  listCustomerPrescriptions,
  listUpcomingReviews,
  updatePrescription,
} from './prescriptions.service.js';

export async function createPrescriptionHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  const input = createPrescriptionSchema.parse(req.body);
  const prescription = await createPrescription(
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(201).json({ prescription });
}

export async function listCustomerPrescriptionsHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  const { id } = uuidParamSchema.parse(req.params);
  const prescriptions = await listCustomerPrescriptions(id, req.user.shopId);
  res.status(200).json({ prescriptions });
}

export async function getPrescriptionHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  const { id } = uuidParamSchema.parse(req.params);
  const result = await getPrescriptionById(id, req.user.shopId);
  res.status(200).json(result);
}

export async function updatePrescriptionHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  const { id } = uuidParamSchema.parse(req.params);
  const input = updatePrescriptionSchema.parse(req.body);
  const prescription = await updatePrescription(
    id,
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(200).json({ prescription });
}

export async function listUpcomingReviewsHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  const { days, limit } = upcomingReviewsQuerySchema.parse(req.query);
  const reviews = await listUpcomingReviews(days, limit, req.user.shopId);
  res.status(200).json({ reviews });
}
