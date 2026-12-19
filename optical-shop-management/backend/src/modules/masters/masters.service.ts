import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import type {
  CreateColorInput,
  CreateMasterItemInput,
  CreatePowerInput,
  GeneratePowersInput,
  ListColorsQuery,
  ListCompaniesQuery,
  ListMasterItemsQuery,
  ListPowersQuery,
  NameMasterItemType,
  UpdateColorInput,
  UpdateMasterItemInput,
  UpdatePowerInput,
} from './masters.schema.js';
import {
  serializeColorMaster,
  serializeMasterItem,
  serializePowerMaster,
} from './masters.serializer.js';

const DEFAULT_COLORS = [
  'WHITE',
  'GREEN',
  'BLUE',
  'MAGENTA',
  'GREY',
  'BROWN',
  'PHOTO GREY',
  'BLACK',
] as const;

export function formatPowerLabel(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Object.is(rounded, -0) || rounded === 0) {
    return '0.00';
  }
  return rounded > 0 ? `+${rounded.toFixed(2)}` : rounded.toFixed(2);
}

function buildDefaultPowers(shopId: string) {
  const records: Array<{
    shopId: string;
    label: string;
    numericValue: number;
    powerType: string;
  }> = [];
  for (let step = -24; step <= 16; step += 1) {
    const numericValue = step / 4;
    records.push({
      shopId,
      label: formatPowerLabel(numericValue),
      numericValue,
      powerType: 'SPH',
    });
  }
  return records;
}

export async function ensureMasterDefaultsSeeded(
  shopId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> {
  const [colorCount, powerCount] = await Promise.all([
    db.colorMaster.count({ where: { shopId } }),
    db.powerMaster.count({ where: { shopId } }),
  ]);

  if (colorCount === 0) {
    await db.colorMaster.createMany({
      data: DEFAULT_COLORS.map((name) => ({ shopId, name })),
      skipDuplicates: true,
    });
  }

  if (powerCount === 0) {
    await db.powerMaster.createMany({
      data: buildDefaultPowers(shopId),
      skipDuplicates: true,
    });
  }
}

export async function ensureMasterDefaultsSeededForAllShops(): Promise<void> {
  const shops = await prisma.shop.findMany({
    select: { id: true },
  });
  for (const shop of shops) {
    await ensureMasterDefaultsSeeded(shop.id);
  }
}

export async function listMasterItems(
  query: ListMasterItemsQuery,
  shopId: string
) {
  const conditions: Prisma.NameMasterItemWhereInput[] = [{ shopId }];

  if (query.onlyFinished) {
    conditions.push({ isActive: false });
  } else if (!query.includeFinished) {
    conditions.push({ isActive: true });
  }

  if (query.itemType) {
    conditions.push({ itemType: query.itemType });
  }

  if (query.companyName) {
    conditions.push({
      companyName: { equals: query.companyName, mode: 'insensitive' },
    });
  }

  if (query.startsWith) {
    conditions.push({
      OR: [
        { name: { startsWith: query.startsWith, mode: 'insensitive' } },
        { companyName: { startsWith: query.startsWith, mode: 'insensitive' } },
      ],
    });
  }

  if (query.search) {
    conditions.push({
      OR: [
        { name: { contains: query.search, mode: 'insensitive' } },
        { companyName: { contains: query.search, mode: 'insensitive' } },
        { defaultColor: { contains: query.search, mode: 'insensitive' } },
      ],
    });
  }

  const where: Prisma.NameMasterItemWhereInput = { AND: conditions };

  const [rows, activeFrames, activeLenses, finishedFrames, finishedLenses] =
    await Promise.all([
      prisma.nameMasterItem.findMany({ where }),
      prisma.nameMasterItem.count({
        where: { shopId, itemType: 'FRAME', isActive: true },
      }),
      prisma.nameMasterItem.count({
        where: { shopId, itemType: 'LENS', isActive: true },
      }),
      prisma.nameMasterItem.count({
        where: { shopId, itemType: 'FRAME', isActive: false },
      }),
      prisma.nameMasterItem.count({
        where: { shopId, itemType: 'LENS', isActive: false },
      }),
    ]);

  const prefix = (query.startsWith || query.search).trim().toLowerCase();

  rows.sort((a, b) => {
    if (prefix) {
      const aStarts =
        a.name.toLowerCase().startsWith(prefix) ||
        (a.companyName?.toLowerCase().startsWith(prefix) ?? false);
      const bStarts =
        b.name.toLowerCase().startsWith(prefix) ||
        (b.companyName?.toLowerCase().startsWith(prefix) ?? false);
      if (aStarts !== bStarts) {
        return aStarts ? -1 : 1;
      }
    }

    if (a.usageCount !== b.usageCount) {
      return b.usageCount - a.usageCount;
    }

    const nameCmp = a.name.localeCompare(b.name, undefined, {
      sensitivity: 'base',
    });
    if (nameCmp !== 0) {
      return nameCmp;
    }

    return (a.companyName ?? '').localeCompare(b.companyName ?? '', undefined, {
      sensitivity: 'base',
    });
  });

  return {
    items: rows.map(serializeMasterItem),
    counts: {
      activeFrames,
      activeLenses,
      finishedFrames,
      finishedLenses,
    },
  };
}

export async function listMasterCompanies(
  query: ListCompaniesQuery,
  shopId: string
) {
  const rows = await prisma.nameMasterItem.findMany({
    where: {
      shopId,
      ...(query.itemType ? { itemType: query.itemType } : {}),
      companyName: { not: null },
    },
    select: { companyName: true },
    distinct: ['companyName'],
  });

  const seen = new Map<string, string>();
  for (const row of rows) {
    const trimmed = row.companyName?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, trimmed);
    }
  }

  const companies = Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );

  return { companies };
}

