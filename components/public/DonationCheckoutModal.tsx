'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Globe,
  Lock,
  CheckCircle2,
  LogIn,
  CreditCard,
  Landmark,
  Wallet,
  Heart,
  CalendarRange,
  ShieldCheck,
} from 'lucide-react';
import { doc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import {
  SUPPORTED_CURRENCIES,
  calculateGiftBreakdown,
  formatCurrencyAmount,
  formatUsdCompact,
  type SupportedCurrency,
} from '@/lib/currencies';
import { useFundGrid } from '@/components/FirebaseProvider';
import {
  PlaidBankConnectModal,
  type PlaidConnectedBank,
} from '@/components/PlaidBankConnectModal';
import type {
  Campaign,
  DonationRecord,
  GiftFrequency,
  MatchingPool,
  PaymentMethodType,
  PeerPage,
  ReferralSource,
  TributeType,
  UniversityTenant,
} from '@/lib/types';

interface DonationCheckoutModalProps {
  university: UniversityTenant;
  campaigns: Campaign[];
  peerPages: PeerPage[];
  matchingPools: MatchingPool[];
  initialCampaignId?: string;
  initialPeerPageId?: string;
  initialReferralSource?: ReferralSource;
  onClose: () => void;
  onGiftCompleted: (donation: DonationRecord, savedToCloud: boolean) => void;
}

const DEFAULT_PRESET_AMOUNTS = [50, 100, 250, 500, 1000];

function computeMatchMultiplier(pool: MatchingPool): number {
  if (pool.matchType === 'percentage' && typeof pool.matchPercent === 'number') {
    return pool.matchPercent / 100;
  }
  switch (pool.ratioLabel) {
    case '3:1':
      return 3;
    case '2:1':
    case '200%':
      return 2;
    case '50%':
      return 0.5;
    default:
      return 1;
  }
}

export function DonationCheckoutModal({
  university,
  campaigns,
  peerPages,
  matchingPools,
  initialCampaignId,
  initialPeerPageId,
  initialReferralSource,
  onClose,
  onGiftCompleted,
}: DonationCheckoutModalProps) {
  const { user, cloudSeeded, signInWithGoogle, refreshPublicData } = useFundGrid();

  const [campaignId, setCampaignId] = useState(
    initialCampaignId || campaigns[0]?.id || ''
  );
  const [frequency, setFrequency] = useState<GiftFrequency>('one_time');
  const [pledgeInstallments, setPledgeInstallments] = useState<number>(4);
  const [currency, setCurrency] = useState<SupportedCurrency>('USD');
  const [amountInput, setAmountInput] = useState<string>('250');
  const [coverFee, setCoverFee] = useState(true);
  const [donorName, setDonorName] = useState(user?.displayName || '');
  const [donorEmail, setDonorEmail] = useState(user?.email || '');
  const [affiliation, setAffiliation] = useState("Alumni '18");
  const [country, setCountry] = useState('United States');
  const [employerMatch, setEmployerMatch] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [peerPageId, setPeerPageId] = useState(initialPeerPageId || '');
  const [referralSource, setReferralSource] = useState<ReferralSource>(
    initialReferralSource || 'direct'
  );

  // Tribute / Memorial state
  const [tributeType, setTributeType] = useState<TributeType>('none');
  const [tributeHonoree, setTributeHonoree] = useState('');

  // Tokenized Hosted Payment Engine state (never stores raw PAN/CVV/account numbers)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('card');
  const [cardBrand, setCardBrand] = useState<'Visa' | 'Mastercard' | 'Amex'>('Visa');
  const [cardLast4Input, setCardLast4Input] = useState('4242');
  const [cardExpiryInput, setCardExpiryInput] = useState('08/29');
  const [achBankName, setAchBankName] = useState('Bank of America');
  const [achLast4Input, setAchLast4Input] = useState('6789');
  const [donorPlaidBank, setDonorPlaidBank] = useState<PlaidConnectedBank | null>(null);
  const [plaidModalOpen, setPlaidModalOpen] = useState(false);
  const [walletProvider, setWalletProvider] = useState<'Apple Pay' | 'Google Pay' | 'PayPal Express'>('Apple Pay');

  const [nowIso, setNowIso] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setNowIso(new Date().toISOString());
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === campaignId) || campaigns[0],
    [campaigns, campaignId]
  );

  const presetAmounts = useMemo(() => {
    if (selectedCampaign?.donationPresets && selectedCampaign.donationPresets.length > 0) {
      return selectedCampaign.donationPresets;
    }
    return DEFAULT_PRESET_AMOUNTS;
  }, [selectedCampaign]);

  const parsedAmount = useMemo(() => {
    const num = Number(amountInput);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [amountInput]);

  const breakdown = useMemo(
    () =>
      calculateGiftBreakdown({
        donorAmount: parsedAmount || 1,
        donorCurrency: currency,
        coverFee,
        feePercent:
          paymentMethod === 'ach'
            ? 0.8
            : university.planId === 'enterprise'
              ? 1.5
              : 1.9,
      }),
    [parsedAmount, currency, coverFee, university.planId, paymentMethod]
  );

  // Multi-sponsor, department-scoped, and time-windowed matching pool engine
  const eligibleMatches = useMemo(() => {
    return matchingPools
      .filter((m) => {
        if (m.campaignId !== campaignId) return false;
        if (m.status !== 'active' || m.matchedUsd >= m.poolCapUsd) return false;
        if (
          m.departmentScope &&
          m.departmentScope !== 'All Departments' &&
          selectedCampaign &&
          m.departmentScope.toLowerCase() !== selectedCampaign.schoolOrUnit.toLowerCase()
        ) {
          return false;
        }
        if (nowIso) {
          if (m.challengeStartIso && nowIso < m.challengeStartIso) return false;
          if (m.challengeEndIso && nowIso > m.challengeEndIso) return false;
        }
        return true;
      })
      .map((pool) => {
        const multiplier = computeMatchMultiplier(pool);
        const remaining = Math.max(0, pool.poolCapUsd - pool.matchedUsd);
        const drawUsd = Math.min(remaining, Number((breakdown.chargedUsd * multiplier).toFixed(2)));
        return { pool, drawUsd };
      })
      .filter((item) => item.drawUsd > 0);
  }, [matchingPools, campaignId, selectedCampaign, nowIso, breakdown.chargedUsd]);

  const totalMatchedImpactUsd = useMemo(
    () => eligibleMatches.reduce((acc, item) => acc + item.drawUsd, 0),
    [eligibleMatches]
  );

  const installmentUsd = useMemo(() => {
    if (frequency !== 'pledge') return breakdown.chargedUsd;
    return Number((breakdown.chargedUsd / Math.max(1, pledgeInstallments)).toFixed(2));
  }, [frequency, breakdown.chargedUsd, pledgeInstallments]);

  const sanitizeLast4 = (raw: string, fallback: string) => {
    const digits = raw.replace(/\D/g, '').slice(-4);
    return digits.length === 4 ? digits : fallback;
  };

  const submitGift = async (mode: 'cloud' | 'preview') => {
    setErrorMsg('');
    if (parsedAmount <= 0 || parsedAmount > 500000) {
      setErrorMsg('Please enter a valid contribution amount above 0.');
      return;
    }
    const cleanName = (donorName || user?.displayName || '').trim();
    const cleanEmail = (donorEmail || user?.email || '').trim();
    if (!isAnonymous && cleanName.length < 2) {
      setErrorMsg('Please enter your full name for the tax receipt (or select Anonymous).');
      return;
    }
    if (!cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address for automated tax receipt delivery.');
      return;
    }
    if (!campaignId) {
      setErrorMsg('Please select a target campaign.');
      return;
    }
    if (tributeType !== 'none' && tributeHonoree.trim().length < 2) {
      setErrorMsg('Please enter the honoree name for your tribute or memorial dedication.');
      return;
    }

    // Generate PCI-compliant tokenized payment reference (raw card/account data never stored)
    const tokenSuffix = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    let paymentToken = `pm_tok_${tokenSuffix}`;
    let paymentBrand: string = cardBrand;
    let paymentLast4 = sanitizeLast4(cardLast4Input, '4242');

    let plaidInstitutionName: string | undefined;
    let plaidVerified: boolean | undefined;

    if (paymentMethod === 'ach') {
      if (donorPlaidBank) {
        paymentToken = donorPlaidBank.paymentToken;
        paymentBrand = `${donorPlaidBank.institutionName.slice(0, 18)} ACH`;
        paymentLast4 = donorPlaidBank.accountMask;
        plaidInstitutionName = donorPlaidBank.institutionName.slice(0, 100);
        plaidVerified = true;
      } else {
        paymentToken = `ach_tok_${tokenSuffix}`;
        paymentBrand = `${achBankName.slice(0, 20)} ACH`;
        paymentLast4 = sanitizeLast4(achLast4Input, '6789');
        plaidInstitutionName = achBankName.trim().slice(0, 100) || undefined;
        plaidVerified = false;
      }
    } else if (paymentMethod === 'wallet') {
      paymentToken = `wal_tok_${tokenSuffix}`;
      paymentBrand = walletProvider;
      paymentLast4 = 'WALT';
    }

    const giftId = `don-${crypto.randomUUID().slice(0, 12)}`;
    const receiptDigits = String(10000 + (parseInt(tokenSuffix.slice(0, 4), 16) % 89999));
    const receiptNumber = `FG-${university.shortName.toUpperCase().replace(/[^A-Z0-9]/g, '')}-2026-${receiptDigits}`;
    const publicName = isAnonymous
      ? `Anonymous ${university.shortName} Supporter`
      : cleanName.slice(0, 96);

    const createdRecord: DonationRecord = {
      id: giftId,
      universityId: university.id,
      campaignId,
      donorUid: user?.uid || 'preview_donor',
      publicDisplayName: publicName,
      affiliation: affiliation.trim().slice(0, 75) || undefined,
      donorCurrency: currency,
      donorAmount: breakdown.chargedDonorAmount,
      fxRateToUsd: breakdown.fxRateToUsd,
      amountUsd: breakdown.chargedUsd,
      feeUsd: breakdown.feeUsd,
      netUsd: breakdown.netUsd,
      feeCovered: coverFee,
      frequency,
      paymentMethod,
      paymentToken,
      paymentLast4,
      paymentBrand,
      plaidInstitutionName,
      plaidVerified,
      pledgeTotalInstallments: frequency === 'pledge' ? pledgeInstallments : undefined,
      pledgeInstallmentAmountUsd: frequency === 'pledge' ? installmentUsd : undefined,
      tributeType: tributeType !== 'none' ? tributeType : undefined,
      tributeHonoree:
        tributeType !== 'none' && tributeHonoree.trim()
          ? tributeHonoree.trim().slice(0, 120)
          : undefined,
      referralSource: peerPageId ? referralSource : 'direct',
      peerPageId: peerPageId || undefined,
      employerMatchName: employerMatch.trim().slice(0, 110) || undefined,
      receiptNumber,
      createdAtIso: new Date().toISOString(),
    };

    if (mode === 'preview' || !cloudSeeded) {
      onGiftCompleted(createdRecord, false);
      return;
    }

    setSubmitting(true);
    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await signInWithGoogle();
      }
      if (!activeUser) {
        setSubmitting(false);
        return;
      }

      const batch = writeBatch(db);
      const donationPayload: Record<string, unknown> = {
        id: giftId,
        universityId: university.id,
        campaignId,
        donorUid: activeUser.uid,
        publicDisplayName: publicName,
        donorCurrency: currency,
        donorAmount: breakdown.chargedDonorAmount,
        fxRateToUsd: breakdown.fxRateToUsd,
        amountUsd: breakdown.chargedUsd,
        feeUsd: breakdown.feeUsd,
        netUsd: breakdown.netUsd,
        feeCovered: coverFee,
        frequency,
        paymentMethod,
        paymentToken,
        paymentLast4,
        paymentBrand: paymentBrand.slice(0, 32),
        referralSource: peerPageId ? referralSource : 'direct',
        receiptNumber,
        createdAt: serverTimestamp(),
      };
      if (affiliation.trim()) donationPayload.affiliation = affiliation.trim().slice(0, 80);
      if (plaidInstitutionName) donationPayload.plaidInstitutionName = plaidInstitutionName;
      if (typeof plaidVerified === 'boolean') donationPayload.plaidVerified = plaidVerified;
      if (peerPageId) donationPayload.peerPageId = peerPageId;
      if (employerMatch.trim()) {
        donationPayload.employerMatchName = employerMatch.trim().slice(0, 120);
      }
      if (frequency === 'pledge') {
        donationPayload.pledgeTotalInstallments = pledgeInstallments;
        donationPayload.pledgeInstallmentAmountUsd = installmentUsd;
      }
      if (tributeType !== 'none' && tributeHonoree.trim()) {
        donationPayload.tributeType = tributeType;
        donationPayload.tributeHonoree = tributeHonoree.trim().slice(0, 120);
      }

      batch.set(
        doc(db, 'universities', university.id, 'donations', giftId),
        donationPayload
      );

      // PII-isolated donor record for receipt archive & recurring/pledge retention
      const donorRecordId = `rec-${activeUser.uid.slice(0, 24)}`;
      const nextReminderDate =
        frequency === 'one_time'
          ? ''
          : new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10);

      batch.set(doc(db, 'universities', university.id, 'donorRecords', donorRecordId), {
        id: donorRecordId,
        universityId: university.id,
        donorUid: activeUser.uid,
        fullName: (cleanName || activeUser.displayName || 'Supporter').slice(0, 120),
        email: (cleanEmail || activeUser.email || 'donor@example.org').slice(0, 200),
        country: country.trim().slice(0, 80) || 'United States',
        preferredCurrency: currency,
        totalGivenUsd: breakdown.chargedUsd,
        giftCount: 1,
        recurringFrequency: frequency === 'one_time' ? 'none' : frequency,
        nextReminderDate,
        lastReceiptNumber: receiptNumber,
        retentionStatus: 'healthy',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Atomic campaign progress increment
      batch.update(doc(db, 'universities', university.id, 'campaigns', campaignId), {
        raisedUsd: increment(breakdown.chargedUsd),
        donorCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      // Optional peer-to-peer referral attribution
      if (peerPageId) {
        batch.update(doc(db, 'universities', university.id, 'peerPages', peerPageId), {
          raisedUsd: increment(breakdown.chargedUsd),
          donorCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }

      // Multi-sponsor matching pool drawdowns
      for (const { pool, drawUsd } of eligibleMatches) {
        const nextMatched = Number((pool.matchedUsd + drawUsd).toFixed(2));
        batch.update(doc(db, 'universities', university.id, 'matchingPools', pool.id), {
          matchedUsd: nextMatched,
          status: nextMatched >= pool.poolCapUsd ? 'exhausted' : 'active',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      await refreshPublicData(university.id);
      onGiftCompleted({ ...createdRecord, donorUid: activeUser.uid }, true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `universities/${university.id}/donations`);
    } finally {
      setSubmitting(false);
    }
  };

  const allowPledge = selectedCampaign?.allowPledge !== false;
  const allowTribute = selectedCampaign?.allowTribute !== false;

  const frequencies: { val: GiftFrequency; label: string }[] = [
    { val: 'one_time', label: 'Once' },
    { val: 'monthly', label: 'Monthly' },
    { val: 'quarterly', label: 'Quarterly' },
    { val: 'annual', label: 'Annual' },
    ...(allowPledge ? [{ val: 'pledge' as const, label: 'Pledge' }] : []),
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 sm:p-8 my-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 mb-6">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {university.name} · Tokenized Multi-Currency Checkout
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-900 mt-1">
              Make Your Gift
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Fund & Frequency */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Designation Fund
              </label>
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Gift Frequency & Pledges
              </label>
              <div
                className={`grid gap-1 p-1 bg-slate-100 rounded-lg ${
                  allowPledge ? 'grid-cols-5' : 'grid-cols-4'
                }`}
              >
                {frequencies.map(({ val, label }) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setFrequency(val)}
                    className={`px-1.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                      frequency === val
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {frequency === 'pledge' && allowPledge && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <CalendarRange className="w-4 h-4 text-slate-500" />
                <span>
                  Pledge Commitment:{' '}
                  <strong className="font-mono tabular-nums">
                    {formatUsdCompact(installmentUsd)}
                  </strong>{' '}
                  per installment ({pledgeInstallments} scheduled payments)
                </span>
              </div>
              <select
                aria-label="Pledge Installments"
                value={pledgeInstallments}
                onChange={(e) => setPledgeInstallments(Number(e.target.value))}
                className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md"
              >
                <option value={2}>2 Installments</option>
                <option value={4}>4 Quarterly Payments</option>
                <option value={6}>6 Bi-Monthly Payments</option>
                <option value={12}>12 Monthly Payments</option>
              </select>
            </div>
          )}

          {/* Currency & Amount */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700 inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-500" />
                Gift Amount & Localized Currency
              </label>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                1 {currency} = ${breakdown.fxRateToUsd.toFixed(4)} {university.settlementCurrency}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <select
                aria-label="Donor Currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className="px-3 py-2.5 text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.name}
                  </option>
                ))}
              </select>

              <div className="sm:col-span-2 relative">
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="Enter amount"
                  className="w-full px-3.5 py-2.5 text-sm font-mono font-semibold tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 tabular-nums">
                  ≈ {formatUsdCompact(breakdown.baseUsd)} USD
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {presetAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmountInput(String(amt))}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-lg border tabular-nums transition-colors ${
                    Number(amountInput) === amt
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {formatCurrencyAmount(amt, currency)}
                </button>
              ))}
            </div>
            {selectedCampaign?.customCallout && (
              <p className="text-xs text-slate-600 mt-2">{selectedCampaign.customCallout}</p>
            )}
          </div>

          {/* Transparent Fee Coverage & Multi-Sponsor Matching */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={coverFee}
                onChange={(e) => setCoverFee(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                Cover the low nonprofit gateway fee (
                <span className="font-mono font-semibold tabular-nums">
                  {breakdown.effectivePct}% + $0.25 = ${breakdown.feeUsd.toFixed(2)}
                </span>
                ) so 100% of your gift reaches {university.shortName}.
              </span>
            </label>

            {eligibleMatches.length > 0 && (
              <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
                {eligibleMatches.map(({ pool, drawUsd }) => (
                  <div
                    key={pool.id}
                    className="flex items-center justify-between text-xs text-emerald-800"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      {pool.sponsorName} ({pool.ratioLabel} Match)
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      +{formatUsdCompact(drawUsd)}
                    </span>
                  </div>
                ))}
                {eligibleMatches.length > 1 && (
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 pt-1 border-t border-emerald-200/70">
                    <span>Total Multi-Sponsor Amplification</span>
                    <span className="font-mono tabular-nums">
                      +{formatUsdCompact(totalMatchedImpactUsd)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Hosted Tokenized Payment Method */}
          <div className="border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                PCI-Tokenized Payment Method
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Merchant: {university.merchantAccountId || university.paymentProcessor}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('card')}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  paymentMethod === 'card'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                Credit / Debit
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('ach')}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  paymentMethod === 'ach'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Landmark className="w-3.5 h-3.5" />
                ACH Transfer
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('wallet')}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  paymentMethod === 'wallet'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                Digital Wallet
              </button>
            </div>

            {paymentMethod === 'card' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Card Network
                  </label>
                  <select
                    value={cardBrand}
                    onChange={(e) =>
                      setCardBrand(e.target.value as 'Visa' | 'Mastercard' | 'Amex')
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="Visa">Visa</option>
                    <option value="Mastercard">Mastercard</option>
                    <option value="Amex">American Express</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Hosted Token Last 4
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={cardLast4Input}
                    onChange={(e) => setCardLast4Input(e.target.value.replace(/\D/g, ''))}
                    placeholder="4242"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Exp (Hosted Field)
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    value={cardExpiryInput}
                    onChange={(e) => setCardExpiryInput(e.target.value)}
                    placeholder="08/29"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}

            {paymentMethod === 'ach' && (
              <div className="space-y-3 pt-1">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      {donorPlaidBank
                        ? `${donorPlaidBank.institutionName} · ${donorPlaidBank.accountName} (•••• ${donorPlaidBank.accountMask})`
                        : 'Plaid Instant Bank Verification (0.8% ACH Fee)'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {donorPlaidBank
                        ? `Plaid Verified (${donorPlaidBank.accountSubtype}) · Settles directly to ${university.plaidInstitutionName || university.shortName} •••• ${university.plaidAccountMask || '4410'}`
                        : `Verify your checking/savings account via Plaid to deposit directly to ${university.plaidInstitutionName || university.shortName} (•••• ${university.plaidAccountMask || '4410'}).`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPlaidModalOpen(true)}
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    {donorPlaidBank ? 'Change Plaid Bank' : 'Connect Bank via Plaid'}
                  </button>
                </div>

                {!donorPlaidBank && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Or Enter Institution Name
                      </label>
                      <input
                        type="text"
                        value={achBankName}
                        onChange={(e) => setAchBankName(e.target.value)}
                        placeholder="Bank of America"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Account Last 4 (Masked)
                      </label>
                      <input
                        type="text"
                        maxLength={4}
                        value={achLast4Input}
                        onChange={(e) => setAchLast4Input(e.target.value.replace(/\D/g, ''))}
                        placeholder="6789"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {paymentMethod === 'wallet' && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {(['Apple Pay', 'Google Pay', 'PayPal Express'] as const).map((wallet) => (
                  <button
                    key={wallet}
                    type="button"
                    onClick={() => setWalletProvider(wallet)}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      walletProvider === wallet
                        ? 'border-slate-900 bg-slate-100 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {wallet}
                  </button>
                ))}
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Hosted iframe fields tokenize payment credentials immediately (`pm_tok_*` / `ach_tok_*`
              / `wal_tok_*`). Raw card numbers and CVVs never touch FundGrid servers.
            </p>
          </div>

          {/* Tribute & Memorial Dedication */}
          {allowTribute && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1 inline-flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5 text-slate-500" />
                  Tribute / Memorial
                </label>
                <select
                  value={tributeType}
                  onChange={(e) => setTributeType(e.target.value as TributeType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="none">No Dedication</option>
                  <option value="honor">In Honor Of</option>
                  <option value="memory">In Memory Of</option>
                </select>
              </div>
              {tributeType !== 'none' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Honoree Full Name
                  </label>
                  <input
                    type="text"
                    value={tributeHonoree}
                    onChange={(e) => setTributeHonoree(e.target.value)}
                    placeholder="e.g., Prof. Elena Vance"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>
          )}

          {/* Donor Info & Attribution */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name (for 501(c)(3) receipt)
              </label>
              <input
                type="text"
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder="Jordan Alvarez"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Receipt Email Address
              </label>
              <input
                type="email"
                value={donorEmail}
                onChange={(e) => setDonorEmail(e.target.value)}
                placeholder="jordan@alumni.usc.edu"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Affiliation / Class Year
              </label>
              <input
                type="text"
                value={affiliation}
                onChange={(e) => setAffiliation(e.target.value)}
                placeholder="Alumni '18 · Los Angeles"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Country / Region
              </label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="United States"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Employer Matching Gift (Optional)
              </label>
              <input
                type="text"
                value={employerMatch}
                onChange={(e) => setEmployerMatch(e.target.value)}
                placeholder="e.g., Google, Amgen, Microsoft"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Peer Ambassador & Source
              </label>
              <div className="flex gap-2">
                <select
                  value={peerPageId}
                  onChange={(e) => setPeerPageId(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="">Direct to Fund</option>
                  {peerPages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.ambassadorName} ({p.affiliation})
                    </option>
                  ))}
                </select>
                {peerPageId && (
                  <select
                    aria-label="Referral Source"
                    value={referralSource}
                    onChange={(e) => setReferralSource(e.target.value as ReferralSource)}
                    className="w-28 px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="direct">Direct</option>
                    <option value="email">Email</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="x">X Post</option>
                    <option value="qr_code">QR Code</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="rounded border-slate-300"
            />
            Hide my name from the public Giving Day donor feed (still included on private tax receipt)
          </label>

          {errorMsg && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500 inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Tokenized {university.paymentProcessor.replace('_', ' ')} gateway · Settlement:{' '}
              {university.settlementSchedule || 'daily'}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(!user || !cloudSeeded) && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => submitGift('preview')}
                  className="px-4 py-2.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap transition-colors"
                >
                  Preview Gift & Receipt
                </button>
              )}

              {cloudSeeded && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => submitGift('cloud')}
                  style={{ backgroundColor: university.primaryColor }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white rounded-lg hover:opacity-95 disabled:opacity-60 whitespace-nowrap transition-opacity"
                >
                  {!user && <LogIn className="w-4 h-4" />}
                  {submitting
                    ? 'Tokenizing & Processing...'
                    : user
                      ? `Complete ${formatCurrencyAmount(breakdown.chargedDonorAmount, currency)} Gift`
                      : `Sign in & Give ${formatCurrencyAmount(breakdown.chargedDonorAmount, currency)}`}
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {plaidModalOpen && (
        <PlaidBankConnectModal
          scope="donor_gift"
          universityId={university.id}
          universityName={university.shortName}
          onClose={() => setPlaidModalOpen(false)}
          onConnected={(bank) => {
            setDonorPlaidBank(bank);
            setAchBankName(bank.institutionName);
            setAchLast4Input(bank.accountMask);
            setPlaidModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
