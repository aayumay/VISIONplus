import { Prisma, Role } from '@prisma/client';
import argon2 from 'argon2';
import { prisma } from '../../config/prisma.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import type { CreateStaffInput, UpdateStaffInput } from './staff.schema.js';

const staffSelect = {
  id: true,
  shopId: true,
  name: true,
  username: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

function serializeStaffMember<
  T extends {
    lastLoginAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }
>(member: T) {
  return {
    ...member,
    lastLoginAt: member.lastLoginAt ? member.lastLoginAt.toISOString() : null,
    createdAt: member.createdAt.toISOString(),
    updatedAt: member.updatedAt.toISOString(),
  };
}

export async function listStaffMembers(shopId: string) {
  const users = await prisma.user.findMany({
    where: { shopId },
    select: staffSelect,
    orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
  });

  return users.map(serializeStaffMember);
}

export async function createStaffMember(
  input: CreateStaffInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  const normalizedEmail = input.email.toLowerCase();
  const normalizedUsername = input.username ? input.username.toLowerCase() : null;
  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  });

  return prisma.$transaction(async (tx) => {
    const existingEmail = await tx.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictError('A user with this email already exists');
    }

    if (normalizedUsername) {
      const existingUsername = await tx.user.findFirst({
        where: { shopId, username: normalizedUsername },
        select: { id: true },
      });
      if (existingUsername) {
        throw new ConflictError('A user with this username already exists');
      }
    }

    const created = await tx.user.create({
      data: {
        shopId,
        name: input.name,
        username: normalizedUsername,
        email: normalizedEmail,
        phone: input.phone,
        role: input.role,
        passwordHash,
        isActive: true,
      },
      select: staffSelect,
    });

    const serialized = serializeStaffMember(created);

    await tx.auditLog.create({
      data: {
        shopId,
        entityType: 'User',
        entityId: created.id,
        action: 'STAFF_CREATED',
        actorId,
        ipAddress: ipAddress ?? null,
        afterData: serialized as unknown as Prisma.InputJsonValue,
      },
    });

    return serialized;
  });
}

export async function updateStaffMember(
  id: string,
  input: UpdateStaffInput,
  shopId: string,
  actorId: string,
  ipAddress?: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findFirst({
      where: { id, shopId },
      select: staffSelect,
    });

    if (!existing) {
      throw new NotFoundError('Staff member not found');
    }

    if (existing.role === Role.OWNER) {
      if (input.role !== undefined || input.isActive === false) {
        throw new ForbiddenError(
          'Shop owner role and active status cannot be modified here'
        );
      }
    }

    if (input.username && input.username !== existing.username) {
      const taken = await tx.user.findFirst({
        where: { shopId, username: input.username },
        select: { id: true },
      });
      if (taken && taken.id !== id) {
        throw new ConflictError('Username is already in use');
      }
    }

    const beforeData = serializeStaffMember(existing);

    const updated = await tx.user.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.username !== undefined ? { username: input.username } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      select: staffSelect,
    });

    let revokedSessionsCount = 0;
    if (input.isActive === false) {
      const revoked = await tx.session.updateMany({
        where: {
          userId: id,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
      revokedSessionsCount = revoked.count;
    }

    const afterData = serializeStaffMember(updated);

    await tx.auditLog.create({
      data: {
        shopId,
        entityType: 'User',
        entityId: updated.id,
        action: 'STAFF_UPDATED',
        actorId,
        ipAddress: ipAddress ?? null,
        beforeData: beforeData as unknown as Prisma.InputJsonValue,
        afterData: {
          ...afterData,
          revokedSessionsCount,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return afterData;
  });
}
