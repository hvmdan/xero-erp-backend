# Releasing

This document defines the versioning and release process for `xero-erp-backend`. The backend and the `../frontend` repository release independently; tag them so a matching pair is always identifiable.

## Versioning

The project follows [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`):

- **MAJOR** — breaking API, schema or configuration changes.
- **MINOR** — backwards-compatible features.
- **PATCH** — backwards-compatible fixes and documentation.

`package.json` carries the current version (`1.0.0`) and is the single source of truth.

## Tag convention

Releases are cut with an annotated Git tag:

```text
v1.0.0
v1.1.0
v1.2.3
```

The tag must match the `package.json` `version` with a `v` prefix.

> **Automation:** this repository ships `.github/workflows/ci.yml` (build, Prisma validation, unit tests, migrations and the E2E suite against live PostgreSQL and Redis) and `.github/workflows/release.yml`, which triggers on `v*` tags, builds the project and publishes a GitHub Release with generated notes.

## Pre-release checklist

1. Ensure tests pass: `npm test -- --runInBand`, `npm run build`, `npx prisma validate`, and (with live PostgreSQL/Redis) `RUN_E2E=true npm run test:e2e`.
2. Confirm no uncommitted or unpushed changes exist.
3. Confirm database migrations are committed and apply cleanly with `npm run prisma:migrate:deploy`.
4. Review [DEPLOYMENT.md](DEPLOYMENT.md) and, when present, a `docs/RELEASE_CHECKLIST.md`.
5. Update `CHANGELOG.md`, moving items from **Unreleased** into the new version heading (create the file if absent).
6. Bump the `version` field in `package.json` and commit.

## Cutting a release

```bash
# 1. On the default branch, with a clean tree and everything pushed
git checkout main
git pull

# 2. Bump the version in package.json, then:
git commit -am "chore(release): v1.0.0"
git push

# 3. Tag and push the tag
git tag -a v1.0.0 -m "Xero ERP backend v1.0.0"
git push origin v1.0.0
```

Pushing a matching `v*` tag triggers the release workflow (install, build, publish a GitHub Release with generated notes). Repeat the tag step for the frontend repository so both sides share the same version.

## After the release

- Verify the build and, if automated, the GitHub Release were produced.
- Announce the version and link to the release notes.
- Begin the next cycle by adding a fresh `## Unreleased` section at the top of `CHANGELOG.md`.

## Changelog discipline

- Keep a human-readable `CHANGELOG.md` in [Keep a Changelog](https://keepachangelog.com/) style (`Added`, `Changed`, `Fixed`, `Removed`, `Security`).
- Every user-visible change lands under **Unreleased** as it merges; do not retroactively reconstruct history at release time.
- Breaking changes must state the migration path (config, schema or API).

## Rollback

Releases are immutable. If a release is faulty, publish a new patch version that fixes it rather than moving the tag. If a tag was created by mistake and is not yet consumed, delete it:

```bash
git push origin :refs/tags/v1.0.0   # delete the remote tag
git tag -d v1.0.0                   # delete the local tag
```
