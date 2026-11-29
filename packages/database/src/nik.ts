// NIK fingerprints, shared by the API and the seed script.
import { createHmac } from 'node:crypto';

/**
 * The key for NIK fingerprints. NIK_HMAC_SECRET when set; otherwise derived from JWT_SECRET so a
 * development setup works without a new variable (but then rotating JWT_SECRET orphans every
 * registered NIK, so set NIK_HMAC_SECRET anywhere that matters).
 */
export function nikSecret(env: NodeJS.ProcessEnv = process.env): string {
  if (env.NIK_HMAC_SECRET) return env.NIK_HMAC_SECRET;
  if (env.JWT_SECRET) return `nik-fingerprint:${env.JWT_SECRET}`;
  throw new Error('Set NIK_HMAC_SECRET (or JWT_SECRET) in .env. Run "pnpm secrets" to generate one.');
}

/**
 * A keyed fingerprint of a normalised 16-digit NIK. NIKs have little entropy (region codes, a birth
 * date, a short sequence), so a plain hash could be reversed by trying them all; with the secret key
 * that is only possible for someone who also has the key.
 */
export function nikFingerprint(nik: string, secret: string): string {
  return createHmac('sha256', secret).update(`nik:v1:${nik}`).digest('hex');
}
