import type { NextRequest } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';

export type PlaidEnvironment = 'sandbox' | 'development' | 'production';

const PLAID_HOSTS: Record<PlaidEnvironment, string> = {
  sandbox: 'https://sandbox.plaid.com',
  development: 'https://development.plaid.com',
  production: 'https://production.plaid.com',
};

export interface PlaidRuntimeConfig {
  configured: boolean;
  clientId: string;
  secret: string;
  env: PlaidEnvironment;
  baseUrl: string;
}

export function getPlaidConfig(): PlaidRuntimeConfig {
  const clientId = (process.env.PLAID_CLIENT_ID || '').trim();
  const secret = (process.env.PLAID_SECRET || '').trim();
  const rawEnv = (process.env.PLAID_ENV || 'sandbox').trim().toLowerCase();
  const env: PlaidEnvironment =
    rawEnv === 'production' || rawEnv === 'development' ? rawEnv : 'sandbox';

  const configured =
    clientId.length > 0 &&
    secret.length > 0 &&
    !clientId.startsWith('MY_') &&
    !secret.startsWith('MY_');

  return {
    configured,
    clientId,
    secret,
    env,
    baseUrl: PLAID_HOSTS[env],
  };
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export async function verifyFirebaseBearerToken(
  req: NextRequest
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  const apiKey = firebaseConfig.apiKey;
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId || !u.emailVerified) return null;
    return {
      uid: u.localId,
      email: u.email || '',
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

export async function callPlaidApi<T>(
  config: PlaidRuntimeConfig,
  endpointPath:
    | '/link/token/create'
    | '/item/public_token/exchange'
    | '/auth/get'
    | '/accounts/get',
  body: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: T & { error_message?: string; error_code?: string } }> {
  const url = `${config.baseUrl}${endpointPath}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'PLAID-CLIENT-ID': config.clientId,
      'PLAID-SECRET': config.secret,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const data = (await res.json()) as T & { error_message?: string; error_code?: string };
  return { ok: res.ok, status: res.status, data };
}
