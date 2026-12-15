import type { Request, Response } from 'express';
import path from 'node:path';
import { localStorageService } from '../../services/storage/local.storage.js';
import { NotFoundError, UnauthorizedError } from '../../utils/errors.js';
import { updateSettingsSchema } from './settings.schema.js';
import {
  getShopBranding,
  getShopSettings,
  updateShopSettings,
} from './settings.service.js';

export async function getShopBrandingHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const branding = await getShopBranding(req.user.shopId);
  res.status(200).json(branding);
}

export async function getSettingsHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const settings = await getShopSettings(req.user.shopId);
  res.status(200).json({ settings });
}

export async function updateSettingsHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const input = updateSettingsSchema.parse(req.body);
  const settings = await updateShopSettings(
    input,
    req.user.shopId,
    req.user.id,
    req.ip
  );
  res.status(200).json({ settings });
}

export async function getShopLogoHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const settings = await getShopSettings(req.user.shopId);
  if (!settings.logoKey) {
    throw new NotFoundError('No shop logo uploaded');
  }

  const ext = path.extname(settings.logoKey).toLowerCase();
  const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';
  const stream = await localStorageService.openReadStream(settings.logoKey);

  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  stream.pipe(res);
}
