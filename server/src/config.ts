import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const INSECURE_JWT_PLACEHOLDERS = new Set([
  '',
  'openpayables_fallback_secret',
  'openpayables_jwt_secret_key_change_in_production',
  'change_me',
  'replace_with_a_strong_random_secret_at_least_32_chars',
]);

export const isVercel = Boolean(process.env.VERCEL);
export const isProduction = process.env.NODE_ENV === 'production';
export const isDemoMode =
  process.env.DEMO_MODE === 'true' ||
  (isVercel && !process.env.DATABASE_URL);
// The public Vercel playground (ephemeral /tmp SQLite, no external DB) is
// sample-only: registration and raw file uploads are disabled to keep it
// fast and clean. Any self-hosted instance (even DEMO_MODE=true) keeps them.
export const isEphemeralPublicDemo = isVercel && !process.env.DATABASE_URL;

function resolveJwtSecret(): string {
  const raw = (process.env.JWT_SECRET || '').trim();

  if (raw && !INSECURE_JWT_PLACEHOLDERS.has(raw)) {
    return raw;
  }

  // Strict enforcement for self-hosted production deployments
  if (isProduction && !isDemoMode && !isVercel) {
    throw new Error(
      '[Security] JWT_SECRET environment variable must be set to a strong unique secret in production.'
    );
  }

  // The public playground runs on several serverless instances at once. Each one
  // must accept the sessions the others signed, or visitors are signed out at
  // random. Its accounts and their password are public, so this is not a secret.
  if (isEphemeralPublicDemo) {
    return crypto
      .createHash('sha256')
      .update(`openpayables-playground:${process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || ''}`)
      .digest('hex');
  }

  // Ephemeral runtime secret for local dev or zero-config demo instances
  const ephemeral = crypto.randomBytes(32).toString('hex');
  if (isVercel || isProduction) {
    console.warn(
      '[Security] JWT_SECRET is not configured; using an ephemeral per-instance secret. Set JWT_SECRET in your environment variables for persistent sessions.'
    );
  }
  return ephemeral;
}

export const config = {
  port: Number(process.env.PORT || 8000),
  jwtSecret: resolveJwtSecret(),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  isVercel,
  isProduction,
  isDemoMode,
  isEphemeralPublicDemo,
  ai: {
    provider: (process.env.AI_PROVIDER || 'demo').toLowerCase(),
    baseUrl: (process.env.AI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, ''),
    apiKey: (process.env.AI_API_KEY || '').trim(),
    model: (process.env.AI_MODEL || 'gemini-2.0-flash').trim(),
    ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    ollamaModel: (process.env.OLLAMA_MODEL || 'llama3.2:3b').trim(),
  },
};
