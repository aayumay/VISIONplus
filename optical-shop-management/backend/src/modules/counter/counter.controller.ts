import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import {
  counterCheckoutSchema,
  counterLookupQuerySchema,
} from './counter.schema.js';
import {
  checkoutCounter,
  getCounterContext,
  lookupCounterCustomers,
} from './counter.service.js';

export async function getCounterContextHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const result = await getCounterContext(req.user.shopId);
  res.status(200).json(result);
}

export async function lookupCounterCustomersHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { q } = counterLookupQuerySchema.parse(req.query);
  const result = await lookupCounterCustomers(q, req.user.shopId);
  res.status(200).json(result);
}

export async function checkoutCounterHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const input = counterCheckoutSchema.parse(req.body);
  const result = await checkoutCounter(
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(201).json(result);
}
