import { randomBytes } from 'node:crypto';
export const demoMode = () => process.env.DEMO_MODE !== 'false';
const globalSecrets=globalThis as typeof globalThis & {trustrailDevelopmentSecret?:string};
const developmentSecret=globalSecrets.trustrailDevelopmentSecret??=randomBytes(48).toString('hex');
export function signingSecret(kind: 'mandate' | 'session') {
  const value = kind === 'mandate' ? process.env.MANDATE_SIGNING_SECRET : process.env.SESSION_SIGNING_SECRET || process.env.MANDATE_SIGNING_SECRET;
  if (value && value.length >= 32) return new TextEncoder().encode(value);
  if (!demoMode()) throw new Error('Set signing secrets to at least 32 characters.');
  // Ephemeral local demo secret; restarting invalidates existing credentials.
  return new TextEncoder().encode(developmentSecret + kind);
}
export function stripeConfigured() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (key && !key.startsWith('sk_test_') && !key.startsWith('rk_test_')) throw new Error('Only Stripe test-mode keys are allowed.');
  return Boolean(key);
}
