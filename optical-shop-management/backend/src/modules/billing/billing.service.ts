import { InvoiceStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { generateInvoiceNumber } from '../../utils/codes.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import { buildPaginationMeta } from '../../utils/pagination.js';
import { serializeInvoice, serializePayment } from './billing.serializer.js';
import type {
  CreateInvoiceInput,
  ListInvoicesQuery,
  RecordPaymentInput,
} from './billing.schema.js';

const userSummarySelect = {
  id: true,
  name: true,
  role: true,
} as const;

function toMoneyDecimal(val: number): Prisma.Decimal {
  return new Prisma.Decimal(val.toFixed(2));
}

export async function createInvoice(
  input: CreateInvoiceInput,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const [customer, shopSettings] = await Promise.all([
      tx.customer.findUnique({
        where: { id: input.customerId },
        select: {
          id: true,
          customerCode: true,
          name: true,
          phone: true,
          email: true,
          address: true,
          city: true,
          pincode: true,
          archivedAt: true,
        },
      }),
      tx.shopSettings.findFirst(),
    ]);

    if (!customer) {
      throw new NotFoundError('Customer not found');
    }

    if (customer.archivedAt) {
      throw new BadRequestError(
        'Cannot create an invoice for an archived customer'
      );
    }

    if (!shopSettings) {
      throw new NotFoundError(
        'Shop settings have not been initialized. Run the database seed or register the shop first.'
      );
    }

    if (input.prescriptionId) {
      const rx = await tx.prescription.findFirst({
        where: { id: input.prescriptionId, customerId: customer.id },
        select: { id: true },
      });
      if (!rx) {
        throw new BadRequestError(
          'Referenced prescription does not belong to this customer'
        );
      }
    }

    let subtotal = new Prisma.Decimal(0);
    let taxAmount = new Prisma.Decimal(0);

    const preparedItems = input.items.map((item) => {
      const unitPrice = toMoneyDecimal(item.unitPrice);
      const taxRate = toMoneyDecimal(item.taxRate);
      const lineSubtotal = unitPrice.mul(item.quantity).toDecimalPlaces(2);
      const lineTax = lineSubtotal
        .mul(taxRate)
        .div(100)
        .toDecimalPlaces(2);
      const lineTotal = lineSubtotal.plus(lineTax).toDecimalPlaces(2);

      subtotal = subtotal.plus(lineSubtotal);
      taxAmount = taxAmount.plus(lineTax);

      return {
        itemType: item.itemType,
        description: item.description,
        quantity: item.quantity,
        unitPrice,
        taxRate,
        taxAmount: lineTax,
        lineTotal,
      };
    });

    const discountAmount = toMoneyDecimal(input.discountAmount);
    if (discountAmount.gt(subtotal)) {
      throw new BadRequestError(
        'Discount amount cannot exceed the invoice subtotal'
      );
    }

    const totalAmount = subtotal
      .minus(discountAmount)
      .plus(taxAmount)
      .toDecimalPlaces(2);

    const initialPaymentAmount = input.initialPayment
      ? toMoneyDecimal(input.initialPayment.amount)
      : new Prisma.Decimal(0);

    if (initialPaymentAmount.gt(totalAmount)) {
      throw new BadRequestError(
        'Initial payment cannot exceed the invoice total amount'
      );
    }

    const balanceDue = totalAmount.minus(initialPaymentAmount).toDecimalPlaces(2);

    let status: InvoiceStatus = InvoiceStatus.UNPAID;
    if (balanceDue.lte(0)) {
      status = InvoiceStatus.PAID;
    } else if (initialPaymentAmount.gt(0)) {
      status = InvoiceStatus.PARTIAL;
    }

    const invoiceNumber = await generateInvoiceNumber(tx);

    const customerSnapshot = {
      id: customer.id,
      customerCode: customer.customerCode,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
      city: customer.city,
      pincode: customer.pincode,
    };

    const shopSnapshot = {
      id: shopSettings.id,
      shopName: shopSettings.shopName,
      tagline: shopSettings.tagline,
      phone: shopSettings.phone,
      alternatePhone: shopSettings.alternatePhone,
      email: shopSettings.email,
      addressLine1: shopSettings.addressLine1,
      addressLine2: shopSettings.addressLine2,
      city: shopSettings.city,
      state: shopSettings.state,
      pincode: shopSettings.pincode,
      gstin: shopSettings.gstin,
      hasLogo: Boolean(shopSettings.logoKey),
    };

    const created = await tx.invoice.create({
      data: {
        invoiceNumber,
        customerId: customer.id,
        prescriptionId: input.prescriptionId,
        status,
        dueDate: input.dueDate,
        subtotal,
        discountAmount,
        taxAmount,
        totalAmount,
        amountPaid: initialPaymentAmount,
        balanceDue,
        customerSnapshot: customerSnapshot as unknown as Prisma.InputJsonValue,
        shopSnapshot: shopSnapshot as unknown as Prisma.InputJsonValue,
        notes: input.notes,
        createdById: actorId,
        items: {
          create: preparedItems,
        },
        ...(input.initialPayment
          ? {
              payments: {
                create: {
                  amount: initialPaymentAmount,
                  method: input.initialPayment.method,
                  reference: input.initialPayment.reference,
                  notes: input.initialPayment.notes,
                  receivedById: actorId,
                },
              },
            }
          : {}),
      },
      include: {
        items: true,
        payments: {
          orderBy: { paidAt: 'desc' },
          include: { receivedBy: { select: userSummarySelect } },
        },
        createdBy: { select: userSummarySelect },
        prescription: {
          select: {
            id: true,
            prescriptionCode: true,
            rxType: true,
            prescriptionDate: true,
          },
        },
      },
    });

    const serialized = serializeInvoice(created);

    await tx.auditLog.create({
      data: {
        entityType: 'Invoice',
        entityId: created.id,
        action: 'INVOICE_CREATED',
        actorId,
        ipAddress: ipAddress ?? null,
        afterData: serialized as unknown as Prisma.InputJsonValue,
      },
    });

    return serialized;
  });
}

