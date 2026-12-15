import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Phone, Plus, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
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
import { api } from '@/services/api';
import type { Customer, CustomerSearchResult, PaginationMeta } from '@/types/api';

export function CustomersListPage() {
  const navigate = useNavigate();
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
                    onClick={() => navigate(`/counter?customerId=${row.id}`)}
                  >
                    <TableCell>
                      <Badge variant="teal" className="font-mono">
                        {row.customerCode}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <span>{row.name}</span>
                        {row.archivedAt && (
                          <Badge variant="blush">Archived</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-[#6B7280]">
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5" />
                        {row.phone}
                      </span>
                    </TableCell>
                    <TableCell className="text-[#6B7280]">
                      {row.city || '—'}
                    </TableCell>
                    <TableCell>
                      {row.latestPrescription ? (
                        <span className="text-xs font-medium text-[#2A9D8F]">
                          {row.latestPrescription.prescriptionCode} (
                          {row.latestPrescription.prescriptionDate})
                        </span>
                      ) : (
                        <span className="text-xs text-[#9CA3AF]">No Rx</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Link to={`/customers/${row.id}`}>Profile</Link>
                        </Button>
                        <Button variant="ghost" size="sm" className="gap-1 text-[#2A9D8F]">
                          Counter
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
    </div>
  );
}
