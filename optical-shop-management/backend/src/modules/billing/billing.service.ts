import { InvoiceItemType, InvoiceStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { generateInvoiceNumber } from '../../utils/codes.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../utils/errors.js';
import { buildPaginationMeta } from '../../utils/pagination.js';
import { serializeInvoice, serializePayment } from './billing.serializer.js';
import type {
  CreateInvoiceInput,
  ListInvoicesQuery,
  RecordPaymentInput,
  UpdateInvoiceInput,
} from './billing.schema.js';

const userSummarySelect = {
  id: true,
  name: true,
  role: true,
} as const;

const invoiceDetailsInclude = {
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
} as const;

interface RawLineItemComputationInput {
  masterItemId: string | null;
  itemType: InvoiceItemType;
  description: string;
  hsnSac: string | null;
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  discount?: number;
  discountAmount?: number;
  taxRate: number;
}

function toMoneyDecimal(val: number): Prisma.Decimal {
  return new Prisma.Decimal(val.toFixed(2));
}

function computePreparedInvoiceItems(rawItems: RawLineItemComputationInput[]) {
  let subtotal = new Prisma.Decimal(0);
  let itemDiscountSum = new Prisma.Decimal(0);
  let taxAmount = new Prisma.Decimal(0);

  const preparedItems = rawItems.map((item) => {
    const unitPrice = toMoneyDecimal(item.unitPrice);
    const taxRate = toMoneyDecimal(item.taxRate);
    const lineSubtotal = unitPrice.mul(item.quantity).toDecimalPlaces(2);

    let discountPercent: Prisma.Decimal;
    let itemDiscount: Prisma.Decimal;

    if (item.discountPercent !== undefined) {
      discountPercent = toMoneyDecimal(item.discountPercent);
      itemDiscount = lineSubtotal
        .mul(discountPercent)
        .div(100)
        .toDecimalPlaces(2);
    } else if (
      item.discountAmount !== undefined ||
      item.discount !== undefined
    ) {
      itemDiscount = toMoneyDecimal(item.discountAmount ?? item.discount ?? 0);
      if (itemDiscount.gt(lineSubtotal)) {
        throw new BadRequestError(
          `Discount cannot exceed line subtotal for "${item.description}"`
        );
      }
      discountPercent =
        lineSubtotal.gt(0) && itemDiscount.gt(0)
          ? itemDiscount.mul(100).div(lineSubtotal).toDecimalPlaces(2)
          : new Prisma.Decimal(0);
    } else {
      discountPercent = new Prisma.Decimal(0);
      itemDiscount = new Prisma.Decimal(0);
    }

    const taxableAmount = lineSubtotal.minus(itemDiscount).toDecimalPlaces(2);
    const halfRate = taxRate.div(2);
    const cgstAmt = taxableAmount.mul(halfRate).div(100).toDecimalPlaces(2);
    const sgstAmt = taxableAmount.mul(halfRate).div(100).toDecimalPlaces(2);
    const lineTax = cgstAmt.plus(sgstAmt).toDecimalPlaces(2);
    const lineTotal = taxableAmount.plus(lineTax).toDecimalPlaces(2);

    subtotal = subtotal.plus(lineSubtotal);
    itemDiscountSum = itemDiscountSum.plus(itemDiscount);
    taxAmount = taxAmount.plus(lineTax);

    return {
      masterItemId: item.masterItemId,
      itemType: item.itemType,
      description: item.description,
      hsnSac: item.hsnSac,
      quantity: item.quantity,
      unitPrice,
      discountPercent,
      discountAmount: itemDiscount,
      taxRate,
      taxAmount: lineTax,
      lineTotal,
    };
  });

  return { preparedItems, subtotal, itemDiscountSum, taxAmount };
}

function mergeSnapshotFields(
  existingSnapshot: unknown,
  patch: Record<string, unknown> | undefined
): Record<string, unknown> {
  const base =
    existingSnapshot &&
    typeof existingSnapshot === 'object' &&
    !Array.isArray(existingSnapshot)
      ? { ...(existingSnapshot as Record<string, unknown>) }
      : {};

  if (!patch) {
    return base;
  }

  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      base[key] = value;
    }
  }

  return base;
}

