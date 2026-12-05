'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Building2,
  CheckCircle2,
  CreditCard,
  Database,
  HardDrive,
  KeyRound,
  LifeBuoy,
  Plug,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { PortalToolbar } from '@/components/PortalToolbar';
import { useFundGrid } from '@/components/FirebaseProvider';
import { formatUsdCompact } from '@/lib/currencies';
import type { OnboardingStatus, PlanId, SupportTicket, UniversityTenant } from '@/lib/types';

type OwnerSection =
  | 'overview'
  | 'customers'
  | 'onboarding'
  | 'billing'
  | 'licenses'
  | 'integrations'
  | 'support'
  | 'system';

const OWNER_NAV: { id: OwnerSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Platform Analytics', icon: Activity },
  { id: 'customers', label: 'University Customers', icon: Building2 },
  { id: 'onboarding', label: 'University Onboarding', icon: CheckCircle2 },
  { id: 'billing', label: 'Subscriptions & Billing', icon: CreditCard },
  { id: 'licenses', label: 'Licenses & Quotas', icon: KeyRound },
  { id: 'integrations', label: 'Integration Configs', icon: Plug },
  { id: 'support', label: 'Support Requests', icon: LifeBuoy },
  { id: 'system', label: 'System Administration', icon: Settings },
];

