import { BadRequestException } from '@nestjs/common';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';

const mockSend = jest.fn();

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn(() => ({ send: mockSend })),
  PutObjectCommand: jest.fn((input) => ({ input })),
  GetObjectCommand: jest.fn((input) => ({ input })),
  DeleteObjectCommand: jest.fn((input) => ({ input })),
  HeadObjectCommand: jest.fn((input) => ({ input })),
}));

// Imported after the mock so the service receives the stubbed SDK.
import { StorageService } from './storage.service';

function configFor(values: Record<string, unknown>) {
  return { get: (key: string) => values[key] } as never;
}

describe('StorageService (local driver)', () => {
  const root = join(tmpdir(), `erp-storage-${randomUUID()}`);
  const service = new StorageService(
    configFor({ 'storage.driver': 'local', 'storage.localPath': root, 'storage.maxUploadMb': 5 }),
  );

  afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('round-trips a buffer and reports existence', async () => {
    const key = 'tenant/attachments/invoice/1/file.txt';
    await service.save(key, Buffer.from('hello'));
    expect(await service.exists(key)).toBe(true);
    expect((await service.read(key)).toString()).toBe('hello');
    await service.remove(key);
    expect(await service.exists(key)).toBe(false);
  });

  it('derives the upload limit in bytes', () => {
    expect(service.maxUploadBytes).toBe(5 * 1024 * 1024);
  });

  it('rejects keys that attempt to escape the storage root', async () => {
    await expect(service.save('../escape.txt', Buffer.from('x'))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('StorageService (s3 driver)', () => {
  const service = new StorageService(
    configFor({
      'storage.driver': 's3',
      'storage.localPath': './storage',
      'storage.maxUploadMb': 25,
      'storage.s3.bucket': 'erp-bucket',
      'storage.s3.region': 'eu-west-1',
      'storage.s3.forcePathStyle': true,
      'storage.s3.accessKeyId': 'key',
      'storage.s3.secretAccessKey': 'secret',
    }),
  );

  beforeEach(() => mockSend.mockReset());

  it('stores, reads and deletes objects through the SDK', async () => {
    mockSend.mockResolvedValueOnce({});
    await service.save('t/a/1/x.pdf', Buffer.from('pdf'));
    expect(mockSend).toHaveBeenLastCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ Bucket: 'erp-bucket', Key: 't/a/1/x.pdf' }) }),
    );

    mockSend.mockResolvedValueOnce({ Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) } });
    expect(await service.read('t/a/1/x.pdf')).toEqual(Buffer.from([1, 2, 3]));

    mockSend.mockResolvedValueOnce({});
    await service.remove('t/a/1/x.pdf');
    expect(mockSend).toHaveBeenCalledTimes(3);
  });

  it('returns false when a HEAD request reports a missing object', async () => {
    mockSend.mockRejectedValueOnce(Object.assign(new Error('not found'), { name: 'NotFound' }));
    expect(await service.exists('missing')).toBe(false);
  });
});
