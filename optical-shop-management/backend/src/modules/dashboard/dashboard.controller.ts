import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import { getDashboardStats } from './dashboard.service.js';

export async function getDashboardStatsHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) throw new UnauthorizedError();
  const stats = await getDashboardStats(req.user.shopId);
  res.status(200).json(stats);
}
