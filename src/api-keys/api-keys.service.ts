import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { hashToken, randomToken, safeEqual } from '@/common/utils/crypto.util';
import type { AuthenticatedUser } from '@/common/decorators/current-user.decorator';
import { CreateApiKeyDto } from './dto/api-keys.dto';

/** Visible prefix length of a generated key (`xero_` + 7 characters). */
const PREFIX_LENGTH = 12;

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  /** Issues a new key. The raw secret is returned exactly once. */
  async create(tenantId: string, createdById: string | undefined, dto: CreateApiKeyDto) {
    const raw = `xero_${randomToken(16)}`;
    const record = await this.prisma.apiKey.create({
      data: {
        tenantId,
        name: dto.name,
        prefix: raw.slice(0, PREFIX_LENGTH),
        keyHash: hashToken(raw),
        scopes: (dto.scopes ?? []) as Prisma.InputJsonValue,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        createdById: createdById ?? null,
      },
    });
    return { ...this.toPublic(record), key: raw };
  }

  async findAll(tenantId: string) {
    const keys = await this.prisma.apiKey.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return keys.map((key) => this.toPublic(key));
  }

  async revoke(tenantId: string, id: string) {
    const key = await this.findOne(tenantId, id);
    await this.prisma.apiKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } });
    return { revoked: true };
  }

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    await this.prisma.apiKey.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Resolves a raw API key into an authenticated principal, or null when the
   * key is unknown, revoked, expired or belongs to an inactive tenant.
   */
  async authenticate(rawKey: string): Promise<AuthenticatedUser | null> {
    const record = await this.prisma.apiKey.findFirst({
      where: { prefix: rawKey.slice(0, PREFIX_LENGTH), revokedAt: null },
      include: { tenant: { select: { status: true } } },
    });
    if (!record) return null;
    if (record.expiresAt && record.expiresAt.getTime() < Date.now()) return null;
    if (!safeEqual(record.keyHash, hashToken(rawKey))) return null;
    if (!['TRIAL', 'ACTIVE'].includes(record.tenant.status)) return null;

    await this.prisma.apiKey.update({
      where: { id: record.id },
      data: { lastUsedAt: new Date() },
    });

    const scopes = Array.isArray(record.scopes) ? (record.scopes as string[]) : [];
    return {
      id: `apikey:${record.id}`,
      tenantId: record.tenantId,
      email: `${record.prefix}@api-key.local`,
      firstName: record.name,
      lastName: '(API key)',
      status: 'ACTIVE',
      roles: ['API'],
      permissions: scopes.length ? scopes : ['*'],
      emailVerifiedAt: new Date(),
    };
  }

  private async findOne(tenantId: string, id: string) {
    const key = await this.prisma.apiKey.findFirst({ where: { id, tenantId } });
    if (!key) throw new NotFoundException('API key not found.');
    return key;
  }

  private toPublic(key: {
    id: string;
    name: string;
    prefix: string;
    scopes: Prisma.JsonValue;
    lastUsedAt: Date | null;
    expiresAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: key.id,
      name: key.name,
      prefix: key.prefix,
      scopes: Array.isArray(key.scopes) ? key.scopes : [],
      lastUsedAt: key.lastUsedAt,
      expiresAt: key.expiresAt,
      revokedAt: key.revokedAt,
      createdAt: key.createdAt,
    };
  }
}
