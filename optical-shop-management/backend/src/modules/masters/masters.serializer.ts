import type { ColorMaster, NameMasterItem, PowerMaster, Prisma } from '@prisma/client';

function decimalToNumberOrNull(value: Prisma.Decimal | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return Number(value.toFixed(2));
}

export function serializeMasterItem(item: NameMasterItem) {
  return {
    id: item.id,
    itemType: item.itemType,
    companyName: item.companyName,
    name: item.name,
    stockQty: item.stockQty,
    defaultColor: item.defaultColor,
    hsnSac: item.hsnSac,
    salePrice: decimalToNumberOrNull(item.salePrice),
    defaultDiscount: decimalToNumberOrNull(item.defaultDiscount) ?? 0,
    taxRate: decimalToNumberOrNull(item.taxRate) ?? 0,
    usageCount: item.usageCount,
    isActive: item.isActive,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function serializeColorMaster(color: ColorMaster) {
  return {
    id: color.id,
    name: color.name,
    usageCount: color.usageCount,
    isActive: color.isActive,
    createdAt: color.createdAt.toISOString(),
    updatedAt: color.updatedAt.toISOString(),
  };
}

export function serializePowerMaster(power: PowerMaster) {
  return {
    id: power.id,
    label: power.label,
    numericValue: power.numericValue,
    powerType: power.powerType,
    usageCount: power.usageCount,
    isActive: power.isActive,
    createdAt: power.createdAt.toISOString(),
    updatedAt: power.updatedAt.toISOString(),
  };
}
