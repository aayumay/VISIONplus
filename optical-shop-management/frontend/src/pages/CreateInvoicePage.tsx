import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import { Textarea } from '@/components/ui/textarea';
import { api, getApiErrorMessage } from '@/services/api';
import type { CustomerProfileResponse, Invoice } from '@/types/api';

const lineItemSchema = z.object({
  itemType: z.enum([
    'FRAME',
    'LENS',
    'CONTACT_LENS',
    'ACCESSORY',
    'SERVICE',
    'OTHER',
  ]),
  description: z.string().trim().min(1, 'Description is required').max(300),
  quantity: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 1000;
    }, 'Qty ≥ 1'),
  unitPrice: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0;
    }, 'Invalid price'),
  taxRate: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v || '0');
      return Number.isFinite(n) && n >= 0 && n <= 100;
    }, '0–100%'),
});

const createInvoiceFormSchema = z.object({
  prescriptionId: z.string(),
  dueDate: z.string(),
  discountAmount: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v || '0');
      return Number.isFinite(n) && n >= 0;
    }, 'Discount cannot be negative'),
  notes: z.string().max(1000),
  items: z.array(lineItemSchema).min(1, 'Add at least one item'),
  initialPaymentAmount: z
    .string()
    .trim()
    .refine((v) => {
      if (!v) return true;
      const n = Number(v);
      return Number.isFinite(n) && n > 0;
    }, 'Payment must be > 0'),
  initialPaymentMethod: z.enum(['CASH', 'UPI', 'CARD', 'BANK_TRANSFER']),
  initialPaymentReference: z.string().max(120),
});

