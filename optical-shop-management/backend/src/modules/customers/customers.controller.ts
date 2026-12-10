import type { Request, Response } from 'express';
import { BadRequestError, UnauthorizedError } from '../../utils/errors.js';
import { uuidParamSchema } from '../../utils/validation.js';
import {
  checkDuplicateSchema,
  createCustomerNoteSchema,
  createCustomerSchema,
  createCustomerVisitSchema,
  customerNoteParamsSchema,
  listCustomersQuerySchema,
  searchCustomersQuerySchema,
  updateCustomerNoteSchema,
  updateCustomerSchema,
} from './customers.schema.js';
import {
  checkDuplicateCustomers,
  createCustomer,
  createCustomerNote,
  createCustomerVisit,
  deleteCustomerNote,
  getCustomerProfile,
  listCustomers,
  searchCustomers,
  setCustomerArchiveState,
  updateCustomer,
  updateCustomerNote,
} from './customers.service.js';

export async function createCustomerHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const input = createCustomerSchema.parse(req.body);
  const customer = await createCustomer(input, req.user.id, req.ip);
  res.status(201).json({ customer });
}

export async function checkDuplicateHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = checkDuplicateSchema.parse(req.body);
  const result = await checkDuplicateCustomers(input);
  res.status(200).json(result);
}

export async function listCustomersHandler(
  req: Request,
  res: Response
): Promise<void> {
  const query = listCustomersQuerySchema.parse(req.query);
  const result = await listCustomers(query);
  res.status(200).json(result);
}

export async function searchCustomersHandler(
  req: Request,
  res: Response
): Promise<void> {
  const query = searchCustomersQuerySchema.parse(req.query);
  const result = await searchCustomers(query);
  res.status(200).json(result);
}

export async function getCustomerProfileHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const profile = await getCustomerProfile(id);
  res.status(200).json(profile);
}

export async function updateCustomerHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);

  if (
    typeof req.body === 'object' &&
    req.body !== null &&
    'customerCode' in req.body
  ) {
    throw new BadRequestError('customerCode is permanent and cannot be modified');
  }

  const input = updateCustomerSchema.parse(req.body);
  const customer = await updateCustomer(id, input, req.user.id, req.ip);
  res.status(200).json({ customer });
}

export async function archiveCustomerHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const customer = await setCustomerArchiveState(id, true, req.user.id, req.ip);
  res.status(200).json({ customer });
}

export async function restoreCustomerHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const customer = await setCustomerArchiveState(id, false, req.user.id, req.ip);
  res.status(200).json({ customer });
}

export async function createCustomerNoteHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const input = createCustomerNoteSchema.parse(req.body);
  const note = await createCustomerNote(id, input, req.user.id);
  res.status(201).json({ note });
}

export async function updateCustomerNoteHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id, noteId } = customerNoteParamsSchema.parse(req.params);
  const input = updateCustomerNoteSchema.parse(req.body);
  const note = await updateCustomerNote(id, noteId, input);
  res.status(200).json({ note });
}

export async function deleteCustomerNoteHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id, noteId } = customerNoteParamsSchema.parse(req.params);
  await deleteCustomerNote(id, noteId);
  res.status(200).json({ message: 'Note deleted' });
}

export async function createCustomerVisitHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const input = createCustomerVisitSchema.parse(req.body);
  const visit = await createCustomerVisit(id, input, req.user.id);
  res.status(201).json({ visit });
}
