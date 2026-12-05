'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Copy,
  FileText,
  Globe,
  PlayCircle,
  Share2,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { PortalToolbar } from '@/components/PortalToolbar';
import { useFundGrid } from '@/components/FirebaseProvider';
import { getCampaignImage } from '@/lib/assets';
import { formatCurrencyAmount, formatUsdCompact } from '@/lib/currencies';
import { FundraisingLeaderboard } from '@/components/public/FundraisingLeaderboard';
import { DonationCheckoutModal } from '@/components/public/DonationCheckoutModal';
import { TaxReceiptModal } from '@/components/public/TaxReceiptModal';
import { PeerFundraiserModal } from '@/components/public/PeerFundraiserModal';
import type { Campaign, DonationRecord, PeerPage, ReferralSource } from '@/lib/types';

export function PublicGivingPortal() {
  const {
    user,
    universities,
    activeUniId,
    setActiveUniId,
    campaigns: cloudCampaigns,
    peerPages: cloudPeerPages,
    matchingPools,
    donations: cloudDonations,
    loadingData,
  } = useFundGrid();

  const university = useMemo(
    () => universities.find((u) => u.id === activeUniId) || universities[0],
    [universities, activeUniId]
  );

  const [localDonations, setLocalDonations] = useState<DonationRecord[]>([]);
  const [localPeerPages, setLocalPeerPages] = useState<PeerPage[]>([]);
  const [campaignFilter, setCampaignFilter] = useState<'all' | 'giving_day' | 'matched'>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [checkoutState, setCheckoutState] = useState<{
    open: boolean;
    campaignId?: string;
    peerPageId?: string;
    referralSource?: ReferralSource;
  }>({ open: false });
  const [peerModalOpen, setPeerModalOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<DonationRecord | null>(null);
  const [videoModalCampaign, setVideoModalCampaign] = useState<Campaign | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [countdownSeconds, setCountdownSeconds] = useState(14 * 3600 + 38 * 60 + 42);

  useEffect(() => {
    const interval = setInterval(() => {
      setCountdownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Support personalized URL deep links (?uni=usc&peer=...&src=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const uniParam = params.get('uni');
    const peerParam = params.get('peer');
    const srcParam = params.get('src') as ReferralSource | null;

    if (uniParam) {
      const matched = universities.find((u) => u.slug === uniParam || u.id === uniParam);
      if (matched) setActiveUniId(matched.id);
    }
    if (peerParam) {
      const targetPeer = cloudPeerPages.find((p) => p.id === peerParam);
      if (targetPeer) {
        Promise.resolve().then(() => {
          setCheckoutState({
            open: true,
            campaignId: targetPeer.campaignId,
            peerPageId: targetPeer.id,
            referralSource: srcParam || 'direct',
          });
        });
      }
    }
  }, [universities, cloudPeerPages, setActiveUniId]);

  const formatCountdown = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hrs).padStart(2, '0')}h : ${String(mins).padStart(2, '0')}m : ${String(
      secs
    ).padStart(2, '0')}s`;
  };

  const donations = useMemo(() => {
    const merged = [
      ...localDonations.filter((d) => d.universityId === university.id),
      ...cloudDonations,
    ];
    const seen = new Set<string>();
    return merged.filter((d) => {
      if (seen.has(d.id)) return false;
      seen.add(d.id);
      return true;
    });
  }, [localDonations, cloudDonations, university.id]);

  const peerPages = useMemo(() => {
    const merged = [
      ...localPeerPages.filter((p) => p.universityId === university.id),
      ...cloudPeerPages,
    ];
    const seen = new Set<string>();
    return merged.filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }, [localPeerPages, cloudPeerPages, university.id]);

  const campaigns: Campaign[] = useMemo(() => {
    return cloudCampaigns.map((c) => {
      const extraDonations = localDonations.filter(
        (d) => d.universityId === university.id && d.campaignId === c.id
      );
      if (extraDonations.length === 0) return c;
      const addUsd = extraDonations.reduce((acc, d) => acc + d.amountUsd, 0);
      return {
        ...c,
        raisedUsd: c.raisedUsd + addUsd,
        donorCount: c.donorCount + extraDonations.length,
      };
    });
  }, [cloudCampaigns, localDonations, university.id]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    campaigns.forEach((c) => set.add(c.schoolOrUnit));
    return Array.from(set);
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    let list = campaigns.filter((c) => c.status !== 'paused');
    if (campaignFilter === 'giving_day') {
      list = list.filter((c) => c.isGivingDay);
    } else if (campaignFilter === 'matched') {
      const matchedIds = new Set(
        matchingPools.filter((m) => m.status === 'active').map((m) => m.campaignId)
      );
      list = list.filter((c) => matchedIds.has(c.id));
    }
    if (departmentFilter !== 'all') {
      list = list.filter((c) => c.schoolOrUnit === departmentFilter);
    }
    return list;
  }, [campaigns, campaignFilter, departmentFilter, matchingPools]);

  const totals = useMemo(() => {
    const raised = campaigns.reduce((sum, c) => sum + c.raisedUsd, 0);
    const goal = campaigns.reduce((sum, c) => sum + c.goalUsd, 0);
    const donors = campaigns.reduce((sum, c) => sum + c.donorCount, 0);
    const matched = matchingPools.reduce((sum, m) => sum + m.matchedUsd, 0);
    return {
      raised,
      goal: goal || 1,
      donors,
      matched,
      pct: Math.min(100, Math.round((raised / (goal || 1)) * 100)),
    };
  }, [campaigns, matchingPools]);

  const myGifts = useMemo(() => {
    if (!user) return donations.slice(0, 4);
    const mine = donations.filter((d) => d.donorUid === user.uid);
    return mine.length > 0 ? mine : donations.slice(0, 4);
  }, [donations, user]);

  const handleCopyShare = async (id: string, queryStr: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined') {
      const url = `${window.location.origin}/${queryStr}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const heroImageKey = university.slug === 'northwestern-lakeside' ? 'lakeside' : 'hero_usc';

  return (
    <div
      className="min-h-screen bg-[#FAFAFA] text-slate-900"
      style={
        {
          '--brand-primary': university.primaryColor,
          '--brand-accent': university.accentColor,
        } as React.CSSProperties
      }
    >
      <PortalToolbar currentPortal="public" />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="no-print bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {university.shortName} Giving
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#campaigns"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Campaigns
            </a>
            <a
              href="#leaderboards"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Leaderboards
            </a>
            <a
              href="#peer-to-peer"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Peer-to-Peer
            </a>
            <a
              href="#my-gifts"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              My Gifts
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setCheckoutState({ open: true })}
              style={{ backgroundColor: university.primaryColor }}
              className="px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
            >
              Give Now
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="no-print">
        {/* Hero Split */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 lg:py-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {university.name} · {university.location || 'Annual Giving Day'} · EIN{' '}
                    {university.ein}
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-slate-900 leading-[1.12] mt-3">
                    {university.tagline || `${university.shortName} Giving Day 2026`}
                  </h1>
                  <p className="text-base text-slate-600 leading-relaxed mt-4 max-w-xl">
                    Join alumni, families, and global supporters across {campaigns.length} priority
                    funds. Tokenized Cards, ACH, Digital Wallets, and 8 currencies with instant
                    501(c)(3) tax receipts and live matching challenges.
                  </p>
                </div>

                <div className="mt-8 space-y-5">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                          {formatUsdCompact(totals.raised)}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          of {formatUsdCompact(totals.goal)} goal ({totals.pct}%)
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-slate-700 tabular-nums">
                        <Timer className="w-3.5 h-3.5 text-slate-500" />
                        {formatCountdown(countdownSeconds)} remaining
                      </span>
                    </div>
                    <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${totals.pct}%`,
                          backgroundColor: university.primaryColor,
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setCheckoutState({ open: true })}
                      style={{ backgroundColor: university.primaryColor }}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white rounded-lg hover:opacity-95 transition-opacity whitespace-nowrap"
                    >
                      Give Now
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeerModalOpen(true)}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <Users className="w-4 h-4" />
                      Start Peer-to-Peer Page
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 relative min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <Image
                  src={getCampaignImage(heroImageKey)}
                  alt={`${university.name} campus`}
                  fill
                  priority
                  referrerPolicy="no-referrer"
                  className="object-cover lg:h-full"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-6 text-white">
                  <p className="text-xs font-medium text-white/80">
                    Active Matching Challenges · {matchingPools.filter((m) => m.status === 'active').length} Live Pools
                  </p>
                  <p className="font-display text-xl font-semibold mt-1">
                    {matchingPools[0]?.sponsorName || 'Alumni Leadership Challenge'} (
                    {matchingPools[0]?.ratioLabel || '2:1'})
                  </p>
                </div>
              </div>
            </div>

            {/* 4-Column KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8 pt-8 border-t border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Total Raised Today</p>
                <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                  {formatUsdCompact(totals.raised)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Verified Donors</p>
                <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                  {totals.donors.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Matching Unlocked</p>
                <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                  {formatUsdCompact(totals.matched)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Payment Rails & FX</p>
                <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                  Card · ACH · 8 FX
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Active Campaigns Grid */}
        <section id="campaigns" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {university.shortName} Priority Funds · Tax-Deductible 501(c)(3)
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
                Active Fundraising Campaigns
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by department"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
              >
                <option value="all">All Departments ({campaigns.length})</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {(
                  [
                    ['all', 'All Funds'],
                    ['giving_day', 'Giving Day'],
                    ['matched', 'Matching Active'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCampaignFilter(key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                      campaignFilter === key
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

          {loadingData ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : filteredCampaigns.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm text-slate-600 mb-4">
                No campaigns match the selected filter for {university.name}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCampaignFilter('all');
                  setDepartmentFilter('all');
                }}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredCampaigns.map((camp) => {
                const pct = Math.min(100, Math.round((camp.raisedUsd / camp.goalUsd) * 100));
                const campMatches = matchingPools.filter(
                  (m) => m.campaignId === camp.id && m.status === 'active'
                );
                return (
                  <article
                    key={camp.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[16/9] bg-slate-100 border-b border-slate-200">
                      {camp.customImageUrl ? (
                        <img
                          src={camp.customImageUrl}
                          alt={camp.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Image
                          src={getCampaignImage(camp.imageKey)}
                          alt={camp.title}
                          fill
                          referrerPolicy="no-referrer"
                          className="object-cover"
                        />
                      )}
                      {camp.videoUrl && (
                        <button
                          type="button"
                          onClick={() => setVideoModalCampaign(camp)}
                          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900/85 text-white rounded-lg hover:bg-slate-900"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          Watch Story
                        </button>
                      )}
                    </div>

                    <div className="p-6 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-xs text-slate-500">
                          {camp.schoolOrUnit}
                          {camp.multiplierLabel ? ` · ${camp.multiplierLabel}` : ''}
                          {campMatches.length > 1 ? ` · ${campMatches.length} Sponsors` : ''}
                        </p>
                        <h3 className="font-display text-xl font-semibold text-slate-900 mt-1.5">
                          {camp.title}
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed mt-2">
                          {camp.summary}
                        </p>
                        {camp.customCallout && (
                          <p className="text-xs font-medium text-slate-700 mt-2.5">
                            {camp.customCallout}
                          </p>
                        )}
                      </div>

                      <div className="mt-6 pt-5 border-t border-slate-100">
                        <div className="flex items-baseline justify-between gap-2 mb-2">
                          <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                            {formatUsdCompact(camp.raisedUsd)}
                          </span>
                          <span className="text-xs font-mono text-slate-500 tabular-nums">
                            {pct}% of {formatUsdCompact(camp.goalUsd)} · {camp.donorCount} donors
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-5">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: university.primaryColor,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => setCheckoutState({ open: true, campaignId: camp.id })}
                            style={{ backgroundColor: university.primaryColor }}
                            className="px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-95 whitespace-nowrap transition-opacity"
                          >
                            Donate to Fund
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopyShare(camp.id, `?uni=${university.slug}&campaign=${camp.slug}`)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap transition-colors"
                          >
                            {copiedId === camp.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Link Copied
                              </>
                            ) : (
                              <>
                                <Share2 className="w-3.5 h-3.5" />
                                Share
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Dedicated FundraisingLeaderboard Component */}
        <FundraisingLeaderboard
          university={university}
          campaigns={campaigns}
          peerPages={peerPages}
          donations={donations}
          onDonateCampaign={(campaignId) => setCheckoutState({ open: true, campaignId })}
          onDonatePeer={(campaignId, peerPageId) =>
            setCheckoutState({ open: true, campaignId, peerPageId, referralSource: 'direct' })
          }
        />

        {/* Peer-to-Peer Community Fundraising */}
        <section id="peer-to-peer" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Alumni & Student Ambassadors · Referral & Source Attribution
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
                Peer-to-Peer Fundraisers
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setPeerModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap transition-colors"
            >
              <Users className="w-3.5 h-3.5" />
              Become an Ambassador
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {peerPages.map((p) => {
              const pct = Math.min(100, Math.round((p.raisedUsd / p.goalUsd) * 100));
              const peerGifts = donations.filter((d) => d.peerPageId === p.id);
              const sourcesCount = peerGifts.reduce(
                (acc, d) => {
                  const src = d.referralSource || 'direct';
                  acc[src] = (acc[src] || 0) + 1;
                  return acc;
                },
                {} as Record<string, number>
              );

              return (
                <div
                  key={p.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
                >
                  <div>
                    <p className="text-xs text-slate-500">{p.affiliation}</p>
                    <h3 className="font-display text-lg font-semibold text-slate-900 mt-1">
                      {p.ambassadorName}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed mt-2.5">{p.story}</p>
                    <p className="text-xs font-mono text-slate-500 mt-3 tabular-nums">
                      Referrals: {p.referralVisits ?? p.donorCount * 6} visits ·{' '}
                      {Object.keys(sourcesCount).length > 0
                        ? Object.entries(sourcesCount)
                            .map(([k, v]) => `${k.toUpperCase()} (${v})`)
                            .join(' / ')
                        : 'DIRECT'}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100">
                    <div className="flex items-baseline justify-between text-xs mb-2">
                      <span className="font-mono font-semibold text-sm text-slate-900 tabular-nums">
                        {formatUsdCompact(p.raisedUsd)}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        of {formatUsdCompact(p.goalUsd)} · {p.donorCount} gifts
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-4">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: university.primaryColor }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCheckoutState({
                            open: true,
                            campaignId: p.campaignId,
                            peerPageId: p.id,
                            referralSource: 'direct',
                          })
                        }
                        style={{ backgroundColor: university.primaryColor }}
                        className="px-3.5 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-95 whitespace-nowrap"
                      >
                        Give via Ambassador
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyShare(p.id, `?uni=${university.slug}&peer=${p.id}&src=linkedin`)
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        {copiedId === p.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === p.id ? 'Copied URL' : 'Personal URL'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* My Gifts & Instant Tax Receipts */}
        <section id="my-gifts" className="bg-white border-t border-slate-200 py-12">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {user ? `Signed in as ${user.email}` : 'Automated 501(c)(3) Receipt Vault'}
                </p>
                <h2 className="font-display text-2xl font-semibold text-slate-900 mt-1">
                  Donor Receipts, Pledges & Tributes
                </h2>
              </div>
              <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                Tokenized settlement · Automated IRS receipts
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Receipt ID</th>
                      <th className="py-3 px-4">Donor & Tribute</th>
                      <th className="py-3 px-4">Method & Schedule</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Tax Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {myGifts.map((gift) => (
                      <tr key={gift.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {gift.receiptNumber}
                        </td>
                        <td className="py-3 px-4 text-slate-800">
                          <p>{gift.publicDisplayName}</p>
                          {gift.tributeType && gift.tributeType !== 'none' && gift.tributeHonoree && (
                            <p className="text-xs text-slate-500">
                              In {gift.tributeType} of {gift.tributeHonoree}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 capitalize">
                          {gift.paymentBrand || gift.paymentMethod || 'Card'}
                          {gift.paymentLast4 ? ` •••• ${gift.paymentLast4}` : ''} ·{' '}
                          {gift.frequency === 'pledge'
                            ? `Pledge (${gift.pledgeTotalInstallments || 4} installments)`
                            : gift.frequency.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrencyAmount(gift.donorAmount, gift.donorCurrency)} (
                          {formatUsdCompact(gift.amountUsd)})
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setActiveReceipt(gift)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            View / Print Receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="no-print bg-slate-900 text-slate-300 py-10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-6 text-xs">
          <div>
            <p className="font-display text-base font-semibold text-white">
              {university.name} · Powered by FundGrid
            </p>
            <p className="text-slate-400 mt-1">
              Federal Tax ID (EIN): {university.ein} · Merchant Control:{' '}
              {university.merchantAccountId || university.paymentProcessor}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/portal" className="hover:text-white transition-colors">
              University Administration Portal
            </Link>
            <Link href="/owner" className="hover:text-white transition-colors">
              Platform Owner Control Center
            </Link>
          </div>
        </div>
      </footer>

      {videoModalCampaign && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                {videoModalCampaign.title} — Campaign Media
              </h3>
              <button
                type="button"
                onClick={() => setVideoModalCampaign(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-video bg-slate-950 rounded-lg overflow-hidden flex items-center justify-center">
              {videoModalCampaign.videoUrl?.endsWith('.mp4') ? (
                <video
                  src={videoModalCampaign.videoUrl}
                  controls
                  className="w-full h-full object-contain"
                />
              ) : (
                <iframe
                  src={videoModalCampaign.videoUrl}
                  title={videoModalCampaign.title}
                  className="w-full h-full"
                  allowFullScreen
                />
              )}
            </div>
          </div>
        </div>
      )}

      {checkoutState.open && (
        <DonationCheckoutModal
          university={university}
          campaigns={campaigns}
          peerPages={peerPages}
          matchingPools={matchingPools}
          initialCampaignId={checkoutState.campaignId}
          initialPeerPageId={checkoutState.peerPageId}
          initialReferralSource={checkoutState.referralSource}
          onClose={() => setCheckoutState({ open: false })}
          onGiftCompleted={(donation, savedToCloud) => {
            if (!savedToCloud) {
              setLocalDonations((prev) => [donation, ...prev]);
            }
            setCheckoutState({ open: false });
            setActiveReceipt(donation);
          }}
        />
      )}

      {peerModalOpen && (
        <PeerFundraiserModal
          university={university}
          campaigns={campaigns}
          onClose={() => setPeerModalOpen(false)}
          onCreated={(page) => {
            setLocalPeerPages((prev) => [page, ...prev]);
            setPeerModalOpen(false);
          }}
        />
      )}

      {activeReceipt && (
        <TaxReceiptModal
          donation={activeReceipt}
          university={university}
          campaign={campaigns.find((c) => c.id === activeReceipt.campaignId)}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
