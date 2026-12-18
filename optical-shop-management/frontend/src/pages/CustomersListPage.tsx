import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Phone, Plus, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PrescriptionShareCard } from '@/components/whatsapp/PrescriptionShareCard';
import { WhatsAppSendButton } from '@/components/whatsapp/WhatsAppSendButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useDebounce } from '@/hooks/useDebounce';
import { useShopInfo } from '@/hooks/useShopInfo';
import {
  buildPrescriptionWhatsAppMessage,
  waitForNextFrame,
} from '@/lib/whatsapp';
import { api } from '@/services/api';
import type {
  Customer,
  CustomerProfileResponse,
  CustomerSearchResult,
  PaginationMeta,
  Prescription,
} from '@/types/api';

export function CustomersListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const shopInfoQuery = useShopInfo();
  const rxCardRef = useRef<HTMLDivElement>(null);
  const [shareTarget, setShareTarget] = useState<{
    rx: Prescription;
    customer: { name: string; phone: string };
  } | null>(null);
  const [page, setPage] = useState(1);
  const [archived, setArchived] = useState<'active' | 'archived' | 'all'>('active');
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebounce(searchText.trim(), 250);

  const listQuery = useQuery({
    queryKey: ['customers', 'list', page, archived],
    queryFn: async () => {
      const response = await api.get<{
        customers: Customer[];
        pagination: PaginationMeta;
      }>('/customers', { params: { page, limit: 20, archived } });
      return response.data;
    },
    enabled: debouncedSearch.length === 0,
  });

  const searchQuery = useQuery({
    queryKey: ['customers', 'directory-search', debouncedSearch, archived],
    queryFn: async () => {
      const response = await api.get<{
        query: string;
        customers: CustomerSearchResult[];
      }>('/customers/search', {
        params: {
          q: debouncedSearch,
          limit: 30,
          includeArchived: archived !== 'active' ? 'true' : 'false',
        },
      });
      return response.data.customers;
    },
    enabled: debouncedSearch.length > 0,
  });

  const isSearchMode = debouncedSearch.length > 0;
  const rows = isSearchMode
    ? searchQuery.data ?? []
    : listQuery.data?.customers ?? [];
  const pagination = listQuery.data?.pagination;

  const isFullPrescription = (
    rx: Customer['latestPrescription'] | CustomerSearchResult['latestPrescription']
  ): rx is Prescription => Boolean(rx && 'odAdd' in rx);

  const loadFullLatestRx = async (
    row: Customer | CustomerSearchResult
  ): Promise<Prescription> => {
    if (isFullPrescription(row.latestPrescription)) {
      return row.latestPrescription;
    }
    const cached = queryClient.getQueryData<CustomerProfileResponse>([
      'customer',
      row.id,
    ]);
    if (cached?.latestPrescription) {
      return cached.latestPrescription;
    }
    const profile = await queryClient.fetchQuery({
      queryKey: ['customer', row.id],
      queryFn: async () => {
        const res = await api.get<CustomerProfileResponse>(
          `/customers/${row.id}`
        );
        return res.data;
      },
      staleTime: 60 * 1000,
    });
    if (!profile.latestPrescription) {
      throw new Error('No prescription found for this customer.');
    }
    return profile.latestPrescription;
  };

  const prefetchProfileIfNeeded = (row: Customer | CustomerSearchResult) => {
    if (!row.latestPrescription || isFullPrescription(row.latestPrescription)) {
      return;
    }
    void queryClient.prefetchQuery({
      queryKey: ['customer', row.id],
      queryFn: async () => {
        const res = await api.get<CustomerProfileResponse>(
          `/customers/${row.id}`
        );
        return res.data;
      },
      staleTime: 60 * 1000,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Directory
          </p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#111315]">
            Customers
          </h1>
        </div>
        <Button asChild>
          <Link to="/customers/new" className="gap-1.5">
            <Plus className="h-4 w-4" />
            New Customer
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="border-b border-[#E5E7EB] pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Filter by name, phone digits, or CUS-XXXX..."
                className="pl-9"
              />
            </div>
            <div className="w-full sm:w-44">
              <Select
                value={archived}
                onValueChange={(value: 'active' | 'archived' | 'all') => {
                  setArchived(value);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active Only</SelectItem>
                  <SelectItem value="archived">Archived Only</SelectItem>
                  <SelectItem value="all">All Records</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {(isSearchMode ? searchQuery.isFetching : listQuery.isLoading) ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6B7280]">
              No customer records found.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>City</TableHead>
                    <TableHead>Latest Rx</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      onMouseEnter={() => prefetchProfileIfNeeded(row)}
                      onClick={() => navigate(`/counter?customerId=${row.id}`)}
                    >
                      <TableCell className="whitespace-nowrap">
                        <Badge variant="teal" className="font-mono">
                          {row.customerCode}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[180px] font-medium">
                        <div className="flex items-center gap-2">
                          <span className="truncate">{row.name}</span>
                          {row.archivedAt && (
                            <Badge variant="blush">Archived</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[#6B7280]">
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 shrink-0" />
                          {row.phone}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[130px] truncate text-[#6B7280]">
                        {row.city || '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {row.latestPrescription ? (
                          <span className="text-xs font-medium text-[#2A9D8F]">
                            {row.latestPrescription.prescriptionCode} (
                            {row.latestPrescription.prescriptionDate})
                          </span>
                        ) : (
                          <span className="text-xs text-[#9CA3AF]">No Rx</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {row.latestPrescription && (
                            <WhatsAppSendButton
                              mode="prescription"
                              compact
                              align="right"
                              defaultPhone={row.phone}
                              recipientLabel={`${row.name} · ${row.latestPrescription.prescriptionCode}`}
                              buildText={() => {
                                const cachedRx = isFullPrescription(
                                  row.latestPrescription
                                )
                                  ? row.latestPrescription
                                  : queryClient.getQueryData<CustomerProfileResponse>(
                                      ['customer', row.id]
                                    )?.latestPrescription;
                                if (cachedRx) {
                                  return buildPrescriptionWhatsAppMessage(
                                    cachedRx,
                                    { name: row.name, phone: row.phone },
                                    shopInfoQuery.data
                                  );
                                }
                                return loadFullLatestRx(row).then((fullRx) =>
                                  buildPrescriptionWhatsAppMessage(
                                    fullRx,
                                    { name: row.name, phone: row.phone },
                                    shopInfoQuery.data
                                  )
                                );
                              }}
                              getPdfElement={async () => {
                                const fullRx = await loadFullLatestRx(row);
                                flushSync(() =>
                                  setShareTarget({
                                    rx: fullRx,
                                    customer: {
                                      name: row.name,
                                      phone: row.phone,
                                    },
                                  })
                                );
                                await waitForNextFrame();
                                return rxCardRef.current;
                              }}
                              fileBaseName={
                                row.latestPrescription.prescriptionCode
                              }
                            />
                          )}
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="px-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Link to={`/customers/${row.id}`}>Profile</Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 px-2 text-[#2A9D8F]"
                          >
                            Counter
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {!isSearchMode && pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#E5E7EB] px-4 py-3 text-xs text-[#6B7280]">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total}{' '}
                total)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <PrescriptionShareCard
        rx={shareTarget?.rx ?? null}
        customer={shareTarget?.customer ?? { name: '', phone: null }}
        shopInfo={shopInfoQuery.data}
        cardRef={rxCardRef}
      />
    </div>
  );
}
