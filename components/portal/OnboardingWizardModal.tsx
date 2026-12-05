'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, ArrowRight, CheckCircle2, Building2 } from 'lucide-react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { useFundGrid } from '@/components/FirebaseProvider';
import {
  PlaidBankConnectModal,
  type PlaidConnectedBank,
} from '@/components/PlaidBankConnectModal';
import type { BillingCycle, PaymentProcessor, PlanId, UniversityTenant } from '@/lib/types';

interface OnboardingWizardModalProps {
  onClose: () => void;
  onOnboarded: (uni: UniversityTenant) => void;
}

export function OnboardingWizardModal({ onClose, onOnboarded }: OnboardingWizardModalProps) {
  const { user, plans, cloudSeeded, signInWithGoogle, refreshPublicData, setActiveUniId } =
    useFundGrid();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [ein, setEin] = useState('94-1156365');
  const [location, setLocation] = useState('');
  const [planId, setPlanId] = useState<PlanId>('growth');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('annual');
  const [primaryColor, setPrimaryColor] = useState('#1E3A8A');
  const [accentColor, setAccentColor] = useState('#F59E0B');
  const [settlementCurrency, setSettlementCurrency] = useState<
    'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD'
  >('USD');
  const [paymentProcessor, setPaymentProcessor] = useState<PaymentProcessor>('stripe_connect');
  const [plaidBank, setPlaidBank] = useState<PlaidConnectedBank | null>(null);
  const [plaidModalOpen, setPlaidModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const selectedPlan = plans.find((p) => p.id === planId) || plans[1];

  const handleLaunch = async () => {
    setErrorMsg('');
    if (name.trim().length < 3 || shortName.trim().length < 2) {
      setErrorMsg('Please enter the full university name and short code.');
      return;
    }

    const cleanSlug = shortName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `uni-${Date.now()}`;
    const uniId = `${cleanSlug}-${Math.random().toString(36).slice(2, 5)}`;

    const isEnterprise = planId === 'enterprise';
    const newUni: UniversityTenant = {
      id: uniId,
      slug: cleanSlug,
      name: name.trim().slice(0, 140),
      shortName: shortName.trim().slice(0, 32),
      tagline: `${shortName.trim()} Annual Giving · Powered by FundGrid`,
      ein: ein.trim().slice(0, 32) || '00-0000000',
      location: location.trim().slice(0, 100) || 'United States',
      primaryColor,
      accentColor,
      settlementCurrency,
      planId,
      billingCycle,
      onboardingStatus: isEnterprise ? 'pending_enterprise_approval' : 'active',
      paymentProcessor,
      processorConnected: true,
      merchantAccountId: `acct_${cleanSlug}_merchant`,
      settlementSchedule: 'daily',
      ...(plaidBank
        ? {
            plaidConnected: true,
            plaidInstitutionName: plaidBank.institutionName,
            plaidAccountName: plaidBank.accountName,
            plaidAccountMask: plaidBank.accountMask,
            plaidAccountSubtype: plaidBank.accountSubtype,
            plaidItemId: plaidBank.plaidItemId,
            plaidAccountId: plaidBank.plaidAccountId,
            payoutRoutingLast4: plaidBank.routingLast4,
          }
        : {}),
      activeUsers: 1,
      maxUsers: selectedPlan?.maxUsers || 40,
      storageUsedMb: 120,
      storageLimitMb: selectedPlan?.storageLimitMb || 25600,
      licenseRenewalDate: '2027-12-05',
      ownerUid: user?.uid || 'preview_owner',
    };

    if (!cloudSeeded) {
      onOnboarded(newUni);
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

      const batch1 = writeBatch(db);
      batch1.set(doc(db, 'universities', uniId), {
        ...newUni,
        ownerUid: activeUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch1.commit();

      const batch2 = writeBatch(db);
      batch2.set(doc(db, 'universities', uniId, 'members', activeUser.uid), {
        uid: activeUser.uid,
        universityId: uniId,
        email: activeUser.email || 'admin@university.edu',
        displayName: activeUser.displayName || 'University Admin',
        role: 'university_admin',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const campId = `${cleanSlug}-annual-fund`;
      batch2.set(doc(db, 'universities', uniId, 'campaigns', campId), {
        id: campId,
        universityId: uniId,
        slug: 'annual-scholarship-fund',
        title: `${newUni.shortName} Annual Scholarship & Impact Fund`,
        schoolOrUnit: 'University Advancement',
        summary: `Flagship giving campaign supporting undergraduate scholarships and faculty research at ${newUni.name}.`,
        goalUsd: 150000,
        raisedUsd: 0,
        donorCount: 0,
        isGivingDay: true,
        multiplierLabel: 'Launch Challenge Ready',
        status: 'active',
        endsAtIso: '2026-12-31T23:59:59Z',
        imageKey: 'scholarships',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (isEnterprise) {
        const tktId = `tkt-onb-${Date.now()}`;
        batch2.set(doc(db, 'supportTickets', tktId), {
          id: tktId,
          universityId: uniId,
          universityName: newUni.name,
          createdByUid: activeUser.uid,
          subject: `Enterprise implementation & approval request for ${newUni.name}`,
          category: 'onboarding',
          priority: 'high',
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch2.commit();
      setActiveUniId(uniId);
      await refreshPublicData(uniId);
      onOnboarded({ ...newUni, ownerUid: activeUser.uid });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `universities/${uniId}`);
    } finally {
      setSubmitting(false);
    }
  };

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
              Self-Serve & Enterprise University Provisioning · Step {step} of 3
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-900 mt-1">
              Onboard New University Tenant
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close onboarding wizard"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Official Institution Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Cascade State University"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Short Name / Acronym
                </label>
                <input
                  type="text"
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  placeholder="CSU"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  501(c)(3) Federal EIN
                </label>
                <input
                  type="text"
                  value={ein}
                  onChange={(e) => setEin(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Campus Location
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Seattle, Washington"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">Select Subscription Plan</span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['monthly', 'annual'] as const).map((cycle) => (
                  <button
                    key={cycle}
                    type="button"
                    onClick={() => setBillingCycle(cycle)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                      billingCycle === cycle
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    {cycle}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {plans.map((p) => {
                const price = billingCycle === 'annual' ? p.annualPriceUsd : p.monthlyPriceUsd;
                const active = planId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPlanId(p.id)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-50/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                      ${price.toLocaleString()}
                      <span className="text-xs font-normal text-slate-500">
                        /{billingCycle === 'annual' ? 'yr' : 'mo'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mt-2">
                      {p.maxUsers} staff · {p.transactionFeePercent}% fee
                    </p>
                    {p.enterpriseApprovalRequired && (
                      <p className="text-[11px] font-medium text-amber-700 mt-2">
                        Requires owner approval
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  White-Label Primary Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-9 w-12 rounded border border-slate-300"
                  />
                  <input
                    type="text"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  White-Label Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="h-9 w-12 rounded border border-slate-300"
                  />
                  <input
                    type="text"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Processor
                </label>
                <select
                  value={paymentProcessor}
                  onChange={(e) => setPaymentProcessor(e.target.value as PaymentProcessor)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="stripe_connect">Stripe Connect Nonprofit</option>
                  <option value="adyen_global">Adyen Global Higher-Ed</option>
                  <option value="paypal_enterprise">PayPal Enterprise Giving</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Settlement Currency
                </label>
                <select
                  value={settlementCurrency}
                  onChange={(e) =>
                    setSettlementCurrency(
                      e.target.value as 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD'
                    )
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="USD">USD — US Dollar</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="CAD">CAD — Canadian Dollar</option>
                  <option value="AUD">AUD — Australian Dollar</option>
                </select>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  {plaidBank
                    ? `${plaidBank.institutionName} · ${plaidBank.accountName} (•••• ${plaidBank.accountMask})`
                    : 'Receiving Bank Account (Plaid Direct Deposit)'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {plaidBank
                    ? `Plaid Verified (${plaidBank.accountSubtype}) · Routing •••• ${plaidBank.routingLast4}`
                    : 'Optional: link your university operating account via Plaid now or in Donation Processing.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlaidModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded-lg hover:bg-slate-100 whitespace-nowrap"
              >
                {plaidBank ? 'Change Plaid Bank' : 'Link Bank via Plaid'}
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {planId === 'enterprise'
                  ? 'Enterprise tier will enter the Platform Owner Approval Queue and create a formal implementation ticket automatically.'
                  : 'Self-serve tier activates immediately with white-label campaign pages and international FX checkout ready.'}
              </span>
            </div>
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-4">
            {errorMsg}
          </p>
        )}

        <div className="pt-5 mt-6 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep((step - 1) as 1 | 2) : onClose())}
            className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((step + 1) as 2 | 3)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
            >
              Continue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleLaunch}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
            >
              <Building2 className="w-3.5 h-3.5" />
              {submitting ? 'Provisioning Tenant...' : 'Provision University Workspace'}
            </button>
          )}
        </div>
      </motion.div>

      {plaidModalOpen && (
        <PlaidBankConnectModal
          scope="university_payout"
          universityId={shortName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'new-campus'}
          universityName={name.trim() || 'University'}
          onClose={() => setPlaidModalOpen(false)}
          onConnected={(bank) => {
            setPlaidBank(bank);
            setPlaidModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
