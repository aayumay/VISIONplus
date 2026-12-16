import type {
  Invoice,
  InvoiceItem,
  Payment,
  Prisma,
  User,
} from '@prisma/client';

type UserSummary = Pick<User, 'id' | 'name' | 'role'>;

export type InvoiceWithDetails = Invoice & {
  items?: InvoiceItem[];
  payments?: Array<Payment & { receivedBy?: UserSummary | null }>;
  createdBy?: UserSummary | null;
  prescription?: {
    id: string;
    prescriptionCode: string;
    rxType: string;
    prescriptionDate: Date;
  } | null;
  _count?: {
    items: number;
    payments: number;
  };
};

function fmtMoney(val: Prisma.Decimal): string {
  return val.toFixed(2);
}

export function serializeInvoiceItem(item: InvoiceItem) {
  return {
    id: item.id,
    invoiceId: item.invoiceId,
    masterItemId: item.masterItemId,
    itemType: item.itemType,
    description: item.description,
    hsnSac: item.hsnSac,
    quantity: item.quantity,
    unitPrice: fmtMoney(item.unitPrice),
    discountPercent: fmtMoney(item.discountPercent),
    discount: fmtMoney(item.discountAmount),
    discountAmount: fmtMoney(item.discountAmount),
    taxRate: fmtMoney(item.taxRate),
    taxAmount: fmtMoney(item.taxAmount),
    lineTotal: fmtMoney(item.lineTotal),
    createdAt: item.createdAt.toISOString(),
  };
}

export function serializePayment(
  payment: Payment & { receivedBy?: UserSummary | null }
) {
  return {
    id: payment.id,
    invoiceId: payment.invoiceId,
    amount: fmtMoney(payment.amount),
    method: payment.method,
    reference: payment.reference,
    paidAt: payment.paidAt.toISOString(),
    notes: payment.notes,
    receivedById: payment.receivedById,
    ...(payment.receivedBy !== undefined
      ? { receivedBy: payment.receivedBy }
      : {}),
    createdAt: payment.createdAt.toISOString(),
  };
}

export function serializeInvoice(invoice: InvoiceWithDetails) {
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerId: invoice.customerId,
    prescriptionId: invoice.prescriptionId,
    status: invoice.status,
    invoiceDate: invoice.invoiceDate.toISOString(),
    dueDate:
      (invoice.deliveryDate ?? invoice.dueDate)?.toISOString().slice(0, 10) ??
      null,
    deliveryDate:
      (invoice.deliveryDate ?? invoice.dueDate)?.toISOString().slice(0, 10) ??
      null,
    subtotal: fmtMoney(invoice.subtotal),
    discountAmount: fmtMoney(invoice.discountAmount),
    taxAmount: fmtMoney(invoice.taxAmount),
    totalAmount: fmtMoney(invoice.totalAmount),
    amountPaid: fmtMoney(invoice.amountPaid),
    balanceDue: fmtMoney(invoice.balanceDue),
    customerSnapshot: invoice.customerSnapshot,
    shopSnapshot: invoice.shopSnapshot,
    notes: invoice.remark ?? invoice.notes,
    remark: invoice.remark ?? invoice.notes,
    cancelledAt: invoice.cancelledAt ? invoice.cancelledAt.toISOString() : null,
    cancelReason: invoice.cancelReason,
    createdById: invoice.createdById,
    ...(invoice.createdBy !== undefined
      ? { createdBy: invoice.createdBy }
      : {}),
    ...(invoice.prescription !== undefined
      ? {
          prescription: invoice.prescription
            ? {
                ...invoice.prescription,
                prescriptionDate: invoice.prescription.prescriptionDate
                  .toISOString()
                  .slice(0, 10),
              }
            : null,
        }
      : {}),
    ...(invoice.items ? { items: invoice.items.map(serializeInvoiceItem) } : {}),
    ...(invoice.payments
      ? { payments: invoice.payments.map(serializePayment) }
      : {}),
    ...(invoice._count ? { _count: invoice._count } : {}),
    createdAt: invoice.createdAt.toISOString(),
    updatedAt: invoice.updatedAt.toISOString(),
  };
}
