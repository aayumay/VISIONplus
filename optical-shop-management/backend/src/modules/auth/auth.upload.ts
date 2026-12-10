import path from 'node:path';
import multer from 'multer';
import { BadRequestError } from '../../utils/errors.js';

const MAX_LOGO_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_LOGO_EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

export const shopLogoUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_LOGO_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ALLOWED_LOGO_EXTENSIONS[file.mimetype];
    if (!allowed) {
      cb(
        new BadRequestError(
          'Shop logo must be a JPG or PNG image.'
        )
      );
      return;
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(ext)) {
      cb(
        new BadRequestError(
          `Logo extension "${ext || 'none'}" does not match MIME type ${file.mimetype}`
        )
      );
      return;
    }

    cb(null, true);
  },
}).single('logo');
