import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import {
  ConvertQueryDto,
  CreateCurrencyDto,
  CreateExchangeRateDto,
  CurrencyQueryDto,
  ExchangeRateQueryDto,
  UpdateCurrencyDto,
} from './dto/currencies.dto';

export interface ConversionResult {
  from: string;
  to: string;
  amount: number;
  rate: number;
  converted: number;
}

@Injectable()
export class CurrenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: CurrencyQueryDto) {
    const where: Prisma.CurrencyWhereInput = { tenantId };
    if (query.isActive) where.isActive = query.isActive === 'true';
    if (query.search) {
      where.OR = [
        { code: { contains: query.search, mode: 'insensitive' } },
        { name: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [items, total] = await Promise.all([
      this.prisma.currency.findMany({
        where,
        orderBy: [{ isBase: 'desc' }, { code: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.currency.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const currency = await this.prisma.currency.findFirst({ where: { id, tenantId } });
    if (!currency) throw new NotFoundException('Currency not found.');
    return currency;
  }

  async create(tenantId: string, actorId: string, dto: CreateCurrencyDto) {
    const code = dto.code.toUpperCase();
    const existing = await this.prisma.currency.findFirst({ where: { tenantId, code } });
    if (existing) throw new BadRequestException(`Currency ${code} already exists.`);

    const count = await this.prisma.currency.count({ where: { tenantId } });
    // The first currency for a tenant automatically becomes the base currency.
    const isBase = count === 0 ? true : Boolean(dto.isBase);
    if (isBase) await this.clearBase(tenantId);

    const currency = await this.prisma.currency.create({
      data: {
        tenantId,
        code,
        name: dto.name,
        symbol: dto.symbol,
        isBase,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Currency',
      entityId: currency.id,
    });
    return currency;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateCurrencyDto) {
    await this.findOne(tenantId, id);
    if (dto.isBase) await this.clearBase(tenantId, id);
    const currency = await this.prisma.currency.update({
      where: { id },
      data: {
        ...(dto.code !== undefined ? { code: dto.code.toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.symbol !== undefined ? { symbol: dto.symbol } : {}),
        ...(dto.isBase !== undefined ? { isBase: dto.isBase } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Currency',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return currency;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    const currency = await this.findOne(tenantId, id);
    if (currency.isBase) {
      throw new BadRequestException('The base currency cannot be deleted.');
    }
    const inUse = await this.prisma.exchangeRate.count({
      where: {
        tenantId,
        OR: [
          { fromCurrency: currency.code },
          { toCurrency: currency.code },
        ],
      },
    });
    if (inUse) throw new BadRequestException('Remove exchange rates for this currency first.');

    await this.prisma.currency.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Currency',
      entityId: id,
    });
    return { deleted: true, id };
  }

  async listExchangeRates(tenantId: string, query: ExchangeRateQueryDto) {
    const where: Prisma.ExchangeRateWhereInput = { tenantId };
    if (query.fromCurrency) where.fromCurrency = query.fromCurrency.toUpperCase();
    if (query.toCurrency) where.toCurrency = query.toCurrency.toUpperCase();
    const [items, total] = await Promise.all([
      this.prisma.exchangeRate.findMany({
        where,
        orderBy: { effectiveAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.exchangeRate.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async createExchangeRate(tenantId: string, actorId: string, dto: CreateExchangeRateDto) {
    const from = dto.fromCurrency.toUpperCase();
    const to = dto.toCurrency.toUpperCase();
    if (from === to) throw new BadRequestException('A currency cannot be converted to itself.');

    const rate = await this.prisma.exchangeRate.create({
      data: {
        tenantId,
        fromCurrency: from,
        toCurrency: to,
        rate: new Prisma.Decimal(dto.rate),
        effectiveAt: dto.effectiveAt ? new Date(dto.effectiveAt) : new Date(),
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'ExchangeRate',
      entityId: rate.id,
    });
    return rate;
  }

  async removeExchangeRate(tenantId: string, actorId: string, id: string) {
    const rate = await this.prisma.exchangeRate.findFirst({ where: { id, tenantId } });
    if (!rate) throw new NotFoundException('Exchange rate not found.');
    await this.prisma.exchangeRate.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'ExchangeRate',
      entityId: id,
    });
    return { deleted: true, id };
  }

  /** Resolves the most recent rate for a currency pair, falling back to its inverse. */
  async resolveRate(tenantId: string, from: string, to: string, at?: Date): Promise<number> {
    const source = from.toUpperCase();
    const target = to.toUpperCase();
    if (source === target) return 1;

    const asOf = at ?? new Date();
    const direct = await this.prisma.exchangeRate.findFirst({
      where: {
        tenantId,
        fromCurrency: source,
        toCurrency: target,
        effectiveAt: { lte: asOf },
      },
      orderBy: { effectiveAt: 'desc' },
    });
    if (direct) return Number(direct.rate);

    const inverse = await this.prisma.exchangeRate.findFirst({
      where: {
        tenantId,
        fromCurrency: target,
        toCurrency: source,
        effectiveAt: { lte: asOf },
      },
      orderBy: { effectiveAt: 'desc' },
    });
    if (inverse && Number(inverse.rate) !== 0) {
      return round8(1 / Number(inverse.rate));
    }
    throw new BadRequestException(
      `No exchange rate configured from ${source} to ${target}. Add one under Currencies → Exchange rates.`,
    );
  }

  async convert(tenantId: string, dto: ConvertQueryDto): Promise<ConversionResult> {
    const rate = await this.resolveRate(tenantId, dto.from, dto.to);
    return {
      from: dto.from.toUpperCase(),
      to: dto.to.toUpperCase(),
      amount: dto.amount,
      rate,
      converted: round2(dto.amount * rate),
    };
  }

  private async clearBase(tenantId: string, exceptId?: string): Promise<void> {
    await this.prisma.currency.updateMany({
      where: { tenantId, isBase: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { isBase: false },
    });
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round8(value: number): number {
  return Math.round(value * 100000000) / 100000000;
}
