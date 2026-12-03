# Authentication

## Passwords and tokens

- Passwords are hashed with bcrypt (`BCRYPT_ROUNDS`, default 12). Password strength rule: at least 8 characters with upper case, lower case and a digit.
- Login issues a short-lived **JWT access token** and a rotating **refresh token**.
- Both are HS256 JWTs signed with `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`. Nothing is stored as a plaintext token; refresh tokens are persisted as hashes.

Access-token payload:

```json
{ "sub": "<userId>", "tid": "<tenantId>", "type": "access", "jti": "<sessionId>", "exp": 0 }
```

Refresh-token payload:

```json
{ "sub": "<userId>", "tid": "<tenantId>", "type": "refresh", "jti": "<refreshTokenId>", "exp": 0 }
```

## Sessions

- Every login/refresh creates a `Session` row (with `ip`, `userAgent`, `expiresAt = refresh TTL`) and a `RefreshToken` row linked to it.
- `JwtStrategy.validate` re-reads the user, the **active, unexpired session** (`jti`), the tenant status (`TRIAL`/`ACTIVE`), user `status = ACTIVE`, and the role permissions on **every request**. A revoked session makes the access token immediately unusable.
- `GET /auth/sessions` lists the caller's active sessions.

## Refresh rotation

- `POST /auth/refresh` verifies the refresh JWT, matches the stored hash, and issues a brand-new token pair.
- The previous refresh token is marked `revokedAt` and linked to its replacement (`replacedById`); the previous session is revoked.
- **Replay detection:** presenting an already-revoked refresh token that has a `replacedById` value revokes **all** of the user's sessions and refresh tokens and records a `LOGOUT` audit entry with `reason: refresh-token-reuse`.

## Logout

- `POST /auth/logout` revokes the current session and, when a `refreshToken` body value is supplied, the matching refresh token/session pair.
- `POST /auth/logout-all` revokes every session and refresh token for the user.

## Email verification

- Registration creates an `EmailVerificationToken` (SHA-256 hashed, 24-hour expiry) and enqueues a verification email to the user's address.
- `POST /auth/verify-email` consumes the token, sets `emailVerifiedAt` and activates the user.
- `EmailVerificationGuard` blocks unverified users from every authenticated route except those marked `@AllowUnverified()` (logout, profile, change-password, sessions, resend-verification, `/users/me`).
- `POST /auth/resend-verification` issues a fresh token for an unverified user.

## Password reset

- `POST /auth/forgot-password` always returns the same generic message (no account enumeration). When the account exists it creates a `PasswordResetToken` (SHA-256 hashed, 1-hour expiry) and enqueues the reset link.
- `POST /auth/reset-password` consumes the token, updates the password hash, clears lockout counters, and revokes every session and refresh token.
- `PATCH /auth/password` (authenticated) changes the password after verifying the current one and revokes all sessions, forcing re-login everywhere.

## Account lockout

Failed logins increment `failedLoginAttempts`. After **5** attempts (`MAX_LOGIN_ATTEMPTS`) the account is locked for **15 minutes** (`LOCK_DURATION_MINUTES`). A successful login or an expired lock clears the counters. Failed logins, logins, logouts, refreshes and password changes are written to the audit log.

## Login and tenant resolution

`POST /auth/login` accepts `email`, `password` and an optional `tenantSlug`. An email may exist in multiple tenants; if so, `tenantSlug` is required and a `400` is returned otherwise. Only tenants in `TRIAL`/`ACTIVE` status may authenticate.

## Two-factor authentication

TOTP-based two-factor authentication is supported for password logins.

- `POST /auth/2fa/setup` generates a TOTP secret for the current user and returns the secret, the `otpauth://` provisioning URI and a QR-code data URL. The secret is stored but 2FA stays off until confirmed.
- `POST /auth/2fa/enable` confirms a code from the authenticator app, sets `twoFactorEnabled` and returns **10** one-time recovery codes (stored hashed; shown once).
- `POST /auth/2fa/disable` turns 2FA off after verifying a current TOTP **or** an unused recovery code.
- `GET /auth/2fa/status` reports whether 2FA is enabled and how many recovery codes remain.

When 2FA is enabled, `POST /auth/login` returns `{ twoFactorRequired: true, challengeToken }` instead of a token pair. `POST /auth/2fa/verify` completes the login with the `challengeToken` and a TOTP or recovery code, consuming a recovery code when used. The challenge token is a short-lived JWT with `type: "mfa"`. Enabling or disabling 2FA writes a `TWO_FACTOR_ENABLE` / `TWO_FACTOR_DISABLE` audit entry.

## Configuration

JWT secrets must be ≥32 characters, distinct from each other, and must not match known development/placeholder values. Production validation rejects weak settings. See [CONFIGURATION.md](CONFIGURATION.md).

## Email delivery

Verification, password-reset and report messages are persisted to `EmailMessage` and delivered through the `erp-email` queue (with an inline fallback when the queue is unavailable). When `SMTP_ENABLED=true` the worker sends them over the configured SMTP server; when it is `false` (the local and CI default) messages are stored and logged without external delivery. See [CONFIGURATION.md](CONFIGURATION.md) for the SMTP variables.
