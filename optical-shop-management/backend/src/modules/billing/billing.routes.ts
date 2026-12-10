import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth } from '../auth/auth.middleware.js';
import {
  cancelInvoiceHandler,
  createInvoiceHandler,
  getInvoiceHandler,
  listInvoicesHandler,
  recordPaymentHandler,
} from './billing.controller.js';

export const billingRouter = Router();

billingRouter.use(requireAuth);

billingRouter.get('/', asyncHandler(listInvoicesHandler));
billingRouter.post('/', asyncHandler(createInvoiceHandler));
billingRouter.get('/:id', asyncHandler(getInvoiceHandler));
billingRouter.post('/:id/payments', asyncHandler(recordPaymentHandler));
billingRouter.patch('/:id/cancel', asyncHandler(cancelInvoiceHandler));