async function reconcileMasterItemsOnInvoiceUpdate(
  tx: Prisma.TransactionClient,
  oldItems: Array<{ masterItemId: string | null; quantity: number }>,
  newItems: Array<{ masterItemId: string | null; quantity: number }>,
  shopId: string
): Promise<void> {
  const oldQtyById = new Map<string, number>();
  for (const item of oldItems) {
    if (!item.masterItemId) continue;
    oldQtyById.set(
      item.masterItemId,
      (oldQtyById.get(item.masterItemId) ?? 0) + item.quantity
    );
  }

  const newQtyById = new Map<string, number>();
  for (const item of newItems) {
    if (!item.masterItemId) continue;
    newQtyById.set(
      item.masterItemId,
      (newQtyById.get(item.masterItemId) ?? 0) + item.quantity
    );
  }

  const allMasterIds = Array.from(
    new Set([...oldQtyById.keys(), ...newQtyById.keys()])
  );

  if (allMasterIds.length === 0) {
    return;
  }

  const masters = await tx.nameMasterItem.findMany({
    where: { id: { in: allMasterIds }, shopId },
    select: {
      id: true,
      name: true,
      companyName: true,
      stockQty: true,
      isActive: true,
    },
  });

  const masterById = new Map(masters.map((m) => [m.id, m]));

  for (const masterId of allMasterIds) {
    const oldQty = oldQtyById.get(masterId) ?? 0;
    const newQty = newQtyById.get(masterId) ?? 0;
    const delta = newQty - oldQty;
    const master = masterById.get(masterId);

    if (!master) {
      if (newQty > 0) {
        throw new BadRequestError('Selected master item no longer exists');
      }
      continue;
    }

    if (delta === 0) {
      continue;
    }

    const label = master.companyName
      ? `${master.companyName} ${master.name}`
      : master.name;

    if (delta > 0) {
      if (oldQty === 0 && !master.isActive) {
        throw new BadRequestError(
          `"${label}" is out of stock or inactive and cannot be billed`
        );
      }

      if (master.stockQty !== null) {
        if (delta > master.stockQty) {
          throw new BadRequestError(
            `Insufficient stock for "${label}": requested ${delta} additional, only ${master.stockQty} available`
          );
        }

        const decRes = await tx.nameMasterItem.updateMany({
          where: {
            id: masterId,
            shopId,
            stockQty: { gte: delta },
          },
          data: {
            stockQty: { decrement: delta },
          },
        });

        if (decRes.count === 0) {
          const latest = await tx.nameMasterItem.findFirst({
            where: { id: masterId, shopId },
            select: { stockQty: true },
          });
          throw new BadRequestError(
            `Insufficient stock for "${label}": requested ${delta} additional, only ${latest?.stockQty ?? 0} available`
          );
        }

        const refreshed = await tx.nameMasterItem.findFirst({
          where: { id: masterId, shopId },
          select: { stockQty: true },
        });
        if (refreshed && refreshed.stockQty !== null && refreshed.stockQty <= 0) {
          await tx.nameMasterItem.updateMany({
            where: { id: masterId, shopId },
            data: { stockQty: 0, isActive: false },
          });
        }
      }
    } else if (master.stockQty !== null) {
      const restoreQty = Math.abs(delta);
      await tx.nameMasterItem.updateMany({
        where: {
          id: masterId,
          shopId,
          stockQty: { not: null },
        },
        data: {
          stockQty: { increment: restoreQty },
          isActive: true,
        },
      });
    }
  }
}

