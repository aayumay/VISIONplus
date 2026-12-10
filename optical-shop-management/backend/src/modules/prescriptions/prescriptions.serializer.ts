import type { Prisma, Prescription, User } from '@prisma/client';

type UserSummary = Pick<User, 'id' | 'name' | 'role'>;

export type PrescriptionWithActors = Prescription & {
  createdBy?: UserSummary | null;
  updatedBy?: UserSummary | null;
};

export interface SerializedPrescription {
  id: string;
  prescriptionCode: string;
  customerId: string;
  rxType: Prescription['rxType'];
  prescriptionDate: string;
  nextReviewDate: string | null;
  doctorName: string | null;
  odSph: string | null;
  odCyl: string | null;
  odAxis: number | null;
  odAdd: string | null;
  odPrism: string | null;
  odPrismBase: string | null;
  odVa: string | null;
  osSph: string | null;
  osCyl: string | null;
  osAxis: number | null;
  osAdd: string | null;
  osPrism: string | null;
  osPrismBase: string | null;
  osVa: string | null;
  pd: string | null;
  nearPd: string | null;
  odPd: string | null;
  osPd: string | null;
  lensRecommendation: string | null;
  notes: string | null;
  createdById: string | null;
  updatedById: string | null;
  createdBy?: UserSummary | null;
  updatedBy?: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

function formatDecimal(
  value: Prisma.Decimal | null | undefined,
  fractionDigits: number
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value.toFixed(fractionDigits);
}

function formatDateOnly(value: Date | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return value.toISOString().slice(0, 10);
}

export function serializePrescription(
  rx: PrescriptionWithActors
): SerializedPrescription {
  return {
    id: rx.id,
    prescriptionCode: rx.prescriptionCode,
    customerId: rx.customerId,
    rxType: rx.rxType,
    prescriptionDate: rx.prescriptionDate.toISOString().slice(0, 10),
    nextReviewDate: formatDateOnly(rx.nextReviewDate),
    doctorName: rx.doctorName,
    odSph: formatDecimal(rx.odSph, 2),
    odCyl: formatDecimal(rx.odCyl, 2),
    odAxis: rx.odAxis,
    odAdd: formatDecimal(rx.odAdd, 2),
    odPrism: formatDecimal(rx.odPrism, 2),
    odPrismBase: rx.odPrismBase,
    odVa: rx.odVa,
    osSph: formatDecimal(rx.osSph, 2),
    osCyl: formatDecimal(rx.osCyl, 2),
    osAxis: rx.osAxis,
    osAdd: formatDecimal(rx.osAdd, 2),
    osPrism: formatDecimal(rx.osPrism, 2),
    osPrismBase: rx.osPrismBase,
    osVa: rx.osVa,
    pd: formatDecimal(rx.pd, 1),
    nearPd: formatDecimal(rx.nearPd, 1),
    odPd: formatDecimal(rx.odPd, 1),
    osPd: formatDecimal(rx.osPd, 1),
    lensRecommendation: rx.lensRecommendation,
    notes: rx.notes,
    createdById: rx.createdById,
    updatedById: rx.updatedById,
    ...(rx.createdBy !== undefined ? { createdBy: rx.createdBy } : {}),
    ...(rx.updatedBy !== undefined ? { updatedBy: rx.updatedBy } : {}),
    createdAt: rx.createdAt.toISOString(),
    updatedAt: rx.updatedAt.toISOString(),
  };
}
