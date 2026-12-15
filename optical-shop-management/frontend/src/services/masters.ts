import type { ComboboxOption } from '@/components/masters/SmartAlphabetCombobox';
import { api } from '@/services/api';
import type {
  ColorMaster,
  NameMasterItem,
  NameMasterItemType,
  NameMasterItemsResponse,
  PowerMaster,
  PowerMasterType,
} from '@/types/api';

export const masterQueryKeys = {
  all: ['masters'] as const,
  items: (params?: {
    itemType?: NameMasterItemType;
    includeFinished?: boolean;
    onlyFinished?: boolean;
    search?: string;
    startsWith?: string;
  }) => ['masters', 'items', params ?? {}] as const,
  companies: (itemType?: NameMasterItemType) =>
    ['masters', 'companies', itemType ?? 'ALL'] as const,
  colors: (params?: { search?: string; startsWith?: string }) =>
    ['masters', 'colors', params ?? {}] as const,
  powers: (params?: {
    powerType?: PowerMasterType;
    sign?: string;
    search?: string;
  }) => ['masters', 'powers', params ?? {}] as const,
};

export async function fetchMasterItems(params?: {
  itemType?: NameMasterItemType;
  search?: string;
  startsWith?: string;
  companyName?: string;
  includeFinished?: boolean;
  onlyFinished?: boolean;
}): Promise<NameMasterItemsResponse> {
  const response = await api.get<NameMasterItemsResponse>('/masters/items', {
    params: {
      ...(params?.itemType ? { itemType: params.itemType } : {}),
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.startsWith ? { startsWith: params.startsWith } : {}),
      ...(params?.companyName ? { companyName: params.companyName } : {}),
      ...(params?.includeFinished !== undefined
        ? { includeFinished: String(params.includeFinished) }
        : {}),
      ...(params?.onlyFinished !== undefined
        ? { onlyFinished: String(params.onlyFinished) }
        : {}),
    },
  });
  return response.data;
}

export async function fetchMasterCompanies(
  itemType?: NameMasterItemType
): Promise<string[]> {
  const response = await api.get<{ companies: string[] }>('/masters/companies', {
    params: itemType ? { itemType } : undefined,
  });
  return response.data.companies;
}

export async function createMasterItem(payload: {
  itemType: NameMasterItemType;
  companyName?: string | null;
  name: string;
  stockQty?: number | null;
  defaultColor?: string | null;
  hsnSac?: string | null;
  salePrice?: number | null;
  defaultDiscount?: number;
  taxRate?: number;
}): Promise<NameMasterItem> {
  const response = await api.post<{ item: NameMasterItem }>(
    '/masters/items',
    payload
  );
  return response.data.item;
}

export async function updateMasterItem(
  id: string,
  payload: Partial<{
    itemType: NameMasterItemType;
    companyName: string | null;
    name: string;
    stockQty: number | null;
    defaultColor: string | null;
    hsnSac: string | null;
    salePrice: number | null;
    defaultDiscount: number;
    taxRate: number;
    isActive: boolean;
  }>
): Promise<NameMasterItem> {
  const response = await api.patch<{ item: NameMasterItem }>(
    `/masters/items/${id}`,
    payload
  );
  return response.data.item;
}

export async function deleteMasterItem(
  id: string,
  permanent = true
): Promise<void> {
  await api.delete(`/masters/items/${id}`, {
    params: { permanent: String(permanent) },
  });
}

export async function purgeFinishedMasterItems(
  itemType?: NameMasterItemType
): Promise<{ purgedCount: number }> {
  const response = await api.delete<{ purgedCount: number }>(
    '/masters/items/purge-finished',
    {
      params: itemType ? { itemType } : undefined,
    }
  );
  return response.data;
}

export async function fetchMasterColors(params?: {
  search?: string;
  startsWith?: string;
}): Promise<ColorMaster[]> {
  const response = await api.get<{ colors: ColorMaster[] }>('/masters/colors', {
    params: {
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.startsWith ? { startsWith: params.startsWith } : {}),
    },
  });
  return response.data.colors;
}

export async function createMasterColor(name: string): Promise<ColorMaster> {
  const response = await api.post<{ color: ColorMaster }>('/masters/colors', {
    name,
  });
  return response.data.color;
}

export async function updateMasterColor(
  id: string,
  payload: { name?: string; isActive?: boolean }
): Promise<ColorMaster> {
  const response = await api.patch<{ color: ColorMaster }>(
    `/masters/colors/${id}`,
    payload
  );
  return response.data.color;
}

export async function deleteMasterColor(
  id: string,
  permanent = true
): Promise<void> {
  await api.delete(`/masters/colors/${id}`, {
    params: { permanent: String(permanent) },
  });
}

export async function fetchMasterPowers(params?: {
  powerType?: PowerMasterType;
  sign?: 'all' | 'plano' | 'minus' | 'plus';
  search?: string;
}): Promise<PowerMaster[]> {
  const response = await api.get<{ powers: PowerMaster[] }>('/masters/powers', {
    params: {
      ...(params?.powerType ? { powerType: params.powerType } : {}),
      ...(params?.sign ? { sign: params.sign } : {}),
      ...(params?.search ? { search: params.search } : {}),
    },
  });
  return response.data.powers;
}

export async function createMasterPower(payload: {
  numericValue?: number;
  label?: string;
  powerType: PowerMasterType;
}): Promise<PowerMaster> {
  const response = await api.post<{ power: PowerMaster }>(
    '/masters/powers',
    payload
  );
  return response.data.power;
}

export async function updateMasterPower(
  id: string,
  payload: {
    numericValue?: number;
    label?: string;
    powerType?: PowerMasterType;
    isActive?: boolean;
  }
): Promise<PowerMaster> {
  const response = await api.patch<{ power: PowerMaster }>(
    `/masters/powers/${id}`,
    payload
  );
  return response.data.power;
}

export async function deleteMasterPower(
  id: string,
  permanent = true
): Promise<void> {
  await api.delete(`/masters/powers/${id}`, {
    params: { permanent: String(permanent) },
  });
}

export async function generateMasterPowers(payload: {
  from: number;
  to: number;
  step: number;
  powerType: PowerMasterType;
}): Promise<{ createdCount: number; totalInRange: number }> {
  const response = await api.post<{
    createdCount: number;
    totalInRange: number;
  }>('/masters/powers/generate', payload);
  return response.data;
}

export function formatMasterItemDescription(item: NameMasterItem): string {
  const title =
    item.companyName &&
    !item.name.toLowerCase().includes(item.companyName.toLowerCase())
      ? `${item.companyName} ${item.name}`
      : item.name;
  return item.defaultColor ? `${title}\n${item.defaultColor}` : title;
}

export function masterItemToComboboxOption(
  item: NameMasterItem,
  showTypePill = false
): ComboboxOption {
  return {
    id: item.id,
    label: item.name,
    value: item.name,
    companyName: item.companyName,
    itemType: showTypePill ? item.itemType : null,
    price: item.salePrice,
    stockQty: item.stockQty,
    usageCount: item.usageCount,
    meta: item.defaultColor,
    raw: item,
  };
}

export function colorToComboboxOption(color: ColorMaster): ComboboxOption {
  return {
    id: color.id,
    label: color.name,
    value: color.name,
    usageCount: color.usageCount,
    raw: color,
  };
}

export function powerToComboboxOption(power: PowerMaster): ComboboxOption {
  return {
    id: power.id,
    label: power.label,
    value: power.label,
    meta: power.powerType,
    usageCount: power.usageCount,
    raw: power,
  };
}
