import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { generateCustomerCode, getDatabaseSchemaName } from '../../utils/codes.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import { buildPaginationMeta } from '../../utils/pagination.js';
import { extractPhoneSearchTail, normalizePhone } from '../../utils/phone.js';
import { serializePrescription } from '../prescriptions/prescriptions.serializer.js';
import type {
  CheckDuplicateInput,
  CreateCustomerInput,
  UpdateCustomerInput,
} from './customers.schema.js';

const userSummarySelect = {
  id: true,
  name: true,
  role: true,
} as const;

interface RawDuplicateRow {
  id: string;
  customer_code: string;
  name: string;
  phone: string;
  normalized_phone: string;
  city: string | null;
  age: number | null;
  created_at: Date;
  phone_match: boolean;
  name_match: boolean;
  name_sim: number;
}

interface RawSearchRow {
  id: string;
  customer_code: string;
  name: string;
  phone: string;
  normalized_phone: string;
  city: string | null;
  age: number | null;
  gender: string | null;
  archived_at: Date | null;
}

function serializeCustomerDates<
  T extends { dateOfBirth: Date | null; archivedAt: Date | null; createdAt: Date; updatedAt: Date }
>(customer: T) {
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

export async function createCustomerInTx(
  tx: Prisma.TransactionClient,
  input: CreateCustomerInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  const normalizedPhone = normalizePhone(input.phone);
  const customerCode = await generateCustomerCode(tx, shopId);

  const customer = await tx.customer.create({
    data: {
      shopId,
      customerCode,
      name: input.name,
      phone: input.phone,
      normalizedPhone,
      alternatePhone: input.alternatePhone,
      email: input.email ? input.email.toLowerCase() : null,
      gender: input.gender,
      dateOfBirth: input.dateOfBirth,
      age: input.age,
      address: input.address,
      city: input.city,
      pincode: input.pincode,
      occupation: input.occupation,
      referredBy: input.referredBy,
      preferredFrame: input.preferredFrame,
      preferredLens: input.preferredLens,
      preferredColor: input.preferredColor,
      createdById: actorId,
    },
    include: {
      createdBy: { select: userSummarySelect },
    },
  });

  const serialized = serializeCustomerDates(customer);

  await tx.auditLog.create({
    data: {
      shopId,
      entityType: 'Customer',
      entityId: customer.id,
      action: 'CREATE',
      actorId,
      afterData: serialized as unknown as Prisma.InputJsonValue,
      ipAddress: ipAddress ?? null,
    },
  });

  return serialized;
}

export async function createCustomer(
  input: CreateCustomerInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction((tx) =>
    createCustomerInTx(tx, input, shopId, actorId, ipAddress)
  );
}

export async function checkDuplicateCustomers(
  input: CheckDuplicateInput,
  shopId: string
) {
  const digits = normalizePhone(input.phone);
  const phoneTail = extractPhoneSearchTail(digits);
  const hasPhoneCriteria = phoneTail.length >= 5;
  const trimmedName = input.name.trim();
  const hasNameCriteria = trimmedName.length >= 2;
  const customersTable = Prisma.raw(`"${getDatabaseSchemaName()}"."customers"`);

  const rows = await prisma.$queryRaw<RawDuplicateRow[]>`
    SELECT
      c.id,
      c.customer_code,
      c.name,
      c.phone,
      c.normalized_phone,
      c.city,
      c.age,
      c.created_at,
      (
        ${hasPhoneCriteria}::boolean
        AND (
          c.normalized_phone = ${digits}
          OR (LENGTH(${phoneTail}) >= 7 AND RIGHT(c.normalized_phone, 10) = ${phoneTail})
        )
      ) AS phone_match,
      (
        ${hasNameCriteria}::boolean
        AND (
          LOWER(c.name) = LOWER(${trimmedName})
          OR public.similarity(c.name, ${trimmedName}) >= 0.45
        )
      ) AS name_match,
      CASE
        WHEN ${hasNameCriteria}::boolean THEN public.similarity(c.name, ${trimmedName})
        ELSE 0
      END AS name_sim
    FROM ${customersTable} c
    WHERE
      c.shop_id = ${shopId}::uuid
      AND c.archived_at IS NULL
      AND (${input.excludeCustomerId ?? null}::uuid IS NULL OR c.id <> ${input.excludeCustomerId ?? null}::uuid)
      AND (
        (
          ${hasPhoneCriteria}::boolean
          AND (
            c.normalized_phone = ${digits}
            OR (LENGTH(${phoneTail}) >= 7 AND RIGHT(c.normalized_phone, 10) = ${phoneTail})
          )
        )
        OR (
          ${hasNameCriteria}::boolean
          AND (
            LOWER(c.name) = LOWER(${trimmedName})
            OR public.similarity(c.name, ${trimmedName}) >= 0.45
          )
        )
      )
    ORDER BY
      phone_match DESC,
      name_sim DESC,
      c.created_at DESC
    LIMIT 10
  `;

  if (rows.length === 0) {
    return {
      hasDuplicates: false,
      matches: [],
    };
  }

  const matchedIds = rows.map((r) => r.id);
  const latestRxRows = await prisma.prescription.findMany({
    where: { shopId, customerId: { in: matchedIds } },
    orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
    distinct: ['customerId'],
    select: {
      id: true,
      customerId: true,
      prescriptionCode: true,
      rxType: true,
      prescriptionDate: true,
    },
  });

  const rxByCustomer = new Map(latestRxRows.map((rx) => [rx.customerId, rx]));

  const matches = rows.map((row) => {
    const matchReasons: Array<'PHONE' | 'NAME'> = [];
    if (row.phone_match) matchReasons.push('PHONE');
    if (row.name_match) matchReasons.push('NAME');

    const latestRx = rxByCustomer.get(row.id);

    return {
      id: row.id,
      customerCode: row.customer_code,
      name: row.name,
      phone: row.phone,
      city: row.city,
      age: row.age,
      createdAt: row.created_at.toISOString(),
      matchReasons,
      latestPrescription: latestRx
        ? {
            id: latestRx.id,
            prescriptionCode: latestRx.prescriptionCode,
            rxType: latestRx.rxType,
            prescriptionDate: latestRx.prescriptionDate.toISOString().slice(0, 10),
          }
        : null,
    };
  });

  return {
    hasDuplicates: matches.length > 0,
    matches,
  };
}

export async function listCustomers(
  params: {
    page: number;
    limit: number;
    archived: 'active' | 'archived' | 'all';
  },
  shopId: string
) {
  const where: Prisma.CustomerWhereInput = {
    shopId,
    ...(params.archived === 'active'
      ? { archivedAt: null }
      : params.archived === 'archived'
        ? { archivedAt: { not: null } }
        : {}),
  };

  const skip = (params.page - 1) * params.limit;

  const [total, customers] = await prisma.$transaction([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      skip,
      take: params.limit,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        prescriptions: {
          orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
        _count: {
          select: {
            prescriptions: true,
            visits: true,
            notes: true,
            attachments: true,
          },
        },
      },
    }),
  ]);

  return {
    customers: customers.map((customer) => {
      const { prescriptions, ...rest } = customer;
      const latestRx = prescriptions[0]
        ? serializePrescription(prescriptions[0])
        : null;
      return {
        ...serializeCustomerDates(rest),
        latestPrescription: latestRx,
      };
    }),
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function searchCustomers(
  params: {
    q: string;
    limit: number;
    includeArchived: boolean;
  },
  shopId: string
) {
  const query = params.q.trim();
  if (query.length === 0) {
    return { query: '', customers: [] };
  }

  const digits = normalizePhone(query);
  const hasDigits = digits.length >= 2;
  const codePattern = `%${query}%`;
  const namePattern = `%${query}%`;
  const phonePattern = `%${digits}%`;
  const customersTable = Prisma.raw(`"${getDatabaseSchemaName()}"."customers"`);

  const rows = await prisma.$queryRaw<RawSearchRow[]>`
    SELECT
      c.id,
      c.customer_code,
      c.name,
      c.phone,
      c.normalized_phone,
      c.city,
      c.age,
      c.gender::text AS gender,
      c.archived_at
    FROM ${customersTable} c
    WHERE
      c.shop_id = ${shopId}::uuid
      AND (${params.includeArchived}::boolean OR c.archived_at IS NULL)
      AND (
        c.customer_code ILIKE ${codePattern}
        OR c.name ILIKE ${namePattern}
        OR (LENGTH(${query}) >= 3 AND public.similarity(c.name, ${query}) > 0.25)
        OR (${hasDigits}::boolean AND c.normalized_phone LIKE ${phonePattern})
      )
    ORDER BY
      (UPPER(c.customer_code) = UPPER(${query})) DESC,
      (c.customer_code ILIKE ${`${query}%`}) DESC,
      (${hasDigits}::boolean AND c.normalized_phone = ${digits}) DESC,
      (${hasDigits}::boolean AND c.normalized_phone LIKE ${phonePattern}) DESC,
      (c.name ILIKE ${`${query}%`}) DESC,
      public.similarity(c.name, ${query}) DESC,
      c.updated_at DESC
    LIMIT ${params.limit}
  `;

  if (rows.length === 0) {
    return { query, customers: [] };
  }

  const ids = rows.map((r) => r.id);

  const [latestRxList, rxCounts] = await Promise.all([
    prisma.prescription.findMany({
      where: { shopId, customerId: { in: ids } },
      orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
      distinct: ['customerId'],
      select: {
        id: true,
        customerId: true,
        prescriptionCode: true,
        rxType: true,
        prescriptionDate: true,
        nextReviewDate: true,
        odSph: true,
        odCyl: true,
        osSph: true,
        osCyl: true,
      },
    }),
    prisma.prescription.groupBy({
      by: ['customerId'],
      where: { shopId, customerId: { in: ids } },
      _count: { _all: true },
    }),
  ]);

  const rxByCustomer = new Map(latestRxList.map((rx) => [rx.customerId, rx]));
  const countByCustomer = new Map(
    rxCounts.map((c) => [c.customerId, c._count._all])
  );

  return {
    query,
    customers: rows.map((row) => {
      const latestRx = rxByCustomer.get(row.id);
      return {
        id: row.id,
        customerCode: row.customer_code,
        name: row.name,
        phone: row.phone,
        normalizedPhone: row.normalized_phone,
        city: row.city,
        age: row.age,
        gender: row.gender,
        archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
        prescriptionsCount: countByCustomer.get(row.id) ?? 0,
        latestPrescription: latestRx
          ? {
              id: latestRx.id,
              prescriptionCode: latestRx.prescriptionCode,
              rxType: latestRx.rxType,
              prescriptionDate: latestRx.prescriptionDate.toISOString().slice(0, 10),
              nextReviewDate: latestRx.nextReviewDate
                ? latestRx.nextReviewDate.toISOString().slice(0, 10)
                : null,
              odSph: latestRx.odSph ? latestRx.odSph.toFixed(2) : null,
              odCyl: latestRx.odCyl ? latestRx.odCyl.toFixed(2) : null,
              osSph: latestRx.osSph ? latestRx.osSph.toFixed(2) : null,
              osCyl: latestRx.osCyl ? latestRx.osCyl.toFixed(2) : null,
            }
          : null,
      };
    }),
  };
}

export async function getCustomerProfile(id: string, shopId: string) {
  const customer = await prisma.customer.findFirst({
    where: { id, shopId },
    include: {
      createdBy: { select: userSummarySelect },
      prescriptions: {
        where: { shopId },
        orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          createdBy: { select: userSummarySelect },
          updatedBy: { select: userSummarySelect },
        },
      },
      visits: {
        where: { shopId },
        orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          handledBy: { select: userSummarySelect },
          prescription: {
            select: { id: true, prescriptionCode: true, rxType: true },
          },
        },
      },
      notes: {
        where: { shopId },
        orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
        include: {
          createdBy: { select: userSummarySelect },
        },
      },
      attachments: {
        where: { shopId },
        orderBy: { createdAt: 'desc' },
        include: {
          uploadedBy: { select: userSummarySelect },
          prescription: {
            select: { id: true, prescriptionCode: true },
          },
        },
      },
      _count: {
        select: {
          prescriptions: true,
          visits: true,
          notes: true,
          attachments: true,
        },
      },
    },
  });

  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  const serializedPrescriptions = customer.prescriptions.map(serializePrescription);
  const latestPrescription = serializedPrescriptions[0] ?? null;

  return {
    customer: {
      id: customer.id,
      customerCode: customer.customerCode,
      name: customer.name,
      phone: customer.phone,
      normalizedPhone: customer.normalizedPhone,
      alternatePhone: customer.alternatePhone,
      email: customer.email,
      gender: customer.gender,
      dateOfBirth: customer.dateOfBirth
        ? customer.dateOfBirth.toISOString().slice(0, 10)
        : null,
      age: customer.age,
      address: customer.address,
      city: customer.city,
      pincode: customer.pincode,
      occupation: customer.occupation,
      referredBy: customer.referredBy,
      preferredFrame: customer.preferredFrame,
      preferredLens: customer.preferredLens,
      preferredColor: customer.preferredColor,
      archivedAt: customer.archivedAt ? customer.archivedAt.toISOString() : null,
      createdById: customer.createdById,
      createdBy: customer.createdBy,
      createdAt: customer.createdAt.toISOString(),
      updatedAt: customer.updatedAt.toISOString(),
      _count: customer._count,
    },
    latestPrescription,
    prescriptionsCount: customer._count.prescriptions,
    prescriptions: serializedPrescriptions,
    visits: customer.visits.map((visit) => ({
      ...visit,
      visitDate: visit.visitDate.toISOString(),
      createdAt: visit.createdAt.toISOString(),
      updatedAt: visit.updatedAt.toISOString(),
    })),
    notes: customer.notes.map((note) => ({
      ...note,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
    })),
    attachments: customer.attachments.map((att) => ({
      ...att,
      createdAt: att.createdAt.toISOString(),
    })),
  };
}