type CreateInvoiceFormValues = z.infer<typeof createInvoiceFormSchema>;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function CreateInvoicePage() {
  const { id: customerId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ['customer', customerId],
    queryFn: async () => {
      const response = await api.get<CustomerProfileResponse>(
        `/customers/${customerId}`
      );
      return response.data;
    },
    enabled: Boolean(customerId),
  });

  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateInvoiceFormValues>({
    resolver: zodResolver(createInvoiceFormSchema),
    defaultValues: {
      prescriptionId: 'NONE',
      dueDate: '',
      discountAmount: '0',
      notes: '',
      items: [
        {
          itemType: 'FRAME',
          description: '',
          quantity: '1',
          unitPrice: '',
          taxRate: '0',
        },
      ],
      initialPaymentAmount: '',
      initialPaymentMethod: 'CASH',
      initialPaymentReference: '',
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'items',
  });

  const watchedItems = watch('items');
  const watchedDiscount = Number(watch('discountAmount') || '0');
  const watchedInitialPay = Number(watch('initialPaymentAmount') || '0');

  let subtotal = 0;
  let taxAmount = 0;

  for (const item of watchedItems) {
    const qty = Number(item.quantity || '0');
    const price = Number(item.unitPrice || '0');
    const taxRate = Number(item.taxRate || '0');
    if (Number.isFinite(qty) && Number.isFinite(price) && qty > 0 && price >= 0) {
      const lineSub = round2(qty * price);
      const lineTax = round2((lineSub * (Number.isFinite(taxRate) ? taxRate : 0)) / 100);
      subtotal = round2(subtotal + lineSub);
      taxAmount = round2(taxAmount + lineTax);
    }
  }

  const safeDiscount = Number.isFinite(watchedDiscount)
    ? Math.max(0, watchedDiscount)
    : 0;
  const totalAmount = round2(Math.max(0, subtotal - safeDiscount + taxAmount));
  const safeInitialPay =
    Number.isFinite(watchedInitialPay) && watchedInitialPay > 0
      ? watchedInitialPay
      : 0;
  const balanceDue = round2(Math.max(0, totalAmount - safeInitialPay));

  const createMutation = useMutation({
    mutationFn: async (values: CreateInvoiceFormValues) => {
      if (!customerId) throw new Error('Customer ID is required');
      const discount = round2(Number(values.discountAmount || '0'));
      if (discount > subtotal) {
        throw new Error('Discount cannot exceed the subtotal');
      }
      const initPay = values.initialPaymentAmount.trim()
        ? round2(Number(values.initialPaymentAmount))
        : 0;
      if (initPay > totalAmount) {
        throw new Error('Initial payment cannot exceed the invoice total');
      }

      const response = await api.post<{ invoice: Invoice }>('/invoices', {
        customerId,
        prescriptionId:
          values.prescriptionId !== 'NONE' ? values.prescriptionId : null,
        dueDate: values.dueDate || null,
        discountAmount: discount,
        notes: values.notes.trim() || null,
        items: values.items.map((item) => ({
          itemType: item.itemType,
          description: item.description.trim(),
          quantity: Number(item.quantity),
          unitPrice: round2(Number(item.unitPrice)),
          taxRate: round2(Number(item.taxRate || '0')),
        })),
        initialPayment:
          initPay > 0
            ? {
                amount: initPay,
                method: values.initialPaymentMethod,
                reference: values.initialPaymentReference.trim() || null,
              }
            : null,
      });
      return response.data.invoice;
    },
    onSuccess: async (invoice) => {
      await queryClient.invalidateQueries({
        queryKey: ['customer', customerId, 'invoices'],
      });
      navigate(`/invoices/${invoice.id}`);
    },
    onError: (err) => setServerError(getApiErrorMessage(err)),
  });

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <p className="text-sm text-[#9F1239]">Unable to load customer.</p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/customers">Back to Customers</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { customer, prescriptions } = profileQuery.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon">
            <Link to={`/customers/${customer.id}`}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              New Invoice
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-[#111315]">
                {customer.name}
              </h1>
              <Badge variant="teal" className="font-mono">
                {customer.customerCode}
              </Badge>
            </div>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit((v) => {
          setServerError(null);
          return createMutation.mutateAsync(v);
        })}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        <div className="space-y-6 lg:col-span-8">
          {serverError && (
            <Alert variant="blush">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          {/* Line Items */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[#E5E7EB]">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-[#2A9D8F]" />
                  Line Items
                </CardTitle>
                <CardDescription>
                  Add frames, lenses, contact lenses, or services with per-item tax rates.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  append({
                    itemType: 'LENS',
                    description: '',
                    quantity: '1',
                    unitPrice: '',
                    taxRate: '0',
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </Button>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
              {fields.map((field, index) => {
                const rowItem = watchedItems[index];
                const lineSub =
                  Number(rowItem?.quantity || '0') *
                  Number(rowItem?.unitPrice || '0');
                const lineTax =
                  (lineSub * Number(rowItem?.taxRate || '0')) / 100;
                const lineTotal = round2(
                  Number.isFinite(lineSub + lineTax) ? lineSub + lineTax : 0
                );

                return (
                  <div
                    key={field.id}
                    className="rounded-xl border border-[#E5E7EB] bg-[#F6F8F9]/60 p-3.5 space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="space-y-1 sm:col-span-4">
                        <Label>Type</Label>
                        <Controller
                          name={`items.${index}.itemType`}
                          control={control}
                          render={({ field: f }) => (
                            <Select value={f.value} onValueChange={f.onChange}>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="FRAME">Frame</SelectItem>
                                <SelectItem value="LENS">Lens</SelectItem>
                                <SelectItem value="CONTACT_LENS">
                                  Contact Lens
                                </SelectItem>
                                <SelectItem value="ACCESSORY">
                                  Accessory
                                </SelectItem>
                                <SelectItem value="SERVICE">Service</SelectItem>
                                <SelectItem value="OTHER">Other</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-8">
                        <Label>Description *</Label>
                        <Input
                          placeholder="e.g. Titan Rimless Frame / Essilor Crizal 1.60"
                          {...register(`items.${index}.description`)}
                        />
                        {errors.items?.[index]?.description && (
                          <p className="text-xs text-[#9F1239]">
                            {errors.items[index]?.description?.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-12 sm:items-end">
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Qty</Label>
                        <Input
                          type="number"
                          min={1}
                          className="font-mono"
                          {...register(`items.${index}.quantity`)}
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-4">
                        <Label>Unit Price (₹)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="1500.00"
                          className="font-mono"
                          {...register(`items.${index}.unitPrice`)}
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-3">
                        <Label>Tax %</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          max={100}
                          placeholder="12"
                          className="font-mono"
                          {...register(`items.${index}.taxRate`)}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                        <div className="text-right">
                          <span className="block text-[10px] uppercase text-[#9CA3AF]">
                            Line Total
                          </span>
                          <span className="font-mono text-sm font-semibold text-[#111315]">
                            ₹{lineTotal.toFixed(2)}
                          </span>
                        </div>
                        {fields.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => remove(index)}
                            title="Remove item"
                          >
                            <Trash2 className="h-4 w-4 text-[#9F1239]" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Optional Details */}
          <Card>
            <CardHeader className="border-b border-[#E5E7EB]">
              <CardTitle>Order &amp; Prescription Reference</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Linked Prescription (optional)</Label>
                <Controller
                  name="prescriptionId"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">No linked Rx</SelectItem>
                        {prescriptions.map((rx) => (
                          <SelectItem key={rx.id} value={rx.id}>
                            {rx.prescriptionCode} · {rx.prescriptionDate} (
                            {rx.rxType})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dueDate">Delivery / Due Date (optional)</Label>
                <Input id="dueDate" type="date" {...register('dueDate')} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="invoiceNotes">Invoice Notes</Label>
                <Textarea
                  id="invoiceNotes"
                  rows={2}
                  placeholder="Delivery instructions, warranty terms..."
                  {...register('notes')}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Summary & Initial Payment */}
        <div className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader className="border-b border-[#E5E7EB]">
              <CardTitle>Summary &amp; Payment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Subtotal</span>
                  <span className="font-mono">₹{subtotal.toFixed(2)}</span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="discountAmount" className="text-sm font-normal text-[#6B7280]">
                    Discount (₹)
                  </Label>
                  <Input
                    id="discountAmount"
                    type="number"
                    step="0.01"
                    min={0}
                    className="h-8 w-28 text-right font-mono"
                    {...register('discountAmount')}
                  />
                </div>

                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Tax</span>
                  <span className="font-mono">₹{taxAmount.toFixed(2)}</span>
                </div>

                <div className="flex justify-between border-t border-[#E5E7EB] pt-2 text-base font-semibold">
                  <span>Grand Total</span>
                  <span className="font-mono">₹{totalAmount.toFixed(2)}</span>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F6F8F9] p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Advance / Initial Payment (optional)
                </p>

                <div className="space-y-1">
                  <Label htmlFor="initialPaymentAmount">Amount Paid Now (₹)</Label>
                  <Input
                    id="initialPaymentAmount"
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0.00"
                    className="bg-white font-mono"
                    {...register('initialPaymentAmount')}
                  />
                </div>

                <div className="space-y-1">
                  <Label>Payment Method</Label>
                  <Controller
                    name="initialPaymentMethod"
                    control={control}
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="bg-white">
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

                <div className="space-y-1">
                  <Label htmlFor="initialPaymentReference">
                    Reference / UPI Txn ID
                  </Label>
                  <Input
                    id="initialPaymentReference"
                    placeholder="Optional ref..."
                    className="bg-white"
                    {...register('initialPaymentReference')}
                  />
                </div>

                <div className="flex justify-between border-t border-[#E5E7EB] pt-2 text-xs font-medium">
                  <span className="text-[#6B7280]">Balance Due</span>
                  <span className="font-mono text-[#9F1239]">
                    ₹{balanceDue.toFixed(2)}
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={isSubmitting || createMutation.isPending}
              >
                {isSubmitting || createMutation.isPending
                  ? 'Creating Invoice...'
                  : 'Create Invoice'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}
