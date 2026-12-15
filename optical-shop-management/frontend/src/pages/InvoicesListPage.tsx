import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Plus, Receipt } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import { api } from '@/services/api';
import type { Invoice, InvoiceStatus, PaginationMeta } from '@/types/api';

function statusBadgeVariant(status: InvoiceStatus) {
  switch (status) {
    case 'PAID':
      return 'teal' as const;
    case 'PARTIAL':
      return 'secondary' as const;
    case 'UNPAID':
    case 'CANCELLED':
      return 'blush' as const;
  }
}

export function InvoicesListPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'ALL' | InvoiceStatus>('ALL');

  const invoicesQuery = useQuery({
    queryKey: ['invoices', 'list', page, statusFilter],
    queryFn: async () => {
      const response = await api.get<{
        invoices: Invoice[];
        pagination: PaginationMeta;
      }>('/invoices', {
        params: {
          page,
          limit: 20,
          ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
        },
      });
      return response.data;
    },
  });

  const invoices = invoicesQuery.data?.invoices ?? [];
  const pagination = invoicesQuery.data?.pagination;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Billing Register
          </p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#111315]">
            Invoices
          </h1>
        </div>
        <Button asChild variant="teal">
          <Link to="/counter" className="gap-1.5">
            <Plus className="h-4 w-4" />
            New Counter Sale
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 border-b border-[#E5E7EB] pb-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-sm font-medium text-[#111315]">
            <Receipt className="h-4 w-4 text-[#2A9D8F]" />
            <span>All Bills</span>
          </div>
          <div className="w-full sm:w-44">
            <Select
              value={statusFilter}
              onValueChange={(value: 'ALL' | InvoiceStatus) => {
                setStatusFilter(value);
                setPage(1);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value="UNPAID">Unpaid</SelectItem>
                <SelectItem value="PARTIAL">Partial</SelectItem>
                <SelectItem value="PAID">Paid</SelectItem>
                <SelectItem value="CANCELLED">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {invoicesQuery.isLoading ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : invoices.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6B7280]">
              No invoices found.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Balance Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => (
                  <TableRow
                    key={inv.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/invoices/${inv.id}`)}
                  >
                    <TableCell>
                      <Badge variant="teal" className="font-mono">
                        {inv.invoiceNumber}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-[#6B7280] whitespace-nowrap">
                      {new Date(inv.invoiceDate).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="font-medium">
                      <div>
                        <span>{inv.customerSnapshot.name}</span>
                        <span className="ml-2 text-xs text-[#6B7280]">
                          {inv.customerSnapshot.phone}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono whitespace-nowrap">
                      ₹{inv.totalAmount}
                    </TableCell>
                    <TableCell className="text-right font-mono text-[#2A9D8F] whitespace-nowrap">
                      ₹{inv.amountPaid}
                    </TableCell>
                    <TableCell className="text-right font-mono whitespace-nowrap">
                      ₹{inv.balanceDue}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(inv.status)}>
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" className="gap-1">
                        Open
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {pagination && pagination.totalPages > 1 && (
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
