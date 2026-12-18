import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import { uuidParamSchema } from '../../utils/validation.js';
import {
  cancelInvoiceSchema,
  createInvoiceSchema,
  listInvoicesQuerySchema,
  recordPaymentSchema,
  updateInvoiceSchema,
} from './billing.schema.js';
import {
  cancelInvoice,
  createInvoice,
  getInvoiceById,
  listCustomerInvoices,
  listInvoices,
  recordInvoicePayment,
  updateInvoice,
} from './billing.service.js';

export async function createInvoiceHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const input = createInvoiceSchema.parse(req.body);
  const invoice = await createInvoice(
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(201).json({ invoice });
}

export async function listInvoicesHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const query = listInvoicesQuerySchema.parse(req.query);
  const result = await listInvoices(query, req.user.shopId);
  res.status(200).json(result);
}

export async function listCustomerInvoicesHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const result = await listCustomerInvoices(id, req.user.shopId);
  res.status(200).json(result);
}

export async function getInvoiceHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const invoice = await getInvoiceById(id, req.user.shopId);
  res.status(200).json({ invoice });
}

export async function recordPaymentHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const input = recordPaymentSchema.parse(req.body);
  const result = await recordInvoicePayment(
    id,
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(201).json(result);
}

export async function cancelInvoiceHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const input = cancelInvoiceSchema.parse(req.body);
  const invoice = await cancelInvoice(
    id,
    input.reason,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(200).json({ invoice });
}

export async function updateInvoiceHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const input = updateInvoiceSchema.parse(req.body);
  const invoice = await updateInvoice(
    id,
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(200).json({ invoice });
}
