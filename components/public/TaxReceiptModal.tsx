'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, Printer, Download, Check, Share2, Copy, Mail } from 'lucide-react';
import { formatCurrencyAmount, formatUsdCompact } from '@/lib/currencies';
import type { Campaign, DonationRecord, UniversityTenant } from '@/lib/types';

interface TaxReceiptModalProps {
  donation: DonationRecord;
  university: UniversityTenant;
  campaign?: Campaign;
  onClose: () => void;
}

export function TaxReceiptModal({
  donation,
  university,
  campaign,
  onClose,
}: TaxReceiptModalProps) {
  const [copied, setCopied] = useState(false);

  const shareText = `I just supported ${campaign?.title || university.name} on FundGrid! Join me in making an impact today.`;
  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?uni=${university.slug}&ref=${donation.peerPageId || donation.receiptNumber}`
      : `https://giving.fundgrid.com/${university.slug}`;

  const methodSummary = `${donation.paymentBrand || donation.paymentMethod || 'Card'}${
    donation.paymentLast4 ? ` •••• ${donation.paymentLast4}` : ''
  }${donation.plaidVerified ? ` · Plaid Verified${donation.plaidInstitutionName ? ` (${donation.plaidInstitutionName})` : ''}` : ''}`;

  const pledgeSummary =
    donation.frequency === 'pledge'
      ? `Pledge (${donation.pledgeTotalInstallments || 4} installments of ${formatUsdCompact(
          donation.pledgeInstallmentAmountUsd || donation.amountUsd / 4
        )})`
      : donation.frequency.replace('_', ' ');

  const tributeSummary =
    donation.tributeType && donation.tributeType !== 'none' && donation.tributeHonoree
      ? `In ${donation.tributeType} of ${donation.tributeHonoree}`
      : null;

  const handleCopy = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadReceipt = () => {
    const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Tax Receipt ${donation.receiptNumber}</title>
<style>body{font-family:system-ui,sans-serif;max-width:680px;margin:40px auto;color:#0f172a;line-height:1.5;padding:24px;border:1px solid #cbd5e1}h1{font-size:22px;margin:0 0 8px}table{width:100%;border-collapse:collapse;margin:20px 0}td{padding:8px 0;border-bottom:1px solid #e2e8f0;font-size:14px}.label{color:#64748b}.val{text-align:right;font-family:monospace;font-weight:600}.note{font-size:12px;color:#475569;margin-top:24px;background:#f8fafc;padding:12px;border:1px solid #e2e8f0}</style>
</head>
<body>
<h1>${university.name} — Official 501(c)(3) Gift Receipt</h1>
<p>Receipt Number: <strong>${donation.receiptNumber}</strong> &middot; Federal EIN: <strong>${university.ein}</strong></p>
<table>
  <tr><td class="label">Donor</td><td class="val">${donation.publicDisplayName}</td></tr>
  <tr><td class="label">Designation</td><td class="val">${campaign?.title || university.name}</td></tr>
  <tr><td class="label">Gift Date</td><td class="val">${new Date(donation.createdAtIso).toLocaleDateString('en-US', { dateStyle: 'long' })}</td></tr>
  <tr><td class="label">Schedule</td><td class="val">${pledgeSummary}</td></tr>
  <tr><td class="label">Payment Method</td><td class="val">${methodSummary}</td></tr>
  ${tributeSummary ? `<tr><td class="label">Dedication</td><td class="val">${tributeSummary}</td></tr>` : ''}
  <tr><td class="label">Original Gift (${donation.donorCurrency})</td><td class="val">${formatCurrencyAmount(donation.donorAmount, donation.donorCurrency)}</td></tr>
  <tr><td class="label">Settlement Value (USD)</td><td class="val">${formatUsdCompact(donation.amountUsd)}</td></tr>
  <tr><td class="label">Tax-Deductible Amount</td><td class="val">${formatUsdCompact(donation.amountUsd)}</td></tr>
</table>
<div class="note">${university.name} is an exempt organization under Section 501(c)(3) of the Internal Revenue Code (EIN ${university.ein}). No goods or services were provided in exchange for this charitable contribution.</div>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Tax-Receipt-${donation.receiptNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openShareWindow = (platform: 'x' | 'linkedin' | 'facebook' | 'email') => {
    const encodedUrl = encodeURIComponent(shareUrl);
    const encodedText = encodeURIComponent(shareText);
    const target =
      platform === 'x'
        ? `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`
        : platform === 'linkedin'
          ? `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`
          : platform === 'facebook'
            ? `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`
            : `mailto:?subject=${encodeURIComponent(`Join me in supporting ${university.shortName}`)}&body=${encodedText}%20${encodedUrl}`;
    if (typeof window !== 'undefined') {
      window.location.assign(platform === 'email' ? target : shareUrl);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="print-only-receipt bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 sm:p-8 my-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5 mb-6">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Official 501(c)(3) Charitable Tax Receipt · EIN {university.ein}
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-900 mt-1">
              {university.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tax receipt"
            className="no-print p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <span className="text-xs text-slate-500 block">Receipt Number</span>
              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {donation.receiptNumber}
              </span>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 block">Tax-Deductible Amount</span>
              <span className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatUsdCompact(donation.amountUsd)}
              </span>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-6 pt-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Donor Recognition</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{donation.publicDisplayName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Fund Designation</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {campaign?.title || university.name}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Original Payment</dt>
              <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                {formatCurrencyAmount(donation.donorAmount, donation.donorCurrency)} (
                {donation.donorCurrency})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Tokenized Method</dt>
              <dd className="font-mono text-xs text-slate-800 mt-0.5">{methodSummary}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Gift Schedule</dt>
              <dd className="font-medium text-slate-900 capitalize mt-0.5">{pledgeSummary}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Processing Fee Coverage</dt>
              <dd className="font-mono text-slate-700 mt-0.5 tabular-nums">
                {donation.feeCovered
                  ? `Donor covered (${formatCurrencyAmount(donation.feeUsd, 'USD')})`
                  : `Standard nonprofit rate (${formatCurrencyAmount(donation.feeUsd, 'USD')})`}
              </dd>
            </div>
            {tributeSummary && (
              <div>
                <dt className="text-xs text-slate-500">Tribute / Memorial</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{tributeSummary}</dd>
              </div>
            )}
            {donation.employerMatchName && (
              <div>
                <dt className="text-xs text-slate-500">Employer Match Submitted</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{donation.employerMatchName}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-slate-500">Settlement Date</dt>
              <dd className="font-mono text-slate-700 mt-0.5 tabular-nums">
                {new Date(donation.createdAtIso).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed mb-6">
          {university.name} is a qualified tax-exempt educational institution under Internal Revenue
          Code Section 501(c)(3) (Federal Tax ID {university.ein}). No goods or services were
          provided in whole or partial consideration for this gift. Automated copy archived in your
          donor portal.
        </p>

        <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => typeof window !== 'undefined' && window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadReceipt}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download Receipt
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 mr-1 inline-flex items-center gap-1">
              <Share2 className="w-3.5 h-3.5" />
              Amplify:
            </span>
            <button
              type="button"
              onClick={() => openShareWindow('x')}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 whitespace-nowrap"
            >
              X / Post
            </button>
            <button
              type="button"
              onClick={() => openShareWindow('linkedin')}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 whitespace-nowrap"
            >
              LinkedIn
            </button>
            <button
              type="button"
              onClick={() => openShareWindow('email')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 whitespace-nowrap"
            >
              <Mail className="w-3 h-3" />
              Email
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 whitespace-nowrap"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