export async function createMasterItem(
  input: CreateMasterItemInput,
  shopId: string
) {
  const isActive = input.stockQty === null || input.stockQty > 0;

  const created = await prisma.nameMasterItem.create({
    data: {
      shopId,
      itemType: input.itemType,
      companyName: input.companyName,
      name: input.name,
      stockQty: input.stockQty,
      defaultColor: input.defaultColor,
      hsnSac: input.hsnSac,
      salePrice:
        input.salePrice !== null
          ? new Prisma.Decimal(input.salePrice.toFixed(2))
          : null,
      defaultDiscount: new Prisma.Decimal(input.defaultDiscount.toFixed(2)),
      taxRate: new Prisma.Decimal(input.taxRate.toFixed(2)),
      isActive,
    },
  });

  return serializeMasterItem(created);
}

export async function updateMasterItem(
  id: string,
  input: UpdateMasterItemInput,
  shopId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.nameMasterItem.findFirst({
      where: { id, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Master item not found');
    }

    let nextIsActive = input.isActive;
    if (input.stockQty !== undefined) {
      if (input.stockQty === null || input.stockQty > 0) {
        nextIsActive = true;
      } else {
        nextIsActive = false;
      }
    }

    const updated = await tx.nameMasterItem.update({
      where: { id },
      data: {
        ...(input.itemType !== undefined ? { itemType: input.itemType } : {}),
        ...(input.companyName !== undefined
          ? { companyName: input.companyName }
          : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.stockQty !== undefined ? { stockQty: input.stockQty } : {}),
        ...(input.defaultColor !== undefined
          ? { defaultColor: input.defaultColor }
          : {}),
        ...(input.hsnSac !== undefined ? { hsnSac: input.hsnSac } : {}),
        ...(input.salePrice !== undefined
          ? {
              salePrice:
                input.salePrice !== null
                  ? new Prisma.Decimal(input.salePrice.toFixed(2))
                  : null,
            }
          : {}),
        ...(input.defaultDiscount !== undefined
          ? {
              defaultDiscount: new Prisma.Decimal(
                input.defaultDiscount.toFixed(2)
              ),
            }
          : {}),
        ...(input.taxRate !== undefined
          ? { taxRate: new Prisma.Decimal(input.taxRate.toFixed(2)) }
          : {}),
        ...(nextIsActive !== undefined ? { isActive: nextIsActive } : {}),
      },
    });

    return serializeMasterItem(updated);
  });
}

export async function deleteMasterItem(
  id: string,
  permanent: boolean,
  shopId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.nameMasterItem.findFirst({
      where: { id, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Master item not found');
    }

    if (permanent) {
      await tx.nameMasterItem.delete({ where: { id } });
      return { deleted: true, permanent: true, id };
    }

    const updated = await tx.nameMasterItem.update({
      where: { id },
      data: { isActive: false },
    });

    return {
      deleted: true,
      permanent: false,
      item: serializeMasterItem(updated),
    };
  });
}