export async function updateCustomerInTx(
  tx: Prisma.TransactionClient,
  id: string,
  input: UpdateCustomerInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  const existing = await tx.customer.findFirst({
    where: { id, shopId },
  });

  if (!existing) {
    throw new NotFoundError('Customer not found');
  }

  const beforeData = serializeCustomerDates(existing);

  const updated = await tx.customer.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined
        ? { phone: input.phone, normalizedPhone: normalizePhone(input.phone) }
        : {}),
      ...(input.alternatePhone !== undefined
        ? { alternatePhone: input.alternatePhone }
        : {}),
      ...(input.email !== undefined
        ? { email: input.email ? input.email.toLowerCase() : null }
        : {}),
      ...(input.gender !== undefined ? { gender: input.gender } : {}),
      ...(input.dateOfBirth !== undefined
        ? { dateOfBirth: input.dateOfBirth }
        : {}),
      ...(input.age !== undefined ? { age: input.age } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
      ...(input.occupation !== undefined
        ? { occupation: input.occupation }
        : {}),
      ...(input.referredBy !== undefined
        ? { referredBy: input.referredBy }
        : {}),
      ...(input.preferredFrame !== undefined
        ? { preferredFrame: input.preferredFrame }
        : {}),
      ...(input.preferredLens !== undefined
        ? { preferredLens: input.preferredLens }
        : {}),
      ...(input.preferredColor !== undefined
        ? { preferredColor: input.preferredColor }
        : {}),
    },
    include: {
      createdBy: { select: userSummarySelect },
    },
  });

  const afterData = serializeCustomerDates(updated);

  await tx.auditLog.create({
    data: {
      shopId,
      entityType: 'Customer',
      entityId: updated.id,
      action: 'UPDATE',
      actorId,
      beforeData: beforeData as unknown as Prisma.InputJsonValue,
      afterData: afterData as unknown as Prisma.InputJsonValue,
      ipAddress: ipAddress ?? null,
    },
  });

  return afterData;
}