async function consumeMasterItemsOnInvoiceCreate(
  tx: Prisma.TransactionClient,
  items: CreateInvoiceInput['items'],
  shopId: string
): Promise<void> {
  const requestedQtyById = new Map<string, number>();
  const usageIncrementById = new Map<string, number>();

  for (const item of items) {
    if (!item.masterItemId) continue;
    requestedQtyById.set(
      item.masterItemId,
      (requestedQtyById.get(item.masterItemId) ?? 0) + item.quantity
    );
    usageIncrementById.set(
      item.masterItemId,
      (usageIncrementById.get(item.masterItemId) ?? 0) + 1
    );
  }

  if (requestedQtyById.size === 0) {
    return;
  }

  const masterIds = Array.from(requestedQtyById.keys());
  const masters = await tx.nameMasterItem.findMany({
    where: { id: { in: masterIds }, shopId },
    select: {
      id: true,
      name: true,
      companyName: true,
      stockQty: true,
      isActive: true,
    },
  });

  const masterById = new Map(masters.map((m) => [m.id, m]));

  for (const [masterId, requestedQty] of requestedQtyById.entries()) {
    const master = masterById.get(masterId);
    if (!master) {
      throw new BadRequestError('Selected master item no longer exists');
    }

    const label = master.companyName
      ? `${master.companyName} ${master.name}`
      : master.name;

    if (!master.isActive) {
      throw new BadRequestError(
        `"${label}" is out of stock or inactive and cannot be billed`
      );
    }

    const usageIncrement = usageIncrementById.get(masterId) ?? 1;

    if (master.stockQty !== null) {
      if (requestedQty > master.stockQty) {
        throw new BadRequestError(
          `Insufficient stock for "${label}": requested ${requestedQty}, only ${master.stockQty} available`
        );
      }

      const updateRes = await tx.nameMasterItem.updateMany({
        where: {
          id: masterId,
          shopId,
          isActive: true,
          stockQty: { gte: requestedQty },
        },
        data: {
          stockQty: { decrement: requestedQty },
          usageCount: { increment: usageIncrement },
        },
      });

      if (updateRes.count === 0) {
        const latest = await tx.nameMasterItem.findFirst({
          where: { id: masterId, shopId },
          select: { stockQty: true },
        });
        const available = latest?.stockQty ?? 0;
        throw new BadRequestError(
          `Insufficient stock for "${label}": requested ${requestedQty}, only ${available} available`
        );
      }

      const refreshed = await tx.nameMasterItem.findFirst({
        where: { id: masterId, shopId },
        select: { stockQty: true },
      });

      if (refreshed && refreshed.stockQty !== null && refreshed.stockQty <= 0) {
        await tx.nameMasterItem.updateMany({
          where: { id: masterId, shopId },
          data: {
            stockQty: 0,
            isActive: false,
          },
        });
      }
    } else {
      await tx.nameMasterItem.updateMany({
        where: { id: masterId, shopId },
        data: {
          usageCount: { increment: usageIncrement },
        },
      });
    }
  }
}

async function restoreMasterItemsOnInvoiceCancel(
  tx: Prisma.TransactionClient,
  items: Array<{ masterItemId: string | null; quantity: number }>,
  shopId: string
): Promise<void> {
  const restoreQtyById = new Map<string, number>();

  for (const item of items) {
    if (!item.masterItemId) continue;
    restoreQtyById.set(
      item.masterItemId,
      (restoreQtyById.get(item.masterItemId) ?? 0) + item.quantity
    );
  }

  if (restoreQtyById.size === 0) {
    return;
  }

  for (const [masterId, restoreQty] of restoreQtyById.entries()) {
    await tx.nameMasterItem.updateMany({
      where: {
        id: masterId,
        shopId,
        stockQty: { not: null },
      },
      data: {
        stockQty: { increment: restoreQty },
        isActive: true,
      },
    });
  }
}

