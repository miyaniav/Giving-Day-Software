import { NextRequest, NextResponse } from 'next/server';
import {
  callPlaidApi,
  getPlaidConfig,
  verifyFirebaseBearerToken,
} from '@/lib/plaid-server';

interface LinkTokenBody {
  scope?: 'university_payout' | 'donor_gift';
  universityId?: string;
  universityName?: string;
}

export async function POST(req: NextRequest) {
  let body: LinkTokenBody = {};
  try {
    body = (await req.json()) as LinkTokenBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const scope = body.scope === 'university_payout' ? 'university_payout' : 'donor_gift';
  const universityId =
    typeof body.universityId === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(body.universityId)
      ? body.universityId
      : 'usc';

  const config = getPlaidConfig();
  if (!config.configured) {
    return NextResponse.json({
      configured: false,
      mode: 'sandbox_preview',
      environment: config.env,
      message:
        'Plaid credentials are not yet configured in server environment secrets. Using Sandbox verification preview.',
    });
  }

  const verifiedUser = await verifyFirebaseBearerToken(req);
  if (scope === 'university_payout' && !verifiedUser) {
    return NextResponse.json(
      { error: 'Verified sign-in required to link a university receiving bank account.' },
      { status: 401 }
    );
  }

  const clientUserId = verifiedUser
    ? verifiedUser.uid
    : `donor_${universityId}_${crypto.randomUUID().slice(0, 10)}`;

  const clientName =
    scope === 'university_payout'
      ? `FundGrid Treasury (${universityId.toUpperCase()})`
      : `FundGrid Giving (${universityId.toUpperCase()})`;

  const plaidRes = await callPlaidApi<{ link_token?: string; expiration?: string }>(
    config,
    '/link/token/create',
    {
      user: { client_user_id: clientUserId },
      client_name: clientName.slice(0, 30),
      products: ['auth'],
      country_codes: ['US', 'CA', 'GB'],
      language: 'en',
      account_filters: {
        depository: {
          account_subtypes: ['checking', 'savings'],
        },
      },
    }
  );

  if (!plaidRes.ok || !plaidRes.data.link_token) {
    return NextResponse.json(
      {
        error:
          plaidRes.data.error_message ||
          'Unable to initialize Plaid Link token. Verify PLAID_CLIENT_ID, PLAID_SECRET, and PLAID_ENV.',
        code: plaidRes.data.error_code || 'PLAID_LINK_ERROR',
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    configured: true,
    mode: 'plaid_api',
    environment: config.env,
    linkToken: plaidRes.data.link_token,
    expiration: plaidRes.data.expiration,
  });
}
