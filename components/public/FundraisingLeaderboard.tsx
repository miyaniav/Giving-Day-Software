'use client';

import React, { useState, useMemo } from 'react';
import { Trophy, Users, Flame, ArrowUpRight } from 'lucide-react';
import { formatCurrencyAmount, formatUsdCompact } from '@/lib/currencies';
import type { Campaign, DonationRecord, PeerPage, UniversityTenant } from '@/lib/types';

interface FundraisingLeaderboardProps {
  university: UniversityTenant;
  campaigns: Campaign[];
  peerPages: PeerPage[];
  donations: DonationRecord[];
  onDonateCampaign: (campaignId: string) => void;
  onDonatePeer: (campaignId: string, peerPageId: string) => void;
}

export function FundraisingLeaderboard({
  university,
  campaigns,
  peerPages,
  donations,
  onDonateCampaign,
  onDonatePeer,
}: FundraisingLeaderboardProps) {
  const [activeTab, setActiveTab] = useState<'campaigns' | 'departments' | 'ambassadors' | 'gifts'>(
    'campaigns'
  );
  const [sortBy, setSortBy] = useState<'raised' | 'donors' | 'percent'>('raised');

  const topCampaigns = useMemo(() => {
    return [...campaigns]
      .map((c) => ({
        ...c,
        progressPct: Math.min(100, Math.round((c.raisedUsd / Math.max(1, c.goalUsd)) * 100)),
      }))
      .sort((a, b) => {
        if (sortBy === 'donors') return b.donorCount - a.donorCount;
        if (sortBy === 'percent') return b.progressPct - a.progressPct;
        return b.raisedUsd - a.raisedUsd;
      });
  }, [campaigns, sortBy]);

  const departmentStandings = useMemo(() => {
    const deptMap = new Map<
      string,
      { department: string; raisedUsd: number; goalUsd: number; donorCount: number; campaignCount: number }
    >();

    for (const c of campaigns) {
      const existing = deptMap.get(c.schoolOrUnit) || {
        department: c.schoolOrUnit,
        raisedUsd: 0,
        goalUsd: 0,
        donorCount: 0,
        campaignCount: 0,
      };
      existing.raisedUsd += c.raisedUsd;
      existing.goalUsd += c.goalUsd;
      existing.donorCount += c.donorCount;
      existing.campaignCount += 1;
      deptMap.set(c.schoolOrUnit, existing);
    }

    return Array.from(deptMap.values())
      .map((d) => ({
        ...d,
        progressPct: Math.min(100, Math.round((d.raisedUsd / Math.max(1, d.goalUsd)) * 100)),
      }))
      .sort((a, b) => b.raisedUsd - a.raisedUsd);
  }, [campaigns]);

  const sortedPeers = useMemo(
    () => [...peerPages].sort((a, b) => b.raisedUsd - a.raisedUsd),
    [peerPages]
  );

  const aggregateStats = useMemo(() => {
    const totalRaised = campaigns.reduce((sum, c) => sum + c.raisedUsd, 0);
    const totalGoal = campaigns.reduce((sum, c) => sum + c.goalUsd, 0);
    const totalDonors = campaigns.reduce((sum, c) => sum + c.donorCount, 0);
    return {
      totalRaised,
      totalGoal,
      totalDonors,
      overallPct: Math.min(100, Math.round((totalRaised / Math.max(1, totalGoal)) * 100)),
    };
  }, [campaigns]);

  return (
    <section id="leaderboards" className="bg-white border-y border-slate-200 py-12">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {university.shortName} Real-Time Standings · Aggregated Across {campaigns.length} Funds
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
              Fundraising Leaderboard & Department Cup
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['campaigns', 'Top Campaigns'],
                  ['departments', 'Departments'],
                  ['ambassadors', 'Ambassadors'],
                  ['gifts', 'Live Gifts'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    activeTab === tab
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

        {/* Summary Thermometer Bar */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <Flame className="w-4 h-4 text-amber-600" />
              <span>
                {university.shortName} Cumulative Thermometer ·{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {formatUsdCompact(aggregateStats.totalRaised)}
                </strong>{' '}
                of {formatUsdCompact(aggregateStats.totalGoal)} ({aggregateStats.overallPct}%)
              </span>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                {aggregateStats.totalDonors.toLocaleString()} total donors
              </span>
              {activeTab === 'campaigns' && (
                <label className="inline-flex items-center gap-1.5 font-sans">
                  <span className="text-slate-500">Rank by:</span>
                  <select
                    aria-label="Sort leaderboard campaigns"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'raised' | 'donors' | 'percent')}
                    className="bg-white border border-slate-300 rounded px-2 py-1 text-xs font-medium text-slate-900"
                  >
                    <option value="raised">Amount Raised</option>
                    <option value="donors">Donor Count</option>
                    <option value="percent">% of Goal</option>
                  </select>
                </label>
              )}
            </div>
          </div>
          <div className="relative w-full h-3 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${aggregateStats.overallPct}%`,
                backgroundColor: university.primaryColor,
              }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-1.5 tabular-nums">
            <span>0%</span>
            <span>25% Milestone</span>
            <span>50% Halfway</span>
            <span>75% Challenge</span>
            <span>100% Goal</span>
          </div>
        </div>

        {/* Leaderboard Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
          {activeTab === 'campaigns' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4 w-16">Rank</th>
                    <th className="py-3 px-4">Campaign & Department</th>
                    <th className="py-3 px-4 text-right">Donors</th>
                    <th className="py-3 px-4 min-w-[200px]">Progress</th>
                    <th className="py-3 px-4 text-right">Raised / Goal</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {topCampaigns.map((c, idx) => (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          {idx === 0 && <Trophy className="w-3.5 h-3.5 text-amber-500" />}
                          #{idx + 1}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-900">{c.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {c.schoolOrUnit}
                          {c.multiplierLabel ? ` · ${c.multiplierLabel}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {c.donorCount.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${c.progressPct}%`,
                                backgroundColor: university.primaryColor,
                              }}
                            />
                          </div>
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums w-10 text-right">
                            {c.progressPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {formatUsdCompact(c.raisedUsd)}
                        </span>
                        <span className="text-xs text-slate-400 ml-1">
                          / {formatUsdCompact(c.goalUsd)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDonateCampaign(c.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 hover:underline whitespace-nowrap"
                        >
                          Give
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'departments' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4 w-16">Rank</th>
                    <th className="py-3 px-4">Department / Center</th>
                    <th className="py-3 px-4 text-right">Funds</th>
                    <th className="py-3 px-4 text-right">Donors</th>
                    <th className="py-3 px-4 min-w-[200px]">Challenge Progress</th>
                    <th className="py-3 px-4 text-right">Total Raised</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {departmentStandings.map((dept, idx) => (
                    <tr key={dept.department} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-600 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-900">
                        {dept.department}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                        {dept.campaignCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {dept.donorCount.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${dept.progressPct}%`,
                                backgroundColor: university.primaryColor,
                              }}
                            />
                          </div>
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums w-10 text-right">
                            {dept.progressPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatUsdCompact(dept.raisedUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'ambassadors' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4 w-16">Rank</th>
                    <th className="py-3 px-4">Ambassador</th>
                    <th className="py-3 px-4">Chapter / Affiliation</th>
                    <th className="py-3 px-4 text-right">Supporters</th>
                    <th className="py-3 px-4 text-right">Raised</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {sortedPeers.map((p, idx) => (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-600 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-900">
                        {p.ambassadorName}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">{p.affiliation}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {p.donorCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatUsdCompact(p.raisedUsd)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDonatePeer(p.campaignId, p.id)}
                          className="text-xs font-semibold text-slate-900 hover:underline whitespace-nowrap"
                        >
                          Support
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'gifts' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Supporter</th>
                    <th className="py-3 px-4">Payment / Tribute</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4 text-right">Original Gift</th>
                    <th className="py-3 px-4 text-right">USD Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {donations.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-900">{d.publicDisplayName}</p>
                        <p className="text-xs text-slate-500">
                          {d.affiliation || university.shortName} ·{' '}
                          <span className="capitalize">{d.frequency.replace('_', ' ')}</span>
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        <span>
                          {d.paymentBrand || (d.paymentMethod ? d.paymentMethod.toUpperCase() : 'Card')}
                          {d.paymentLast4 ? ` •••• ${d.paymentLast4}` : ''}
                        </span>
                        {d.tributeType && d.tributeType !== 'none' && d.tributeHonoree && (
                          <p className="text-slate-500 mt-0.5">
                            In {d.tributeType} of {d.tributeHonoree}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-500 uppercase">
                        {d.referralSource || 'direct'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrencyAmount(d.donorAmount, d.donorCurrency)} ({d.donorCurrency})
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatUsdCompact(d.amountUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
