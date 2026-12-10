import type { Request, Response } from 'express';
import { getDashboardStats } from './dashboard.service.js';

export async function getDashboardStatsHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const stats = await getDashboardStats();
  res.status(200).json(stats);
}