export async function updateCustomer(
  id: string,
  input: UpdateCustomerInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction((tx) =>
    updateCustomerInTx(tx, id, input, shopId, actorId, ipAddress)
  );
}

export async function setCustomerArchiveState(
  id: string,
  archive: boolean,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findFirst({ where: { id, shopId } });
    if (!existing) {
      throw new NotFoundError('Customer not found');
    }

    if (archive && existing.archivedAt) {
      throw new BadRequestError('Customer is already archived');
    }

    if (!archive && !existing.archivedAt) {
      throw new BadRequestError('Customer is already active');
    }

    const beforeData = serializeCustomerDates(existing);

    const updated = await tx.customer.update({
      where: { id },
      data: {
        archivedAt: archive ? new Date() : null,
      },
    });

    const afterData = serializeCustomerDates(updated);

    await tx.auditLog.create({
      data: {
        shopId,
        entityType: 'Customer',
        entityId: updated.id,
        action: archive ? 'ARCHIVE' : 'RESTORE',
        actorId,
        beforeData: beforeData as unknown as Prisma.InputJsonValue,
        afterData: afterData as unknown as Prisma.InputJsonValue,
        ipAddress: ipAddress ?? null,
      },
    });

    return afterData;
  });
}

export async function createCustomerNote(
  customerId: string,
  input: { content: string; isPinned: boolean },
  shopId: string,
  actorId: string
) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, shopId },
    select: { id: true },
  });
  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  const note = await prisma.customerNote.create({
    data: {
      shopId,
      customerId,
      content: input.content,
      isPinned: input.isPinned,
      createdById: actorId,
    },
    include: {
      createdBy: { select: userSummarySelect },
    },
  });

  return {
    ...note,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}

