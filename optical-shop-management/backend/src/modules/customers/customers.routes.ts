import { Role } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import { listCustomerInvoicesHandler } from '../billing/billing.controller.js';
import { listCustomerPrescriptionsHandler } from '../prescriptions/prescriptions.controller.js';
import {
  archiveCustomerHandler,
  checkDuplicateHandler,
  createCustomerHandler,
  createCustomerNoteHandler,
  createCustomerVisitHandler,
  deleteCustomerNoteHandler,
  getCustomerProfileHandler,
  listCustomersHandler,
  restoreCustomerHandler,
  searchCustomersHandler,
  updateCustomerHandler,
  updateCustomerNoteHandler,
} from './customers.controller.js';

export const customersRouter = Router();

customersRouter.use(requireAuth);

// Static routes must precede /:id
customersRouter.get('/search', asyncHandler(searchCustomersHandler));
customersRouter.post('/check-duplicate', asyncHandler(checkDuplicateHandler));

customersRouter.get('/', asyncHandler(listCustomersHandler));
customersRouter.post('/', asyncHandler(createCustomerHandler));

customersRouter.get('/:id', asyncHandler(getCustomerProfileHandler));
customersRouter.patch('/:id', asyncHandler(updateCustomerHandler));
customersRouter.post(
  '/:id/archive',
  requireRole(Role.OWNER, Role.OPTOMETRIST),
  asyncHandler(archiveCustomerHandler)
);
customersRouter.post(
  '/:id/restore',
  requireRole(Role.OWNER, Role.OPTOMETRIST),
  asyncHandler(restoreCustomerHandler)
);

customersRouter.get(
  '/:id/prescriptions',
  asyncHandler(listCustomerPrescriptionsHandler)
);

customersRouter.get(
  '/:id/invoices',
  asyncHandler(listCustomerInvoicesHandler)
);

customersRouter.post('/:id/notes', asyncHandler(createCustomerNoteHandler));
customersRouter.patch(
  '/:id/notes/:noteId',
  asyncHandler(updateCustomerNoteHandler)
);
customersRouter.delete(
  '/:id/notes/:noteId',
  asyncHandler(deleteCustomerNoteHandler)
);

customersRouter.post('/:id/visits', asyncHandler(createCustomerVisitHandler));
