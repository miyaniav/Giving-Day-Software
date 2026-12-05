import { NextRequest, NextResponse } from 'next/server';
import {
  callPlaidApi,
  getPlaidConfig,
  verifyFirebaseBearerToken,
} from '@/lib/plaid-server';

interface ExchangeBody {
  publicToken?: string;
  scope?: 'university_payout' | 'donor_gift';
  institutionName?: string;
  selectedAccountId?: string;
}

interface PlaidAccount {
  account_id: string;
  name?: string;
  official_name?: string;
  mask?: string;
  subtype?: string;
  type?: string;
}

interface PlaidAuthResponse {
  accounts?: PlaidAccount[];
  numbers?: {
    ach?: Array<{
      account_id: string;
      routing?: string;
    }>;
  };
}

export async function POST(req: NextRequest) {
  let body: ExchangeBody = {};
  try {
    body = (await req.json()) as ExchangeBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const scope = body.scope === 'university_payout' ? 'university_payout' : 'donor_gift';
  const publicToken = typeof body.publicToken === 'string' ? body.publicToken.trim() : '';

  if (!/^public-[a-zA-Z0-9_-]{8,160}$/.test(publicToken)) {
    return NextResponse.json({ error: 'Invalid Plaid public token format.' }, { status: 400 });
  }

  const config = getPlaidConfig();
  if (!config.configured) {
    return NextResponse.json(
      { error: 'Plaid server credentials are not configured.' },
      { status: 503 }
    );
  }

  if (scope === 'university_payout') {
    const verifiedUser = await verifyFirebaseBearerToken(req);
    if (!verifiedUser) {
      return NextResponse.json(
        { error: 'Verified sign-in required to attach a university bank account.' },
        { status: 401 }
      );
    }
  }

  // Exchange public_token for access_token strictly in server memory; never return or persist access_token
  const exchangeRes = await callPlaidApi<{ access_token?: string; item_id?: string }>(
    config,
    '/item/public_token/exchange',
    { public_token: publicToken }
  );

  if (!exchangeRes.ok || !exchangeRes.data.access_token || !exchangeRes.data.item_id) {
    return NextResponse.json(
      {
        error: exchangeRes.data.error_message || 'Plaid public token exchange failed.',
        code: exchangeRes.data.error_code || 'PLAID_EXCHANGE_ERROR',
      },
      { status: 502 }
    );
  }

  const accessToken = exchangeRes.data.access_token;
  const itemId = exchangeRes.data.item_id;

  const authRes = await callPlaidApi<PlaidAuthResponse>(config, '/auth/get', {
    access_token: accessToken,
  });

  let accounts = authRes.ok ? authRes.data.accounts || [] : [];
  if (accounts.length === 0) {
    const acctRes = await callPlaidApi<{ accounts?: PlaidAccount[] }>(config, '/accounts/get', {
      access_token: accessToken,
    });
    accounts = acctRes.ok ? acctRes.data.accounts || [] : [];
  }

  const depository =
    accounts.find((a) => a.account_id === body.selectedAccountId) ||
    accounts.find((a) => a.type === 'depository' && a.subtype === 'checking') ||
    accounts.find((a) => a.type === 'depository') ||
    accounts[0];

  if (!depository) {
    return NextResponse.json(
      { error: 'No eligible checking or savings account returned by Plaid.' },
      { status: 422 }
    );
  }

  const achMatch = authRes.data?.numbers?.ach?.find(
    (n) => n.account_id === depository.account_id
  );
  const routingLast4 = achMatch?.routing ? achMatch.routing.replace(/\D/g, '').slice(-4) : '0000';
  const accountMask = (depository.mask || '0000').replace(/\D/g, '').slice(-4) || '0000';
  const safeIdSuffix = depository.account_id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const paymentToken = `ach_tok_plaid_${safeIdSuffix || crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  const institutionName =
    typeof body.institutionName === 'string' && body.institutionName.trim()
      ? body.institutionName.trim().slice(0, 100)
      : 'Plaid Verified Bank';

  return NextResponse.json({
    plaidVerified: true,
    institutionName,
    accountName: (depository.name || depository.official_name || 'Checking Account').slice(0, 100),
    accountMask,
    accountSubtype: (depository.subtype || 'checking').slice(0, 32),
    routingLast4,
    plaidItemId: itemId.slice(0, 128),
    plaidAccountId: depository.account_id.slice(0, 128),
    paymentToken,
  });
}
