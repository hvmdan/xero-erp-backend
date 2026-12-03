const mockSendMail = jest.fn();

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail: mockSendMail })),
}));

// Imported after the mock so the service receives the stubbed transporter.
import { EmailService, SendEmailJobData } from './email.service';
import { JOBS, QUEUES } from '@/queue/queue.constants';

function buildService(options: { smtpEnabled?: boolean; queueReady?: boolean } = {}) {
  const values: Record<string, unknown> = {
    'email.enabled': options.smtpEnabled ?? false,
    'email.from': 'Xero ERP <no-reply@test>',
    'email.host': 'smtp.test',
    'email.port': 587,
    'email.secure': false,
    'email.user': 'user',
    'email.password': 'pass',
  };
  const prisma = { emailMessage: { create: jest.fn(async () => ({})) } };
  const queue = { isReady: jest.fn(() => options.queueReady ?? false), add: jest.fn(async () => ({})) };
  const config = { get: (key: string) => values[key] };
  const service = new EmailService(prisma as never, queue as never, config as never);
  return { service, prisma, queue };
}

const message = { to: 'a@b.com', subject: 'Hi', html: '<p>Hi</p>' };

describe('EmailService', () => {
  beforeEach(() => mockSendMail.mockReset());

  it('persists the message and skips delivery when SMTP is disabled', async () => {
    const { service, prisma } = buildService({ smtpEnabled: false });

    await service.enqueue('tenant-1', message);

    expect(mockSendMail).not.toHaveBeenCalled();
    expect(prisma.emailMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenantId: 'tenant-1', to: 'a@b.com', status: 'SENT' }),
    });
  });

  it('delivers via SMTP and records the sent status', async () => {
    mockSendMail.mockResolvedValueOnce({});
    const { service, prisma } = buildService({ smtpEnabled: true });

    await service.enqueue('tenant-1', message);

    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'a@b.com', subject: 'Hi' }),
    );
    expect(prisma.emailMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'SENT', error: undefined }),
    });
  });

  it('records a failure when SMTP delivery throws', async () => {
    mockSendMail.mockRejectedValueOnce(new Error('smtp down'));
    const { service, prisma } = buildService({ smtpEnabled: true });

    await service.enqueue('tenant-1', message);

    expect(prisma.emailMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'FAILED', error: 'smtp down', sentAt: null }),
    });
  });

  it('queues the job instead of delivering inline when the queue is ready', async () => {
    const { service, prisma, queue } = buildService({ smtpEnabled: true, queueReady: true });

    await service.enqueue('tenant-1', message, 'actor-1');

    expect(queue.add).toHaveBeenCalledWith(
      QUEUES.EMAIL,
      JOBS.SEND_EMAIL,
      expect.objectContaining({ tenantId: 'tenant-1', actorId: 'actor-1', to: 'a@b.com' }),
    );
    expect(mockSendMail).not.toHaveBeenCalled();
    expect(prisma.emailMessage.create).not.toHaveBeenCalled();
  });

  it('processes a queued job by delivering the message', async () => {
    mockSendMail.mockResolvedValueOnce({});
    const { service, prisma } = buildService({ smtpEnabled: true });
    const job = { data: { tenantId: 'tenant-1', ...message } } as { data: SendEmailJobData };

    await service.processSendEmail(job as never);

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    expect(prisma.emailMessage.create).toHaveBeenCalledTimes(1);
  });
});
