import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { promises as fs } from 'fs';
import { dirname, join, resolve, sep } from 'path';

/**
 * Document store with two interchangeable backends selected by STORAGE_DRIVER:
 *
 * - `local` writes to a filesystem root (STORAGE_LOCAL_PATH). Keys are
 *   namespaced per tenant by the caller (e.g. `<tenantId>/<entityType>/<id>/<uuid>-name`)
 *   and may never escape the configured root.
 * - `s3` stores objects in an S3-compatible bucket (AWS S3, MinIO, R2, …).
 *   The same keys become object keys.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 'local' | 's3';
  private readonly root: string;
  private readonly s3: S3Client | null;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    this.driver = config.get<string>('storage.driver') === 's3' ? 's3' : 'local';
    this.root = resolve(config.get<string>('storage.localPath') ?? './storage');
    this.bucket = config.get<string>('storage.s3.bucket') ?? '';

    if (this.driver === 's3') {
      const accessKeyId = config.get<string>('storage.s3.accessKeyId');
      const secretAccessKey = config.get<string>('storage.s3.secretAccessKey');
      this.s3 = new S3Client({
        region: config.get<string>('storage.s3.region') ?? 'us-east-1',
        endpoint: config.get<string>('storage.s3.endpoint'),
        forcePathStyle: config.get<boolean>('storage.s3.forcePathStyle') ?? false,
        credentials:
          accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
      });
    } else {
      this.s3 = null;
    }
  }

  get maxUploadBytes(): number {
    return (this.config.get<number>('storage.maxUploadMb') ?? 25) * 1024 * 1024;
  }

  async save(key: string, data: Buffer): Promise<void> {
    const objectKey = this.normalizeKey(key);
    if (this.s3) {
      await this.s3.send(
        new PutObjectCommand({ Bucket: this.bucket, Key: objectKey, Body: data }),
      );
      return;
    }
    const target = this.resolveLocalPath(key);
    await fs.mkdir(dirname(target), { recursive: true });
    await fs.writeFile(target, data);
  }

  async read(key: string): Promise<Buffer> {
    if (this.s3) {
      const objectKey = this.normalizeKey(key);
      try {
        const response = await this.s3.send(
          new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }),
        );
        if (!response.Body) throw new NotFoundException('Stored object has no body.');
        return Buffer.from(await response.Body.transformToByteArray());
      } catch (error) {
        if (isNotFound(error)) throw new NotFoundException('Stored object not found.');
        throw error;
      }
    }
    return fs.readFile(this.resolveLocalPath(key));
  }

  async remove(key: string): Promise<void> {
    if (this.s3) {
      await this.s3.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: this.normalizeKey(key) }),
      );
      return;
    }
    await fs.rm(this.resolveLocalPath(key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    if (this.s3) {
      try {
        await this.s3.send(
          new HeadObjectCommand({ Bucket: this.bucket, Key: this.normalizeKey(key) }),
        );
        return true;
      } catch (error) {
        if (isNotFound(error)) return false;
        throw error;
      }
    }
    try {
      await fs.access(this.resolveLocalPath(key));
      return true;
    } catch {
      return false;
    }
  }

  /** Strips leading slashes and rejects traversal segments so keys stay well-formed. */
  private normalizeKey(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.split('/').some((segment) => segment === '..')) {
      throw new BadRequestException('Invalid storage key.');
    }
    return normalized;
  }

  private resolveLocalPath(key: string): string {
    const normalized = this.normalizeKey(key);
    const target = resolve(join(this.root, normalized));
    if (target !== this.root && !target.startsWith(this.root + sep)) {
      this.logger.warn(`Rejected storage key escaping root: ${key}`);
      throw new BadRequestException('Invalid storage key.');
    }
    return target;
  }
}

function isNotFound(error: unknown): boolean {
  const name = (error as { name?: string })?.name;
  const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
  return name === 'NoSuchKey' || name === 'NotFound' || status === 404;
}