export async function createInvoiceInTx(
  tx: Prisma.TransactionClient,
  input: CreateInvoiceInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  const [customer, shopSettings] = await Promise.all([
    tx.customer.findFirst({
      where: { id: input.customerId, shopId },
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
    tx.shopSettings.findUnique({ where: { shopId } }),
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
    throw new NotFoundError('Shop settings have not been initialized.');
  }

  if (input.prescriptionId) {
    const rx = await tx.prescription.findFirst({
      where: { id: input.prescriptionId, customerId: customer.id, shopId },
      select: { id: true },
    });
    if (!rx) {
      throw new BadRequestError(
        'Referenced prescription does not belong to this customer'
      );
    }
  }

  const { preparedItems, subtotal, itemDiscountSum, taxAmount } =
    computePreparedInvoiceItems(input.items);

  await consumeMasterItemsOnInvoiceCreate(tx, input.items, shopId);

  const invoiceLevelDiscount = toMoneyDecimal(input.discountAmount);
  const discountAmount = invoiceLevelDiscount
    .plus(itemDiscountSum)
    .toDecimalPlaces(2);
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

  const invoiceNumber = await generateInvoiceNumber(tx, shopId);

  const resolvedDeliveryDate = input.deliveryDate ?? input.dueDate ?? null;
  const resolvedRemark = input.remark ?? input.notes ?? null;

  const formattedAddress = [
    shopSettings.addressLine1,
    shopSettings.addressLine2,
    shopSettings.city,
    shopSettings.pincode
      ? `${shopSettings.state} ${shopSettings.pincode}`
      : shopSettings.state,
  ]
    .filter(Boolean)
    .join(', ');

  const customerSnapshot = {
    id: customer.id,
    customerCode: customer.customerCode,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    address: customer.address,
    city: customer.city,
    pincode: customer.pincode,
    state: input.customerState ?? shopSettings.state,
  };

  const shopSnapshot = {
    id: shopSettings.id,
    shopName: shopSettings.shopName,
    tagline: shopSettings.tagline,
    phone: shopSettings.phone,
    alternatePhone: shopSettings.alternatePhone,
    email: shopSettings.email,
    address: formattedAddress,
    addressLine1: shopSettings.addressLine1,
    addressLine2: shopSettings.addressLine2,
    city: shopSettings.city,
    state: shopSettings.state,
    pincode: shopSettings.pincode,
    gstin: shopSettings.gstin,
    terms: shopSettings.terms,
    watermarkText: shopSettings.watermarkText,
    signatureText: shopSettings.signatureText,
    invoicePrefix: shopSettings.invoicePrefix,
    hasLogo: Boolean(shopSettings.logoKey),
  };

  const created = await tx.invoice.create({
    data: {
      shopId,
      invoiceNumber,
      customerId: customer.id,
      prescriptionId: input.prescriptionId,
      status,
      ...(input.invoiceDate ? { invoiceDate: input.invoiceDate } : {}),
      dueDate: resolvedDeliveryDate,
      deliveryDate: resolvedDeliveryDate,
      subtotal,
      discountAmount,
      taxAmount,
      totalAmount,
      amountPaid: initialPaymentAmount,
      balanceDue,
      customerSnapshot: customerSnapshot as unknown as Prisma.InputJsonValue,
      shopSnapshot: shopSnapshot as unknown as Prisma.InputJsonValue,
      notes: resolvedRemark,
      remark: resolvedRemark,
      createdById: actorId,
      items: {
        create: preparedItems,
      },
      ...(input.initialPayment
        ? {
            payments: {
              create: {
                shopId,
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
      shopId,
      entityType: 'Invoice',
      entityId: created.id,
      action: 'INVOICE_CREATED',
      actorId,
      ipAddress: ipAddress ?? null,
      afterData: serialized as unknown as Prisma.InputJsonValue,
    },
  });

  return serialized;
}

export async function createInvoice(
  input: CreateInvoiceInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(
    (tx) => createInvoiceInTx(tx, input, shopId, actorId, ipAddress),
    { timeout: 20000, maxWait: 5000 }
  );
}

export async function listInvoices(query: ListInvoicesQuery, shopId: string) {
  const where: Prisma.InvoiceWhereInput = {
    shopId,
    ...(query.status ? { status: query.status } : {}),
  };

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

export async function listCustomerInvoices(
  customerId: string,
  shopId: string
) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, shopId },
    select: { id: true },
  });

  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  const invoices = await prisma.invoice.findMany({
    where: { customerId, shopId },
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

export async function getInvoiceById(id: string, shopId: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id, shopId },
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
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findFirst({
      where: { id: invoiceId, shopId },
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
        shopId,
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
        shopId,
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
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findFirst({
      where: { id: invoiceId, shopId },
      include: { items: true },
    });

    if (!existing) {
      throw new NotFoundError('Invoice not found');
    }

    if (existing.status === InvoiceStatus.CANCELLED) {
      throw new BadRequestError('Invoice is already cancelled');
    }

    const beforeData = serializeInvoice(existing);

    await restoreMasterItemsOnInvoiceCancel(tx, existing.items, shopId);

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
        shopId,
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

export async function updateInvoice(
  invoiceId: string,
  input: UpdateInvoiceInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findFirst({
      where: { id: invoiceId, shopId },
      include: invoiceDetailsInclude,
    });

    if (!existing) {
      throw new NotFoundError('Invoice not found');
    }

    if (existing.status === InvoiceStatus.CANCELLED) {
      throw new BadRequestError('Cancelled invoices cannot be edited');
    }

    const beforeData = serializeInvoice(existing);

    const nextInvoiceNumber = input.invoiceNumber?.trim();
    if (nextInvoiceNumber && nextInvoiceNumber !== existing.invoiceNumber) {
      const duplicate = await tx.invoice.findFirst({
        where: {
          shopId,
          invoiceNumber: nextInvoiceNumber,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictError(
          `Invoice number "${nextInvoiceNumber}" already exists in this shop`
        );
      }
    }

    const normalizedItems: RawLineItemComputationInput[] = input.items.map(
      (item) => ({
        masterItemId: item.masterItemId ?? null,
        itemType: item.itemType,
        description: item.description,
        hsnSac: item.hsnSac ?? null,
        quantity: (item.quantity ?? item.qty)!,
        unitPrice: (item.unitPrice ?? item.price)!,
        discountPercent: item.discountPercent ?? 0,
        taxRate: item.taxRate ?? 0,
      })
    );

    await reconcileMasterItemsOnInvoiceUpdate(
      tx,
      existing.items,
      normalizedItems,
      shopId
    );

    const { preparedItems, subtotal, itemDiscountSum, taxAmount } =
      computePreparedInvoiceItems(normalizedItems);

    const oldItemDiscountSum = existing.items.reduce(
      (acc, it) => acc.plus(it.discountAmount),
      new Prisma.Decimal(0)
    );
    const preservedExtraDiscount = Prisma.Decimal.max(
      0,
      existing.discountAmount.minus(oldItemDiscountSum)
    );
    const extraDiscount =
      input.discountAmount !== undefined
        ? toMoneyDecimal(input.discountAmount)
        : preservedExtraDiscount;
    const discountAmount = extraDiscount
      .plus(itemDiscountSum)
      .toDecimalPlaces(2);

    if (discountAmount.gt(subtotal)) {
      throw new BadRequestError(
        'Discount amount cannot exceed the invoice subtotal'
      );
    }

    const totalAmount = subtotal
      .minus(discountAmount)
      .plus(taxAmount)
      .toDecimalPlaces(2);

    const balanceDue = Prisma.Decimal.max(
      0,
      totalAmount.minus(existing.amountPaid)
    ).toDecimalPlaces(2);

    let newStatus: InvoiceStatus = InvoiceStatus.UNPAID;
    if (balanceDue.lte(0)) {
      newStatus = InvoiceStatus.PAID;
    } else if (existing.amountPaid.gt(0)) {
      newStatus = InvoiceStatus.PARTIAL;
    }

    const mergedShopSnapshot = mergeSnapshotFields(
      existing.shopSnapshot,
      input.shopSnapshot
    );
    const mergedCustomerSnapshot = mergeSnapshotFields(
      existing.customerSnapshot,
      input.customerSnapshot
    );

    await tx.invoiceItem.deleteMany({
      where: { invoiceId: existing.id },
    });

    const updated = await tx.invoice.update({
      where: { id: existing.id },
      data: {
        ...(nextInvoiceNumber ? { invoiceNumber: nextInvoiceNumber } : {}),
        ...(input.invoiceDate !== undefined
          ? { invoiceDate: input.invoiceDate }
          : {}),
        ...(input.deliveryDate !== undefined
          ? {
              deliveryDate: input.deliveryDate,
              dueDate: input.deliveryDate,
            }
          : {}),
        ...(input.remark !== undefined
          ? {
              remark: input.remark,
              notes: input.remark,
            }
          : {}),
        subtotal,
        discountAmount,
        taxAmount,
        totalAmount,
        balanceDue,
        status: newStatus,
        shopSnapshot: mergedShopSnapshot as unknown as Prisma.InputJsonValue,
        customerSnapshot:
          mergedCustomerSnapshot as unknown as Prisma.InputJsonValue,
        items: {
          create: preparedItems,
        },
      },
      include: invoiceDetailsInclude,
    });

    const afterData = serializeInvoice(updated);

    await tx.auditLog.create({
      data: {
        shopId,
        entityType: 'Invoice',
        entityId: updated.id,
        action: 'INVOICE_EDITED',
        actorId,
        ipAddress: ipAddress ?? null,
        beforeData: beforeData as unknown as Prisma.InputJsonValue,
        afterData: afterData as unknown as Prisma.InputJsonValue,
      },
    });

    return afterData;
  });
}
