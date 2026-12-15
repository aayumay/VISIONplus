import type { Request, Response } from 'express';
import { uuidParamSchema } from '../../utils/validation.js';
import {
  createColorSchema,
  createMasterItemSchema,
  createPowerSchema,
  deleteQuerySchema,
  generatePowersSchema,
  listColorsQuerySchema,
  listCompaniesQuerySchema,
  listMasterItemsQuerySchema,
  listPowersQuerySchema,
  purgeFinishedQuerySchema,
  updateColorSchema,
  updateMasterItemSchema,
  updatePowerSchema,
} from './masters.schema.js';
import {
  createColor,
  createMasterItem,
  createPower,
  deleteColor,
  deleteMasterItem,
  deletePower,
  generatePowersRange,
  listColors,
  listMasterCompanies,
  listMasterItems,
  listPowers,
  purgeFinishedMasterItems,
  updateColor,
  updateMasterItem,
  updatePower,
} from './masters.service.js';

export async function listMasterItemsHandler(
  req: Request,
  res: Response
): Promise<void> {
  const query = listMasterItemsQuerySchema.parse(req.query);
  const result = await listMasterItems(query);
  res.status(200).json(result);
}

export async function listMasterCompaniesHandler(
  req: Request,
  res: Response
): Promise<void> {
  const query = listCompaniesQuerySchema.parse(req.query);
  const result = await listMasterCompanies(query);
  res.status(200).json(result);
}

export async function createMasterItemHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = createMasterItemSchema.parse(req.body);
  const item = await createMasterItem(input);
  res.status(201).json({ item });
}

export async function updateMasterItemHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const input = updateMasterItemSchema.parse(req.body);
  const item = await updateMasterItem(id, input);
  res.status(200).json({ item });
}

export async function deleteMasterItemHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const { permanent } = deleteQuerySchema.parse(req.query);
  const result = await deleteMasterItem(id, permanent);
  res.status(200).json(result);
}

export async function purgeFinishedMasterItemsHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { itemType } = purgeFinishedQuerySchema.parse(req.query);
  const result = await purgeFinishedMasterItems(itemType);
  res.status(200).json(result);
}

export async function listColorsHandler(
  req: Request,
  res: Response
): Promise<void> {
  const query = listColorsQuerySchema.parse(req.query);
  const result = await listColors(query);
  res.status(200).json(result);
}

export async function createColorHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = createColorSchema.parse(req.body);
  const color = await createColor(input);
  res.status(201).json({ color });
}

export async function updateColorHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const input = updateColorSchema.parse(req.body);
  const color = await updateColor(id, input);
  res.status(200).json({ color });
}

export async function deleteColorHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const { permanent } = deleteQuerySchema.parse(req.query);
  const result = await deleteColor(id, permanent);
  res.status(200).json(result);
}

export async function listPowersHandler(
  req: Request,
  res: Response
): Promise<void> {
  const query = listPowersQuerySchema.parse(req.query);
  const result = await listPowers(query);
  res.status(200).json(result);
}

export async function createPowerHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = createPowerSchema.parse(req.body);
  const power = await createPower(input);
  res.status(201).json({ power });
}

export async function updatePowerHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const input = updatePowerSchema.parse(req.body);
  const power = await updatePower(id, input);
  res.status(200).json({ power });
}

export async function deletePowerHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const { permanent } = deleteQuerySchema.parse(req.query);
  const result = await deletePower(id, permanent);
  res.status(200).json(result);
}

export async function generatePowersHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = generatePowersSchema.parse(req.body);
  const result = await generatePowersRange(input);
  res.status(201).json(result);
}
