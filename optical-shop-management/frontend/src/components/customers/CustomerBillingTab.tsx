import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Plus, Receipt } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PrintableInvoiceSheet } from '@/components/billing/PrintableInvoiceSheet';
import { WhatsAppSendButton } from '@/components/whatsapp/WhatsAppSendButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useShopInfo } from '@/hooks/useShopInfo';
import {
  buildInvoiceWhatsAppMessage,
  waitForNextFrame,
} from '@/lib/whatsapp';
import { api } from '@/services/api';
import type {
  CustomerInvoicesResponse,
  Invoice,
  InvoiceStatus,
} from '@/types/api';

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

interface CustomerBillingTabProps {
  customerId: string;
  isArchived: boolean;
}

export function CustomerBillingTab({
  customerId,
  isArchived,
}: CustomerBillingTabProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const shopInfoQuery = useShopInfo();
  const captureHostRef = useRef<HTMLDivElement>(null);
  const [captureInvoice, setCaptureInvoice] = useState<Invoice | null>(null);

  const loadFullInvoice = async (inv: Invoice): Promise<Invoice> => {
    if (inv.items && inv.items.length > 0) return inv;
    const cached = queryClient.getQueryData<Invoice>(['invoice', inv.id]);
    if (cached?.items && cached.items.length > 0) return cached;
    return queryClient.fetchQuery({
      queryKey: ['invoice', inv.id],
      queryFn: async () => {
        const res = await api.get<{ invoice: Invoice }>(`/invoices/${inv.id}`);
        return res.data.invoice;
      },
      staleTime: 60 * 1000,
    });
  };

  const prefetchInvoice = (invoiceId: string) => {
    void queryClient.prefetchQuery({
      queryKey: ['invoice', invoiceId],
      queryFn: async () => {
        const res = await api.get<{ invoice: Invoice }>(`/invoices/${invoiceId}`);
        return res.data.invoice;
      },
      staleTime: 60 * 1000,
    });
  };

  const invoicesQuery = useQuery({
    queryKey: ['customer', customerId, 'invoices'],
    queryFn: async () => {
      const response = await api.get<CustomerInvoicesResponse>(
        `/customers/${customerId}/invoices`
      );
      return response.data;
    },
  });

  if (invoicesQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  const invoices = invoicesQuery.data?.invoices ?? [];
  const summary = invoicesQuery.data?.summary ?? {
    totalInvoices: 0,
    totalBilled: '0.00',
    totalPaid: '0.00',
    totalOutstanding: '0.00',
  };

  const hasOutstanding = Number(summary.totalOutstanding) > 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Total Billed
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#111315]">
              ₹{summary.totalBilled}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Total Paid
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#2A9D8F]">
              ₹{summary.totalPaid}
            </p>
          </CardContent>
        </Card>

        <Card className={hasOutstanding ? 'border-[#9F1239]/25 bg-[#FCE7EA]/40' : ''}>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Outstanding Balance
            </p>
            <p
              className={`mt-1 font-mono text-xl font-semibold ${
                hasOutstanding ? 'text-[#9F1239]' : 'text-[#111315]'
              }`}
            >
              ₹{summary.totalOutstanding}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 border-b border-[#E5E7EB] sm:flex-row sm:items-center">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[#2A9D8F]" />
              Invoices &amp; Payments
            </CardTitle>
            <CardDescription>
              Customer billing history with immutable invoice snapshots.
            </CardDescription>
          </div>
          {!isArchived && (
            <Button asChild size="sm">
              <Link
                to={`/customers/${customerId}/invoices/new`}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Create Invoice
              </Link>
            </Button>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {invoices.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#6B7280]">
                No invoices created for this customer yet.
              </p>
              {!isArchived && (
                <Button asChild size="sm" className="mt-4">
                  <Link
                    to={`/customers/${customerId}/invoices/new`}
                    className="gap-1.5"
                  >
                    <Plus className="h-4 w-4" />
                    Create First Invoice
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice #</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Linked Rx</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Paid</TableHead>
                    <TableHead>Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow
                      key={inv.id}
                      className="cursor-pointer"
                      onMouseEnter={() => prefetchInvoice(inv.id)}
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
                      <TableCell>
                        {inv.prescription ? (
                          <span className="font-mono text-xs text-[#2A9D8F]">
                            {inv.prescription.prescriptionCode}
                          </span>
                        ) : (
                          <span className="text-xs text-[#9CA3AF]">—</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono whitespace-nowrap">
                        ₹{inv.totalAmount}
                      </TableCell>
                      <TableCell className="font-mono text-[#2A9D8F] whitespace-nowrap">
                        ₹{inv.amountPaid}
                      </TableCell>
                      <TableCell className="font-mono whitespace-nowrap">
                        ₹{inv.balanceDue}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusBadgeVariant(inv.status)}>
                          {inv.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <WhatsAppSendButton
                            mode="invoice"
                            compact
                            align="right"
                            defaultPhone={inv.customerSnapshot.phone}
                            recipientLabel={`${inv.invoiceNumber} · ${inv.customerSnapshot.name}`}
                            buildText={() => {
                              const cached =
                                inv.items && inv.items.length > 0
                                  ? inv
                                  : queryClient.getQueryData<Invoice>([
                                      'invoice',
                                      inv.id,
                                    ]);
                              if (cached?.items) {
                                return buildInvoiceWhatsAppMessage(
                                  cached,
                                  shopInfoQuery.data
                                );
                              }
                              return loadFullInvoice(inv).then((fullInv) =>
                                buildInvoiceWhatsAppMessage(
                                  fullInv,
                                  shopInfoQuery.data
                                )
                              );
                            }}
                            getImageElement={async () => {
                              const fullInv = await loadFullInvoice(inv);
                              flushSync(() => setCaptureInvoice(fullInv));
                              await waitForNextFrame();
                              return (
                                (captureHostRef.current?.querySelector(
                                  '.print-invoice-box'
                                ) as HTMLElement | null) ?? null
                              );
                            }}
                            fileBaseName={inv.invoiceNumber}
                          />
                          <Button variant="ghost" size="sm" className="gap-1">
                            View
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
        </CardContent>
      </Card>

      {captureInvoice && (
        <div
          ref={captureHostRef}
          aria-hidden="true"
          className="no-print fixed -left-[9999px] top-0 z-[-1] pointer-events-none print:hidden"
        >
          <PrintableInvoiceSheet invoice={captureInvoice} />
        </div>
      )}
    </div>
  );
}
