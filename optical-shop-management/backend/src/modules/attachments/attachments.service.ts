import { AttachmentCategory, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { localStorageService } from '../../services/storage/local.storage.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';
import {
  getCanonicalExtensionForMime,
  hasValidMagicBytes,
  sanitizeDisplayFileName,
} from './attachments.upload.js';

export async function createAttachment(params: {
  customerId: string;
  prescriptionId: string | null;
  category: AttachmentCategory;
  notes: string | null;
  file: Express.Multer.File;
  shopId: string;
  actorId: string;
  ipAddress?: string;
}) {
  if (!hasValidMagicBytes(params.file.buffer, params.file.mimetype)) {
    throw new BadRequestError(
      'File content does not match the declared JPG, PNG, or PDF format'
    );
  }

  const customer = await prisma.customer.findFirst({
    where: { id: params.customerId, shopId: params.shopId },
    select: { id: true, archivedAt: true },
  });

  if (!customer) {
    throw new NotFoundError('Customer not found');
  }

  if (customer.archivedAt) {
    throw new BadRequestError(
      'Cannot upload attachments for an archived customer'
    );
  }

  if (params.prescriptionId) {
    const rx = await prisma.prescription.findFirst({
      where: {
        id: params.prescriptionId,
        customerId: params.customerId,
        shopId: params.shopId,
      },
      select: { id: true },
    });
    if (!rx) {
      throw new BadRequestError(
        'Referenced prescription does not belong to this customer'
      );
    }
  }

  const displayFileName = sanitizeDisplayFileName(params.file.originalname);
  const validatedExtension = getCanonicalExtensionForMime(params.file.mimetype);
  const storageKey = localStorageService.generateStorageKey(
    params.category,
    params.customerId,
    validatedExtension
  );

  await localStorageService.saveFile(storageKey, params.file.buffer);

  try {
    const attachment = await prisma.$transaction(async (tx) => {
      const created = await tx.attachment.create({
        data: {
          shopId: params.shopId,
          customerId: params.customerId,
          prescriptionId: params.prescriptionId,
          category: params.category,
          fileName: displayFileName,
          storageKey,
          storageDriver: 'local',
          mimeType: params.file.mimetype,
          sizeBytes: params.file.size,
          notes: params.notes,
          uploadedById: params.actorId,
        },
        include: {
          uploadedBy: {
            select: { id: true, name: true, role: true },
          },
          prescription: {
            select: { id: true, prescriptionCode: true },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          shopId: params.shopId,
          entityType: 'Attachment',
          entityId: created.id,
          action: 'CREATE',
          actorId: params.actorId,
          ipAddress: params.ipAddress ?? null,
          afterData: {
            id: created.id,
            customerId: created.customerId,
            prescriptionId: created.prescriptionId,
            category: created.category,
            fileName: created.fileName,
            storageKey: created.storageKey,
            mimeType: created.mimeType,
            sizeBytes: created.sizeBytes,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return created;
    });

    return {
      ...attachment,
      createdAt: attachment.createdAt.toISOString(),
    };
  } catch (error) {
    const refCount = await prisma.attachment
      .count({ where: { storageKey } })
      .catch(() => 1);
    if (refCount === 0) {
      await localStorageService.deleteFile(storageKey).catch(() => undefined);
    }
    throw error;
  }
}

export async function getAttachmentForDownload(id: string, shopId: string) {
  const attachment = await prisma.attachment.findFirst({
    where: { id, shopId },
  });

  if (!attachment) {
    throw new NotFoundError('Attachment not found');
  }

  if (attachment.storageDriver !== 'local') {
    throw new NotFoundError(
      'Attachment is stored with an unsupported legacy driver'
    );
  }

  const stream = await localStorageService.openReadStream(attachment.storageKey);
  return { attachment, stream };
}

export async function deleteAttachment(
  id: string,
  shopId: string,
  actorId: string,
  ipAddress?: string
): Promise<void> {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.attachment.findFirst({
      where: { id, shopId },
    });
    if (!existing) {
      throw new NotFoundError('Attachment not found');
    }

    await tx.attachment.delete({ where: { id } });

    const remainingReferences = await tx.attachment.count({
      where: { storageKey: existing.storageKey },
    });

    await tx.auditLog.create({
      data: {
        shopId,
        entityType: 'Attachment',
        entityId: existing.id,
        action: 'DELETE',
        actorId,
        ipAddress: ipAddress ?? null,
        beforeData: {
          id: existing.id,
          customerId: existing.customerId,
          fileName: existing.fileName,
          storageKey: existing.storageKey,
          storageDriver: existing.storageDriver,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return { existing, remainingReferences };
  });

  if (
    result.remainingReferences === 0 &&
    result.existing.storageDriver === 'local'
  ) {
    await localStorageService
      .deleteFile(result.existing.storageKey)
      .catch((err) => {
        console.error('Failed to delete attachment file from local disk:', err);
      });
  }
}
