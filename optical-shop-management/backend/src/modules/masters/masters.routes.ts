import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth } from '../auth/auth.middleware.js';
import {
  createColorHandler,
  createMasterItemHandler,
  createPowerHandler,
  deleteColorHandler,
  deleteMasterItemHandler,
  deletePowerHandler,
  generatePowersHandler,
  listColorsHandler,
  listMasterCompaniesHandler,
  listMasterItemsHandler,
  listPowersHandler,
  purgeFinishedMasterItemsHandler,
  updateColorHandler,
  updateMasterItemHandler,
  updatePowerHandler,
} from './masters.controller.js';

export const mastersRouter = Router();

mastersRouter.use(requireAuth);

mastersRouter.get('/companies', asyncHandler(listMasterCompaniesHandler));
mastersRouter.get('/items', asyncHandler(listMasterItemsHandler));
mastersRouter.post('/items', asyncHandler(createMasterItemHandler));
mastersRouter.delete('/items/purge-finished', asyncHandler(purgeFinishedMasterItemsHandler));
mastersRouter.patch('/items/:id', asyncHandler(updateMasterItemHandler));
mastersRouter.delete('/items/:id', asyncHandler(deleteMasterItemHandler));

mastersRouter.get('/colors', asyncHandler(listColorsHandler));
mastersRouter.post('/colors', asyncHandler(createColorHandler));
mastersRouter.patch('/colors/:id', asyncHandler(updateColorHandler));
mastersRouter.delete('/colors/:id', asyncHandler(deleteColorHandler));

mastersRouter.get('/powers', asyncHandler(listPowersHandler));
mastersRouter.post('/powers/generate', asyncHandler(generatePowersHandler));
mastersRouter.post('/powers', asyncHandler(createPowerHandler));
mastersRouter.patch('/powers/:id', asyncHandler(updatePowerHandler));
mastersRouter.delete('/powers/:id', asyncHandler(deletePowerHandler));
