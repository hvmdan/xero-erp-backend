import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import { dirname, join, resolve, sep } from 'path';

/**
 * Local-disk document store. Keys are namespaced per tenant by the caller
 * (e.g. `<tenantId>/<entityType>/<id>/<uuid>-name`). All access is confined to
 * the configured storage root; keys may never escape it.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly root: string;

  constructor(private readonly config: ConfigService) {
    this.root = resolve(this.config.get<string>('storage.localPath') ?? './storage');
  }

  get maxUploadBytes(): number {
    return (this.config.get<number>('storage.maxUploadMb') ?? 25) * 1024 * 1024;
  }

  async save(key: string, data: Buffer): Promise<void> {
    const target = this.resolveKey(key);
    await fs.mkdir(dirname(target), { recursive: true });
    await fs.writeFile(target, data);
  }

  async read(key: string): Promise<Buffer> {
    return fs.readFile(this.resolveKey(key));
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.resolveKey(key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.resolveKey(key));
      return true;
    } catch {
      return false;
    }
  }

  private resolveKey(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.split('/').some((segment) => segment === '..')) {
      throw new BadRequestException('Invalid storage key.');
    }
    const target = resolve(join(this.root, normalized));
    if (target !== this.root && !target.startsWith(this.root + sep)) {
      this.logger.warn(`Rejected storage key escaping root: ${key}`);
      throw new BadRequestException('Invalid storage key.');
    }
    return target;
  }
}
