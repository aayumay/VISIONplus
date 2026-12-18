import { Role } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  getSettingsHandler,
  getShopBrandingHandler,
  getShopLogoHandler,
  updateSettingsHandler,
} from './settings.controller.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/branding', asyncHandler(getShopBrandingHandler));
settingsRouter.get('/logo', asyncHandler(getShopLogoHandler));
settingsRouter.get('/', requireRole(Role.OWNER), asyncHandler(getSettingsHandler));
settingsRouter.patch('/', requireRole(Role.OWNER), asyncHandler(updateSettingsHandler));
settingsRouter.put('/', requireRole(Role.OWNER), asyncHandler(updateSettingsHandler));
