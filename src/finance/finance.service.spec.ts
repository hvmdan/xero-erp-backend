import golden from '../../test/fixtures/financial-golden.json';
import { JournalsService } from './finance.service';
import { CreateJournalEntryDto } from './dto/finance.dto';

/**
 * Golden-file tests for journal-entry balancing. Expected values come from
 * test/fixtures/financial-golden.json. The service must reject any posting that
 * would break double-entry bookkeeping.
 */
function buildService() {
  const prisma: {
    account: { count: jest.Mock };
    journalEntry: { count: jest.Mock; create: jest.Mock };
    transaction: jest.Mock;
  } = {
    account: { count: jest.fn(async () => 2) },
    journalEntry: {
      count: jest.fn(async () => 0),
      create: jest.fn(async (args: { data: Record<string, unknown> }) => ({
        id: 'je-1',
        number: 'JE-00001',
        status: 'DRAFT',
        ...args.data,
      })),
    },
    transaction: jest.fn(),
  };
  prisma.transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));

  const audit = { record: jest.fn(async () => ({})) };
  const service = new JournalsService(prisma as never, audit as never);
  return { service, prisma, audit };
}

const entryDate = new Date('2026-01-31T00:00:00.000Z');

describe('JournalsService financial golden values', () => {
  it('accepts a balanced entry and persists each line to its account', async () => {
    const { service, prisma } = buildService();
    const balanced = golden.journal.balanced;

    const entry = await service.create('tenant-1', 'actor-1', {
      entryDate,
      memo: 'Golden balanced entry',
      lines: balanced.lines as CreateJournalEntryDto['lines'],
    });

    expect(entry.number).toBe('JE-00001');
    const createArg = prisma.journalEntry.create.mock.calls[0][0] as {
      data: { lines: { create: { accountId: string; debit: number; credit: number; position: number }[] } };
    };
    const lines = createArg.data.lines.create;
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ accountId: 'acct-1', debit: balanced.expectedDebit, credit: 0, position: 0 });
    expect(lines[1]).toMatchObject({ accountId: 'acct-2', debit: 0, credit: balanced.expectedCredit, position: 1 });
    expect(lines.reduce((sum, line) => sum + line.debit, 0)).toBe(balanced.expectedDebit);
    expect(lines.reduce((sum, line) => sum + line.credit, 0)).toBe(balanced.expectedCredit);
  });

  it('rejects an unbalanced entry', async () => {
    const { service } = buildService();
    await expect(
      service.create('tenant-1', 'actor-1', {
        entryDate,
        lines: golden.journal.unbalanced.lines as CreateJournalEntryDto['lines'],
      }),
    ).rejects.toThrow('Journal entry must be balanced.');
  });

  it('rejects a negative amount', async () => {
    const { service } = buildService();
    await expect(
      service.create('tenant-1', 'actor-1', {
        entryDate,
        lines: [{ accountId: 'acct-1', debit: -5 }],
      }),
    ).rejects.toThrow('Journal line amounts cannot be negative.');
  });

  it('requires exactly one of debit or credit per line', async () => {
    const { service } = buildService();
    await expect(
      service.create('tenant-1', 'actor-1', {
        entryDate,
        lines: [
          { accountId: 'acct-1', debit: 10 },
          { accountId: 'acct-2', credit: 10 },
          { accountId: 'acct-3', debit: 5, credit: 5 },
        ],
      }),
    ).rejects.toThrow('Each journal line must set exactly one of debit or credit.');

    await expect(
      service.create('tenant-1', 'actor-1', {
        entryDate,
        lines: [{ accountId: 'acct-1' }],
      }),
    ).rejects.toThrow('Each journal line must set exactly one of debit or credit.');
  });

  it('requires at least one line', async () => {
    const { service } = buildService();
    await expect(
      service.create('tenant-1', 'actor-1', { entryDate, lines: [] }),
    ).rejects.toThrow('A journal entry requires at least one line.');
  });

  it('rejects entries that reference an unknown account', async () => {
    const { service, prisma } = buildService();
    prisma.account.count.mockResolvedValueOnce(1);
    await expect(
      service.create('tenant-1', 'actor-1', {
        entryDate,
        lines: golden.journal.balanced.lines as CreateJournalEntryDto['lines'],
      }),
    ).rejects.toThrow('One or more accounts are invalid.');
  });
});
