import { Role } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  createStaffHandler,
  listStaffHandler,
  updateStaffHandler,
} from './staff.controller.js';

export const staffRouter = Router();

staffRouter.use(requireAuth, requireRole(Role.OWNER));

staffRouter.get('/', asyncHandler(listStaffHandler));
staffRouter.post('/', asyncHandler(createStaffHandler));
staffRouter.patch('/:id', asyncHandler(updateStaffHandler));
