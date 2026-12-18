import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { counterQueryKeys, fetchCounterContext } from '@/services/counter';

export function useShopInfo() {
  const { isAuthenticated } = useAuth();

  return useQuery({
    queryKey: counterQueryKeys.context,
    queryFn: fetchCounterContext,
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
    select: (data) => data.shop,
  });
}
