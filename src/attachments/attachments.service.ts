import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Attachment, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { basename, extname } from 'path';
import { PrismaService } from '@/prisma/prisma.service';
import { StorageService } from '@/storage/storage.service';
import { buildPaginatedResult, skipTake } from '@/common/dto/pagination.dto';
import { sha256 } from '@/common/utils/crypto.util';
import { AttachmentQueryDto } from './dto/attachments.dto';

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Stores an uploaded file and links it to an owning entity. */
  async upload(
    tenantId: string,
    uploadedById: string | undefined,
    file: Express.Multer.File | undefined,
    entityType: string,
    entityId: string,
  ): Promise<Attachment> {
    if (!file) throw new BadRequestException('A file is required.');
    if (file.size > this.storage.maxUploadBytes) {
      throw new PayloadTooLargeException('File exceeds the configured upload limit.');
    }

    const safeName = this.safeFileName(file.originalname);
    const storageKey = `${tenantId}/attachments/${entityType}/${entityId}/${randomUUID()}${extname(safeName)}`;
    await this.storage.save(storageKey, file.buffer);

    return this.prisma.attachment.create({
      data: {
        tenantId,
        entityType,
        entityId,
        fileName: safeName,
        mimeType: file.mimetype || 'application/octet-stream',
        size: file.size,
        storageKey,
        checksum: sha256(file.buffer.toString('base64')),
        uploadedById: uploadedById ?? null,
      },
    });
  }

  async findAll(tenantId: string, query: AttachmentQueryDto) {
    const where: Prisma.AttachmentWhereInput = {
      tenantId,
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.search ? { fileName: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.attachment.count({ where }),
      this.prisma.attachment.findMany({
        where,
        orderBy: { createdAt: query.sortOrder },
        ...skipTake(query),
      }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string): Promise<Attachment> {
    const attachment = await this.prisma.attachment.findFirst({ where: { id, tenantId } });
    if (!attachment) throw new NotFoundException('Attachment not found.');
    return attachment;
  }

  async read(tenantId: string, id: string): Promise<{ attachment: Attachment; buffer: Buffer }> {
    const attachment = await this.findOne(tenantId, id);
    const buffer = await this.storage.read(attachment.storageKey);
    return { attachment, buffer };
  }

  async remove(tenantId: string, id: string) {
    const attachment = await this.findOne(tenantId, id);
    await this.storage.remove(attachment.storageKey).catch(() => undefined);
    await this.prisma.attachment.delete({ where: { id: attachment.id } });
    return { deleted: true };
  }

  private safeFileName(name: string): string {
    const cleaned = basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
    return cleaned.slice(-180) || 'file';
  }
}
