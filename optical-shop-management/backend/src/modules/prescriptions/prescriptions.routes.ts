import { Role } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  createPrescriptionHandler,
  getPrescriptionHandler,
  listUpcomingReviewsHandler,
  updatePrescriptionHandler,
} from './prescriptions.controller.js';

export const prescriptionsRouter = Router();

prescriptionsRouter.use(requireAuth);

prescriptionsRouter.get(
  '/upcoming-reviews',
  asyncHandler(listUpcomingReviewsHandler)
);
prescriptionsRouter.post('/', asyncHandler(createPrescriptionHandler));
prescriptionsRouter.get('/:id', asyncHandler(getPrescriptionHandler));
prescriptionsRouter.patch(
  '/:id',
  requireRole(Role.OWNER, Role.OPTOMETRIST),
  asyncHandler(updatePrescriptionHandler)
);
