import { AiService, BusinessSnapshot } from './ai.service';

const snapshot: BusinessSnapshot = {
  generatedAt: new Date('2026-01-01T00:00:00Z').toISOString(),
  window: {
    currentFrom: '2025-12-02T00:00:00.000Z',
    previousFrom: '2025-11-02T00:00:00.000Z',
    to: '2026-01-01T00:00:00.000Z',
    days: 30,
  },
  revenue: { current: 1000, previous: 800, changePct: 25 },
  salesOrders: { open: 3 },
  receivables: { outstanding: 500, overdueCount: 1, overdueAmount: 100 },
  payables: { outstanding: 200 },
  inventory: { lowStockCount: 2, inventoryValue: 5000 },
  topProducts: [{ name: 'Widget', quantity: 10, revenue: 500 }],
  topCustomers: [{ name: 'Acme', revenue: 500 }],
  headcount: 4,
};

function buildService(overrides: Record<string, unknown> = {}) {
  const prisma = {
    aiConversation: {
      findFirst: jest.fn(),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'conv-1', ...data })),
      update: jest.fn(async () => ({})),
    },
    aiMessage: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'msg-1',
        createdAt: new Date(),
        meta: null,
        ...data,
      })),
      findMany: jest.fn(async () => []),
    },
  };
  const values: Record<string, unknown> = {
    'ai.provider': 'heuristic',
    'ai.baseUrl': 'https://api.openai.com/v1',
    'ai.model': 'gpt-4o-mini',
    'ai.maxTokens': 1024,
    ...overrides,
  };
  const config = { get: (key: string) => values[key] };
  const service = new AiService(prisma as never, config as never);
  jest.spyOn(service, 'snapshot').mockResolvedValue(snapshot);
  return { service, prisma };
}

describe('AiService.chat', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('answers with the heuristic engine when no provider key is configured', async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as never;
    const { service } = buildService({ 'ai.provider': 'heuristic' });

    const reply = await service.chat('tenant-1', 'user-1', { message: 'How is revenue trending?' });

    expect(reply.provider).toBe('heuristic');
    expect(reply.intent).toBe('revenue');
    expect(reply.content).toContain('$1,000.00');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uses the OpenAI-compatible provider when configured', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '  Revenue is up 25%.  ' } }] }),
    }) as never;
    const { service } = buildService({ 'ai.provider': 'openai', 'ai.apiKey': 'sk-test' });

    const reply = await service.chat('tenant-1', 'user-1', { message: 'How is revenue trending?' });

    expect(reply.provider).toBe('openai');
    expect(reply.intent).toBe('openai');
    expect(reply.content).toBe('Revenue is up 25%.');
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
  });

  it('falls back to the heuristic engine when the provider responds with an error', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 }) as never;
    const { service } = buildService({ 'ai.provider': 'openai', 'ai.apiKey': 'sk-test' });

    const reply = await service.chat('tenant-1', 'user-1', { message: 'How is revenue trending?' });

    expect(reply.provider).toBe('heuristic');
    expect(reply.intent).toBe('revenue');
  });

  it('falls back to the heuristic engine when the provider request throws', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network down')) as never;
    const { service } = buildService({ 'ai.provider': 'openai', 'ai.apiKey': 'sk-test' });

    const reply = await service.chat('tenant-1', 'user-1', { message: 'Which invoices are overdue?' });

    expect(reply.provider).toBe('heuristic');
    expect(reply.intent).toBe('receivables');
  });

  it('persists the user and assistant messages to the conversation', async () => {
    const { service, prisma } = buildService({ 'ai.provider': 'heuristic' });

    await service.chat('tenant-1', 'user-1', { message: 'What stock do I need to reorder?' });

    expect(prisma.aiMessage.create).toHaveBeenCalledTimes(2);
    expect(prisma.aiConversation.create).toHaveBeenCalledTimes(1);
    expect(prisma.aiConversation.update).toHaveBeenCalledTimes(1);
  });
});
