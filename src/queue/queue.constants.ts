export const QUEUES = {
  EMAIL: 'erp-email',
  REPORTS: 'erp-reports',
  WEBHOOKS: 'erp-webhooks',
} as const;

export const JOBS = {
  SEND_EMAIL: 'send-email',
  GENERATE_REPORT: 'generate-report',
  DELIVER_WEBHOOK: 'deliver-webhook',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Default retry policy: 5 attempts with exponential backoff. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 5000 },
  removeOnComplete: { age: 86400, count: 1000 },
  removeOnFail: { age: 7 * 86400 },
};
