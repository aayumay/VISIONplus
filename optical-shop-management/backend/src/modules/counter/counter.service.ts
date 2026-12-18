import { InvoiceStatus, PaymentMethod, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import {
  getDatabaseSchemaName,
  previewNextInvoiceNumber,
} from '../../utils/codes.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import { normalizePhone } from '../../utils/phone.js';
import { createInvoiceInTx } from '../billing/billing.service.js';
import {
  createCustomerInTx,
  updateCustomerInTx,
} from '../customers/customers.service.js';
import { createPrescriptionSchema } from '../prescriptions/prescriptions.schema.js';
import { serializePrescription } from '../prescriptions/prescriptions.serializer.js';
import { createPrescriptionInTx } from '../prescriptions/prescriptions.service.js';
import type {
  CounterCheckoutInput,
  CounterPrescriptionInput,
} from './counter.schema.js';

interface RawCounterLookupRow {
  id: string;
  customer_code: string;
  name: string;
  phone: string;
  address: string | null;
  city: string | null;
  pincode: string | null;
  preferred_frame: string | null;
  preferred_lens: string | null;
  preferred_color: string | null;
}

function getTodayUtcDate(): Date {
  const isoDate = new Date().toISOString().slice(0, 10);
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function hasAnyRxField(rx: CounterPrescriptionInput | null | undefined): boolean {
  if (!rx) return false;
  return (
    rx.odSph !== null ||
    rx.odCyl !== null ||
    rx.odAxis !== null ||
    rx.odAdd !== null ||
    rx.odVa !== null ||
    rx.osSph !== null ||
    rx.osCyl !== null ||
    rx.osAxis !== null ||
    rx.osAdd !== null ||
    rx.osVa !== null ||
    rx.pd !== null ||
    rx.nearPd !== null ||
    rx.doctorName !== null ||
    rx.lensRecommendation !== null ||
    rx.notes !== null
  );
}

function serializeCustomerSummary(customer: {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  alternatePhone: string | null;
  email: string | null;
  gender: string | null;
  dateOfBirth: Date | null;
  age: number | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  occupation: string | null;
  referredBy: string | null;
  preferredFrame: string | null;
  preferredLens: string | null;
  preferredColor: string | null;
  archivedAt: Date | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...customer,
    dateOfBirth: customer.dateOfBirth
      ? customer.dateOfBirth.toISOString().slice(0, 10)
      : null,
    archivedAt: customer.archivedAt ? customer.archivedAt.toISOString() : null,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
  };
}

function computeTaxSplit(
  taxAmountStr: string,
  shopState: string,
  customerState: string | null | undefined
) {
  const totalTax = new Prisma.Decimal(taxAmountStr);
  const normalizedShop = shopState.trim().toLowerCase();
  const normalizedCustomer = (customerState ?? shopState).trim().toLowerCase();
  const isIntraState =
    normalizedCustomer.length === 0 || normalizedCustomer === normalizedShop;

  if (!isIntraState) {
    return {
      isIntraState: false,
      cgstAmount: '0.00',
      sgstAmount: '0.00',
      igstAmount: totalTax.toFixed(2),
    };
  }

  const cgst = totalTax.div(2).toDecimalPlaces(2);
  const sgst = totalTax.minus(cgst).toDecimalPlaces(2);

  return {
    isIntraState: true,
    cgstAmount: cgst.toFixed(2),
    sgstAmount: sgst.toFixed(2),
    igstAmount: '0.00',
  };
}

export async function getCounterContext(shopId: string) {
  const [settings, nextInvoiceNumber] = await Promise.all([
    prisma.shopSettings.findUnique({ where: { shopId } }),
    previewNextInvoiceNumber(shopId),
  ]);

  if (!settings) {
    throw new NotFoundError('Shop settings have not been initialized.');
  }

  const rawGstin = (settings.gstin ?? '').trim();
  const hasGstin =
    rawGstin.length > 0 &&
    !/^(no\s*need|na|n\/a|none|unregistered)/i.test(rawGstin);

  return {
    shop: {
      id: settings.id,
      shopName: settings.shopName,
      tagline: settings.tagline,
      phone: settings.phone,
      alternatePhone: settings.alternatePhone,
      email: settings.email,
      addressLine1: settings.addressLine1,
      addressLine2: settings.addressLine2,
      city: settings.city,
      state: settings.state,
      pincode: settings.pincode,
      gstin: settings.gstin,
      terms: settings.terms,
      watermarkText: settings.watermarkText,
      signatureText: settings.signatureText,
      invoicePrefix: settings.invoicePrefix,
      hasGstin,
    },
    nextInvoiceNumber,
  };
}

export async function lookupCounterCustomers(q: string, shopId: string) {
  const query = q.trim();
  if (!query) {
    return { query: '', customers: [] };
  }

  const digits = normalizePhone(query);
  const hasDigits = digits.length >= 1;
  const pattern = `%${query}%`;
  const prefixPattern = `${query}%`;
  const phonePattern = `%${digits}%`;
  const phonePrefixPattern = `${digits}%`;
  const customersTable = Prisma.raw(`"${getDatabaseSchemaName()}"."customers"`);

  const rows = await prisma.$queryRaw<RawCounterLookupRow[]>`
    SELECT
      c.id,
      c.customer_code,
      c.name,
      c.phone,
      c.address,
      c.city,
      c.pincode,
      c.preferred_frame,
      c.preferred_lens,
      c.preferred_color
    FROM ${customersTable} c
    WHERE
      c.shop_id = ${shopId}::uuid
      AND c.archived_at IS NULL
      AND (
        c.customer_code ILIKE ${pattern}
        OR c.name ILIKE ${pattern}
        OR (LENGTH(${query}) >= 3 AND public.similarity(c.name, ${query}) > 0.25)
        OR (${hasDigits}::boolean AND c.normalized_phone LIKE ${phonePattern})
      )
    ORDER BY
      (${hasDigits}::boolean AND c.normalized_phone = ${digits}) DESC,
      (${hasDigits}::boolean AND c.normalized_phone LIKE ${phonePrefixPattern}) DESC,
      (c.name ILIKE ${prefixPattern}) DESC,
      (c.customer_code ILIKE ${prefixPattern}) DESC,
      public.similarity(c.name, ${query}) DESC,
      c.updated_at DESC
    LIMIT 6
  `;

  if (rows.length === 0) {
    return { query, customers: [] };
  }

  const ids = rows.map((r) => r.id);

  const [latestRxRows, rxCounts, invoiceTotals, dueTotals] = await Promise.all([
    prisma.prescription.findMany({
      where: { shopId, customerId: { in: ids } },
      orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
      distinct: ['customerId'],
    }),
    prisma.prescription.groupBy({
      by: ['customerId'],
      where: { shopId, customerId: { in: ids } },
      _count: { _all: true },
    }),
    prisma.invoice.groupBy({
      by: ['customerId'],
      where: { shopId, customerId: { in: ids } },
      _count: { _all: true },
    }),
    prisma.invoice.groupBy({
      by: ['customerId'],
      where: {
        shopId,
        customerId: { in: ids },
        status: { not: InvoiceStatus.CANCELLED },
      },
      _sum: { balanceDue: true },
    }),
  ]);

  const rxByCustomer = new Map(
    latestRxRows.map((rx) => [rx.customerId, serializePrescription(rx)])
  );
  const rxCountByCustomer = new Map(
    rxCounts.map((r) => [r.customerId, r._count._all])
  );
  const invCountByCustomer = new Map(
    invoiceTotals.map((i) => [i.customerId, i._count._all])
  );
  const dueByCustomer = new Map(
    dueTotals.map((d) => [
      d.customerId,
      d._sum.balanceDue ? d._sum.balanceDue.toFixed(2) : '0.00',
    ])
  );

  return {
    query,
    customers: rows.map((row) => ({
      id: row.id,
      customerCode: row.customer_code,
      name: row.name,
      phone: row.phone,
      address: row.address,
      city: row.city,
      pincode: row.pincode,
      preferredFrame: row.preferred_frame,
      preferredLens: row.preferred_lens,
      preferredColor: row.preferred_color,
      prescriptionsCount: rxCountByCustomer.get(row.id) ?? 0,
      invoicesCount: invCountByCustomer.get(row.id) ?? 0,
      pendingDue: dueByCustomer.get(row.id) ?? '0.00',
      latestPrescription: rxByCustomer.get(row.id) ?? null,
    })),
  };
}

export async function checkoutCounter(
  input: CounterCheckoutInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  if (input.items.length === 0 && input.paidAmount > 0) {
    throw new BadRequestError(
      'Add at least one billing item before recording a payment'
    );
  }

  return prisma.$transaction(
    async (tx) => {
      let customerRecord;

      if (input.customerId) {
        const existing = await tx.customer.findFirst({
          where: { id: input.customerId, shopId },
        });

        if (!existing) {
          throw new NotFoundError('Customer not found');
        }

        if (existing.archivedAt) {
          throw new BadRequestError('Cannot check out an archived customer');
        }

        const hasCustomerChanges =
          existing.name !== input.customer.name ||
          existing.phone !== input.customer.phone ||
          existing.address !== input.customer.address ||
          existing.preferredFrame !== input.customer.preferredFrame ||
          existing.preferredLens !== input.customer.preferredLens ||
          existing.preferredColor !== input.customer.preferredColor;

        if (hasCustomerChanges) {
          customerRecord = await updateCustomerInTx(
            tx,
            existing.id,
            {
              name: input.customer.name,
              phone: input.customer.phone,
              address: input.customer.address,
              preferredFrame: input.customer.preferredFrame,
              preferredLens: input.customer.preferredLens,
              preferredColor: input.customer.preferredColor,
            },
            shopId,
            actorId,
            ipAddress
          );
        } else {
          customerRecord = serializeCustomerSummary(existing);
        }
      } else {
        customerRecord = await createCustomerInTx(
          tx,
          {
            name: input.customer.name,
            phone: input.customer.phone,
            alternatePhone: null,
            email: null,
            gender: null,
            dateOfBirth: null,
            age: null,
            address: input.customer.address,
            city: null,
            pincode: null,
            occupation: null,
            referredBy: null,
            preferredFrame: input.customer.preferredFrame,
            preferredLens: input.customer.preferredLens,
            preferredColor: input.customer.preferredColor,
          },
          shopId,
          actorId,
          ipAddress
        );
      }

      let prescription = null;
      if (hasAnyRxField(input.prescription) && input.prescription) {
        const rxPayload = createPrescriptionSchema.parse({
          customerId: customerRecord.id,
          rxType: input.prescription.rxType,
          prescriptionDate: (
            input.prescription.prescriptionDate ?? getTodayUtcDate()
          )
            .toISOString()
            .slice(0, 10),
          nextReviewDate: null,
          doctorName: input.prescription.doctorName,
          odSph: input.prescription.odSph,
          odCyl: input.prescription.odCyl,
          odAxis: input.prescription.odAxis,
          odAdd: input.prescription.odAdd,
          odPrism: null,
          odPrismBase: null,
          odVa: input.prescription.odVa,
          osSph: input.prescription.osSph,
          osCyl: input.prescription.osCyl,
          osAxis: input.prescription.osAxis,
          osAdd: input.prescription.osAdd,
          osPrism: null,
          osPrismBase: null,
          osVa: input.prescription.osVa,
          pd: input.prescription.pd,
          nearPd: input.prescription.nearPd,
          odPd: null,
          osPd: null,
          lensRecommendation: input.prescription.lensRecommendation,
          notes: input.prescription.notes,
        });

        prescription = await createPrescriptionInTx(
          tx,
          rxPayload,
          shopId,
          actorId,
          ipAddress
        );
      }

      let invoice = null;
      let taxSplit = null;

      if (input.items.length > 0) {
        const preparedItems = input.items.map((item) => {
          const stackedDescription =
            item.color &&
            !item.description
              .toLowerCase()
              .includes(item.color.trim().toLowerCase())
              ? `${item.description}\n${item.color.trim()}`
              : item.description;

          return {
            masterItemId: item.masterItemId,
            itemType: item.itemType,
            description: stackedDescription,
            hsnSac: item.hsnSac,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountPercent: item.discountPercent,
            discountAmount: item.discountAmount,
            discount: item.discount,
            taxRate: item.taxRate,
          };
        });

        const paymentMethodMap: Record<'CASH' | 'UPI' | 'CARD', PaymentMethod> = {
          CASH: PaymentMethod.CASH,
          UPI: PaymentMethod.UPI,
          CARD: PaymentMethod.CARD,
        };

        invoice = await createInvoiceInTx(
          tx,
          {
            customerId: customerRecord.id,
            prescriptionId: prescription?.id ?? null,
            invoiceDate: input.billDate,
            dueDate: input.deliveryDate,
            deliveryDate: input.deliveryDate,
            customerState: input.customer.state,
            discountAmount: 0,
            notes: input.remark,
            remark: input.remark,
            items: preparedItems,
            initialPayment:
              input.paidAmount > 0
                ? {
                    amount: input.paidAmount,
                    method: paymentMethodMap[input.paymentMode],
                    reference: input.paymentReference,
                    notes: null,
                  }
                : null,
          },
          shopId,
          actorId,
          ipAddress
        );

        const shopState = (invoice.shopSnapshot as { state?: string }).state ?? '';
        taxSplit = computeTaxSplit(
          invoice.taxAmount,
          shopState,
          input.customer.state
        );
      }

      return {
        customer: customerRecord,
        prescription,
        invoice,
        taxSplit,
      };
    },
    { timeout: 20000, maxWait: 5000 }
  );
}
