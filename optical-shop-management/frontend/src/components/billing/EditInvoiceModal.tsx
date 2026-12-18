import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { numberToIndianCurrencyWords } from '@/components/billing/PrintableInvoiceSheet';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { api, getApiErrorMessage } from '@/services/api';
import { masterQueryKeys } from '@/services/masters';
import type { Invoice, InvoiceItemType, ShopSettings } from '@/types/api';

interface EditInvoiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice;
}

interface EditableItemRow {
  localId: string;
  id?: string;
  masterItemId: string | null;
  itemType: InvoiceItemType;
  description: string;
  hsnSac: string;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxRate: string;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatShopAddress(shop: Invoice['shopSnapshot']): string {
  return (
    shop.address?.trim() ||
    [
      shop.addressLine1,
      shop.addressLine2,
      shop.city,
      shop.pincode ? `${shop.state} ${shop.pincode}` : shop.state,
    ]
      .filter(Boolean)
      .join(', ')
  );
}

function formatCustomerAddress(
  customer: Invoice['customerSnapshot']
): string {
  return [customer.address, customer.city, customer.pincode]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(', ');
}

function createEditableRows(invoice: Invoice): EditableItemRow[] {
  const existing = invoice.items ?? [];
  if (existing.length === 0) {
    return [
      {
        localId: `edit-row-${Date.now()}`,
        masterItemId: null,
        itemType: 'OTHER',
        description: '',
        hsnSac: '',
        quantity: '1',
        unitPrice: '0',
        discountPercent: '0',
        taxRate: '0',
      },
    ];
  }
  return existing.map((item) => ({
    localId: item.id,
    id: item.id,
    masterItemId: item.masterItemId,
    itemType: item.itemType,
    description: item.description,
    hsnSac: item.hsnSac ?? '',
    quantity: String(item.quantity),
    unitPrice: String(Number(item.unitPrice)),
    discountPercent: String(Number(item.discountPercent ?? 0)),
    taxRate: String(Number(item.taxRate ?? 0)),
  }));
}

export function EditInvoiceModal({
  open,
  onOpenChange,
  invoice,
}: EditInvoiceModalProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [formError, setFormError] = useState<string | null>(null);
  const [syncingSettings, setSyncingSettings] = useState(false);

  const [shopName, setShopName] = useState('');
  const [gstin, setGstin] = useState('');
  const [watermarkText, setWatermarkText] = useState('');
  const [signatureText, setSignatureText] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [shopEmail, setShopEmail] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopState, setShopState] = useState('');
  const [shopTerms, setShopTerms] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [remark, setRemark] = useState('');

  const [rows, setRows] = useState<EditableItemRow[]>([]);

  useEffect(() => {
    if (!open) return;
    const s = invoice.shopSnapshot;
    const c = invoice.customerSnapshot;
    setFormError(null);
    setShopName(s.shopName ?? '');
    setGstin(s.gstin ?? '');
    setWatermarkText(s.watermarkText ?? '');
    setSignatureText(s.signatureText ?? '');
    setShopAddress(formatShopAddress(s));
    setShopEmail(s.email ?? '');
    setShopPhone(
      [s.phone, s.alternatePhone]
        .map((v) => v?.trim())
        .filter(Boolean)
        .join(' ')
    );
    setShopState(s.state ?? '');
    setShopTerms(s.terms ?? '');
    setCustomerName(c.name ?? '');
    setCustomerPhone(c.phone ?? '');
    setCustomerAddress(formatCustomerAddress(c));
    setInvoiceNumber(invoice.invoiceNumber ?? '');
    setInvoiceDate(invoice.invoiceDate.slice(0, 10));
    setDeliveryDate((invoice.deliveryDate ?? invoice.dueDate ?? '').slice(0, 10));
    setRemark(invoice.remark ?? invoice.notes ?? '');
    setRows(createEditableRows(invoice));
  }, [open, invoice]);

