import { Role } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  createAttachmentHandler,
  deleteAttachmentHandler,
  getAttachmentFileHandler,
} from './attachments.controller.js';
import { attachmentUploadMiddleware } from './attachments.upload.js';

export const attachmentsRouter = Router();

attachmentsRouter.use(requireAuth);

attachmentsRouter.post(
  '/',
  attachmentUploadMiddleware,
  asyncHandler(createAttachmentHandler)
);
attachmentsRouter.get('/:id/file', asyncHandler(getAttachmentFileHandler));
attachmentsRouter.delete(
  '/:id',
  requireRole(Role.OWNER, Role.OPTOMETRIST),
  asyncHandler(deleteAttachmentHandler)
);
