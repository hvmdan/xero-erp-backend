import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ExpenseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { nextDocumentNumber } from '@/common/utils/sequence.util';
import {
  AccountQueryDto,
  CreateAccountDto,
  CreateExpenseDto,
  CreateJournalEntryDto,
  ExpenseQueryDto,
  JournalQueryDto,
  UpdateAccountDto,
  UpdateExpenseDto,
} from './dto/finance.dto';

const round2 = (value: number) => Math.round(value * 100) / 100;

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: AccountQueryDto) {
    const where: Prisma.AccountWhereInput = { tenantId };
    if (query.type) where.type = query.type;
    if (query.isActive !== undefined) where.isActive = query.isActive;

    const [items, total] = await Promise.all([
      this.prisma.account.findMany({
        where,
        include: {
          parent: { select: { id: true, code: true, name: true } },
          _count: { select: { children: true } },
        },
        orderBy: { code: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.account.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findTree(tenantId: string) {
    const accounts = await this.prisma.account.findMany({
      where: { tenantId },
      orderBy: { code: 'asc' },
    });
    type AccountNode = (typeof accounts)[number] & { children: AccountNode[] };
    const nodes = new Map<string, AccountNode>();
    for (const account of accounts) {
      nodes.set(account.id, { ...account, children: [] });
    }
    const roots: AccountNode[] = [];
    for (const account of accounts) {
      const node = nodes.get(account.id)!;
      const parent = account.parentId ? nodes.get(account.parentId) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  async findOne(tenantId: string, id: string) {
    const account = await this.prisma.account.findFirst({
      where: { id, tenantId },
      include: {
        parent: { select: { id: true, code: true, name: true } },
        children: { select: { id: true, code: true, name: true } },
      },
    });
    if (!account) throw new NotFoundException('Account not found.');
    return account;
  }

  private async assertParent(tenantId: string, parentId?: string) {
    if (!parentId) return;
    const parent = await this.prisma.account.findFirst({ where: { id: parentId, tenantId } });
    if (!parent) throw new BadRequestException('Parent account is invalid.');
  }

  private async assertCodeFree(tenantId: string, code: string, excludeId?: string) {
    const existing = await this.prisma.account.findFirst({ where: { tenantId, code } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('Account code already exists.');
    }
  }

  async create(tenantId: string, actorId: string, dto: CreateAccountDto) {
    await this.assertParent(tenantId, dto.parentId);
    await this.assertCodeFree(tenantId, dto.code);
    const account = await this.prisma.account.create({ data: { tenantId, ...dto } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Account',
      entityId: account.id,
    });
    return account;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateAccountDto) {
    await this.findOne(tenantId, id);
    if (dto.parentId === id) throw new BadRequestException('An account cannot be its own parent.');
    await this.assertParent(tenantId, dto.parentId);
    if (dto.code) await this.assertCodeFree(tenantId, dto.code, id);
    const account = await this.prisma.account.update({ where: { id }, data: dto });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Account',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return account;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    await this.findOne(tenantId, id);
    const childCount = await this.prisma.account.count({ where: { tenantId, parentId: id } });
    if (childCount) throw new BadRequestException('Delete or reassign child accounts first.');
    const journalLineCount = await this.prisma.journalLine.count({
      where: { tenantId, accountId: id },
    });
    if (journalLineCount) {
      throw new BadRequestException('Account has journal lines and cannot be deleted.');
    }
    await this.prisma.account.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Account',
      entityId: id,
    });
    return { deleted: true, id };
  }
}

@Injectable()
export class JournalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: JournalQueryDto) {
    const where: Prisma.JournalEntryWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.from || query.to) {
      where.entryDate = {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.journalEntry.findMany({
        where,
        include: { _count: { select: { lines: true } } },
        orderBy: { entryDate: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.journalEntry.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, tenantId },
      include: {
        lines: {
          include: { account: { select: { id: true, code: true, name: true, type: true } } },
          orderBy: { position: 'asc' },
        },
      },
    });
    if (!entry) throw new NotFoundException('Journal entry not found.');
    return entry;
  }

  async create(tenantId: string, actorId: string, dto: CreateJournalEntryDto) {
    if (!dto.lines?.length) throw new BadRequestException('A journal entry requires at least one line.');

    let totalDebit = 0;
    let totalCredit = 0;
    const lines = dto.lines.map((line, index) => {
      const debit = round2(line.debit ?? 0);
      const credit = round2(line.credit ?? 0);
      if (debit < 0 || credit < 0) {
        throw new BadRequestException('Journal line amounts cannot be negative.');
      }
      if ((debit > 0 && credit > 0) || (debit <= 0 && credit <= 0)) {
        throw new BadRequestException('Each journal line must set exactly one of debit or credit.');
      }
      totalDebit += debit;
      totalCredit += credit;
      return { ...line, debit, credit, position: index };
    });
    totalDebit = round2(totalDebit);
    totalCredit = round2(totalCredit);
    if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.001) {
      throw new BadRequestException('Journal entry must be balanced.');
    }

    const accountIds = [...new Set(lines.map((line) => line.accountId))];
    const accountCount = await this.prisma.account.count({
      where: { tenantId, id: { in: accountIds } },
    });
    if (accountCount !== accountIds.length) {
      throw new BadRequestException('One or more accounts are invalid.');
    }

    const number = await nextDocumentNumber(this.prisma, tenantId, 'journalEntry', 'JE');
    const entry = await this.prisma.transaction((tx) =>
      tx.journalEntry.create({
        data: {
          tenantId,
          number,
          entryDate: dto.entryDate,
          memo: dto.memo,
          reference: dto.reference,
          createdById: actorId,
          lines: {
            create: lines.map((line) => ({
              tenantId,
              accountId: line.accountId,
              debit: line.debit,
              credit: line.credit,
              description: line.description,
              position: line.position,
            })),
          },
        },
        include: { lines: true },
      }),
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'JournalEntry',
      entityId: entry.id,
    });
    return entry;
  }

  async post(tenantId: string, actorId: string, id: string) {
    const entry = await this.findOne(tenantId, id);
    if (entry.status !== 'DRAFT') {
      throw new BadRequestException('Only draft journal entries can be posted.');
    }
    const updated = await this.prisma.journalEntry.update({
      where: { id },
      data: { status: 'POSTED', postedAt: new Date() },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'JournalEntry',
      entityId: id,
    });
    return updated;
  }

  async void(tenantId: string, actorId: string, id: string) {
    const entry = await this.findOne(tenantId, id);
    if (entry.status === 'VOID') {
      throw new BadRequestException('Journal entry is already void.');
    }
    const updated = await this.prisma.journalEntry.update({
      where: { id },
      data: { status: 'VOID' },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'JournalEntry',
      entityId: id,
    });
    return updated;
  }
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: ExpenseQueryDto) {
    const where: Prisma.ExpenseWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.category) where.category = query.category;

    const [items, total] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        orderBy: { incurredAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.expense.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const expense = await this.prisma.expense.findFirst({ where: { id, tenantId } });
    if (!expense) throw new NotFoundException('Expense not found.');
    return expense;
  }

  private async assertReferences(tenantId: string, accountId?: string, supplierId?: string) {
    if (accountId) {
      const account = await this.prisma.account.findFirst({ where: { id: accountId, tenantId } });
      if (!account) throw new BadRequestException('Account is invalid.');
    }
    if (supplierId) {
      const supplier = await this.prisma.supplier.findFirst({ where: { id: supplierId, tenantId } });
      if (!supplier) throw new BadRequestException('Supplier is invalid.');
    }
  }

  async create(tenantId: string, actorId: string, dto: CreateExpenseDto) {
    await this.assertReferences(tenantId, dto.accountId, dto.supplierId);
    const number = await nextDocumentNumber(this.prisma, tenantId, 'expense', 'EXP');
    const expense = await this.prisma.expense.create({
      data: {
        tenantId,
        number,
        category: dto.category,
        description: dto.description,
        amount: dto.amount,
        taxAmount: dto.taxAmount ?? 0,
        accountId: dto.accountId,
        supplierId: dto.supplierId,
        incurredAt: dto.incurredAt,
        notes: dto.notes,
        createdById: actorId,
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Expense',
      entityId: expense.id,
    });
    return expense;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateExpenseDto) {
    const expense = await this.findOne(tenantId, id);
    if (expense.status !== 'DRAFT') {
      throw new BadRequestException('Only draft expenses can be edited.');
    }
    await this.assertReferences(tenantId, dto.accountId, dto.supplierId);
    const updated = await this.prisma.expense.update({ where: { id }, data: dto });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Expense',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return updated;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    const expense = await this.findOne(tenantId, id);
    if (expense.status !== 'DRAFT') {
      throw new BadRequestException('Only draft expenses can be deleted.');
    }
    await this.prisma.expense.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Expense',
      entityId: id,
    });
    return { deleted: true, id };
  }

  async submit(tenantId: string, actorId: string, id: string) {
    return this.transition(tenantId, actorId, id, 'DRAFT', 'SUBMITTED');
  }

  async approve(tenantId: string, actorId: string, id: string) {
    return this.transition(tenantId, actorId, id, 'SUBMITTED', 'APPROVED');
  }

  async reject(tenantId: string, actorId: string, id: string) {
    return this.transition(tenantId, actorId, id, 'SUBMITTED', 'REJECTED');
  }

  async pay(tenantId: string, actorId: string, id: string) {
    return this.transition(tenantId, actorId, id, 'APPROVED', 'PAID', { paidAt: new Date() });
  }

  private async transition(
    tenantId: string,
    actorId: string,
    id: string,
    from: ExpenseStatus,
    to: ExpenseStatus,
    extra: Prisma.ExpenseUpdateInput = {},
  ) {
    const expense = await this.findOne(tenantId, id);
    if (expense.status !== from) {
      throw new BadRequestException(`Expense must be ${from} to transition to ${to}.`);
    }
    const updated = await this.prisma.expense.update({
      where: { id },
      data: { status: to, ...extra },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'Expense',
      entityId: id,
    });
    return updated;
  }
}