export async function listInvoices(query: ListInvoicesQuery) {
  const where: Prisma.InvoiceWhereInput = query.status
    ? { status: query.status }
    : {};

  const skip = (query.page - 1) * query.limit;

  const [total, invoices] = await prisma.$transaction([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ invoiceDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        createdBy: { select: userSummarySelect },
        prescription: {
          select: {
            id: true,
            prescriptionCode: true,
            rxType: true,
            prescriptionDate: true,
          },
        },
        _count: {
          select: { items: true, payments: true },
        },
      },
    }),
  ]);

  return {
    invoices: invoices.map(serializeInvoice),
    pagination: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function listCustomerInvoices(customerId: string) {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true },
  });

  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  const invoices = await prisma.invoice.findMany({
    where: { customerId },
    orderBy: [{ invoiceDate: 'desc' }, { createdAt: 'desc' }],
    include: {
      createdBy: { select: userSummarySelect },
      prescription: {
        select: {
          id: true,
          prescriptionCode: true,
          rxType: true,
          prescriptionDate: true,
        },
      },
      _count: {
        select: { items: true, payments: true },
      },
    },
  });

  let totalBilled = new Prisma.Decimal(0);
  let totalPaid = new Prisma.Decimal(0);
  let totalOutstanding = new Prisma.Decimal(0);

  for (const inv of invoices) {
    if (inv.status === InvoiceStatus.CANCELLED) continue;
    totalBilled = totalBilled.plus(inv.totalAmount);
    totalPaid = totalPaid.plus(inv.amountPaid);
    totalOutstanding = totalOutstanding.plus(inv.balanceDue);
  }

  return {
    invoices: invoices.map(serializeInvoice),
    summary: {
      totalInvoices: invoices.length,
      totalBilled: totalBilled.toFixed(2),
      totalPaid: totalPaid.toFixed(2),
      totalOutstanding: totalOutstanding.toFixed(2),
    },
  };
}

export async function getInvoiceById(id: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      items: { orderBy: { createdAt: 'asc' } },
      payments: {
        orderBy: { paidAt: 'desc' },
        include: { receivedBy: { select: userSummarySelect } },
      },
      createdBy: { select: userSummarySelect },
      prescription: {
        select: {
          id: true,
          prescriptionCode: true,
          rxType: true,
          prescriptionDate: true,
        },
      },
    },
  });

  if (!invoice) {
    throw new NotFoundError('Invoice not found');
  }

  return serializeInvoice(invoice);
}

