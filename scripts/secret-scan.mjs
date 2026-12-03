#!/usr/bin/env node
/**
 * Lightweight secret scanner for CI and local pre-commit use.
 *
 * Scans git-tracked text files for common credential patterns and fails when
 * something that looks like a live secret is committed. It is not a replacement
 * for a full scanner (gitleaks/trufflehog); it catches the mistakes that matter
 * in this repository without extra dependencies. Add `secret-scan:allow` to a
 * line to suppress a deliberate false positive.
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const SKIP_FILES = new Set(['package-lock.json', '.env.example', '.env.sample']);

const SKIP_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'pdf', 'zip', 'gz', 'tgz', 'tar',
  'woff', 'woff2', 'ttf', 'eot', 'otf', 'mp4', 'webm', 'mov', 'svg', 'map', 'lock', 'snap',
]);

// Quoted values that match the assignment rule but are clearly placeholders.
const ALLOWED_VALUES = [
  /^\$\{/, // ${ENV_VAR}
  /\$\{[^}]+\}/, // any runtime interpolation, e.g. `whsec_${randomToken(24)}`
  /^<.*>$/, // <your-key>
  /^replace/i,
  /^change[-_]?me/i,
  /^your/i,
  /^my[-_]/i,
  /^example/i,
  /^sample/i,
  /^dummy/i,
  /^placeholder/i,
  /^xxx+$/i,
  /^todo/i,
  /^foo$/i,
  /^bar$/i,
  /^secret$/i,
  /^redacted$/i,
  /^\*+$/,
  /^-+$/,
  /^_+$/,
  /^null$/i,
  /^undefined$/i,
  /^true$/i,
  /^false$/i,
  /^[A-Z0-9_]{3,}$/, // ENV_VAR_NAME
  /^sk-test$/i, // mocked provider key used in unit tests
  /^test[-_]/i,
  /^ci[-_]/i,
  /^dev[-_]/i,
  /^local[-_]/i,
];

const RULES = [
  { name: 'AWS access key id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'Private key block', re: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/ },
  { name: 'JSON Web Token', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  { name: 'Slack token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { name: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/ },
  { name: 'Stripe secret key', re: /\bsk_live_[0-9A-Za-z]{24,}\b/ },
  { name: 'SendGrid API key', re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/ },
  {
    name: 'Assigned secret literal',
    re: /\b(?:secret|password|passwd|pwd|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret)\b\s*[:=]\s*["'`]([^"'`\n]{8,})["'`]/i,
    capture: 1,
  },
];

const isAllowedValue = (value) => ALLOWED_VALUES.some((re) => re.test(value));

function listTrackedFiles() {
  try {
    return execSync('git ls-files -z', { encoding: 'buffer' })
      .toString('utf8')
      .split('\0')
      .filter(Boolean);
  } catch {
    console.error('secret-scan: not a git repository; nothing to scan.');
    process.exit(0);
  }
}

function main() {
  const files = listTrackedFiles();
  const findings = [];

  for (const file of files) {
    if (SKIP_FILES.has(file)) continue;
    const ext = file.split('.').pop()?.toLowerCase() ?? '';
    if (SKIP_EXTENSIONS.has(ext)) continue;

    let content;
    try {
      content = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (content.includes('\u0000')) continue; // binary

    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.includes('secret-scan:allow')) continue;
      for (const rule of RULES) {
        const match = rule.re.exec(line);
        if (!match) continue;
        const value = rule.capture ? match[rule.capture] : match[0];
        if (rule.capture && isAllowedValue(value)) continue;
        findings.push({ file, line: i + 1, rule: rule.name, excerpt: line.trim().slice(0, 140) });
      }
    }
  }

  if (findings.length === 0) {
    console.log(`secret-scan: no secrets found across ${files.length} tracked files.`);
    return;
  }
  console.error(`secret-scan: ${findings.length} potential secret(s) found:`);
  for (const f of findings) {
    console.error(`  ${f.file}:${f.line}  [${f.rule}]  ${f.excerpt}`);
  }
  process.exit(1);
}

main();
