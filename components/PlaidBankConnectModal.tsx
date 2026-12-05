'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useFundGrid } from '@/components/FirebaseProvider';

export interface PlaidConnectedBank {
  plaidVerified: boolean;
  institutionName: string;
  accountName: string;
  accountMask: string;
  accountSubtype: string;
  routingLast4: string;
  plaidItemId: string;
  plaidAccountId: string;
  paymentToken: string;
  liveMode: boolean;
}

interface PlaidLinkMetadata {
  institution?: { name?: string; institution_id?: string } | null;
  accounts?: Array<{ id: string; name?: string; mask?: string; subtype?: string }>;
}

interface PlaidHandler {
  open: () => void;
  destroy?: () => void;
}

declare global {
  interface Window {
    Plaid?: {
      create: (config: {
        token: string;
        onSuccess: (publicToken: string, metadata: PlaidLinkMetadata) => void;
        onExit?: (err: { display_message?: string; error_message?: string } | null) => void;
      }) => PlaidHandler;
    };
  }
}

interface PlaidBankConnectModalProps {
  scope: 'university_payout' | 'donor_gift';
  universityId: string;
  universityName: string;
  onClose: () => void;
  onConnected: (bank: PlaidConnectedBank) => void;
}

const INSTITUTIONS = [
  { name: 'JPMorgan Chase Bank', routingLast4: '0021' },
  { name: 'Bank of America', routingLast4: '0119' },
  { name: 'Wells Fargo Bank', routingLast4: '0214' },
  { name: 'Citibank', routingLast4: '0089' },
  { name: 'U.S. Bank', routingLast4: '0912' },
  { name: 'Capital One', routingLast4: '0440' },
];

function loadPlaidScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.Plaid) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://cdn.plaid.com/link/v2/stable/link-initialize.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Plaid Link SDK.')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Plaid Link SDK.'));
    document.head.appendChild(script);
  });
}

