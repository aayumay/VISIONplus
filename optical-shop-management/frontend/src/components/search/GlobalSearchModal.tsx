import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, Phone, Search, UserCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebounce } from '@/hooks/useDebounce';
import { api } from '@/services/api';
import type { CustomerSearchResult } from '@/types/api';

interface GlobalSearchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GlobalSearchModal({
  open,
  onOpenChange,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query.trim(), 250);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery('');
    }
  }, [open]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ['customers', 'search', debouncedQuery],
    queryFn: async () => {
      const response = await api.get<{
        query: string;
        customers: CustomerSearchResult[];
      }>('/customers/search', {
        params: { q: debouncedQuery, limit: 12 },
      });
      return response.data.customers;
    },
    enabled: open && debouncedQuery.length > 0,
    staleTime: 10_000,
  });

  const handleSelectCustomer = (customerId: string) => {
    onOpenChange(false);
    navigate(`/customers/${customerId}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl overflow-hidden">
        <DialogHeader className="pb-3">
          <DialogTitle className="flex items-center gap-2">
            <Search className="h-4 w-4 text-[#2A9D8F]" />
            Quick Customer Lookup
          </DialogTitle>
          <DialogDescription>
            Search by customer name, phone number, or permanent code (e.g. CUS-0001).
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 pt-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type name, mobile digits, or CUS-0001..."
              className="h-11 pl-9 text-sm"
            />
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto px-5 pb-5">
          {debouncedQuery.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#F6F8F9] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[#111315]">
                Start typing to search shop records
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Tip: Press{' '}
                <kbd className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 font-mono text-[11px]">
                  Ctrl+K
                </kbd>{' '}
                or{' '}
                <kbd className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 font-mono text-[11px]">
                  /
                </kbd>{' '}
                anywhere in the app to open this search.
              </p>
            </div>
          ) : isFetching ? (
            <div className="space-y-2 pt-2">
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
            </div>
          ) : isError ? (
            <div className="rounded-lg border border-[#9F1239]/20 bg-[#FCE7EA] px-4 py-3 text-sm text-[#9F1239]">
              Unable to search customers right now. Check backend connection.
            </div>
          ) : data && data.length > 0 ? (
            <div className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB]">
              {data.map((customer) => (
                <button
                  key={customer.id}
                  type="button"
                  onClick={() => handleSelectCustomer(customer.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F6F8F9] cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium text-[#111315]">
                        {customer.name}
                      </span>
                      <Badge variant="teal" className="font-mono">
                        {customer.customerCode}
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#6B7280]">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3" />
                        {customer.phone}
                      </span>
                      {customer.city && <span>{customer.city}</span>}
                      {customer.latestPrescription && (
                        <span className="inline-flex items-center gap-1 text-[#2A9D8F]">
                          <Eye className="h-3 w-3" />
                          {customer.latestPrescription.prescriptionCode} (
                          {customer.latestPrescription.prescriptionDate})
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#6B7280]">
                    <UserCheck className="h-3.5 w-3.5" />
                    {customer.prescriptionsCount} Rx
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#F6F8F9] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[#111315]">
                No customers matched &ldquo;{debouncedQuery}&rdquo;
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Verify the phone digits or register a new customer from the top bar.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
