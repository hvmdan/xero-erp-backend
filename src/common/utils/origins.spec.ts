import { parseAllowedOrigins } from './origins';

describe('parseAllowedOrigins', () => {
  it('returns an empty array for undefined or empty input', () => {
    expect(parseAllowedOrigins(undefined)).toEqual([]);
    expect(parseAllowedOrigins('')).toEqual([]);
  });

  it('splits, trims and drops empty entries', () => {
    expect(parseAllowedOrigins('http://a.com, http://b.com ,')).toEqual([
      'http://a.com',
      'http://b.com',
    ]);
  });

  it('supports a single origin', () => {
    expect(parseAllowedOrigins('http://localhost:5174')).toEqual(['http://localhost:5174']);
  });
});
