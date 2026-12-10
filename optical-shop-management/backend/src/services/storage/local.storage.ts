import { AttachmentCategory } from '@prisma/client';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';

export const UPLOAD_SUBDIRECTORIES = [
  'photos',
  'prescriptions',
  'documents',
  'logos',
] as const;

export type UploadSubdirectory = (typeof UPLOAD_SUBDIRECTORIES)[number];

export function resolveCategoryDirectory(
  category: AttachmentCategory
): UploadSubdirectory {
  switch (category) {
    case AttachmentCategory.FRAME_PHOTO:
      return 'photos';
    case AttachmentCategory.PRESCRIPTION_SCAN:
      return 'prescriptions';
    case AttachmentCategory.REFERRAL:
    case AttachmentCategory.ID_DOCUMENT:
    case AttachmentCategory.OTHER:
      return 'documents';
  }
}

export class LocalStorageService {
  private readonly baseDir: string;

  constructor(uploadDir: string) {
    this.baseDir = path.resolve(uploadDir);
  }

  public async ensureBaseDirectories(): Promise<void> {
    await Promise.all(
      UPLOAD_SUBDIRECTORIES.map((subDir) =>
        fsp.mkdir(path.join(this.baseDir, subDir), { recursive: true })
      )
    );
  }

  public generateStorageKey(
    category: AttachmentCategory,
    customerId: string,
    validatedExtension: string
  ): string {
    const folder = resolveCategoryDirectory(category);
    const fileName = `${crypto.randomUUID()}${validatedExtension}`;
    return `${folder}/${customerId}/${fileName}`;
  }

  public resolveSafePath(storageKey: string): string {
    if (!storageKey || storageKey.includes('\0')) {
      throw new BadRequestError('Invalid storage key');
    }

    const sanitizedKey = storageKey.replace(/^[/\\]+/, '');
    const resolved = path.resolve(this.baseDir, sanitizedKey);
    const relative = path.relative(this.baseDir, resolved);

    if (
      relative.length === 0 ||
      relative.startsWith('..') ||
      path.isAbsolute(relative)
    ) {
      throw new BadRequestError('Invalid storage key path');
    }

    return resolved;
  }

  public async saveFile(storageKey: string, buffer: Buffer): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    await fsp.mkdir(path.dirname(targetPath), { recursive: true });
    await fsp.writeFile(targetPath, buffer, { flag: 'wx' });
  }

  public async openReadStream(storageKey: string): Promise<fs.ReadStream> {
    const targetPath = this.resolveSafePath(storageKey);

    try {
      await fsp.access(targetPath, fs.constants.R_OK);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        throw new NotFoundError('Attachment file not found on disk');
      }
      throw error;
    }

    return fs.createReadStream(targetPath);
  }

  public async deleteFile(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    try {
      await fsp.unlink(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}

export const localStorageService = new LocalStorageService(env.UPLOAD_DIR);
