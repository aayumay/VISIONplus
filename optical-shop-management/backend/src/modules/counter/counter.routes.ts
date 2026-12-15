import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth } from '../auth/auth.middleware.js';
import {
  checkoutCounterHandler,
  getCounterContextHandler,
  lookupCounterCustomersHandler,
} from './counter.controller.js';

export const counterRouter = Router();

counterRouter.use(requireAuth);

counterRouter.get('/context', asyncHandler(getCounterContextHandler));
counterRouter.get('/lookup', asyncHandler(lookupCounterCustomersHandler));
counterRouter.post('/checkout', asyncHandler(checkoutCounterHandler));