  const preservedExtraDiscount = useMemo(() => {
    const oldItemsDisc = (invoice.items ?? []).reduce(
      (acc, item) => acc + Number(item.discountAmount ?? item.discount ?? 0),
      0
    );
    return round2(Math.max(0, Number(invoice.discountAmount || 0) - oldItemsDisc));
  }, [invoice]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDiscountTotal = 0;
    let totalTaxable = 0;
    let cgst = 0;
    let sgst = 0;

    for (const row of rows) {
      const qty = Math.max(0, Number(row.quantity || '0'));
      const price = Math.max(0, Number(row.unitPrice || '0'));
      const discPct = Math.min(
        100,
        Math.max(0, Number(row.discountPercent || '0'))
      );
      const gst = Math.min(100, Math.max(0, Number(row.taxRate || '0')));
      if (!Number.isFinite(qty) || !Number.isFinite(price)) continue;

      const gross = round2(qty * price);
      const discAmt = round2((gross * discPct) / 100);
      const taxable = round2(Math.max(0, gross - discAmt));
      const halfRate = gst / 2;
      const lineCgst = round2((taxable * halfRate) / 100);
      const lineSgst = round2((taxable * halfRate) / 100);

      subtotal = round2(subtotal + gross);
      itemDiscountTotal = round2(itemDiscountTotal + discAmt);
      totalTaxable = round2(totalTaxable + taxable);
      cgst = round2(cgst + lineCgst);
      sgst = round2(sgst + lineSgst);
    }

    const taxTotal = round2(cgst + sgst);
    const totalDiscount = round2(itemDiscountTotal + preservedExtraDiscount);
    const grandTotal = round2(
      Math.max(0, subtotal - totalDiscount + taxTotal)
    );
    const paidAmt = round2(Number(invoice.amountPaid || '0'));
    const dueAmt = round2(Math.max(0, grandTotal - paidAmt));

    return {
      subtotal,
      totalDiscount,
      totalTaxable,
      cgst,
      sgst,
      taxTotal,
      grandTotal,
      paidAmt,
      dueAmt,
    };
  }, [rows, preservedExtraDiscount, invoice.amountPaid]);

  const handleSyncLatestShopSettings = async () => {
    setFormError(null);
    setSyncingSettings(true);
    try {
      const res = await api.get<{ settings: ShopSettings }>('/settings');
      const s = res.data.settings;
      const formattedAddress = [
        s.addressLine1,
        s.addressLine2,
        s.city,
        s.pincode ? `${s.state} ${s.pincode}` : s.state,
      ]
        .filter(Boolean)
        .join(', ');
      const combinedPhones = [s.phone, s.alternatePhone]
        .map((v) => v?.trim())
        .filter(Boolean)
        .join(' ');

      setShopName(s.shopName);
      setGstin(s.gstin ?? '');
      setWatermarkText(s.watermarkText ?? '');
      setSignatureText(s.signatureText ?? '');
      setShopAddress(formattedAddress);
      setShopEmail(s.email ?? '');
      setShopPhone(combinedPhones);
      setShopState(s.state ?? '');
      setShopTerms(s.terms ?? '');
      showToast('Synced latest shop settings into this invoice.');
    } catch (err) {
      setFormError(getApiErrorMessage(err));
    } finally {
      setSyncingSettings(false);
    }
  };

  const updateRow = (index: number, patch: Partial<EditableItemRow>) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      {
        localId: `edit-row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        masterItemId: null,
        itemType: 'OTHER',
        description: '',
        hsnSac: '',
        quantity: '1',
        unitPrice: '',
        discountPercent: '0',
        taxRate: '0',
      },
    ]);
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!shopName.trim()) {
        throw new Error('Shop name is required');
      }
      if (!customerName.trim()) {
        throw new Error('Customer name is required');
      }
      if (!invoiceNumber.trim()) {
        throw new Error('Invoice number is required');
      }
      if (!invoiceDate.trim()) {
        throw new Error('Invoice date is required');
      }

      const preparedItems = rows.map((row, idx) => {
        if (!row.description.trim()) {
          throw new Error(`Row ${idx + 1}: Description is required`);
        }
        const qty = Number(row.quantity);
        if (!Number.isInteger(qty) || qty < 1) {
          throw new Error(`Row ${idx + 1}: Quantity must be at least 1`);
        }
        const unitPrice = Number(row.unitPrice || '0');
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error(`Row ${idx + 1}: Enter a valid price`);
        }
        const discountPercent = Number(row.discountPercent || '0');
        if (
          !Number.isFinite(discountPercent) ||
          discountPercent < 0 ||
          discountPercent > 100
        ) {
          throw new Error(`Row ${idx + 1}: Dis. % must be between 0 and 100`);
        }
        const taxRate = Number(row.taxRate || '0');
        if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
          throw new Error(`Row ${idx + 1}: GST % must be between 0 and 100`);
        }
        return {
          ...(row.id ? { id: row.id } : {}),
          masterItemId: row.masterItemId,
          itemType: row.itemType,
          description: row.description.trim(),
          hsnSac: row.hsnSac.trim() || null,
          quantity: qty,
          unitPrice: round2(unitPrice),
          discountPercent: round2(discountPercent),
          taxRate: round2(taxRate),
        };
      });

      const response = await api.patch<{ invoice: Invoice }>(
        `/invoices/${invoice.id}`,
        {
          invoiceNumber: invoiceNumber.trim(),
          invoiceDate: invoiceDate.trim(),
          deliveryDate: deliveryDate.trim() || null,
          remark: remark.trim() || null,
          shopSnapshot: {
            shopName: shopName.trim(),
            gstin: gstin.trim() || null,
            watermarkText: watermarkText.trim() || null,
            signatureText: signatureText.trim() || null,
            address: shopAddress.trim() || null,
            email: shopEmail.trim() || null,
            phone: shopPhone.trim() || null,
            alternatePhone: null,
            state: shopState.trim() || null,
            terms: shopTerms.replace(/\r\n?/g, '\n').trim() || null,
          },
          customerSnapshot: {
            name: customerName.trim(),
            phone: customerPhone.trim() || null,
            address: customerAddress.trim() || null,
            city: null,
            pincode: null,
          },
          items: preparedItems,
        }
      );
      return response.data.invoice;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['invoice', invoice.id] }),
        queryClient.invalidateQueries({
          queryKey: ['customer', invoice.customerId, 'invoices'],
        }),
        queryClient.invalidateQueries({ queryKey: ['invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['counter'] }),
        queryClient.invalidateQueries({ queryKey: masterQueryKeys.all }),
      ]);
      showToast('Invoice updated successfully.');
      onOpenChange(false);
    },
    onError: (err) => {
      setFormError(
        err instanceof Error && !('response' in err)
          ? err.message
          : getApiErrorMessage(err)
      );
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[4%] flex max-h-[92vh] max-w-[96vw] flex-col overflow-hidden sm:max-w-[980px] print:hidden">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="font-mono text-base">
            Edit Invoice — {invoice.invoiceNumber}
          </DialogTitle>
          <DialogDescription>
            Customize bill header, terms, customer snapshot, and line items for this invoice.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto bg-[#F8FAFC] p-5">
          {formError && (
            <Alert variant="blush">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-2.5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#111315]">
                  1. Shop Header &amp; Bill Settings (This Invoice)
                </h3>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={syncingSettings}
                onClick={handleSyncLatestShopSettings}
                className="h-7 gap-1.5 border-[#2A9D8F]/35 bg-[#E6F6F4]/60 px-2.5 text-xs text-[#2A9D8F] hover:bg-[#E6F6F4]"
              >
                <RefreshCw
                  className={`h-3 w-3 ${syncingSettings ? 'animate-spin' : ''}`}
                />
                Sync Latest Shop Settings
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Shop Name *</Label>
                <Input
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">GSTIN</Label>
                <Input
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  placeholder="No Need G.S.T."
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Watermark Text</Label>
                <Input
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder={shopName || 'VISION + OPTICIAN'}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Signature Name</Label>
                <Input
                  value={signatureText}
                  onChange={(e) => setSignatureText(e.target.value)}
                  placeholder={shopName || 'VISION + OPTICIAN'}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Address</Label>
                <Input
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input
                  value={shopEmail}
                  onChange={(e) => setShopEmail(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Mobile</Label>
                <Input
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  placeholder="9431404913 6207995932"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">State</Label>
                <Input
                  value={shopState}
                  onChange={(e) => setShopState(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                <Label className="text-xs">
                  Terms (Use Enter for multiple centered lines)
                </Label>
                <Textarea
                  rows={3}
                  maxLength={600}
                  value={shopTerms}
                  onChange={(e) => setShopTerms(e.target.value)}
                  placeholder="Line 1&#10;Line 2"
                  className="text-xs"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 space-y-3.5">
            <h3 className="border-b border-[#E5E7EB] pb-2 text-xs font-semibold uppercase tracking-wider text-[#111315]">
              2. Customer &amp; Invoice Meta
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Customer Name *</Label>
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Mobile No.</Label>
                <Input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Customer Address</Label>
                <Input
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Invoice No *</Label>
                <Input
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Invoice Date *</Label>
                <Input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Delivery Date</Label>
                <Input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Remark</Label>
                <Input
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="Optional remark"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#111315]">
                3. Line Items
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addRow}
                className="h-7 gap-1 px-2.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </Button>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    <th className="w-8 px-2 py-2 text-center">SN</th>
                    <th className="min-w-[200px] px-2 py-2 text-left">
                      Description *
                    </th>
                    <th className="w-24 px-2 py-2 text-left">HSN / SAC</th>
                    <th className="w-16 px-2 py-2 text-right">Qty</th>
                    <th className="w-24 px-2 py-2 text-right">Price</th>
                    <th className="w-20 px-2 py-2 text-right">Dis. %</th>
                    <th className="w-20 px-2 py-2 text-right">GST %</th>
                    <th className="w-24 px-2 py-2 text-right">Amount</th>
                    <th className="w-9 px-1 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {rows.map((row, idx) => {
                    const qty = Math.max(0, Number(row.quantity || '0'));
                    const price = Math.max(0, Number(row.unitPrice || '0'));
                    const discPct = Math.min(
                      100,
                      Math.max(0, Number(row.discountPercent || '0'))
                    );
                    const gst = Math.min(
                      100,
                      Math.max(0, Number(row.taxRate || '0'))
                    );
                    const gross = round2(qty * price);
                    const discAmt = round2((gross * discPct) / 100);
                    const taxable = round2(Math.max(0, gross - discAmt));
                    const halfGst = gst / 2;
                    const lineAmount = round2(
                      taxable +
                        round2((taxable * halfGst) / 100) +
                        round2((taxable * halfGst) / 100)
                    );

                    return (
                      <tr key={row.localId}>
                        <td className="px-2 py-1.5 text-center align-top font-mono text-[11px] text-[#9CA3AF]">
                          {idx + 1}
                        </td>
                        <td className="px-1.5 py-1.5 align-top">
                          <Textarea
                            rows={2}
                            value={row.description}
                            onChange={(e) =>
                              updateRow(idx, { description: e.target.value })
                            }
                            placeholder="Description of goods..."
                            className="min-h-[42px] text-xs"
                          />
                        </td>
                        <td className="px-1.5 py-1.5 align-top">
                          <Input
                            value={row.hsnSac}
                            onChange={(e) =>
                              updateRow(idx, { hsnSac: e.target.value })
                            }
                            placeholder="HSN"
                            className="h-8 font-mono text-xs"
                          />
                        </td>
                        <td className="px-1.5 py-1.5 align-top">
                          <Input
                            type="number"
                            min={1}
                            value={row.quantity}
                            onChange={(e) =>
                              updateRow(idx, { quantity: e.target.value })
                            }
                            className="h-8 px-2 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-1.5 py-1.5 align-top">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.unitPrice}
                            onChange={(e) =>
                              updateRow(idx, { unitPrice: e.target.value })
                            }
                            className="h-8 px-2 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-1.5 py-1.5 align-top">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={row.discountPercent}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                updateRow(idx, { discountPercent: '' });
                                return;
                              }
                              const num = Number(raw);
                              if (!Number.isFinite(num)) return;
                              updateRow(idx, {
                                discountPercent:
                                  num > 100 ? '100' : num < 0 ? '0' : raw,
                              });
                            }}
                            className="h-8 px-2 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-1.5 py-1.5 align-top">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={row.taxRate}
                            onChange={(e) =>
                              updateRow(idx, { taxRate: e.target.value })
                            }
                            className="h-8 px-2 text-right font-mono text-xs"
                          />
                        </td>
                        <td className="px-2 py-2 text-right align-top font-mono font-semibold text-[#111315]">
                          ₹{lineAmount.toFixed(2)}
                        </td>
                        <td className="px-1 py-1.5 text-center align-top">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={rows.length <= 1}
                            onClick={() => removeRow(idx)}
                            className="h-8 w-8 text-[#9F1239] hover:bg-[#FCE7EA] disabled:opacity-35"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="shrink-0 border-t border-[#E5E7EB] bg-white px-5 py-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="space-y-0.5 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#6B7280]">
                <span>
                  Taxable:{' '}
                  <strong className="font-mono text-[#111315]">
                    ₹{totals.totalTaxable.toFixed(2)}
                  </strong>
                </span>
                <span>
                  CGST:{' '}
                  <strong className="font-mono text-[#111315]">
                    ₹{totals.cgst.toFixed(2)}
                  </strong>
                </span>
                <span>
                  SGST:{' '}
                  <strong className="font-mono text-[#111315]">
                    ₹{totals.sgst.toFixed(2)}
                  </strong>
                </span>
                <span>
                  Grand Total:{' '}
                  <strong className="font-mono text-[#111315]">
                    ₹{totals.grandTotal.toFixed(2)}
                  </strong>
                </span>
                <span className="text-[#2A9D8F]">
                  Paid:{' '}
                  <strong className="font-mono">
                    ₹{totals.paidAmt.toFixed(2)}
                  </strong>
                </span>
                <span className="text-[#9F1239]">
                  Due Amt:{' '}
                  <strong className="font-mono">
                    ₹{totals.dueAmt.toFixed(2)}
                  </strong>
                </span>
              </div>
              <p className="text-[11px] font-medium text-[#6B7280]">
                In Words: {numberToIndianCurrencyWords(totals.grandTotal)}
              </p>
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="teal"
                size="sm"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
                className="gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