export function PlatformOwnerPortal() {
  const router = useRouter();
  const {
    user,
    isPlatformOwner,
    cloudSeeded,
    seeding,
    plans,
    universities,
    supportTickets,
    setActiveUniId,
    signInWithGoogle,
    initializeCloudData,
    refreshPublicData,
    refreshProtectedData,
  } = useFundGrid();

  const [section, setSection] = useState<OwnerSection>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>(
    'all'
  );
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [globalMaintenance, setGlobalMaintenance] = useState(false);
  const [autoFxEnabled, setAutoFxEnabled] = useState(true);
  const [receiptEngineVersion, setReceiptEngineVersion] = useState('IRS 2026.2 Standard');

  const notify = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const canWrite = Boolean(user && isPlatformOwner && cloudSeeded);

  const planLookup = useMemo(
    () =>
      plans.reduce(
        (acc, p) => {
          acc[p.id] = p;
          return acc;
        },
        {} as Record<string, (typeof plans)[number]>
      ),
    [plans]
  );

  const metrics = useMemo(() => {
    const activeUnis = universities.filter((u) => u.onboardingStatus === 'active');
    const pendingEnterprise = universities.filter(
      (u) => u.onboardingStatus === 'pending_enterprise_approval'
    );
    const totalArr = activeUnis.reduce((sum, u) => {
      const p = planLookup[u.planId];
      if (!p) return sum;
      return sum + (u.billingCycle === 'annual' ? p.annualPriceUsd : p.monthlyPriceUsd * 12);
    }, 0);
    const totalSeats = universities.reduce((sum, u) => sum + u.activeUsers, 0);
    const totalStorageMb = universities.reduce((sum, u) => sum + u.storageUsedMb, 0);
    const openTickets = supportTickets.filter((t) => t.status !== 'resolved').length;
    return {
      activeCount: activeUnis.length,
      pendingCount: pendingEnterprise.length,
      totalArr,
      totalSeats,
      totalStorageGb: (totalStorageMb / 1024).toFixed(1),
      openTickets,
    };
  }, [universities, planLookup, supportTickets]);

  const filteredUniversities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return universities;
    return universities.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.shortName.toLowerCase().includes(q) ||
        u.planId.toLowerCase().includes(q)
    );
  }, [universities, searchQuery]);

  const filteredTickets = useMemo(() => {
    if (ticketFilter === 'all') return supportTickets;
    return supportTickets.filter((t) => t.status === ticketFilter);
  }, [supportTickets, ticketFilter]);

  const updateUniversityStatus = async (uni: UniversityTenant, nextStatus: OnboardingStatus) => {
    if (!canWrite) {
      notify('Sign in as Platform Owner and initialize Cloud DB to persist changes.');
      return;
    }
    try {
      await updateDoc(doc(db, 'universities', uni.id), {
        onboardingStatus: nextStatus,
        processorConnected: nextStatus === 'active' ? true : uni.processorConnected,
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData();
      notify(`${uni.shortName} updated to ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${uni.id}`);
    }
  };

  const updateUniversityPlan = async (uni: UniversityTenant, planId: PlanId) => {
    if (!canWrite) {
      notify('Sign in as Platform Owner and initialize Cloud DB to modify plans.');
      return;
    }
    const plan = planLookup[planId];
    try {
      await updateDoc(doc(db, 'universities', uni.id), {
        planId,
        maxUsers: plan?.maxUsers || uni.maxUsers,
        storageLimitMb: plan?.storageLimitMb || uni.storageLimitMb,
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData();
      notify(`${uni.shortName} plan updated to ${planId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${uni.id}`);
    }
  };

  const updateUniversityLimits = async (
    uni: UniversityTenant,
    maxUsers: number,
    storageLimitMb: number
  ) => {
    if (!canWrite) {
      notify('Sign in as Platform Owner and initialize Cloud DB to update quotas.');
      return;
    }
    try {
      await updateDoc(doc(db, 'universities', uni.id), {
        maxUsers,
        storageLimitMb,
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData();
      notify(`Updated license quotas for ${uni.shortName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${uni.id}`);
    }
  };

  const updateTicketStatus = async (
    ticket: SupportTicket,
    status: SupportTicket['status']
  ) => {
    if (!canWrite) {
      notify('Sign in as Platform Owner and initialize Cloud DB to resolve tickets.');
      return;
    }
    try {
      const note = resolutionDrafts[ticket.id] ?? ticket.resolutionNote ?? '';
      await updateDoc(doc(db, 'supportTickets', ticket.id), {
        status,
        resolutionNote: note.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      await refreshProtectedData();
      notify(`Ticket ${ticket.id} marked ${status.replace('_', ' ')}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `supportTickets/${ticket.id}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 flex flex-col">
      <PortalToolbar currentPortal="owner" />

      <div className="flex-1 flex">
        {/* 260px Platform Owner Sidebar */}
        <aside className="w-[260px] shrink-0 bg-white border-r border-slate-200 hidden lg:flex flex-col justify-between p-4">
          <div>
            <div className="px-2 pb-4 mb-3 border-b border-slate-200">
              <p className="text-xs font-medium text-slate-500">Platform Owner</p>
              <p className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                FundGrid Control
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {universities.length} University Tenants
              </p>
            </div>

            <nav className="space-y-1">
              {OWNER_NAV.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors text-left ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-200 text-xs text-slate-500 px-2">
            <p className="font-medium text-slate-700">Commercial Multi-Tenancy</p>
            <p className="mt-1 leading-relaxed">
              Manage billing, enterprise approvals, quotas, and global infrastructure.
            </p>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-slate-500">admin.fundgrid.com</span>
              <span className="text-slate-300">/</span>
              <span className="font-medium text-slate-900">
                {OWNER_NAV.find((n) => n.id === section)?.label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="lg:hidden">
                <select
                  aria-label="Select Owner Section"
                  value={section}
                  onChange={(e) => setSection(e.target.value as OwnerSection)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {OWNER_NAV.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              {user && isPlatformOwner && !cloudSeeded && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={initializeCloudData}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                >
                  <Database className="w-3.5 h-3.5" />
                  {seeding ? 'Syncing...' : 'Initialize Cloud Data'}
                </button>
              )}
            </div>
          </header>

          {notice && (
            <div className="mx-6 mt-4 px-4 py-2.5 text-xs font-medium bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg">
              {notice}
            </div>
          )}

          {(!user || !isPlatformOwner) && (
            <div className="mx-6 mt-4 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-amber-900">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  {user
                    ? `Signed in as ${user.email}. Platform Owner write controls are restricted to the designated owner account.`
                    : 'Sign in with the Platform Owner Google account to approve enterprise universities, edit licenses, and resolve support tickets.'}
                </span>
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={() => signInWithGoogle()}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg whitespace-nowrap"
                >
                  Sign in as Owner
                </button>
              )}
            </div>
          )}

          <main className="p-6 space-y-6 max-w-[1200px]">
            {/* Overview / Platform Analytics */}
            {section === 'overview' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Annual Recurring Revenue (ARR)</p>
                    <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {formatUsdCompact(metrics.totalArr)}
                    </p>
                    <p className="text-xs text-emerald-700 mt-1">
                      {metrics.activeCount} active subscriptions
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Enterprise Approval Queue</p>
                    <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {metrics.pendingCount}
                    </p>
                    <p className="text-xs text-amber-700 mt-1">Awaiting formal implementation</p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Licensed Staff & Storage</p>
                    <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {metrics.totalSeats} seats
                    </p>
                    <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      {metrics.totalStorageGb} GB cloud storage used
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Open Support Tickets</p>
                    <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {metrics.openTickets}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Multi-tenant SLA queue</p>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                      University Customer Directory
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('onboarding')}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      Review Onboarding Queue
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">University</th>
                          <th className="py-3 px-4">Plan</th>
                          <th className="py-3 px-4">Onboarding Status</th>
                          <th className="py-3 px-4 text-right">Users</th>
                          <th className="py-3 px-4 text-right">Renewal</th>
                          <th className="py-3 px-4 text-right">Workspace</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {universities.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-50">
                            <td className="py-3 px-4">
                              <p className="font-medium text-slate-900">{u.name}</p>
                              <p className="text-xs text-slate-500">
                                {u.slug} · EIN {u.ein}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs capitalize text-slate-700">
                              {u.planId} ({u.billingCycle})
                            </td>
                            <td className="py-3 px-4 text-xs font-medium">
                              <span
                                className={
                                  u.onboardingStatus === 'active'
                                    ? 'text-emerald-700'
                                    : u.onboardingStatus === 'pending_enterprise_approval'
                                      ? 'text-amber-700'
                                      : 'text-red-700'
                                }
                              >
                                {u.onboardingStatus.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                              {u.activeUsers}/{u.maxUsers}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500">
                              {u.licenseRenewalDate}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveUniId(u.id);
                                  router.push('/portal');
                                }}
                                className="text-xs font-semibold text-blue-700 hover:underline"
                              >
                                Inspect Admin
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {/* Customers Directory */}
            {section === 'customers' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    All University Customers ({filteredUniversities.length})
                  </h3>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter universities..."
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-60"
                  />
                </div>
                <div className="divide-y divide-slate-200">
                  {filteredUniversities.map((u) => (
                    <div
                      key={u.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {u.name} ({u.shortName})
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Processor: {u.paymentProcessor.replace('_', ' ')} · Status:{' '}
                          <strong className="capitalize">
                            {u.onboardingStatus.replace(/_/g, ' ')}
                          </strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {u.onboardingStatus !== 'active' ? (
                          <button
                            type="button"
                            onClick={() => updateUniversityStatus(u, 'active')}
                            className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg"
                          >
                            Activate Account
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateUniversityStatus(u, 'suspended')}
                            className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
                          >
                            Suspend
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Enterprise Onboarding Queue */}
            {section === 'onboarding' && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    University Onboarding & Enterprise Approval Queue
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Self-serve institutions activate automatically. Enterprise universities require
                    formal implementation sign-off before public launch.
                  </p>
                </div>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                  {universities.map((u) => (
                    <div
                      key={u.id}
                      className="p-5 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{u.name}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          Tier: <strong className="uppercase">{u.planId}</strong> · EIN {u.ein} ·
                          Gateway Connected: {u.processorConnected ? 'Yes' : 'Pending'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`text-xs font-medium capitalize ${
                            u.onboardingStatus === 'active'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {u.onboardingStatus.replace(/_/g, ' ')}
                        </span>
                        {u.onboardingStatus === 'pending_enterprise_approval' && (
                          <button
                            type="button"
                            onClick={() => updateUniversityStatus(u, 'active')}
                            className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                          >
                            Approve Enterprise Launch
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Subscriptions & Billing */}
            {section === 'billing' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {plans.map((p) => (
                    <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500 mt-1">{p.audience}</p>
                      <p className="font-mono text-2xl font-semibold text-slate-900 mt-3 tabular-nums">
                        {formatUsdCompact(p.annualPriceUsd)}
                        <span className="text-xs font-normal text-slate-500">/yr</span>
                      </p>
                      <p className="text-xs text-slate-600 mt-2 font-mono tabular-nums">
                        Platform Fee: {p.transactionFeePercent}% · {p.maxUsers} users ·{' '}
                        {Math.round(p.storageLimitMb / 1024)} GB
                      </p>
                    </div>
                  ))}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Customer Subscription Ledger
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {universities.map((u) => (
                      <div
                        key={u.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-4 text-sm"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{u.name}</p>
                          <p className="text-xs text-slate-500">
                            Billing: {u.billingCycle} · Next Renewal: {u.licenseRenewalDate}
                          </p>
                        </div>
                        <select
                          aria-label={`Subscription plan for ${u.shortName}`}
                          value={u.planId}
                          onChange={(e) => updateUniversityPlan(u, e.target.value as PlanId)}
                          className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="starter">Starter Campus</option>
                          <option value="growth">Growth Advancement</option>
                          <option value="enterprise">Enterprise University</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Licenses, User Limits & Storage Usage */}
            {section === 'licenses' && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <h3 className="text-base font-semibold text-slate-900">
                  License Quotas, User Limits & Storage Usage
                </h3>
                <div className="space-y-4">
                  {universities.map((u) => {
                    const userPct = Math.min(100, Math.round((u.activeUsers / u.maxUsers) * 100));
                    const storPct = Math.min(
                      100,
                      Math.round((u.storageUsedMb / u.storageLimitMb) * 100)
                    );
                    return (
                      <div key={u.id} className="p-4 border border-slate-200 rounded-xl space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{u.name}</p>
                            <p className="text-xs text-slate-500 font-mono">
                              Renewal: {u.licenseRenewalDate}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateUniversityLimits(u, u.maxUsers + 25, u.storageLimitMb + 10240)
                            }
                            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
                          >
                            +25 Seats & +10 GB Storage
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                          <div>
                            <div className="flex justify-between mb-1 font-mono tabular-nums">
                              <span>Staff Seats</span>
                              <span>
                                {u.activeUsers} / {u.maxUsers} ({userPct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-700 rounded-full"
                                style={{ width: `${userPct}%` }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between mb-1 font-mono tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <HardDrive className="w-3 h-3" /> Storage
                              </span>
                              <span>
                                {(u.storageUsedMb / 1024).toFixed(1)} /{' '}
                                {(u.storageLimitMb / 1024).toFixed(0)} GB ({storPct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-slate-800 rounded-full"
                                style={{ width: `${storPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Global Integration Configurations */}
            {section === 'integrations' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  {
                    name: 'Stripe Connect Multi-Currency Gateway',
                    detail: '1.5%–2.4% nonprofit pricing · 135+ settlement currencies',
                    enabled: true,
                  },
                  {
                    name: 'Adyen Global Higher-Ed Acquiring',
                    detail: 'SEPA, Faster Payments, Alipay+, and local card routing',
                    enabled: true,
                  },
                  {
                    name: 'Automated IRS 501(c)(3) Receipt Engine',
                    detail: `Active Template: ${receiptEngineVersion}`,
                    enabled: true,
                  },
                  {
                    name: 'Slate & Salesforce Education Cloud Connectors',
                    detail: 'Real-time webhook sync for pledges and alumni attribution',
                    enabled: autoFxEnabled,
                  },
                ].map((cfg) => (
                  <div key={cfg.name} className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-slate-900">{cfg.name}</h4>
                      <span className="text-xs font-medium text-emerald-700">
                        {cfg.enabled ? 'Global Enabled' : 'Disabled'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5">{cfg.detail}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Support Requests */}
            {section === 'support' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Multi-Tenant Support Requests
                  </h3>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(['all', 'open', 'in_progress', 'resolved'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setTicketFilter(status)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                          ticketFilter === status
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        {status.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="divide-y divide-slate-200">
                  {filteredTickets.map((tkt) => (
                    <div key={tkt.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{tkt.subject}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {tkt.universityName} · Category: {tkt.category} · Priority:{' '}
                            <strong className="capitalize">{tkt.priority}</strong>
                          </p>
                        </div>
                        <span
                          className={`text-xs font-medium capitalize ${
                            tkt.status === 'resolved'
                              ? 'text-emerald-700'
                              : tkt.status === 'in_progress'
                                ? 'text-blue-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {tkt.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={resolutionDrafts[tkt.id] ?? tkt.resolutionNote ?? ''}
                          onChange={(e) =>
                            setResolutionDrafts((prev) => ({
                              ...prev,
                              [tkt.id]: e.target.value,
                            }))
                          }
                          placeholder="Add engineering / billing resolution note..."
                          className="flex-1 min-w-[240px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => updateTicketStatus(tkt, 'in_progress')}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          Mark In Progress
                        </button>
                        <button
                          type="button"
                          onClick={() => updateTicketStatus(tkt, 'resolved')}
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
                        >
                          Resolve Ticket
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* System Administration */}
            {section === 'system' && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <h3 className="text-base font-semibold text-slate-900">
                  System Administration & Updates
                </h3>
                <div className="space-y-4">
                  <label className="flex items-center justify-between p-4 border border-slate-200 rounded-xl cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        Automatic Multi-Currency FX Rate Sync
                      </p>
                      <p className="text-xs text-slate-500">
                        Keep international donor conversion rates synced across all campus portals.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoFxEnabled}
                      onChange={(e) => {
                        setAutoFxEnabled(e.target.checked);
                        notify('FX rate synchronization setting updated.');
                      }}
                      className="h-4 w-4"
                    />
                  </label>

                  <label className="flex items-center justify-between p-4 border border-slate-200 rounded-xl cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        Platform Maintenance Window Lock
                      </p>
                      <p className="text-xs text-slate-500">
                        Temporarily pause self-serve onboarding during schema upgrades.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={globalMaintenance}
                      onChange={(e) => {
                        setGlobalMaintenance(e.target.checked);
                        notify('Maintenance window flag updated.');
                      }}
                      className="h-4 w-4"
                    />
                  </label>

                  <div className="p-4 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        Tax Receipt Template Release
                      </p>
                      <p className="text-xs text-slate-500">
                        Current IRS-compliant receipt generator version deployed to all universities.
                      </p>
                    </div>
                    <select
                      value={receiptEngineVersion}
                      onChange={(e) => {
                        setReceiptEngineVersion(e.target.value);
                        notify(`Rolled out ${e.target.value} to all university tenants.`);
                      }}
                      className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="IRS 2026.2 Standard">IRS 2026.2 Standard</option>
                      <option value="IRS 2026.3 Multi-Currency">IRS 2026.3 Multi-Currency</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
