import { decrypt, encrypt, hashToken, randomToken, safeEqual, sha256 } from './crypto.util';

describe('crypto.util', () => {
  it('produces a deterministic sha256 hash', () => {
    expect(sha256('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hashToken('abc')).toBe(sha256('abc'));
  });

  it('generates unique random hex tokens of the requested length', () => {
    const token = randomToken(16);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(randomToken(16)).not.toBe(token);
  });

  it('compares strings safely without throwing on length mismatch', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });

  it('round-trips an AES-256-GCM payload', () => {
    const key = '0'.repeat(64);
    const payload = encrypt('super-secret', key);
    expect(payload.split(':')).toHaveLength(3);
    expect(decrypt(payload, key)).toBe('super-secret');
  });

  it('rejects malformed keys and payloads', () => {
    expect(() => encrypt('x', 'abcd')).toThrow();
    expect(() => decrypt('not-a-payload', '0'.repeat(64))).toThrow();
  });
});
