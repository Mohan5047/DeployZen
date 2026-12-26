import { env } from '../config/env';

const REDACTED_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'authorization',
  'cookie',
  'encryptedValue',
  'value',
  'secret',
]);

function sanitize(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(meta)) {
    out[key] = REDACTED_KEYS.has(key.toLowerCase()) || REDACTED_KEYS.has(key) ? '[REDACTED]' : val;
  }
  return out;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    if (env.isTest) return;
    const safe = sanitize(meta);
    console.log(`[INFO] ${new Date().toISOString()} ${message}`, safe ?? '');
  },
  warn(message: string, meta?: Record<string, unknown>) {
    if (env.isTest) return;
    const safe = sanitize(meta);
    console.warn(`[WARN] ${new Date().toISOString()} ${message}`, safe ?? '');
  },
  error(message: string, meta?: Record<string, unknown>) {
    if (env.isTest) return;
    const safe = sanitize(meta);
    console.error(`[ERROR] ${new Date().toISOString()} ${message}`, safe ?? '');
  },
};
