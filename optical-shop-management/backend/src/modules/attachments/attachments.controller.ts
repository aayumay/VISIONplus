import type { Request, Response } from 'express';
import { BadRequestError, UnauthorizedError } from '../../utils/errors.js';
import { uuidParamSchema } from '../../utils/validation.js';
import {
  createAttachmentBodySchema,
  getAttachmentFileQuerySchema,
} from './attachments.schema.js';
import {
  createAttachment,
  deleteAttachment,
  getAttachmentForDownload,
} from './attachments.service.js';

export async function createAttachmentHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  if (!req.file) {
    throw new BadRequestError('Attachment file is required (field name: "file")');
  }

  const body = createAttachmentBodySchema.parse(req.body);
  const attachment = await createAttachment({
    customerId: body.customerId,
    prescriptionId: body.prescriptionId,
    category: body.category,
    notes: body.notes,
    file: req.file,
    shopId: req.user.shopId,
    actorId: req.user.id,
    ipAddress: req.ip,
  });

  res.status(201).json({ attachment });
}

export async function getAttachmentFileHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  const query = getAttachmentFileQuerySchema.parse(req.query);
  const { attachment, stream } = await getAttachmentForDownload(
    id,
    req.user.shopId
  );

  const disposition = query.download ? 'attachment' : 'inline';
  const safeFileName = attachment.fileName.replace(/["\r\n]/g, '_');

  res.setHeader('Content-Type', attachment.mimeType);
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${safeFileName}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');

  stream.on('error', (err) => {
    const code = (err as NodeJS.ErrnoException).code;
    if (!res.headersSent) {
      if (code === 'ENOENT') {
        res.status(404).json({
          error: {
            code: 'NOT_FOUND',
            message: 'Attachment file not found on disk',
          },
        });
      } else {
        res.status(500).json({
          error: {
            code: 'STREAM_ERROR',
            message: 'Failed to read attachment file',
          },
        });
      }
    } else {
      res.destroy(err);
    }
  });

  stream.pipe(res);
}

export async function deleteAttachmentHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const { id } = uuidParamSchema.parse(req.params);
  await deleteAttachment(id, req.user.shopId, req.user.id, req.ip);
  res.status(200).json({ message: 'Attachment deleted' });
}