export async function recordInvoicePayment(
  invoiceId: string,
  input: RecordPaymentInput,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findUnique({
      where: { id: invoiceId },
    });

    if (!existing) {
      throw new NotFoundError('Invoice not found');
    }

    if (existing.status === InvoiceStatus.CANCELLED) {
      throw new BadRequestError(
        'Cannot record a payment on a cancelled invoice'
      );
    }

    if (
      existing.status === InvoiceStatus.PAID ||
      existing.balanceDue.lte(0)
    ) {
      throw new BadRequestError('Invoice is already fully paid');
    }

    const paymentAmount = toMoneyDecimal(input.amount);
    if (paymentAmount.gt(existing.balanceDue)) {
      throw new BadRequestError(
        `Payment amount (₹${paymentAmount.toFixed(2)}) exceeds remaining balance (₹${existing.balanceDue.toFixed(2)})`
      );
    }

    const beforeData = serializeInvoice(existing);

    const newAmountPaid = existing.amountPaid
      .plus(paymentAmount)
      .toDecimalPlaces(2);
    const newBalanceDue = existing.totalAmount
      .minus(newAmountPaid)
      .toDecimalPlaces(2);
    const newStatus = newBalanceDue.lte(0)
      ? InvoiceStatus.PAID
      : InvoiceStatus.PARTIAL;

    const payment = await tx.payment.create({
      data: {
        invoiceId: existing.id,
        amount: paymentAmount,
        method: input.method,
        reference: input.reference,
        notes: input.notes,
        receivedById: actorId,
      },
      include: {
        receivedBy: { select: userSummarySelect },
      },
    });

    const updated = await tx.invoice.update({
      where: { id: existing.id },
      data: {
        amountPaid: newAmountPaid,
        balanceDue: newBalanceDue,
        status: newStatus,
      },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        payments: {
          orderBy: { paidAt: 'desc' },
          include: { receivedBy: { select: userSummarySelect } },
        },
        createdBy: { select: userSummarySelect },
        prescription: {
          select: {
            id: true,
            prescriptionCode: true,
            rxType: true,
            prescriptionDate: true,
          },
        },
      },
    });

    const serializedInvoice = serializeInvoice(updated);

    await tx.auditLog.create({
      data: {
        entityType: 'Invoice',
        entityId: updated.id,
        action: 'PAYMENT_RECORDED',
        actorId,
        ipAddress: ipAddress ?? null,
        beforeData: beforeData as unknown as Prisma.InputJsonValue,
        afterData: {
          ...serializedInvoice,
          recordedPayment: serializePayment(payment),
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      invoice: serializedInvoice,
      payment: serializePayment(payment),
    };
  });
}

export async function cancelInvoice(
  invoiceId: string,
  reason: string | null,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findUnique({
      where: { id: invoiceId },
    });

    if (!existing) {
      throw new NotFoundError('Invoice not found');
    }

    if (existing.status === InvoiceStatus.CANCELLED) {
      throw new BadRequestError('Invoice is already cancelled');
    }

    const beforeData = serializeInvoice(existing);

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status: InvoiceStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: reason,
      },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        payments: {
          orderBy: { paidAt: 'desc' },
          include: { receivedBy: { select: userSummarySelect } },
        },
        createdBy: { select: userSummarySelect },
        prescription: {
          select: {
            id: true,
            prescriptionCode: true,
            rxType: true,
            prescriptionDate: true,
          },
        },
      },
    });

    const afterData = serializeInvoice(updated);

    await tx.auditLog.create({
      data: {
        entityType: 'Invoice',
        entityId: updated.id,
        action: 'INVOICE_CANCELLED',
        actorId,
        reason,
        ipAddress: ipAddress ?? null,
        beforeData: beforeData as unknown as Prisma.InputJsonValue,
        afterData: afterData as unknown as Prisma.InputJsonValue,
      },
    });

    return afterData;
  });
}
