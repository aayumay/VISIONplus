import path from 'node:path';
import multer from 'multer';
import { BadRequestError } from '../../utils/errors.js';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const MIME_TO_CANONICAL_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

const ALLOWED_MIME_EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'application/pdf': ['.pdf'],
};

export function sanitizeDisplayFileName(originalName: string): string {
  const baseName = path.basename(originalName);
  const cleaned = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.slice(0, 180) || 'attachment';
}

export function getCanonicalExtensionForMime(mimeType: string): string {
  const ext = MIME_TO_CANONICAL_EXT[mimeType];
  if (!ext) {
    throw new BadRequestError(
      'Unsupported file type. Only JPG, PNG, and PDF files are allowed.'
    );
  }
  return ext;
}

export function hasValidMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') {
    return (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  }

  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === 'application/pdf') {
    return (
      buffer.length >= 5 &&
      buffer.subarray(0, 5).toString('ascii') === '%PDF-'
    );
  }

  return false;
}

export const attachmentUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowedExts = ALLOWED_MIME_EXTENSIONS[file.mimetype];
    if (!allowedExts) {
      cb(
        new BadRequestError(
          'Unsupported file type. Only JPG, PNG, and PDF files are allowed.'
        )
      );
      return;
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExts.includes(ext)) {
      cb(
        new BadRequestError(
          `File extension "${ext || 'none'}" does not match MIME type ${file.mimetype}`
        )
      );
      return;
    }

    cb(null, true);
  },
}).single('file');
