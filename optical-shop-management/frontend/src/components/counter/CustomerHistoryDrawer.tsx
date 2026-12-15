import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CreditCard,
  Eye,
  Printer,
  Receipt,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, getApiErrorMessage } from '@/services/api';
import type {
  CustomerInvoicesResponse,
  CustomerProfileResponse,
  Invoice,
  Prescription,
} from '@/types/api';

interface CustomerHistoryDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string | null;
  customerName: string;
  onLoadPrescription: (rx: Prescription) => void;
  onReprintInvoice: (invoice: Invoice) => void;
  onPaymentCollected: () => void;
}

function formatDiopter(val: string | null): string {
  if (val === null) return '—';
  const num = Number(val);
  return num > 0 ? `+${val}` : val;
}

export function CustomerHistoryDrawer({
  open,
  onOpenChange,
  customerId,
  customerName,
  onLoadPrescription,
  onReprintInvoice,
  onPaymentCollected,
}: CustomerHistoryDrawerProps) {
  const queryClient = useQueryClient();
  const [collectingInvoiceId, setCollectingInvoiceId] = useState<string | null>(
    null
  );
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMode, setCollectMode] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [reprintingId, setReprintingId] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ['customer', customerId],
    queryFn: async () => {
      const res = await api.get<CustomerProfileResponse>(
        `/customers/${customerId}`
      );
      return res.data;
    },
    enabled: open && Boolean(customerId),
  });

  const invoicesQuery = useQuery({
    queryKey: ['customer', customerId, 'invoices'],
    queryFn: async () => {
      const res = await api.get<CustomerInvoicesResponse>(
        `/customers/${customerId}/invoices`
      );
      return res.data;
    },
    enabled: open && Boolean(customerId),
  });

  const collectPaymentMutation = useMutation({
    mutationFn: async ({
      invoiceId,
      amount,
      method,
    }: {
      invoiceId: string;
      amount: number;
      method: 'CASH' | 'UPI' | 'CARD';
    }) => {
      await api.post(`/invoices/${invoiceId}/payments`, {
        amount,
        method,
      });
    },
    onSuccess: async () => {
      setDrawerError(null);
      setCollectingInvoiceId(null);
      setCollectAmount('');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['customer', customerId, 'invoices'],
        }),
        queryClient.invalidateQueries({ queryKey: ['counter'] }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
      ]);
      onPaymentCollected();
    },
    onError: (err) => setDrawerError(getApiErrorMessage(err)),
  });

  const handleReprint = async (invoiceId: string) => {
    setDrawerError(null);
    setReprintingId(invoiceId);
    try {
      const res = await api.get<{ invoice: Invoice }>(`/invoices/${invoiceId}`);
      onReprintInvoice(res.data.invoice);
    } catch (err) {
      setDrawerError(getApiErrorMessage(err));
    } finally {
      setReprintingId(null);
    }
  };

  if (!open || !customerId) return null;

  const prescriptions = profileQuery.data?.prescriptions ?? [];
  const invoices = invoicesQuery.data?.invoices ?? [];
  const summary = invoicesQuery.data?.summary;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#111315]/25 backdrop-blur-[1px] print:hidden">
      <div
        className="flex-1"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <aside className="flex h-full w-full max-w-xl flex-col border-l border-[#E5E7EB] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Customer History
            </p>
            <h2 className="text-base font-semibold text-[#111315]">
              {customerName}
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onOpenChange(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {drawerError && (
          <div className="mx-5 mt-3 rounded-lg border border-[#9F1239]/20 bg-[#FCE7EA] px-3 py-2 text-xs text-[#9F1239]">
            {drawerError}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          <Tabs defaultValue="prescriptions">
            <TabsList className="w-full">
              <TabsTrigger value="prescriptions" className="flex-1 gap-1.5">
                <Eye className="h-3.5 w-3.5" />
                Past Prescriptions ({prescriptions.length})
              </TabsTrigger>
              <TabsTrigger value="bills" className="flex-1 gap-1.5">
                <Receipt className="h-3.5 w-3.5" />
                Past Bills ({invoices.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="prescriptions" className="mt-4 space-y-3">
              {profileQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-24 w-full rounded-xl" />
                  <Skeleton className="h-24 w-full rounded-xl" />
                </div>
              ) : prescriptions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] p-6 text-center text-xs text-[#6B7280]">
                  No past prescriptions recorded for this customer.
                </div>
              ) : (
                prescriptions.map((rx) => (
                  <div
                    key={rx.id}
                    className="rounded-xl border border-[#E5E7EB] bg-white p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="teal" className="font-mono text-[11px]">
                          {rx.prescriptionCode}
                        </Badge>
                        <span className="text-xs font-medium text-[#111315]">
                          {rx.prescriptionDate}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {rx.rxType}
                        </Badge>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="teal"
                        className="h-7 gap-1 px-2.5 text-xs"
                        onClick={() => {
                          onLoadPrescription(rx);
                          onOpenChange(false);
                        }}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Load into Rx
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5 font-mono text-[11px] sm:grid-cols-2">
                      <div>
                        <span className="font-sans font-semibold text-[#6B7280]">
                          RE:{' '}
                        </span>
                        SPH {formatDiopter(rx.odSph)} · CYL{' '}
                        {formatDiopter(rx.odCyl)} · AX{' '}
                        {rx.odAxis !== null ? `${rx.odAxis}°` : '—'} · ADD{' '}
                        {formatDiopter(rx.odAdd)}
                      </div>
                      <div>
                        <span className="font-sans font-semibold text-[#6B7280]">
                          LE:{' '}
                        </span>
                        SPH {formatDiopter(rx.osSph)} · CYL{' '}
                        {formatDiopter(rx.osCyl)} · AX{' '}
                        {rx.osAxis !== null ? `${rx.osAxis}°` : '—'} · ADD{' '}
                        {formatDiopter(rx.osAdd)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </TabsContent>

            <TabsContent value="bills" className="mt-4 space-y-3">
              {summary && (
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-xs">
                  <div>
                    <span className="block text-[10px] uppercase text-[#9CA3AF]">
                      Billed
                    </span>
                    <span className="font-mono font-semibold text-[#111315]">
                      ₹{summary.totalBilled}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-[#9CA3AF]">
                      Paid
                    </span>
                    <span className="font-mono font-semibold text-[#2A9D8F]">
                      ₹{summary.totalPaid}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-[#9CA3AF]">
                      Pending Due
                    </span>
                    <span className="font-mono font-semibold text-[#9F1239]">
                      ₹{summary.totalOutstanding}
                    </span>
                  </div>
                </div>
              )}

              {invoicesQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-20 w-full rounded-xl" />
                  <Skeleton className="h-20 w-full rounded-xl" />
                </div>
              ) : invoices.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] p-6 text-center text-xs text-[#6B7280]">
                  No past bills recorded for this customer.
                </div>
              ) : (
                invoices.map((inv) => {
                  const hasDue =
                    inv.status !== 'CANCELLED' && Number(inv.balanceDue) > 0;
                  const isCollecting = collectingInvoiceId === inv.id;

                  return (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-[#E5E7EB] bg-white p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="teal" className="font-mono text-[11px]">
                            {inv.invoiceNumber}
                          </Badge>
                          <span className="text-xs text-[#6B7280]">
                            {new Date(inv.invoiceDate).toLocaleDateString()}
                          </span>
                          <Badge
                            variant={
                              inv.status === 'PAID'
                                ? 'teal'
                                : inv.status === 'PARTIAL'
                                  ? 'secondary'
                                  : 'blush'
                            }
                            className="text-[10px]"
                          >
                            {inv.status}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {hasDue && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-xs text-[#2A9D8F]"
                              onClick={() => {
                                setDrawerError(null);
                                if (isCollecting) {
                                  setCollectingInvoiceId(null);
                                } else {
                                  setCollectingInvoiceId(inv.id);
                                  setCollectAmount(inv.balanceDue);
                                }
                              }}
                            >
                              <CreditCard className="h-3 w-3" />
                              Collect Due
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={reprintingId === inv.id}
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => void handleReprint(inv.id)}
                          >
                            <Printer className="h-3 w-3" />
                            {reprintingId === inv.id ? '...' : 'Reprint Bill'}
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <span>
                          Total:{' '}
                          <strong className="font-mono">₹{inv.totalAmount}</strong>
                        </span>
                        <span className="text-[#2A9D8F]">
                          Paid: <strong className="font-mono">₹{inv.amountPaid}</strong>
                        </span>
                        <span
                          className={
                            hasDue ? 'text-[#9F1239]' : 'text-[#6B7280]'
                          }
                        >
                          Due: <strong className="font-mono">₹{inv.balanceDue}</strong>
                        </span>
                      </div>

                      {isCollecting && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2">
                          <Input
                            type="number"
                            step="0.01"
                            min="0.01"
                            max={inv.balanceDue}
                            value={collectAmount}
                            onChange={(e) => setCollectAmount(e.target.value)}
                            className="h-7 w-24 bg-white font-mono text-xs"
                          />
                          <select
                            value={collectMode}
                            onChange={(e) =>
                              setCollectMode(
                                e.target.value as 'CASH' | 'UPI' | 'CARD'
                              )
                            }
                            className="h-7 rounded border border-[#E5E7EB] bg-white px-2 text-xs text-[#111315]"
                          >
                            <option value="CASH">Cash</option>
                            <option value="UPI">UPI</option>
                            <option value="CARD">Card</option>
                          </select>
                          <Button
                            type="button"
                            size="sm"
                            variant="teal"
                            disabled={collectPaymentMutation.isPending}
                            className="h-7 px-3 text-xs"
                            onClick={() => {
                              const amt = Number(collectAmount);
                              if (!Number.isFinite(amt) || amt <= 0) {
                                setDrawerError('Enter a valid payment amount');
                                return;
                              }
                              collectPaymentMutation.mutate({
                                invoiceId: inv.id,
                                amount: amt,
                                method: collectMode,
                              });
                            }}
                          >
                            {collectPaymentMutation.isPending
                              ? 'Saving...'
                              : 'Save Payment'}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </TabsContent>
          </Tabs>
        </div>
      </aside>
    </div>
  );
}
