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
import {
  SmartAlphabetCombobox,
  type ComboboxOption,
} from '@/components/masters/SmartAlphabetCombobox';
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
import {
  createMasterItem,
  fetchMasterItems,
  formatMasterItemDescription,
  masterItemToComboboxOption,
  masterQueryKeys,
} from '@/services/masters';
import type {
  CustomerProfileResponse,
  Invoice,
  NameMasterItem,
} from '@/types/api';

const lineItemSchema = z.object({
  masterItemId: z.string().nullable(),
  masterQuery: z.string(),
  itemType: z.enum([
    'FRAME',
    'LENS',
    'CONTACT_LENS',
    'ACCESSORY',
    'SERVICE',
    'OTHER',
  ]),
  description: z.string().trim().min(1, 'Description is required').max(300),
  hsnSac: z.string().max(30),
  quantity: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 1000;
    }, 'Qty >= 1'),
  unitPrice: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0;
    }, 'Invalid price'),
  discountPercent: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v || '0');
      return Number.isFinite(n) && n >= 0 && n <= 100;
    }, '0-100%'),
  taxRate: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v || '0');
      return Number.isFinite(n) && n >= 0 && n <= 100;
    }, '0-100%'),
});

const createInvoiceFormSchema = z.object({
  prescriptionId: z.string(),
  deliveryDate: z.string(),
  discountAmount: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v || '0');
      return Number.isFinite(n) && n >= 0;
    }, 'Discount cannot be negative'),
  remark: z.string().max(1000),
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

  const masterItemsQuery = useQuery({
    queryKey: masterQueryKeys.items(),
    queryFn: () => fetchMasterItems(),
  });

  const activeMasterItems = masterItemsQuery.data?.items ?? [];
  const masterById = new Map(activeMasterItems.map((item) => [item.id, item]));
  const masterOptions = activeMasterItems.map((item) =>
    masterItemToComboboxOption(item, true)
  );

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateInvoiceFormValues>({
    resolver: zodResolver(createInvoiceFormSchema),
    defaultValues: {
      prescriptionId: 'NONE',
      deliveryDate: '',
      discountAmount: '0',
      remark: '',
      items: [
        {
          masterItemId: null,
          masterQuery: '',
          itemType: 'FRAME',
          description: '',
          hsnSac: '',
          quantity: '1',
          unitPrice: '',
          discountPercent: '0',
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

  const requestedQtyByMasterId = new Map<string, number>();
  for (const item of watchedItems) {
    if (!item.masterItemId) continue;
    const qty = Number(item.quantity || '0');
    if (Number.isFinite(qty) && qty > 0) {
      requestedQtyByMasterId.set(
        item.masterItemId,
        (requestedQtyByMasterId.get(item.masterItemId) ?? 0) + qty
      );
    }
  }

  const handleSelectMasterOption = (index: number, option: ComboboxOption) => {
    const selected = option.raw as NameMasterItem | undefined;
    if (!selected) return;

    setValue(`items.${index}.masterItemId`, selected.id);
    setValue(
      `items.${index}.masterQuery`,
      selected.companyName
        ? `${selected.companyName} ${selected.name}`
        : selected.name
    );
    setValue(`items.${index}.itemType`, selected.itemType);
    setValue(
      `items.${index}.description`,
      formatMasterItemDescription(selected),
      { shouldValidate: true }
    );
    if (selected.salePrice !== null) {
      setValue(`items.${index}.unitPrice`, String(selected.salePrice), {
        shouldValidate: true,
      });
    }
    setValue(
      `items.${index}.discountPercent`,
      String(selected.defaultDiscount ?? 0)
    );
    setValue(`items.${index}.taxRate`, String(selected.taxRate ?? 0));
    setValue(`items.${index}.hsnSac`, selected.hsnSac ?? '');
  };

  const handleClearMasterOption = (index: number) => {
    setValue(`items.${index}.masterItemId`, null);
    setValue(`items.${index}.masterQuery`, '');
  };

  const handleRemoveRow = (index: number) => {
    handleClearMasterOption(index);
    remove(index);
  };

  let subtotal = 0;
  let itemDiscountTotal = 0;
  let totalTaxable = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;

  for (const item of watchedItems) {
    const qty = Number(item.quantity || '0');
    const price = Number(item.unitPrice || '0');
    const rawDiscPct = Number(item.discountPercent || '0');
    const taxRate = Number(item.taxRate || '0');
    if (Number.isFinite(qty) && Number.isFinite(price) && qty > 0 && price >= 0) {
      const lineSub = round2(qty * price);
      const safePct = Math.min(
        100,
        Math.max(0, Number.isFinite(rawDiscPct) ? rawDiscPct : 0)
      );
      const safeItemDisc = round2((lineSub * safePct) / 100);
      const taxable = round2(Math.max(0, lineSub - safeItemDisc));
      const halfRate = (Number.isFinite(taxRate) ? taxRate : 0) / 2;
      const lineCgst = round2((taxable * halfRate) / 100);
      const lineSgst = round2((taxable * halfRate) / 100);

      subtotal = round2(subtotal + lineSub);
      itemDiscountTotal = round2(itemDiscountTotal + safeItemDisc);
      totalTaxable = round2(totalTaxable + taxable);
      cgstAmount = round2(cgstAmount + lineCgst);
      sgstAmount = round2(sgstAmount + lineSgst);
    }
  }

  const extraDiscount = Number.isFinite(watchedDiscount)
    ? Math.max(0, watchedDiscount)
    : 0;
  const taxAmount = round2(cgstAmount + sgstAmount);
  const totalAmount = round2(
    Math.max(0, subtotal - itemDiscountTotal - extraDiscount + taxAmount)
  );
  const safeInitialPay =
    Number.isFinite(watchedInitialPay) && watchedInitialPay > 0
      ? watchedInitialPay
      : 0;
  const dueAmount = round2(Math.max(0, totalAmount - safeInitialPay));

  const createMutation = useMutation({
    mutationFn: async (values: CreateInvoiceFormValues) => {
      if (!customerId) throw new Error('Customer ID is required');
      const extraDisc = round2(Number(values.discountAmount || '0'));
      if (extraDisc + itemDiscountTotal > subtotal) {
        throw new Error('Total discount cannot exceed the subtotal');
      }
      const initPay = values.initialPaymentAmount.trim()
        ? round2(Number(values.initialPaymentAmount))
        : 0;
      if (initPay > totalAmount) {
        throw new Error('Paid amount cannot exceed the invoice total');
      }

      for (const [masterId, totalRequested] of requestedQtyByMasterId.entries()) {
        const master = masterById.get(masterId);
        if (master && master.stockQty !== null && totalRequested > master.stockQty) {
          throw new Error(
            `Insufficient stock for "${master.name}": requested ${totalRequested}, only ${master.stockQty} available`
          );
        }
      }

      const response = await api.post<{ invoice: Invoice }>('/invoices', {
        customerId,
        prescriptionId:
          values.prescriptionId !== 'NONE' ? values.prescriptionId : null,
        deliveryDate: values.deliveryDate || null,
        dueDate: values.deliveryDate || null,
        discountAmount: extraDisc,
        remark: values.remark.trim() || null,
        notes: values.remark.trim() || null,
        items: values.items.map((item) => ({
          masterItemId: item.masterItemId || null,
          itemType: item.itemType,
          description: item.description.trim(),
          hsnSac: item.hsnSac.trim() || null,
          quantity: Number(item.quantity),
          unitPrice: round2(Number(item.unitPrice)),
          discountPercent: round2(
            Math.min(100, Math.max(0, Number(item.discountPercent || '0')))
          ),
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
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['customer', customerId, 'invoices'],
        }),
        queryClient.invalidateQueries({
          queryKey: masterQueryKeys.all,
        }),
      ]);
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

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[#E5E7EB]">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-[#2A9D8F]" />
                  Line Items
                </CardTitle>
                <CardDescription>
                  Add frames, lenses, contact lenses, or services with per-item discount and GST.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  append({
                    masterItemId: null,
                    masterQuery: '',
                    itemType: 'LENS',
                    description: '',
                    hsnSac: '',
                    quantity: '1',
                    unitPrice: '',
                    discountPercent: '0',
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
                const linkedMaster = rowItem?.masterItemId
                  ? masterById.get(rowItem.masterItemId)
                  : undefined;
                const totalMasterRequested = linkedMaster
                  ? requestedQtyByMasterId.get(linkedMaster.id) ?? 0
                  : 0;
                const exceedsStock =
                  linkedMaster !== undefined &&
                  linkedMaster.stockQty !== null &&
                  totalMasterRequested > linkedMaster.stockQty;
                const qty = Math.max(0, Number(rowItem?.quantity || '0'));
                const price = Math.max(0, Number(rowItem?.unitPrice || '0'));
                const rawDiscPct = Number(rowItem?.discountPercent || '0');
                const gst = Math.max(0, Number(rowItem?.taxRate || '0'));
                const lineGross = round2(qty * price);
                const safePct = Math.min(
                  100,
                  Math.max(0, Number.isFinite(rawDiscPct) ? rawDiscPct : 0)
                );
                const safeDisc = round2((lineGross * safePct) / 100);
                const taxable = round2(Math.max(0, lineGross - safeDisc));
                const halfGst = (Number.isFinite(gst) ? gst : 0) / 2;
                const lineTax = round2(
                  round2((taxable * halfGst) / 100) +
                    round2((taxable * halfGst) / 100)
                );
                const lineTotal = round2(
                  Number.isFinite(taxable + lineTax) ? taxable + lineTax : 0
                );

                return (
                  <div
                    key={field.id}
                    className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F6F8F9]/60 p-3.5"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="space-y-1 sm:col-span-3">
                        <Label>Type</Label>
                        <Controller
                          name={`items.${index}.itemType`}
                          control={control}
                          render={({ field: f }) => (
                            <Select value={f.value} onValueChange={f.onChange}>
                              <SelectTrigger className="bg-white">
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

                      <div className="space-y-1 sm:col-span-6">
                        <div className="flex items-center justify-between gap-2">
                          <Label>Pick from Master (Optional)</Label>
                          {linkedMaster && linkedMaster.stockQty !== null && (
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                                exceedsStock
                                  ? 'border-[#9F1239]/30 bg-[#FCE7EA] text-[#9F1239]'
                                  : linkedMaster.stockQty <= 2
                                    ? 'border-amber-200 bg-amber-50 text-amber-700'
                                    : 'border-[#E5E7EB] bg-white text-[#6B7280]'
                              }`}
                            >
                              Stock: {linkedMaster.stockQty}
                            </span>
                          )}
                        </div>
                        <Controller
                          name={`items.${index}.masterQuery`}
                          control={control}
                          render={({ field: f }) => (
                            <SmartAlphabetCombobox
                              value={f.value}
                              onChange={(val) => {
                                f.onChange(val);
                                if (!val.trim() && rowItem?.masterItemId) {
                                  handleClearMasterOption(index);
                                }
                              }}
                              onSelectOption={(opt) =>
                                handleSelectMasterOption(index, opt)
                              }
                              onClearSelection={() =>
                                handleClearMasterOption(index)
                              }
                              options={masterOptions}
                              isLoading={masterItemsQuery.isLoading}
                              placeholder="Search active frames or lenses..."
                              inputClassName="bg-white"
                              allowQuickAdd
                              onQuickAdd={async (text) => {
                                const targetType =
                                  rowItem?.itemType === 'LENS' ? 'LENS' : 'FRAME';
                                const created = await createMasterItem({
                                  itemType: targetType,
                                  name: text,
                                  stockQty: null,
                                });
                                await queryClient.invalidateQueries({
                                  queryKey: masterQueryKeys.all,
                                });
                                return masterItemToComboboxOption(created, true);
                              }}
                            />
                          )}
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-3">
                        <Label>HSN / SAC</Label>
                        <Input
                          placeholder="Optional HSN"
                          className="bg-white font-mono"
                          {...register(`items.${index}.hsnSac`)}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label>Description of Goods *</Label>
                      <Textarea
                        rows={2}
                        placeholder="e.g. Titan Rimless Frame / Essilor BRC 1.60"
                        className="min-h-[56px] bg-white"
                        {...register(`items.${index}.description`)}
                      />
                      {errors.items?.[index]?.description && (
                        <p className="text-xs text-[#9F1239]">
                          {errors.items[index]?.description?.message}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-12 sm:items-end">
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Qty</Label>
                        <Input
                          type="number"
                          min={1}
                          className={`bg-white font-mono ${
                            exceedsStock
                              ? 'border-[#9F1239] focus-visible:ring-[#9F1239]'
                              : ''
                          }`}
                          {...register(`items.${index}.quantity`)}
                        />
                        {exceedsStock && linkedMaster && (
                          <p className="text-[11px] font-medium text-[#9F1239]">
                            Max {linkedMaster.stockQty} available
                          </p>
                        )}
                      </div>

                      <div className="space-y-1 sm:col-span-3">
                        <Label>Price (₹)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="1500.00"
                          className="bg-white font-mono"
                          {...register(`items.${index}.unitPrice`)}
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label>Dis. %</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          max={100}
                          placeholder="0"
                          className="bg-white font-mono"
                          {...register(`items.${index}.discountPercent`, {
                            onChange: (e) => {
                              const num = Number(e.target.value);
                              if (Number.isFinite(num) && num > 100) {
                                setValue(`items.${index}.discountPercent`, '100');
                              } else if (Number.isFinite(num) && num < 0) {
                                setValue(`items.${index}.discountPercent`, '0');
                              }
                            },
                          })}
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label>GST %</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          max={100}
                          placeholder="0"
                          className="bg-white font-mono"
                          {...register(`items.${index}.taxRate`)}
                        />
                      </div>

                      <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                        <div className="text-right">
                          <span className="block text-[10px] uppercase text-[#9CA3AF]">
                            Taxable: ₹{taxable.toFixed(2)}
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
                            onClick={() => handleRemoveRow(index)}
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
                <Label htmlFor="deliveryDate">Delivery Date (optional)</Label>
                <Input id="deliveryDate" type="date" {...register('deliveryDate')} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="invoiceRemark">Remark</Label>
                <Textarea
                  id="invoiceRemark"
                  rows={2}
                  placeholder="Delivery note or special instructions..."
                  {...register('remark')}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader className="border-b border-[#E5E7EB]">
              <CardTitle>Summary &amp; Payment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Taxable</span>
                  <span className="font-mono">₹{totalTaxable.toFixed(2)}</span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="discountAmount"
                    className="text-sm font-normal text-[#6B7280]"
                  >
                    Extra Discount (₹)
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
                  <span className="text-[#6B7280]">CGST</span>
                  <span className="font-mono">₹{cgstAmount.toFixed(2)}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-[#6B7280]">SGST</span>
                  <span className="font-mono">₹{sgstAmount.toFixed(2)}</span>
                </div>

                <div className="flex justify-between border-t border-[#E5E7EB] pt-2 text-base font-semibold">
                  <span>Total</span>
                  <span className="font-mono">₹{totalAmount.toFixed(2)}</span>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F6F8F9] p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Paid Amt (optional)
                </p>

                <div className="space-y-1">
                  <Label htmlFor="initialPaymentAmount">Paid Amt (₹)</Label>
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
                  <Label>Payment Mode</Label>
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
                  <span className="text-[#6B7280]">Due Amt</span>
                  <span className="font-mono text-[#9F1239]">
                    ₹{dueAmount.toFixed(2)}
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