export function PlaidBankConnectModal({
  scope,
  universityId,
  universityName,
  onClose,
  onConnected,
}: PlaidBankConnectModalProps) {
  const { user } = useFundGrid();

  const [checkingConfig, setCheckingConfig] = useState(true);
  const [liveConfigured, setLiveConfigured] = useState(false);
  const [plaidEnv, setPlaidEnv] = useState('sandbox');
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [launchingLink, setLaunchingLink] = useState(false);
  const [exchanging, setExchanging] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Sandbox verification form state (when Secrets are not yet configured or in preview)
  const [institution, setInstitution] = useState(INSTITUTIONS[0].name);
  const [accountName, setAccountName] = useState(
    scope === 'university_payout'
      ? `${universityName.split(' ')[0]} Treasury Operating`
      : 'Personal Checking'
  );
  const [subtype, setSubtype] = useState<'checking' | 'savings'>('checking');
  const [accountMask, setAccountMask] = useState(
    scope === 'university_payout' ? '4410' : '6789'
  );

  const exchangePublicToken = useCallback(
    async (publicToken: string, metadata: PlaidLinkMetadata) => {
      setExchanging(true);
      setErrorMsg('');
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (user) {
          const idToken = await user.getIdToken();
          headers.Authorization = `Bearer ${idToken}`;
        }
        const res = await fetch('/api/plaid/exchange-token', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            publicToken,
            scope,
            institutionName: metadata.institution?.name || 'Plaid Verified Bank',
            selectedAccountId: metadata.accounts?.[0]?.id,
          }),
        });
        const data = (await res.json()) as PlaidConnectedBank & { error?: string };
        if (!res.ok) {
          setErrorMsg(data.error || 'Plaid bank verification exchange failed.');
          return;
        }
        onConnected({ ...data, liveMode: true });
      } catch {
        setErrorMsg('Network error completing Plaid bank exchange.');
      } finally {
        setExchanging(false);
      }
    },
    [user, scope, onConnected]
  );

  useEffect(() => {
    let active = true;
    const initLinkToken = async () => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (user) {
          const idToken = await user.getIdToken();
          headers.Authorization = `Bearer ${idToken}`;
        }
        const res = await fetch('/api/plaid/link-token', {
          method: 'POST',
          headers,
          body: JSON.stringify({ scope, universityId, universityName }),
        });
        const data = (await res.json()) as {
          configured?: boolean;
          environment?: string;
          linkToken?: string;
          error?: string;
        };
        if (!active) return;

        if (!res.ok) {
          setLiveConfigured(false);
          setErrorMsg(data.error || 'Unable to reach Plaid Link server.');
        } else {
          setLiveConfigured(Boolean(data.configured));
          setPlaidEnv(data.environment || 'sandbox');
          setLinkToken(data.linkToken || null);
        }
      } catch {
        if (active) {
          setLiveConfigured(false);
        }
      } finally {
        if (active) {
          setCheckingConfig(false);
        }
      }
    };
    initLinkToken();
    return () => {
      active = false;
    };
  }, [user, scope, universityId, universityName]);

  const handleOpenOfficialPlaidLink = async () => {
    if (!linkToken) return;
    setErrorMsg('');
    setLaunchingLink(true);
    try {
      await loadPlaidScript();
      if (!window.Plaid) {
        setErrorMsg('Plaid Link SDK unavailable in this browser session.');
        return;
      }
      const handler = window.Plaid.create({
        token: linkToken,
        onSuccess: (publicToken, metadata) => {
          void exchangePublicToken(publicToken, metadata);
        },
        onExit: (err) => {
          if (err?.display_message || err?.error_message) {
            setErrorMsg(err.display_message || err.error_message || 'Plaid Link exited.');
          }
        },
      });
      handler.open();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to launch Plaid Link.');
    } finally {
      setLaunchingLink(false);
    }
  };

  const handleSandboxVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMask = accountMask.replace(/\D/g, '').slice(-4).padStart(4, '0');
    const selectedInst = INSTITUTIONS.find((i) => i.name === institution) || INSTITUTIONS[0];
    const tokenSuffix = crypto.randomUUID().replace(/-/g, '').slice(0, 14);

    onConnected({
      plaidVerified: true,
      institutionName: institution,
      accountName: accountName.trim().slice(0, 100) || 'Operating Checking',
      accountMask: cleanMask,
      accountSubtype: subtype,
      routingLast4: selectedInst.routingLast4,
      plaidItemId: `item_sbx_${tokenSuffix}`,
      plaidAccountId: `acct_sbx_${tokenSuffix}`,
      paymentToken: `ach_tok_plaid_${tokenSuffix}`,
      liveMode: false,
    });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 my-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 mb-5">
          <div>
            <p className="text-xs font-medium text-slate-500 inline-flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-slate-600" />
              Plaid Instant Bank Verification ({plaidEnv})
            </p>
            <h3 className="font-display text-xl font-semibold text-slate-900 mt-1">
              {scope === 'university_payout'
                ? `Connect ${universityName} Receiving Bank`
                : `Verify Donor Bank Account via Plaid`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Plaid modal"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {checkingConfig ? (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-xs text-slate-600">
            <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
            Initializing encrypted Plaid Link session...
          </div>
        ) : (
          <div className="space-y-4">
            {liveConfigured && linkToken ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 leading-relaxed">
                    <strong>Live Plaid API Ready ({plaidEnv})</strong>. Launch official Plaid Link
                    to authenticate directly with your bank. Only tokenized account references and
                    last-4 masks are saved.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={launchingLink || exchanging}
                  onClick={handleOpenOfficialPlaidLink}
                  className="w-full py-2.5 px-4 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
                >
                  {exchanging
                    ? 'Verifying Bank Token...'
                    : launchingLink
                      ? 'Opening Plaid Link...'
                      : 'Launch Official Plaid Link'}
                </button>
              </div>
            ) : (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-900">Plaid Sandbox Verification Mode:</strong> Add{' '}
                <code className="font-mono text-[11px]">PLAID_CLIENT_ID</code> and{' '}
                <code className="font-mono text-[11px]">PLAID_SECRET</code> in AI Studio Settings →
                Secrets to activate live Plaid Link. Use the interactive Plaid Sandbox selector
                below to verify and tokenize an account immediately.
              </div>
            )}

            <form onSubmit={handleSandboxVerify} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Financial Institution
                </label>
                <select
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {INSTITUTIONS.map((inst) => (
                    <option key={inst.name} value={inst.name}>
                      {inst.name} (ACH Routing •••• {inst.routingLast4})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Account Label
                  </label>
                  <input
                    type="text"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                    <select
                      value={subtype}
                      onChange={(e) => setSubtype(e.target.value as 'checking' | 'savings')}
                      className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="checking">Checking</option>
                      <option value="savings">Savings</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Last 4</label>
                    <input
                      type="text"
                      maxLength={4}
                      value={accountMask}
                      onChange={(e) => setAccountMask(e.target.value.replace(/\D/g, ''))}
                      placeholder="4410"
                      className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-200">
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Raw account & routing numbers stay masked
                </span>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {scope === 'university_payout'
                    ? 'Verify Payout Bank'
                    : 'Link Bank for ACH Gift'}
                </button>
              </div>
            </form>
          </div>
        )}
      </motion.div>
    </div>
  );
}
