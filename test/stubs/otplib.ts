/**
 * Minimal otplib stand-in for the e2e Jest run.
 * otplib 13 is ESM and pulls in ESM-only dependencies (@scure/base, @noble/hashes)
 * that Jest's CommonJS runtime cannot load, so the module is mapped to this stub
 * via `moduleNameMapper` in test/jest-e2e.json. The e2e suite never exercises
 * two-factor authentication, so the stubbed functions only need to exist; calling
 * them throws so any future e2e misuse fails loudly instead of silently passing.
 */
const notAvailable = (name: string): never => {
  throw new Error(`otplib.${name} is stubbed in the e2e run and cannot be called.`);
};

export const generateSecret = (): string => notAvailable('generateSecret');
export const generateURI = (_options: unknown): string => notAvailable('generateURI');
export const verify = (_options: unknown): { valid: boolean } => notAvailable('verify');
