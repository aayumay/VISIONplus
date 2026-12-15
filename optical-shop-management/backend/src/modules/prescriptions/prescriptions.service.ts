import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { generatePrescriptionCode } from '../../utils/codes.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import {
  cylAxisMergedSchema,
  type CreatePrescriptionInput,
  type UpdatePrescriptionInput,
} from './prescriptions.schema.js';
import {
  serializePrescription,
  type SerializedPrescription,
} from './prescriptions.serializer.js';

const userSummarySelect = {
  id: true,
  name: true,
  role: true,
} as const;

function toDecimalOrNull(value: number | null): Prisma.Decimal | null {
  if (value === null) {
    return null;
  }
  return new Prisma.Decimal(value.toFixed(2));
}

function toPdDecimalOrNull(value: number | null): Prisma.Decimal | null {
  if (value === null) {
    return null;
  }
  return new Prisma.Decimal(value.toFixed(1));
}

export async function createPrescriptionInTx(
  tx: Prisma.TransactionClient,
  input: CreatePrescriptionInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
): Promise<SerializedPrescription> {
  const customer = await tx.customer.findFirst({
    where: { id: input.customerId, shopId },
    select: { id: true, archivedAt: true },
  });

  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  if (customer.archivedAt) {
    throw new BadRequestError(
      'Cannot add a prescription to an archived customer profile'
    );
  }

  const prescriptionCode = await generatePrescriptionCode(tx, shopId);

  const rx = await tx.prescription.create({
    data: {
      shopId,
      prescriptionCode,
      customerId: input.customerId,
      rxType: input.rxType,
      prescriptionDate: input.prescriptionDate,
      nextReviewDate: input.nextReviewDate,
      doctorName: input.doctorName,
      odSph: toDecimalOrNull(input.odSph),
      odCyl: toDecimalOrNull(input.odCyl),
      odAxis: input.odAxis,
      odAdd: toDecimalOrNull(input.odAdd),
      odPrism: toDecimalOrNull(input.odPrism),
      odPrismBase: input.odPrismBase,
      odVa: input.odVa,
      osSph: toDecimalOrNull(input.osSph),
      osCyl: toDecimalOrNull(input.osCyl),
      osAxis: input.osAxis,
      osAdd: toDecimalOrNull(input.osAdd),
      osPrism: toDecimalOrNull(input.osPrism),
      osPrismBase: input.osPrismBase,
      osVa: input.osVa,
      pd: toPdDecimalOrNull(input.pd),
      nearPd: toPdDecimalOrNull(input.nearPd),
      odPd: toPdDecimalOrNull(input.odPd),
      osPd: toPdDecimalOrNull(input.osPd),
      lensRecommendation: input.lensRecommendation,
      notes: input.notes,
      createdById: actorId,
      updatedById: actorId,
    },
    include: {
      createdBy: { select: userSummarySelect },
      updatedBy: { select: userSummarySelect },
    },
  });

  const serialized = serializePrescription(rx);

  await tx.auditLog.create({
    data: {
      shopId,
      entityType: 'Prescription',
      entityId: rx.id,
      action: 'CREATE',
      actorId,
      afterData: serialized as unknown as Prisma.InputJsonValue,
      ipAddress: ipAddress ?? null,
    },
  });

  return serialized;
}

export async function createPrescription(
  input: CreatePrescriptionInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
): Promise<SerializedPrescription> {
  return prisma.$transaction((tx) =>
    createPrescriptionInTx(tx, input, shopId, actorId, ipAddress)
  );
}

export async function listCustomerPrescriptions(
  customerId: string,
  shopId: string
): Promise<SerializedPrescription[]> {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, shopId },
    select: { id: true },
  });

  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  const prescriptions = await prisma.prescription.findMany({
    where: { customerId, shopId },
    orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
    include: {
      createdBy: { select: userSummarySelect },
      updatedBy: { select: userSummarySelect },
    },
  });

  return prescriptions.map(serializePrescription);
}

export async function getPrescriptionById(
  id: string,
  shopId: string
): Promise<{
  prescription: SerializedPrescription;
  customer: {
    id: string;
    customerCode: string;
    name: string;
    phone: string;
    archivedAt: Date | null;
  };
  auditLogs: Array<{
    id: string;
    action: string;
    reason: string | null;
    beforeData: Prisma.JsonValue | null;
    afterData: Prisma.JsonValue | null;
    createdAt: string;
    actor: { id: string; name: string; role: string } | null;
  }>;
}> {
  const rx = await prisma.prescription.findFirst({
    where: { id, shopId },
    include: {
      createdBy: { select: userSummarySelect },
      updatedBy: { select: userSummarySelect },
      customer: {
        select: {
          id: true,
          customerCode: true,
          name: true,
          phone: true,
          archivedAt: true,
        },
      },
    },
  });

  if (!rx) {
    throw new NotFoundError('Prescription not found');
  }

  const auditLogs = await prisma.auditLog.findMany({
    where: { shopId, entityType: 'Prescription', entityId: rx.id },
    orderBy: { createdAt: 'desc' },
    include: {
      actor: { select: userSummarySelect },
    },
  });

  const { customer, ...rxRecord } = rx;

  return {
    prescription: serializePrescription(rxRecord),
    customer,
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      reason: log.reason,
      beforeData: log.beforeData,
      afterData: log.afterData,
      createdAt: log.createdAt.toISOString(),
      actor: log.actor,
    })),
  };
}

