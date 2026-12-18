import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CreditCard,
  Edit3,
  Printer,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router-dom';
import { z } from 'zod';
import { EditInvoiceModal } from '@/components/billing/EditInvoiceModal';
import { PrintableInvoiceSheet } from '@/components/billing/PrintableInvoiceSheet';
import { WhatsAppSendButton } from '@/components/whatsapp/WhatsAppSendButton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import {
  DEFAULT_DOCUMENT_TITLE,
  useShopBranding,
} from '@/hooks/useShopBranding';
import { useShopInfo } from '@/hooks/useShopInfo';
import { buildInvoiceWhatsAppMessage } from '@/lib/whatsapp';
import { api, getApiErrorMessage } from '@/services/api';
import { masterQueryKeys } from '@/services/masters';
import type { Invoice, InvoiceStatus } from '@/types/api';

const paymentFormSchema = z.object({
  amount: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0;
    }, 'Amount must be greater than 0'),
  method: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER']),
  reference: z.string().max(120),
  notes: z.string().max(300),
});

type PaymentFormValues = z.infer<typeof paymentFormSchema>;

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

export function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const printPortalRef = useRef<HTMLDivElement>(null);
  const shopInfoQuery = useShopInfo();

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const invoiceQuery = useQuery({
    queryKey: ['invoice', id],
    queryFn: async () => {
      const response = await api.get<{ invoice: Invoice }>(`/invoices/${id}`);
      return response.data.invoice;
    },
    enabled: Boolean(id),
  });

  const paymentForm = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: {
      amount: '',
      method: 'CASH',
      reference: '',
      notes: '',
    },
  });

  const recordPaymentMutation = useMutation({
    mutationFn: async (values: PaymentFormValues) => {
      await api.post(`/invoices/${id}/payments`, {
        amount: Number(values.amount),
        method: values.method,
        reference: values.reference.trim() || null,
        notes: values.notes.trim() || null,
      });
    },
    onSuccess: async () => {
      setPaymentModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['invoice', id] });
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.all });
      if (invoiceQuery.data?.customerId) {
        await queryClient.invalidateQueries({
          queryKey: ['customer', invoiceQuery.data.customerId, 'invoices'],
        });
      }
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      await api.patch(`/invoices/${id}/cancel`, {
        reason: cancelReason.trim() || null,
      });
    },
    onSuccess: async () => {
      setCancelModalOpen(false);
      setCancelReason('');
      await queryClient.invalidateQueries({ queryKey: ['invoice', id] });
      await queryClient.invalidateQueries({ queryKey: masterQueryKeys.all });
      if (invoiceQuery.data?.customerId) {
        await queryClient.invalidateQueries({
          queryKey: ['customer', invoiceQuery.data.customerId, 'invoices'],
        });
      }
    },
    onError: (err) => {
      setCancelModalOpen(false);
      setActionError(getApiErrorMessage(err));
    },
  });

  const brandingQuery = useShopBranding();
  const activeShopName =
    invoiceQuery.data?.shopSnapshot.shopName?.trim() ||
    brandingQuery.data?.shopName?.trim();
  const activeInvoiceNumber = invoiceQuery.data?.invoiceNumber;

  useEffect(() => {
    if (activeShopName && activeInvoiceNumber) {
      document.title = `${activeShopName} - ${activeInvoiceNumber}`;
    } else if (activeShopName) {
      document.title = activeShopName;
    }

    return () => {
      document.title =
        brandingQuery.data?.shopName?.trim() || DEFAULT_DOCUMENT_TITLE;
    };
  }, [activeShopName, activeInvoiceNumber, brandingQuery.data?.shopName]);

  if (invoiceQuery.isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-[520px] w-full rounded-xl" />
      </div>
    );
  }

  if (invoiceQuery.isError || !invoiceQuery.data) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <p className="text-sm text-[#9F1239]">Unable to load invoice.</p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/customers">Back to Customers</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const invoice = invoiceQuery.data;
  const shop = invoice.shopSnapshot;
  const customer = invoice.customerSnapshot;
  const canRecordPayment =
    invoice.status !== 'PAID' && invoice.status !== 'CANCELLED';
  const canEditInvoice =
    user?.role === 'OWNER' && invoice.status !== 'CANCELLED';

  const openPaymentModal = () => {
    setActionError(null);
    paymentForm.reset({
      amount: invoice.balanceDue,
      method: 'CASH',
      reference: '',
      notes: '',
    });
    setPaymentModalOpen(true);
  };

  return (
    <>
      <div className="mx-auto max-w-4xl space-y-5 print:hidden">
      {/* Top Action Bar (hidden during print) */}
      <div className="no-print flex flex-col justify-between gap-3 sm:flex-row sm:items-center print:hidden">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon">
            <Link to={`/customers/${invoice.customerId}`}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Invoice
            </p>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-xl font-semibold text-[#111315]">
                {invoice.invoiceNumber}
              </h1>
              <Badge variant={statusBadgeVariant(invoice.status)}>
                {invoice.status}
              </Badge>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="gap-1.5"
          >
            <Printer className="h-4 w-4" />
            Print Invoice
          </Button>

          <WhatsAppSendButton
            mode="invoice"
            label="Send Bill"
            defaultPhone={customer.phone}
            recipientLabel={customer.name}
            buildText={() =>
              buildInvoiceWhatsAppMessage(invoice, shopInfoQuery.data)
            }
            getPdfElement={() =>
              (printPortalRef.current?.querySelector(
                '.print-invoice-box'
              ) as HTMLElement | null) ?? null
            }
            fileBaseName={invoice.invoiceNumber}
          />

          {canEditInvoice && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditModalOpen(true)}
              className="gap-1.5"
            >
              <Edit3 className="h-4 w-4" />
              Edit Invoice
            </Button>
          )}

          {canRecordPayment && (
            <Button
              type="button"
              variant="teal"
              size="sm"
              onClick={openPaymentModal}
              className="gap-1.5"
            >
              <CreditCard className="h-4 w-4" />
              Record Payment
            </Button>
          )}

          {invoice.status !== 'CANCELLED' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCancelModalOpen(true)}
              className="gap-1.5 text-[#9F1239] hover:bg-[#FCE7EA]"
            >
              <Ban className="h-4 w-4" />
              Cancel Invoice
            </Button>
          )}
        </div>
      </div>

      {actionError && (
        <Alert variant="blush" className="no-print print:hidden">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {/* Printable Invoice Sheet */}
      <Card className="overflow-hidden print:border-0 print:shadow-none">
        <CardContent className="space-y-6 p-6 sm:p-8 print:p-[14mm]">
          {/* Shop Header + Invoice Meta */}
          <div className="flex flex-col justify-between gap-4 border-b border-[#E5E7EB] pb-6 sm:flex-row sm:items-start">
            <div>
              <h2 className="text-xl font-bold text-[#111315]">
                  {shop.shopName}
                </h2>
                {shop.tagline && (
                  <p className="text-xs text-[#6B7280]">{shop.tagline}</p>
                )}
                <p className="mt-1.5 text-xs text-[#6B7280]">
                  {shop.addressLine1}
                  {shop.addressLine2 ? `, ${shop.addressLine2}` : ''}
                </p>
                <p className="text-xs text-[#6B7280]">
                  {shop.city}, {shop.state} — {shop.pincode}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Phone: {shop.phone}
                  {shop.email ? ` · ${shop.email}` : ''}
                </p>
                {shop.gstin && (
                  <p className="mt-0.5 font-mono text-xs text-[#111315]">
                    GSTIN: {shop.gstin}
                  </p>
                )}
            </div>

            <div className="text-left sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Tax / Retail Invoice
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-[#111315]">
                {invoice.invoiceNumber}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Date: {new Date(invoice.invoiceDate).toLocaleDateString()}
              </p>
              {(invoice.deliveryDate ?? invoice.dueDate) && (
                <p className="text-xs text-[#6B7280]">
                  Delivery Date: {invoice.deliveryDate ?? invoice.dueDate}
                </p>
              )}
              {invoice.prescription && (
                <p className="mt-1 font-mono text-xs text-[#2A9D8F]">
                  Rx: {invoice.prescription.prescriptionCode}
                </p>
              )}
            </div>
          </div>

          {/* Bill To Snapshot */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-[#F6F8F9] p-4 sm:flex-row">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Bill To
              </p>
              <p className="mt-1 text-sm font-semibold text-[#111315]">
                {customer.name}{' '}
                <span className="font-mono text-xs text-[#2A9D8F]">
                  ({customer.customerCode})
                </span>
              </p>
              <p className="text-xs text-[#6B7280]">Phone: {customer.phone}</p>
              {(customer.address || customer.city) && (
                <p className="text-xs text-[#6B7280]">
                  {[customer.address, customer.city, customer.pincode]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Payment Status
              </p>
              <div className="mt-1">
                <Badge variant={statusBadgeVariant(invoice.status)}>
                  {invoice.status}
                </Badge>
              </div>
              {invoice.cancelledAt && (
                <p className="mt-1 text-xs text-[#9F1239]">
                  Cancelled: {new Date(invoice.cancelledAt).toLocaleDateString()}
                  {invoice.cancelReason ? ` (${invoice.cancelReason})` : ''}
                </p>
              )}
            </div>
          </div>

          {/* Itemized Breakdown */}
          <div className="overflow-x-auto rounded-xl border border-[#E5E7EB]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Item / Description</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit Price</TableHead>
                  <TableHead className="text-right">Dis. %</TableHead>
                  <TableHead className="text-right">Tax %</TableHead>
                  <TableHead className="text-right">Tax ₹</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(invoice.items ?? []).map((item, idx) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-xs text-[#6B7280]">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="font-medium whitespace-pre-line">
                      <span>{item.description}</span>
                      {item.hsnSac && (
                        <span className="mt-0.5 block font-mono text-[10px] font-normal text-[#9CA3AF]">
                          HSN/SAC: {item.hsnSac}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">
                        {item.itemType}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {item.quantity}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      ₹{item.unitPrice}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {Number(item.discountPercent ?? 0)}%
                      {Number(item.discountAmount ?? item.discount ?? 0) > 0 && (
                        <span className="block text-[10px] font-normal text-[#9CA3AF]">
                          -₹{item.discountAmount ?? item.discount}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {item.taxRate}%
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      ₹{item.taxAmount}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold">
                      ₹{item.lineTotal}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Totals Breakdown */}
          <div className="flex flex-col justify-between gap-6 sm:flex-row">
            <div className="flex-1 text-xs text-[#6B7280]">
              {(invoice.remark ?? invoice.notes) && (
                <div>
                  <p className="font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Remark
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-[#111315]">
                    {invoice.remark ?? invoice.notes}
                  </p>
                </div>
              )}
            </div>

            <div className="w-full space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F6F8F9] p-4 text-sm sm:w-72">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Subtotal</span>
                <span className="font-mono">₹{invoice.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Discount</span>
                <span className="font-mono">-₹{invoice.discountAmount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Tax</span>
                <span className="font-mono">₹{invoice.taxAmount}</span>
              </div>
              <div className="flex justify-between border-t border-[#E5E7EB] pt-2 font-semibold">
                <span>Grand Total</span>
                <span className="font-mono">₹{invoice.totalAmount}</span>
              </div>
              <div className="flex justify-between text-[#2A9D8F]">
                <span>Amount Paid</span>
                <span className="font-mono">₹{invoice.amountPaid}</span>
              </div>
              <div className="flex justify-between border-t border-[#E5E7EB] pt-2 font-semibold text-[#9F1239]">
                <span>Balance Due</span>
                <span className="font-mono">₹{invoice.balanceDue}</span>
              </div>
            </div>
          </div>

          {/* Payment History */}
          <div className="space-y-3 border-t border-[#E5E7EB] pt-5">
            <CardTitle className="text-sm">Payment History</CardTitle>
            {(invoice.payments ?? []).length === 0 ? (
              <p className="text-xs text-[#6B7280]">
                No payments recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[#E5E7EB]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Received By</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(invoice.payments ?? []).map((payment) => (
                      <TableRow key={payment.id}>
                        <TableCell className="text-xs text-[#6B7280] whitespace-nowrap">
                          {new Date(payment.paidAt).toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{payment.method}</Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[#6B7280]">
                          {payment.reference || '—'}
                        </TableCell>
                        <TableCell className="text-xs text-[#6B7280]">
                          {payment.receivedBy?.name ?? 'Staff'}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold text-[#2A9D8F]">
                          ₹{payment.amount}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Record Payment Dialog */}
      <Dialog open={paymentModalOpen} onOpenChange={setPaymentModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment — {invoice.invoiceNumber}</DialogTitle>
            <DialogDescription>
              Remaining balance due: ₹{invoice.balanceDue}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={paymentForm.handleSubmit((v) =>
              recordPaymentMutation.mutate(v)
            )}
            className="space-y-4 p-5"
          >
            <div className="space-y-1.5">
              <Label htmlFor="payAmount">Amount (₹) *</Label>
              <Input
                id="payAmount"
                type="number"
                step="0.01"
                min="0.01"
                max={invoice.balanceDue}
                className="font-mono"
                {...paymentForm.register('amount')}
              />
              {paymentForm.formState.errors.amount && (
                <p className="text-xs text-[#9F1239]">
                  {paymentForm.formState.errors.amount.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Payment Method *</Label>
              <Controller
                name="method"
                control={paymentForm.control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CASH">Cash</SelectItem>
                      <SelectItem value="UPI">UPI</SelectItem>
                      <SelectItem value="CARD">Card</SelectItem>
                      <SelectItem value="BANK_TRANSFER">
                        Bank Transfer
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payRef">Reference / Txn ID</Label>
              <Input
                id="payRef"
                placeholder="UPI ref, card slip..."
                {...paymentForm.register('reference')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payNotes">Notes</Label>
              <Input
                id="payNotes"
                placeholder="Optional payment note"
                {...paymentForm.register('notes')}
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPaymentModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={recordPaymentMutation.isPending}
              >
                {recordPaymentMutation.isPending
                  ? 'Recording...'
                  : 'Save Payment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Cancel Invoice Dialog */}
      <Dialog open={cancelModalOpen} onOpenChange={setCancelModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel Invoice {invoice.invoiceNumber}</DialogTitle>
            <DialogDescription>
              Cancelled invoices remain in the audit trail and are never deleted.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 p-5">
            <div className="space-y-1.5">
              <Label htmlFor="cancelReason">Cancellation Reason</Label>
              <Textarea
                id="cancelReason"
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Order changed, duplicate entry..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelModalOpen(false)}
              >
                Keep Invoice
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={cancelMutation.isPending}
                onClick={() => cancelMutation.mutate()}
              >
                {cancelMutation.isPending
                  ? 'Cancelling...'
                  : 'Confirm Cancel'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {canEditInvoice && (
        <EditInvoiceModal
          open={editModalOpen}
          onOpenChange={setEditModalOpen}
          invoice={invoice}
        />
      )}
      </div>

      {createPortal(
        <div
          ref={printPortalRef}
          className="print-bill-root print-invoice-sheet fixed -left-[9999px] top-0 z-[-1] pointer-events-none bg-white print:static print:left-auto print:top-auto print:z-auto print:pointer-events-auto print:block"
        >
          <PrintableInvoiceSheet invoice={invoice} />
        </div>,
        document.body
      )}
    </>
  );
}
