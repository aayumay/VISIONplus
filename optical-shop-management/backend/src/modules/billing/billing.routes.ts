import { Role } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  cancelInvoiceHandler,
  createInvoiceHandler,
  getInvoiceHandler,
  listInvoicesHandler,
  recordPaymentHandler,
  updateInvoiceHandler,
} from './billing.controller.js';

export const billingRouter = Router();

billingRouter.use(requireAuth);

billingRouter.get('/', asyncHandler(listInvoicesHandler));
billingRouter.post('/', asyncHandler(createInvoiceHandler));
billingRouter.get('/:id', asyncHandler(getInvoiceHandler));
billingRouter.patch(
  '/:id',
  requireRole(Role.OWNER),
  asyncHandler(updateInvoiceHandler)
);
billingRouter.post('/:id/payments', asyncHandler(recordPaymentHandler));
billingRouter.patch('/:id/cancel', asyncHandler(cancelInvoiceHandler));