export async function purgeFinishedMasterItems(
  itemType: NameMasterItemType | undefined,
  shopId: string
) {
  const result = await prisma.nameMasterItem.deleteMany({
    where: {
      shopId,
      isActive: false,
      ...(itemType ? { itemType } : {}),
    },
  });

  return { purgedCount: result.count };
}

export async function listColors(query: ListColorsQuery, shopId: string) {
  const conditions: Prisma.ColorMasterWhereInput[] = [{ shopId }];

  if (!query.includeInactive) {
    conditions.push({ isActive: true });
  }

  if (query.startsWith) {
    conditions.push({
      name: { startsWith: query.startsWith, mode: 'insensitive' },
    });
  }

  if (query.search) {
    conditions.push({
      name: { contains: query.search, mode: 'insensitive' },
    });
  }

  const rows = await prisma.colorMaster.findMany({
    where: { AND: conditions },
  });

  const prefix = (query.startsWith || query.search).trim().toLowerCase();

  rows.sort((a, b) => {
    if (prefix) {
      const aStarts = a.name.toLowerCase().startsWith(prefix);
      const bStarts = b.name.toLowerCase().startsWith(prefix);
      if (aStarts !== bStarts) {
        return aStarts ? -1 : 1;
      }
    }

    if (a.usageCount !== b.usageCount) {
      return b.usageCount - a.usageCount;
    }

    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  return { colors: rows.map(serializeColorMaster) };
}

export async function createColor(input: CreateColorInput, shopId: string) {
  const existing = await prisma.colorMaster.findFirst({
    where: { shopId, name: { equals: input.name, mode: 'insensitive' } },
  });

  if (existing) {
    if (existing.isActive) {
      throw new ConflictError(`Color "${existing.name}" already exists`);
    }

    const reactivated = await prisma.colorMaster.update({
      where: { id: existing.id },
      data: { name: input.name, isActive: true },
    });

    return serializeColorMaster(reactivated);
  }

  const created = await prisma.colorMaster.create({
    data: { shopId, name: input.name },
  });

  return serializeColorMaster(created);
}

export async function updateColor(
  id: string,
  input: UpdateColorInput,
  shopId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.colorMaster.findFirst({
      where: { id, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Color not found');
    }

    if (input.name !== undefined) {
      const duplicate = await tx.colorMaster.findFirst({
        where: {
          shopId,
          id: { not: id },
          name: { equals: input.name, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictError(`Color "${duplicate.name}" already exists`);
      }
    }

    const updated = await tx.colorMaster.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    return serializeColorMaster(updated);
  });
}

export async function deleteColor(
  id: string,
  permanent: boolean,
  shopId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.colorMaster.findFirst({
      where: { id, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Color not found');
    }

    if (permanent) {
      await tx.colorMaster.delete({ where: { id } });
      return { deleted: true, permanent: true, id };
    }

    const updated = await tx.colorMaster.update({
      where: { id },
      data: { isActive: false },
    });

    return {
      deleted: true,
      permanent: false,
      color: serializeColorMaster(updated),
    };
  });
}

export async function listPowers(query: ListPowersQuery, shopId: string) {
  const conditions: Prisma.PowerMasterWhereInput[] = [{ shopId }];

  if (!query.includeInactive) {
    conditions.push({ isActive: true });
  }

  if (query.powerType) {
    conditions.push({ powerType: query.powerType });
  }

  if (query.sign === 'plano') {
    conditions.push({ numericValue: 0 });
  } else if (query.sign === 'minus') {
    conditions.push({ numericValue: { lt: 0 } });
  } else if (query.sign === 'plus') {
    conditions.push({ numericValue: { gt: 0 } });
  }

  if (query.startsWith) {
    conditions.push({
      label: { startsWith: query.startsWith, mode: 'insensitive' },
    });
  }

  if (query.search) {
    conditions.push({
      label: { contains: query.search, mode: 'insensitive' },
    });
  }

  const rows = await prisma.powerMaster.findMany({
    where: { AND: conditions },
  });

  const prefix = (query.startsWith || query.search).trim().toLowerCase();

  rows.sort((a, b) => {
    if (prefix) {
      const aStarts = a.label.toLowerCase().startsWith(prefix);
      const bStarts = b.label.toLowerCase().startsWith(prefix);
      if (aStarts !== bStarts) {
        return aStarts ? -1 : 1;
      }
    }

    if (a.usageCount !== b.usageCount) {
      return b.usageCount - a.usageCount;
    }

    return a.numericValue - b.numericValue;
  });

  return { powers: rows.map(serializePowerMaster) };
}

export async function createPower(input: CreatePowerInput, shopId: string) {
  const numericSource =
    input.numericValue !== undefined ? input.numericValue : Number(input.label);
  const numericValue = Math.round(numericSource * 100) / 100;
  const label = formatPowerLabel(numericValue);

  const existing = await prisma.powerMaster.findUnique({
    where: { shopId_label: { shopId, label } },
  });
  if (existing) {
    if (existing.isActive) {
      throw new ConflictError(`Power "${existing.label}" already exists`);
    }

    const reactivated = await prisma.powerMaster.update({
      where: { id: existing.id },
      data: {
        numericValue,
        powerType: input.powerType,
        isActive: true,
      },
    });

    return serializePowerMaster(reactivated);
  }

  const created = await prisma.powerMaster.create({
    data: {
      shopId,
      label,
      numericValue,
      powerType: input.powerType,
    },
  });

  return serializePowerMaster(created);
}

export async function updatePower(
  id: string,
  input: UpdatePowerInput,
  shopId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.powerMaster.findFirst({
      where: { id, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Power not found');
    }

    let nextNumericValue = existing.numericValue;
    let nextLabel = existing.label;

    if (input.numericValue !== undefined) {
      nextNumericValue = Math.round(input.numericValue * 100) / 100;
      nextLabel = formatPowerLabel(nextNumericValue);
    } else if (input.label !== undefined) {
      const parsed = Number(input.label);
      if (Number.isFinite(parsed)) {
        nextNumericValue = Math.round(parsed * 100) / 100;
        nextLabel = formatPowerLabel(nextNumericValue);
      } else {
        nextLabel = input.label;
      }
    }

    if (nextLabel !== existing.label) {
      const duplicate = await tx.powerMaster.findUnique({
        where: { shopId_label: { shopId, label: nextLabel } },
      });
      if (duplicate && duplicate.id !== id) {
        throw new ConflictError(`Power "${nextLabel}" already exists`);
      }
    }

    const updated = await tx.powerMaster.update({
      where: { id },
      data: {
        label: nextLabel,
        numericValue: nextNumericValue,
        ...(input.powerType !== undefined ? { powerType: input.powerType } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    return serializePowerMaster(updated);
  });
}

export async function deletePower(
  id: string,
  permanent: boolean,
  shopId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.powerMaster.findFirst({
      where: { id, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Power not found');
    }

    if (permanent) {
      await tx.powerMaster.delete({ where: { id } });
      return { deleted: true, permanent: true, id };
    }

    const updated = await tx.powerMaster.update({
      where: { id },
      data: { isActive: false },
    });

    return {
      deleted: true,
      permanent: false,
      power: serializePowerMaster(updated),
    };
  });
}

export async function generatePowersRange(
  input: GeneratePowersInput,
  shopId: string
) {
  const fromM = Math.round(input.from * 1000);
  const toM = Math.round(input.to * 1000);
  const stepM = Math.round(input.step * 1000);

  const items: Array<{
    shopId: string;
    label: string;
    numericValue: number;
    powerType: string;
  }> = [];
  for (let cur = fromM; cur <= toM; cur += stepM) {
    const numericValue = Math.round((cur / 1000) * 100) / 100;
    items.push({
      shopId,
      label: formatPowerLabel(numericValue),
      numericValue,
      powerType: input.powerType,
    });
  }

  const labels = items.map((i) => i.label);

  const createdCount = await prisma.$transaction(async (tx) => {
    await tx.powerMaster.updateMany({
      where: {
        shopId,
        label: { in: labels },
        isActive: false,
      },
      data: {
        isActive: true,
      },
    });

    const res = await tx.powerMaster.createMany({
      data: items,
      skipDuplicates: true,
    });

    return res.count;
  });

  return {
    createdCount,
    totalInRange: items.length,
  };
}
