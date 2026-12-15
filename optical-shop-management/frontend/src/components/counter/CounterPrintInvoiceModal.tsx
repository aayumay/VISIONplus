import { createPortal } from 'react-dom';
import { Printer, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { Invoice, Prescription } from '@/types/api';

interface CounterPrintInvoiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  prescription?: Prescription | null;
  onNewEntry?: () => void;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function fmt2(n: number): string {
  return round2(n).toFixed(2);
}

function computeInvoiceTaxSplit(invoice: Invoice) {
  const totalTax = Number(invoice.taxAmount || '0');
  const shopState = (invoice.shopSnapshot.state ?? '').trim().toLowerCase();
  const custState = (
    invoice.customerSnapshot.state ??
    invoice.shopSnapshot.state ??
    ''
  )
    .trim()
    .toLowerCase();
  const isIntraState = !custState || custState === shopState;

  if (!isIntraState) {
    return {
      isIntraState: false,
      cgst: '0.00',
      sgst: '0.00',
      igst: fmt2(totalTax),
    };
  }

  const cgstNum = round2(totalTax / 2);
  const sgstNum = round2(totalTax - cgstNum);
  return {
    isIntraState: true,
    cgst: fmt2(cgstNum),
    sgst: fmt2(sgstNum),
    igst: '0.00',
  };
}

function A4HalfPageInvoiceSheet({
  invoice,
  prescription,
}: {
  invoice: Invoice;
  prescription?: Prescription | null;
}) {
  const shop = invoice.shopSnapshot;
  const customer = invoice.customerSnapshot;
  const items = invoice.items ?? [];
  const taxSplit = computeInvoiceTaxSplit(invoice);
  const hasTax = Number(invoice.taxAmount || '0') > 0;
  const rxCode =
    prescription?.prescriptionCode ?? invoice.prescription?.prescriptionCode;

  return (
    <div className="mx-auto w-full max-w-[210mm] bg-white text-[#111315]">
      <div className="border border-[#E5E7EB] p-5 print:border-[#D1D5DB] print:p-4">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[#111315]">
              {shop.shopName}
            </h2>
            {shop.tagline && (
              <p className="text-[11px] text-[#6B7280]">{shop.tagline}</p>
            )}
            <p className="mt-1 text-[11px] text-[#4B5563]">
              {shop.addressLine1}
              {shop.addressLine2 ? `, ${shop.addressLine2}` : ''}
              {`, ${shop.city}, ${shop.state} - ${shop.pincode}`}
            </p>
            <p className="text-[11px] text-[#4B5563]">
              Ph: {shop.phone}
              {shop.email ? ` | ${shop.email}` : ''}
              {shop.gstin ? ` | GSTIN: ${shop.gstin}` : ''}
            </p>
          </div>

          <div className="text-right text-[11px]">
            <p className="font-semibold uppercase tracking-wider text-[#6B7280]">
              {shop.gstin ? 'Tax Invoice' : 'Retail Bill'}
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#111315]">
              {invoice.invoiceNumber}
            </p>
            <p className="mt-0.5 text-[#4B5563]">
              Date: {new Date(invoice.invoiceDate).toLocaleDateString()}
            </p>
            {invoice.dueDate && (
              <p className="text-[#4B5563]">Delivery: {invoice.dueDate}</p>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3 rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-[11px]">
          <div>
            <span className="font-semibold uppercase tracking-wider text-[#6B7280]">
              Bill To:{' '}
            </span>
            <span className="font-semibold text-[#111315]">{customer.name}</span>
            <span className="ml-1.5 font-mono text-[#2A9D8F]">
              ({customer.customerCode})
            </span>
            <p className="text-[#4B5563]">
              Mob: {customer.phone}
              {customer.address ? ` | ${customer.address}` : ''}
              {customer.state ? ` | State: ${customer.state}` : ''}
            </p>
          </div>
          {rxCode && (
            <div className="text-right font-mono text-[11px] text-[#2A9D8F]">
              Rx Ref: {rxCode}
            </div>
          )}
        </div>

        <table className="mt-3 w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              <th className="px-2 py-1.5 text-left">SN</th>
              <th className="px-2 py-1.5 text-left">Item / Description</th>
              <th className="px-2 py-1.5 text-left">HSN</th>
              <th className="px-2 py-1.5 text-right">Qty</th>
              <th className="px-2 py-1.5 text-right">Rate</th>
              <th className="px-2 py-1.5 text-right">Dis.</th>
              <th className="px-2 py-1.5 text-right">Taxable</th>
              <th className="px-2 py-1.5 text-right">GST%</th>
              <th className="px-2 py-1.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {items.map((item, idx) => {
              const rate = Number(item.unitPrice || '0');
              const gross = rate * item.quantity;
              const disc = Number(item.discountAmount || '0');
              const taxable = Math.max(0, gross - disc);
              return (
                <tr key={item.id}>
                  <td className="px-2 py-1.5 align-top text-[#6B7280]">
                    {idx + 1}
                  </td>
                  <td className="px-2 py-1.5 align-top font-medium whitespace-pre-line text-[#111315]">
                    {item.description}
                  </td>
                  <td className="px-2 py-1.5 align-top font-mono text-[#6B7280]">
                    {item.hsnSac || '—'}
                  </td>
                  <td className="px-2 py-1.5 align-top text-right font-mono">
                    {item.quantity}
                  </td>
                  <td className="px-2 py-1.5 align-top text-right font-mono">
                    {fmt2(rate)}
                  </td>
                  <td className="px-2 py-1.5 align-top text-right font-mono">
                    {fmt2(disc)}
                  </td>
                  <td className="px-2 py-1.5 align-top text-right font-mono">
                    {fmt2(taxable)}
                  </td>
                  <td className="px-2 py-1.5 align-top text-right font-mono">
                    {Number(item.taxRate || '0')}%
                  </td>
                  <td className="px-2 py-1.5 align-top text-right font-mono font-semibold">
                    {item.lineTotal}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-3 flex flex-col justify-between gap-4 border-t border-[#E5E7EB] pt-3 sm:flex-row">
          <div className="flex-1 space-y-1 text-[11px] text-[#4B5563]">
            {invoice.notes && (
              <p>
                <span className="font-semibold text-[#111315]">Remark: </span>
                {invoice.notes}
              </p>
            )}
            {invoice.payments && invoice.payments.length > 0 && (
              <p>
                <span className="font-semibold text-[#111315]">Payment: </span>
                {invoice.payments
                  .map((p) => `${p.method} ₹${p.amount}`)
                  .join(', ')}
              </p>
            )}
            <p className="pt-4 text-[10px] text-[#9CA3AF]">
              Thank you for visiting {shop.shopName}.
            </p>
          </div>

          <div className="w-full max-w-[230px] space-y-1 text-[11px] sm:ml-auto">
            <div className="flex justify-between">
              <span className="text-[#6B7280]">Subtotal</span>
              <span className="font-mono">₹{invoice.subtotal}</span>
            </div>
            {Number(invoice.discountAmount) > 0 && (
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Discount</span>
                <span className="font-mono">-₹{invoice.discountAmount}</span>
              </div>
            )}
            {hasTax && taxSplit.isIntraState && (
              <>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">CGST</span>
                  <span className="font-mono">₹{taxSplit.cgst}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">SGST</span>
                  <span className="font-mono">₹{taxSplit.sgst}</span>
                </div>
              </>
            )}
            {hasTax && !taxSplit.isIntraState && (
              <div className="flex justify-between">
                <span className="text-[#6B7280]">IGST</span>
                <span className="font-mono">₹{taxSplit.igst}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-[#E5E7EB] pt-1 text-xs font-bold text-[#111315]">
              <span>Grand Total</span>
              <span className="font-mono">₹{invoice.totalAmount}</span>
            </div>
            <div className="flex justify-between text-[#2A9D8F]">
              <span>Paid</span>
              <span className="font-mono">₹{invoice.amountPaid}</span>
            </div>
            <div className="flex justify-between font-semibold text-[#9F1239]">
              <span>Balance Due</span>
              <span className="font-mono">₹{invoice.balanceDue}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CounterPrintInvoiceModal({
  open,
  onOpenChange,
  invoice,
  prescription,
  onNewEntry,
}: CounterPrintInvoiceModalProps) {
  if (!invoice) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="top-[5%] max-h-[90vh] max-w-4xl overflow-y-auto print:hidden">
          <DialogHeader className="flex flex-row items-center justify-between gap-3 pr-8">
            <DialogTitle className="flex items-center gap-2 font-mono text-base">
              <span>Invoice {invoice.invoiceNumber}</span>
            </DialogTitle>
            <div className="flex items-center gap-2">
              {onNewEntry && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    onNewEntry();
                    onOpenChange(false);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  New Entry
                </Button>
              )}
              <Button
                type="button"
                variant="teal"
                size="sm"
                className="gap-1.5"
                onClick={() => window.print()}
              >
                <Printer className="h-3.5 w-3.5" />
                Print A4 Bill
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => onOpenChange(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </DialogHeader>

          <div className="p-5">
            <A4HalfPageInvoiceSheet
              invoice={invoice}
              prescription={prescription}
            />
          </div>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className="hidden bg-white p-[8mm] print:block">
            <A4HalfPageInvoiceSheet
              invoice={invoice}
              prescription={prescription}
            />
          </div>,
          document.body
        )}
    </>
  );
}