export async function updatePrescription(
  id: string,
  input: UpdatePrescriptionInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
): Promise<SerializedPrescription> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.prescription.findFirst({
      where: { id, shopId },
      include: {
        createdBy: { select: userSummarySelect },
        updatedBy: { select: userSummarySelect },
      },
    });

    if (!existing) {
      throw new NotFoundError('Prescription not found');
    }

    const mergedOdCyl =
      input.odCyl !== undefined
        ? input.odCyl
        : existing.odCyl !== null
          ? Number(existing.odCyl)
          : null;
    const mergedOdAxis =
      input.odAxis !== undefined ? input.odAxis : existing.odAxis;
    const mergedOsCyl =
      input.osCyl !== undefined
        ? input.osCyl
        : existing.osCyl !== null
          ? Number(existing.osCyl)
          : null;
    const mergedOsAxis =
      input.osAxis !== undefined ? input.osAxis : existing.osAxis;

    cylAxisMergedSchema.parse({
      odCyl: mergedOdCyl,
      odAxis: mergedOdAxis,
      osCyl: mergedOsCyl,
      osAxis: mergedOsAxis,
    });

    const beforeData = serializePrescription(existing);

    const data: Prisma.PrescriptionUncheckedUpdateInput = {
      updatedById: actorId,
      ...(input.rxType !== undefined ? { rxType: input.rxType } : {}),
      ...(input.prescriptionDate !== undefined
        ? { prescriptionDate: input.prescriptionDate }
        : {}),
      ...(input.nextReviewDate !== undefined
        ? { nextReviewDate: input.nextReviewDate }
        : {}),
      ...(input.doctorName !== undefined
        ? { doctorName: input.doctorName }
        : {}),
      ...(input.odSph !== undefined
        ? { odSph: toDecimalOrNull(input.odSph) }
        : {}),
      ...(input.odCyl !== undefined
        ? { odCyl: toDecimalOrNull(input.odCyl) }
        : {}),
      ...(input.odAxis !== undefined ? { odAxis: input.odAxis } : {}),
      ...(input.odAdd !== undefined
        ? { odAdd: toDecimalOrNull(input.odAdd) }
        : {}),
      ...(input.odPrism !== undefined
        ? { odPrism: toDecimalOrNull(input.odPrism) }
        : {}),
      ...(input.odPrismBase !== undefined
        ? { odPrismBase: input.odPrismBase }
        : {}),
      ...(input.odVa !== undefined ? { odVa: input.odVa } : {}),
      ...(input.osSph !== undefined
        ? { osSph: toDecimalOrNull(input.osSph) }
        : {}),
      ...(input.osCyl !== undefined
        ? { osCyl: toDecimalOrNull(input.osCyl) }
        : {}),
      ...(input.osAxis !== undefined ? { osAxis: input.osAxis } : {}),
      ...(input.osAdd !== undefined
        ? { osAdd: toDecimalOrNull(input.osAdd) }
        : {}),
      ...(input.osPrism !== undefined
        ? { osPrism: toDecimalOrNull(input.osPrism) }
        : {}),
      ...(input.osPrismBase !== undefined
        ? { osPrismBase: input.osPrismBase }
        : {}),
      ...(input.osVa !== undefined ? { osVa: input.osVa } : {}),
      ...(input.pd !== undefined ? { pd: toPdDecimalOrNull(input.pd) } : {}),
      ...(input.nearPd !== undefined
        ? { nearPd: toPdDecimalOrNull(input.nearPd) }
        : {}),
      ...(input.odPd !== undefined
        ? { odPd: toPdDecimalOrNull(input.odPd) }
        : {}),
      ...(input.osPd !== undefined
        ? { osPd: toPdDecimalOrNull(input.osPd) }
        : {}),
      ...(input.lensRecommendation !== undefined
        ? { lensRecommendation: input.lensRecommendation }
        : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    };

    const nextRx = await tx.prescription.update({
      where: { id },
      data,
      include: {
        createdBy: { select: userSummarySelect },
        updatedBy: { select: userSummarySelect },
      },
    });

    const afterData = serializePrescription(nextRx);

    await tx.auditLog.create({
      data: {
        shopId,
        entityType: 'Prescription',
        entityId: nextRx.id,
        action: 'UPDATE',
        actorId,
        beforeData: beforeData as unknown as Prisma.InputJsonValue,
        afterData: afterData as unknown as Prisma.InputJsonValue,
        reason: input.editReason ?? null,
        ipAddress: ipAddress ?? null,
      },
    });

    return afterData;
  });

  return updated;
}

export async function listUpcomingReviews(
  days: number,
  limit: number,
  shopId: string
) {
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const cutoffUtc = new Date(todayUtc);
  cutoffUtc.setUTCDate(cutoffUtc.getUTCDate() + days);

  const items = await prisma.prescription.findMany({
    where: {
      shopId,
      nextReviewDate: {
        not: null,
        lte: cutoffUtc,
      },
      customer: {
        shopId,
        archivedAt: null,
      },
    },
    orderBy: [{ nextReviewDate: 'asc' }, { prescriptionDate: 'desc' }],
    take: limit,
    select: {
      id: true,
      prescriptionCode: true,
      rxType: true,
      prescriptionDate: true,
      nextReviewDate: true,
      doctorName: true,
      customer: {
        select: {
          id: true,
          customerCode: true,
          name: true,
          phone: true,
        },
      },
    },
  });

  return items.map((item) => ({
    id: item.id,
    prescriptionCode: item.prescriptionCode,
    rxType: item.rxType,
    prescriptionDate: item.prescriptionDate.toISOString().slice(0, 10),
    nextReviewDate: item.nextReviewDate
      ? item.nextReviewDate.toISOString().slice(0, 10)
      : null,
    doctorName: item.doctorName,
    isOverdue: item.nextReviewDate ? item.nextReviewDate < todayUtc : false,
    customer: item.customer,
  }));
}
