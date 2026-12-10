import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

export const DEFAULT_DOCUMENT_TITLE = 'Optical Shop Management';
export const SHOP_BRANDING_QUERY_KEY = ['settings', 'branding'] as const;

export interface ShopBrandingResponse {
  shopName: string | null;
}

export function useShopBranding() {
  const { isAuthenticated } = useAuth();

  return useQuery({
    queryKey: SHOP_BRANDING_QUERY_KEY,
    queryFn: async () => {
      const response = await api.get<ShopBrandingResponse>('/settings/branding');
      return response.data;
    },
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });
}