export async function updateCustomerNote(
  customerId: string,
  noteId: string,
  input: { content?: string; isPinned?: boolean },
  shopId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.customerNote.findFirst({
      where: { id: noteId, customerId, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Customer note not found');
    }

    const updated = await tx.customerNote.update({
      where: { id: noteId },
      data: {
        ...(input.content !== undefined ? { content: input.content } : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
      },
      include: {
        createdBy: { select: userSummarySelect },
      },
    });

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

export async function deleteCustomerNote(
  customerId: string,
  noteId: string,
  shopId: string
) {
  await prisma.$transaction(async (tx) => {
    const deleted = await tx.customerNote.deleteMany({
      where: { id: noteId, customerId, shopId },
    });
    if (deleted.count === 0) {
      throw new NotFoundError('Customer note not found');
    }
  });
}

export async function createCustomerVisit(
  customerId: string,
  input: {
    visitType: Prisma.CustomerVisitCreateInput['visitType'];
    visitDate: Date;
    summary: string;
    prescriptionId: string | null;
  },
  shopId: string,
  actorId: string
) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, shopId },
    select: { id: true, archivedAt: true },
  });
  if (!customer) {
    throw new NotFoundError('Customer not found');
  }
  if (customer.archivedAt) {
    throw new BadRequestError('Cannot log a visit for an archived customer');
  }

  if (input.prescriptionId) {
    const rx = await prisma.prescription.findFirst({
      where: { id: input.prescriptionId, customerId, shopId },
      select: { id: true },
    });
    if (!rx) {
      throw new BadRequestError(
        'Referenced prescription does not belong to this customer'
      );
    }
  }

  const visit = await prisma.customerVisit.create({
    data: {
      shopId,
      customerId,
      visitType: input.visitType,
      visitDate: input.visitDate,
      summary: input.summary,
      prescriptionId: input.prescriptionId,
      handledById: actorId,
    },
    include: {
      handledBy: { select: userSummarySelect },
      prescription: {
        select: { id: true, prescriptionCode: true, rxType: true },
      },
    },
  });

  return {
    ...visit,
    visitDate: visit.visitDate.toISOString(),
    createdAt: visit.createdAt.toISOString(),
    updatedAt: visit.updatedAt.toISOString(),
  };
}
