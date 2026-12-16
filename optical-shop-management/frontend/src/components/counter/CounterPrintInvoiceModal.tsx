import { createPortal } from 'react-dom';
import { Printer, RotateCcw, X } from 'lucide-react';
import { PrintableInvoiceSheet } from '@/components/billing/PrintableInvoiceSheet';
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

export function CounterPrintInvoiceModal({
  open,
  onOpenChange,
  invoice,
  onNewEntry,
}: CounterPrintInvoiceModalProps) {
  if (!invoice) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="top-[4%] max-h-[92vh] max-w-[96vw] overflow-y-auto sm:max-w-[840px] print:hidden">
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

          <div className="overflow-x-auto bg-[#F8FAFC] p-4">
            <div className="mx-auto w-fit shadow-sm">
              <PrintableInvoiceSheet invoice={invoice} />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className="print-bill-root print-invoice-sheet hidden bg-white print:block">
            <PrintableInvoiceSheet invoice={invoice} />
          </div>,
          document.body
        )}
    </>
  );
}
