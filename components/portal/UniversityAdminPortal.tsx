'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  BarChart3,
  Building2,
  CalendarClock,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  HeartHandshake,
  Landmark,
  LayoutDashboard,
  Link2,
  Mail,
  Megaphone,
  MessageSquare,
  Plus,
  Send,
  Shield,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { PortalToolbar } from '@/components/PortalToolbar';
import { useFundGrid } from '@/components/FirebaseProvider';
import { formatCurrencyAmount, formatUsdCompact } from '@/lib/currencies';
import { getCampaignImage, type CampaignImageKey } from '@/lib/assets';
import { OnboardingWizardModal } from '@/components/portal/OnboardingWizardModal';
import { TaxReceiptModal } from '@/components/public/TaxReceiptModal';
import {
  PlaidBankConnectModal,
  type PlaidConnectedBank,
} from '@/components/PlaidBankConnectModal';
import type {
  Campaign,
  DonationRecord,
  MatchingPool,
  PaymentProcessor,
  ReminderLog,
  StaffRole,
  UniversityTenant,
} from '@/lib/types';

type AdminSection =
  | 'dashboard'
  | 'campaigns'
  | 'giving_day'
  | 'donors'
  | 'matching'
  | 'peer_to_peer'
  | 'processing'
  | 'integrations'
  | 'analytics'
  | 'users';

const NAV_ITEMS: { id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'University Dashboard', icon: LayoutDashboard },
  { id: 'campaigns', label: 'Campaign Management', icon: Megaphone },
  { id: 'giving_day', label: 'Giving Day Manager', icon: CalendarClock },
  { id: 'donors', label: 'Donor Management', icon: Users },
  { id: 'matching', label: 'Matching Gifts', icon: HeartHandshake },
  { id: 'peer_to_peer', label: 'Peer-to-Peer Fundraising', icon: Users },
  { id: 'processing', label: 'Donation Processing', icon: CreditCard },
  { id: 'integrations', label: 'CRM Integrations', icon: Link2 },
  { id: 'analytics', label: 'Analytics & Reporting', icon: BarChart3 },
  { id: 'users', label: 'User & Permissions', icon: Shield },
];

const DEPARTMENT_OPTIONS = [
  'Student Scholarships',
  'Brain Health Center',
  'Athletics',
  'Campus Infrastructure',
  'Research & Innovation',
  'Viterbi School of Engineering',
  'Dornsife College',
  'University Advancement',
];

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}

export function UniversityAdminPortal() {
  const {
    user,
    isPlatformOwner,
    staffRole,
    cloudSeeded,
    universities,
    activeUniId,
    campaigns,
    peerPages,
    matchingPools,
    donations,
    donorRecords,
    reminderLogs,
    integrations,
    members,
    signInWithGoogle,
    refreshPublicData,
    refreshProtectedData,
  } = useFundGrid();

  const university = useMemo(
    () => universities.find((u) => u.id === activeUniId) || universities[0],
    [universities, activeUniId]
  );

  const [section, setSection] = useState<AdminSection>('dashboard');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [localOnboarded, setLocalOnboarded] = useState<UniversityTenant | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<DonationRecord | null>(null);
  const [copiedPeerKey, setCopiedPeerKey] = useState<string | null>(null);

  // Live countdown tick for Giving Day Manager
  const [countdownLabel, setCountdownLabel] = useState('18h 42m 10s');
  useEffect(() => {
    const updateClock = () => {
      const target = new Date('2026-12-06T23:59:59Z').getTime();
      const diff = Math.max(0, target - Date.now());
      const hrs = Math.floor(diff / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setCountdownLabel(
        diff > 0
          ? `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`
          : '24h 00m Power Window Active'
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // No-Code Campaign Builder state
  const [newCampTitle, setNewCampTitle] = useState('');
  const [newCampSchool, setNewCampSchool] = useState('Student Scholarships');
  const [newCampGoal, setNewCampGoal] = useState('100000');
  const [newCampSummary, setNewCampSummary] = useState('');
  const [newCampImageKey, setNewCampImageKey] = useState<CampaignImageKey>('scholarships');
  const [newCampCustomImageUrl, setNewCampCustomImageUrl] = useState('');
  const [newCampVideoUrl, setNewCampVideoUrl] = useState('');
  const [newCampStartsAt, setNewCampStartsAt] = useState('2026-12-05');
  const [newCampEndsAt, setNewCampEndsAt] = useState('2026-12-31');
  const [newCampPublishMode, setNewCampPublishMode] = useState<'active' | 'scheduled'>('active');
  const [newCampIsGivingDay, setNewCampIsGivingDay] = useState(true);
  const [newCampPresets, setNewCampPresets] = useState('50, 150, 500, 1000');
  const [newCampCallout, setNewCampCallout] = useState('100% of gifts fund direct student impact.');
  const [newCampAllowTribute, setNewCampAllowTribute] = useState(true);
  const [newCampAllowPledge, setNewCampAllowPledge] = useState(true);

  // White-label customizer state
  const [brandPrimary, setBrandPrimary] = useState(university.primaryColor);
  const [brandAccent, setBrandAccent] = useState(university.accentColor);
  const [brandTagline, setBrandTagline] = useState(university.tagline || '');

  // University Merchant Settlement Controls
  const [merchantProcessor, setMerchantProcessor] = useState<PaymentProcessor>(
    university.paymentProcessor
  );
  const [merchantAccountId, setMerchantAccountId] = useState(
    university.merchantAccountId || `acct_${university.slug}_merchant`
  );
  const [settlementSchedule, setSettlementSchedule] = useState<'daily' | 'weekly' | 'monthly'>(
    university.settlementSchedule || 'daily'
  );
  const [plaidPayoutOpen, setPlaidPayoutOpen] = useState(false);
  const [localPayoutBank, setLocalPayoutBank] = useState<PlaidConnectedBank | null>(null);

  // Matching pool engine form
  const [matchSponsor, setMatchSponsor] = useState('');
  const [matchCampaignId, setMatchCampaignId] = useState(campaigns[0]?.id || '');
  const [matchType, setMatchType] = useState<'dollar_for_dollar' | 'percentage'>(
    'dollar_for_dollar'
  );
  const [matchRatio, setMatchRatio] = useState<'1:1' | '2:1' | '3:1' | '50%' | '100%' | '200%'>(
    '1:1'
  );
  const [matchDeptScope, setMatchDeptScope] = useState('All Departments');
  const [matchStart, setMatchStart] = useState('2026-12-05');
  const [matchEnd, setMatchEnd] = useState('2026-12-07');
  const [matchCap, setMatchCap] = useState('50000');

  // Automated Email & SMS Notification Center (Giving Day + Donor CRM)
  const [donorSearch, setDonorSearch] = useState('');
  const [localReminders, setLocalReminders] = useState<ReminderLog[]>([]);
  const [notifChannel, setNotifChannel] = useState<'email' | 'sms'>('sms');
  const [notifTemplate, setNotifTemplate] = useState<
    'giving_day_nudge' | 'sms_power_hour' | 'recurring_renewal' | 'tax_receipt'
  >('sms_power_hour');
  const [notifRecipient, setNotifRecipient] = useState('Giving Day Alumni Segment');
  const [notifSubject, setNotifSubject] = useState(
    'Power Hour Live: All gifts to Student Scholarships matched 2:1 for the next 60 mins!'
  );

  // Staff member invite
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffNewRole, setStaffNewRole] = useState<StaffRole>('development_officer');

  // Support ticket form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<
    'billing' | 'onboarding' | 'gateway' | 'crm_sync' | 'technical'
  >('technical');

  const notify = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 3500);
  };

  const canWriteCloud = Boolean(user && cloudSeeded);

  const totalRaised = useMemo(
    () => campaigns.reduce((acc, c) => acc + c.raisedUsd, 0),
    [campaigns]
  );
  const totalDonors = useMemo(
    () => campaigns.reduce((acc, c) => acc + c.donorCount, 0),
    [campaigns]
  );
  const totalNetUsd = useMemo(
    () => donations.reduce((acc, d) => acc + d.netUsd, 0),
    [donations]
  );

  const givingDayTotals = useMemo(() => {
    const gd = campaigns.filter((c) => c.isGivingDay);
    const raised = gd.reduce((acc, c) => acc + c.raisedUsd, 0);
    const goal = gd.reduce((acc, c) => acc + c.goalUsd, 0);
    const donors = gd.reduce((acc, c) => acc + c.donorCount, 0);
    const pct = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0;
    return { count: gd.length, raised, goal, donors, pct };
  }, [campaigns]);

  const departmentCompetition = useMemo(() => {
    const map = new Map<
      string,
      { department: string; raisedUsd: number; goalUsd: number; donorCount: number; funds: number }
    >();
    for (const c of campaigns) {
      const existing = map.get(c.schoolOrUnit) || {
        department: c.schoolOrUnit,
        raisedUsd: 0,
        goalUsd: 0,
        donorCount: 0,
        funds: 0,
      };
      existing.raisedUsd += c.raisedUsd;
      existing.goalUsd += c.goalUsd;
      existing.donorCount += c.donorCount;
      existing.funds += 1;
      map.set(c.schoolOrUnit, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.raisedUsd - a.raisedUsd);
  }, [campaigns]);

  const currencyBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    donations.forEach((d) => {
      map.set(d.donorCurrency, (map.get(d.donorCurrency) || 0) + d.amountUsd);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [donations]);

  const combinedReminders = useMemo(
    () => [...localReminders, ...reminderLogs],
    [localReminders, reminderLogs]
  );

  const filteredDonors = useMemo(() => {
    const q = donorSearch.trim().toLowerCase();
    if (!q) return donorRecords;
    return donorRecords.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        d.country.toLowerCase().includes(q)
    );
  }, [donorRecords, donorSearch]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCampTitle.trim().length < 3 || newCampSummary.trim().length < 10) {
      notify('Enter a campaign title and impact summary (10+ characters).');
      return;
    }
    const cleanImgUrl = newCampCustomImageUrl.trim();
    const cleanVideoUrl = newCampVideoUrl.trim();
    if (cleanImgUrl && !cleanImgUrl.startsWith('https://')) {
      notify('Custom photograph URL must start with https://');
      return;
    }
    if (cleanVideoUrl && !cleanVideoUrl.startsWith('https://')) {
      notify('Campaign video URL must start with https://');
      return;
    }

    const parsedPresets = newCampPresets
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
      .slice(0, 6);
    const donationPresets = parsedPresets.length > 0 ? parsedPresets : [50, 150, 500, 1000];

    const id = makeId('camp');
    const slug = newCampTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 72);

    if (!canWriteCloud) {
      notify('Sign in and initialize Cloud DB to persist new campaigns.');
      return;
    }

    try {
      const payload: Record<string, unknown> = {
        id,
        universityId: university.id,
        slug: slug || id,
        title: newCampTitle.trim().slice(0, 140),
        schoolOrUnit: newCampSchool.trim().slice(0, 100) || 'University Advancement',
        summary: newCampSummary.trim().slice(0, 600),
        goalUsd: Math.max(500, Number(newCampGoal) || 50000),
        raisedUsd: 0,
        donorCount: 0,
        isGivingDay: newCampIsGivingDay,
        multiplierLabel: newCampIsGivingDay ? 'Giving Day Priority' : 'Annual Fund',
        status: newCampPublishMode,
        startsAtIso: `${newCampStartsAt || '2026-12-05'}T00:00:00Z`,
        endsAtIso: `${newCampEndsAt || '2026-12-31'}T23:59:59Z`,
        imageKey: newCampImageKey,
        customImageUrl: cleanImgUrl.slice(0, 500),
        videoUrl: cleanVideoUrl.slice(0, 500),
        donationPresets,
        customCallout: newCampCallout.trim().slice(0, 200),
        allowTribute: newCampAllowTribute,
        allowPledge: newCampAllowPledge,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'universities', university.id, 'campaigns', id), payload);
      setNewCampTitle('');
      setNewCampSummary('');
      setNewCampCustomImageUrl('');
      setNewCampVideoUrl('');
      await refreshPublicData(university.id);
      notify(
        newCampPublishMode === 'active'
          ? 'Campaign published immediately to Public Portal.'
          : 'Campaign scheduled and saved to Cloud DB.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `universities/${university.id}/campaigns/${id}`);
    }
  };

  const handleSaveWhiteLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteCloud) {
      notify('Sign in and initialize Cloud DB to save branding.');
      return;
    }
    try {
      await updateDoc(doc(db, 'universities', university.id), {
        primaryColor: brandPrimary,
        accentColor: brandAccent,
        tagline: brandTagline.trim().slice(0, 200),
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData(university.id);
      notify('White-label branding updated across Public Portal.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${university.id}`);
    }
  };

  const handleSaveMerchantSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteCloud) {
      notify('Sign in and initialize Cloud DB to update merchant settlement settings.');
      return;
    }
    try {
      await updateDoc(doc(db, 'universities', university.id), {
        paymentProcessor: merchantProcessor,
        merchantAccountId: merchantAccountId.trim().slice(0, 64),
        settlementSchedule,
        processorConnected: true,
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData(university.id);
      notify('University merchant settlement settings saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${university.id}`);
    }
  };

  const handleUniversityPlaidConnected = async (bank: PlaidConnectedBank) => {
    setLocalPayoutBank(bank);
    setPlaidPayoutOpen(false);

    if (!canWriteCloud) {
      notify(
        `Preview payout bank linked: ${bank.institutionName} (•••• ${bank.accountMask}). Sign in and initialize Cloud DB to persist.`
      );
      return;
    }

    try {
      await updateDoc(doc(db, 'universities', university.id), {
        plaidConnected: true,
        plaidInstitutionName: bank.institutionName.slice(0, 100),
        plaidAccountName: bank.accountName.slice(0, 100),
        plaidAccountMask: bank.accountMask.slice(0, 8),
        plaidAccountSubtype: bank.accountSubtype.slice(0, 32),
        plaidItemId: bank.plaidItemId.slice(0, 128),
        plaidAccountId: bank.plaidAccountId.slice(0, 128),
        payoutRoutingLast4: bank.routingLast4.slice(0, 8),
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData(university.id);
      notify(
        `Receiving bank verified via Plaid: ${bank.institutionName} •••• ${bank.accountMask}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${university.id}`);
    }
  };

  const handleToggleCampaignStatus = async (c: Campaign) => {
    if (!canWriteCloud) {
      notify('Sign in and initialize Cloud DB to modify campaign status.');
      return;
    }
    const next = c.status === 'active' ? 'paused' : 'active';
    try {
      await updateDoc(doc(db, 'universities', university.id, 'campaigns', c.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData(university.id);
      notify(`${c.title} marked ${next}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${university.id}/campaigns/${c.id}`);
    }
  };

  const handleSendRetentionReminder = async (
    donorId: string,
    recipientName: string,
    templateType: 'recurring_renewal' | 'tax_receipt' | 'giving_day_nudge' | 'sms_power_hour',
    channel: 'email' | 'sms' = 'email',
    customSubject?: string
  ) => {
    const logId = makeId('rem');
    const subject =
      customSubject?.trim().slice(0, 180) ||
      (templateType === 'recurring_renewal'
        ? `Upcoming Recurring Gift Renewal — ${university.name}`
        : templateType === 'sms_power_hour'
          ? `SMS Alert: ${university.shortName} Power Hour 2:1 Match Live Now`
          : templateType === 'giving_day_nudge'
            ? `Join ${university.shortName} Giving Day — Matches Active Today`
            : `Copy of Your 501(c)(3) Tax Receipt — ${university.name}`);

    const entry: ReminderLog = {
      id: logId,
      universityId: university.id,
      donorRecordId: donorId,
      recipientName: recipientName.slice(0, 120),
      channel,
      templateType,
      subject,
      status: 'sent',
      createdAtIso: new Date().toISOString(),
    };

    if (!canWriteCloud) {
      setLocalReminders((prev) => [entry, ...prev]);
      notify(`${channel.toUpperCase()} notification queued in preview for ${recipientName}.`);
      return;
    }

    try {
      await setDoc(doc(db, 'universities', university.id, 'reminderLogs', logId), {
        id: logId,
        universityId: university.id,
        donorRecordId: donorId,
        recipientName: recipientName.slice(0, 120),
        channel,
        templateType,
        subject,
        status: 'sent',
        createdAt: serverTimestamp(),
      });
      await refreshProtectedData(university.id);
      notify(`Automated ${channel.toUpperCase()} notification logged for ${recipientName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `universities/${university.id}/reminderLogs/${logId}`);
    }
  };

  const handleDispatchGivingDayBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (notifSubject.trim().length < 3 || notifRecipient.trim().length < 2) {
      notify('Enter a valid recipient segment and notification message.');
      return;
    }
    await handleSendRetentionReminder(
      'broadcast-giving-day',
      notifRecipient.trim(),
      notifTemplate,
      notifChannel,
      notifSubject.trim()
    );
  };

  const handleCreateMatchingPool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (matchSponsor.trim().length < 2) {
      notify('Enter a matching sponsor or foundation name.');
      return;
    }
    const poolId = makeId('pool');
    const targetCamp = matchCampaignId || campaigns[0]?.id || '';
    if (!canWriteCloud || !targetCamp) {
      notify('Sign in and ensure a campaign exists in Cloud DB.');
      return;
    }

    const matchPercent =
      matchRatio === '50%'
        ? 50
        : matchRatio === '100%' || matchRatio === '1:1'
          ? 100
          : matchRatio === '200%' || matchRatio === '2:1'
            ? 200
            : 300;

    try {
      const payload: Omit<MatchingPool, 'createdAt' | 'updatedAt'> = {
        id: poolId,
        universityId: university.id,
        campaignId: targetCamp,
        sponsorName: matchSponsor.trim().slice(0, 120),
        ratioLabel: matchRatio,
        matchType,
        matchPercent,
        departmentScope: matchDeptScope,
        challengeStartIso: `${matchStart || '2026-12-05'}T00:00:00Z`,
        challengeEndIso: `${matchEnd || '2026-12-07'}T23:59:59Z`,
        poolCapUsd: Math.max(1000, Number(matchCap) || 25000),
        matchedUsd: 0,
        status: 'active',
      };
      await setDoc(doc(db, 'universities', university.id, 'matchingPools', poolId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMatchSponsor('');
      await refreshPublicData(university.id);
      notify('Matching challenge pool activated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `universities/${university.id}/matchingPools/${poolId}`);
    }
  };

  const handleToggleIntegration = async (id: string, currentConnected: boolean) => {
    if (!canWriteCloud) {
      notify('Sign in and initialize Cloud DB to manage CRM connectors.');
      return;
    }
    try {
      await updateDoc(doc(db, 'universities', university.id, 'integrations', id), {
        connected: !currentConnected,
        updatedAt: serverTimestamp(),
      });
      await refreshProtectedData(university.id);
      notify('CRM integration status updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `universities/${university.id}/integrations/${id}`);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffEmail.includes('@') || staffName.trim().length < 2) {
      notify('Provide valid staff name and email.');
      return;
    }
    if (!canWriteCloud) {
      notify('Sign in and initialize Cloud DB to assign staff permissions.');
      return;
    }
    const uid = `staff-${staffEmail.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`;
    try {
      await setDoc(doc(db, 'universities', university.id, 'members', uid), {
        uid,
        universityId: university.id,
        email: staffEmail.trim().slice(0, 200),
        displayName: staffName.trim().slice(0, 120),
        role: staffNewRole,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setStaffEmail('');
      setStaffName('');
      await refreshProtectedData(university.id);
      notify(`Assigned ${staffNewRole.replace('_', ' ')} permissions.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `universities/${university.id}/members/${uid}`);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ticketSubject.trim().length < 4) return;
    if (!canWriteCloud || !user) {
      notify('Sign in with Google to submit a support ticket to FundGrid.');
      return;
    }
    const tktId = makeId('tkt');
    try {
      await setDoc(doc(db, 'supportTickets', tktId), {
        id: tktId,
        universityId: university.id,
        universityName: university.name,
        createdByUid: user.uid,
        subject: ticketSubject.trim().slice(0, 160),
        category: ticketCategory,
        priority: 'medium',
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTicketSubject('');
      await refreshProtectedData(university.id);
      notify('Support request dispatched to Platform Owner.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `supportTickets/${tktId}`);
    }
  };

  const handleCopyPeerReferralUrl = async (peerId: string, source: string) => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://giving.fundgrid.com';
    const url = `${base}/?uni=${university.slug}&peer=${peerId}&src=${source}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      setCopiedPeerKey(`${peerId}-${source}`);
      setTimeout(() => setCopiedPeerKey(null), 1800);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ReceiptNumber',
      'Donor',
      'PaymentMethod',
      'PaymentBrand',
      'PaymentToken',
      'Currency',
      'DonorAmount',
      'UsdGross',
      'FeeUsd',
      'NetUsd',
      'Frequency',
      'PledgeInstallments',
      'TributeType',
      'TributeHonoree',
      'ReferralSource',
      'Date',
    ];
    const rows = donations.map((d) => [
      d.receiptNumber,
      `"${d.publicDisplayName.replace(/"/g, '""')}"`,
      d.paymentMethod || 'card',
      `"${(d.paymentBrand || 'Card').replace(/"/g, '""')}"`,
      d.paymentToken || 'tokenized',
      d.donorCurrency,
      d.donorAmount,
      d.amountUsd,
      d.feeUsd,
      d.netUsd,
      d.frequency,
      d.pledgeTotalInstallments || 1,
      d.tributeType || 'none',
      `"${(d.tributeHonoree || '').replace(/"/g, '""')}"`,
      d.referralSource || 'direct',
      d.createdAtIso,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${university.slug}-fundraising-ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 flex flex-col">
      <PortalToolbar currentPortal="portal" />

      <div className="flex-1 flex">
        {/* 260px Institutional Sidebar */}
        <aside className="w-[260px] shrink-0 bg-white border-r border-slate-200 hidden lg:flex flex-col justify-between p-4">
          <div>
            <div className="px-2 pb-4 mb-3 border-b border-slate-200">
              <p className="text-xs font-medium text-slate-500">University Administration</p>
              <p className="font-display text-lg font-semibold text-slate-900 truncate mt-0.5">
                {university.name}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {university.planId.toUpperCase()} ·{' '}
                {university.onboardingStatus.replace(/_/g, ' ')}
              </p>
            </div>

            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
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

          <div className="pt-4 border-t border-slate-200 space-y-2">
            <button
              type="button"
              onClick={() => setOnboardingOpen(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Onboard New University
            </button>
            <Link
              href={`/giving/${university.slug}`}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Public Site
            </Link>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Breadcrumb Header */}
          <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-slate-500">app.fundgrid.com</span>
              <span className="text-slate-300">/</span>
              <span className="font-medium text-slate-900">{university.shortName}</span>
              <span className="text-slate-300">/</span>
              <span className="text-slate-700">
                {NAV_ITEMS.find((n) => n.id === section)?.label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="lg:hidden">
                <select
                  aria-label="Select Admin Module"
                  value={section}
                  onChange={(e) => setSection(e.target.value as AdminSection)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {NAV_ITEMS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setOnboardingOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5" />
                Onboard University
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </header>

          {statusNotice && (
            <div className="mx-6 mt-4 px-4 py-2.5 text-xs font-medium bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg">
              {statusNotice}
            </div>
          )}

          {localOnboarded && (
            <div className="mx-6 mt-4 px-4 py-2.5 text-xs bg-blue-50 border border-blue-200 text-blue-900 rounded-lg">
              Preview workspace provisioned for <strong>{localOnboarded.name}</strong> (
              {localOnboarded.onboardingStatus.replace(/_/g, ' ')}). Sign in and initialize Cloud DB
              to persist permanently.
            </div>
          )}

          {!user && (
            <div className="mx-6 mt-4 px-4 py-3 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Viewing <strong>{university.name}</strong> workspace preview. Sign in with Google to
                persist campaign edits, staff roles, and matching pools.
              </p>
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
              >
                Sign in with Google
              </button>
            </div>
          )}

          <main className="p-6 space-y-6 max-w-[1200px]">
            {/* Module 1: University Dashboard */}
            {section === 'dashboard' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Gross Fundraising Volume</p>
                    <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {formatUsdCompact(totalRaised)}
                    </p>
                    <p className="text-xs text-emerald-700 mt-1">Active across {campaigns.length} funds</p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Verified Donors</p>
                    <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {totalDonors.toLocaleString()}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {peerPages.length} peer-to-peer ambassadors
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Sampled Ledger Net Settlement</p>
                    <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {formatUsdCompact(totalNetUsd)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Merchant: {university.merchantAccountId || university.paymentProcessor}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Role & Access Scope</p>
                    <p className="text-base font-semibold text-slate-900 mt-1 capitalize">
                      {isPlatformOwner
                        ? 'Platform Owner'
                        : staffRole
                          ? staffRole.replace('_', ' ')
                          : 'Guest Evaluator'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Seats: {university.activeUsers}/{university.maxUsers}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="text-sm font-semibold text-slate-900 mb-4">
                      Campaign Goal Attainment
                    </h3>
                    <div className="space-y-4">
                      {campaigns.map((c) => {
                        const pct = Math.min(100, Math.round((c.raisedUsd / c.goalUsd) * 100));
                        return (
                          <div key={c.id}>
                            <div className="flex items-center justify-between text-xs mb-1.5">
                              <span className="font-medium text-slate-800 truncate pr-4">
                                {c.title}
                              </span>
                              <span className="font-mono text-slate-600 tabular-nums shrink-0">
                                {formatUsdCompact(c.raisedUsd)} / {formatUsdCompact(c.goalUsd)} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: university.primaryColor,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="text-sm font-semibold text-slate-900 mb-4">
                      International Currency Mix (USD Equiv.)
                    </h3>
                    <div className="space-y-3">
                      {currencyBreakdown.map(([curr, amt]) => (
                        <div
                          key={curr}
                          className="flex items-center justify-between py-2 border-b border-slate-100 last:border-b-0 text-xs"
                        >
                          <span className="font-mono font-semibold text-slate-800">{curr}</span>
                          <span className="font-mono text-slate-700 tabular-nums">
                            {formatUsdCompact(amt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Module 2: No-Code Campaign Builder + White-Label Branding */}
            {section === 'campaigns' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-5">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">
                        University Campaigns & Performance
                      </h3>
                      <span className="text-xs text-slate-500">{campaigns.length} funds</span>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {campaigns.map((c) => {
                        const pct = Math.min(100, Math.round((c.raisedUsd / c.goalUsd) * 100));
                        const avgGift = c.donorCount > 0 ? c.raisedUsd / c.donorCount : 0;
                        return (
                          <div
                            key={c.id}
                            className="p-4 flex flex-wrap items-center justify-between gap-4"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-slate-900 truncate">{c.title}</p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {c.schoolOrUnit} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {formatUsdCompact(c.raisedUsd)} / {formatUsdCompact(c.goalUsd)} ({pct}%)
                                </span>{' '}
                                · {c.donorCount} donors · Avg {formatUsdCompact(avgGift)} ·{' '}
                                <strong className="capitalize text-slate-700">{c.status}</strong>
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Window: {(c.startsAtIso || '2026-12-01').slice(0, 10)} →{' '}
                                {c.endsAtIso.slice(0, 10)}
                                {c.videoUrl ? ' · Video attached' : ''}
                                {c.customImageUrl ? ' · Custom HTTPS photo' : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleCampaignStatus(c)}
                              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                            >
                              {c.status === 'active' ? 'Pause' : 'Publish Live'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* No-Code Campaign Builder */}
                  <form
                    onSubmit={handleCreateCampaign}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          No-Code Campaign & Page Builder
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Attach campus media, assign departments, customize presets, and publish or
                          schedule without engineering.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Campaign Title
                        </label>
                        <input
                          type="text"
                          value={newCampTitle}
                          onChange={(e) => setNewCampTitle(e.target.value)}
                          placeholder="e.g., First-Gen Engineering Scholars"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Department / College Assignment
                        </label>
                        <select
                          value={newCampSchool}
                          onChange={(e) => setNewCampSchool(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        >
                          {DEPARTMENT_OPTIONS.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Goal (USD)
                        </label>
                        <input
                          type="number"
                          min={500}
                          value={newCampGoal}
                          onChange={(e) => setNewCampGoal(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Start Date
                        </label>
                        <input
                          type="date"
                          value={newCampStartsAt}
                          onChange={(e) => setNewCampStartsAt(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          End Date
                        </label>
                        <input
                          type="date"
                          value={newCampEndsAt}
                          onChange={(e) => setNewCampEndsAt(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Campaign Impact Summary
                      </label>
                      <textarea
                        rows={2}
                        value={newCampSummary}
                        onChange={(e) => setNewCampSummary(e.target.value)}
                        placeholder="Describe how donations support students, faculty research, or facilities..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>

                    {/* Curated Gallery + Custom HTTPS Image & Video URL */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                      <p className="text-xs font-semibold text-slate-800">
                        Campaign Photography & Video Media
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                        <div className="relative aspect-[16/10] rounded-lg overflow-hidden border border-slate-200 bg-white">
                          {newCampCustomImageUrl.startsWith('https://') ? (
                            <img
                              src={newCampCustomImageUrl}
                              alt="Custom campaign preview"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Image
                              src={getCampaignImage(newCampImageKey)}
                              alt="Curated campus photo"
                              fill
                              referrerPolicy="no-referrer"
                              className="object-cover"
                            />
                          )}
                        </div>
                        <div className="sm:col-span-2 space-y-2">
                          <select
                            aria-label="Curated Campus Gallery"
                            value={newCampImageKey}
                            onChange={(e) =>
                              setNewCampImageKey(e.target.value as CampaignImageKey)
                            }
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="scholarships">Curated: Student Scholarships</option>
                            <option value="medical">Curated: Brain Health & Medical Lab</option>
                            <option value="engineering">Curated: Robotics & Engineering</option>
                            <option value="hero_usc">Curated: Historic Campus Commons</option>
                            <option value="lakeside">Curated: Lakeside Research Campus</option>
                          </select>
                          <input
                            type="url"
                            value={newCampCustomImageUrl}
                            onChange={(e) => setNewCampCustomImageUrl(e.target.value)}
                            placeholder="Optional external photo URL (https://...)"
                            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                          <input
                            type="url"
                            value={newCampVideoUrl}
                            onChange={(e) => setNewCampVideoUrl(e.target.value)}
                            placeholder="Optional campaign story video URL (https://...)"
                            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Donation Page Customization */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Custom Donation Presets (USD)
                        </label>
                        <input
                          type="text"
                          value={newCampPresets}
                          onChange={(e) => setNewCampPresets(e.target.value)}
                          placeholder="50, 150, 500, 1000"
                          className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Donation Page Callout Note
                        </label>
                        <input
                          type="text"
                          value={newCampCallout}
                          onChange={(e) => setNewCampCallout(e.target.value)}
                          placeholder="100% of gifts fund direct aid."
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newCampIsGivingDay}
                            onChange={(e) => setNewCampIsGivingDay(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Feature in Giving Day
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newCampAllowTribute}
                            onChange={(e) => setNewCampAllowTribute(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Enable Tributes
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newCampAllowPledge}
                            onChange={(e) => setNewCampAllowPledge(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Enable Pledges
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          aria-label="Publish Mode"
                          value={newCampPublishMode}
                          onChange={(e) =>
                            setNewCampPublishMode(e.target.value as 'active' | 'scheduled')
                          }
                          className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="active">Publish Immediately</option>
                          <option value="scheduled">Schedule for Start Date</option>
                        </select>
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
                        >
                          {newCampPublishMode === 'active' ? 'Publish Campaign' : 'Schedule Campaign'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>

                <form
                  onSubmit={handleSaveWhiteLabel}
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
                >
                  <h3 className="text-sm font-semibold text-slate-900">
                    White-Label Website Branding
                  </h3>
                  <p className="text-xs text-slate-500">
                    Changes propagate immediately to the public fundraising portal for{' '}
                    {university.shortName}.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Primary Brand Hex
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={brandPrimary}
                        onChange={(e) => setBrandPrimary(e.target.value)}
                        className="h-9 w-12 rounded border border-slate-300"
                      />
                      <input
                        type="text"
                        value={brandPrimary}
                        onChange={(e) => setBrandPrimary(e.target.value)}
                        className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Accent Hex
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={brandAccent}
                        onChange={(e) => setBrandAccent(e.target.value)}
                        className="h-9 w-12 rounded border border-slate-300"
                      />
                      <input
                        type="text"
                        value={brandAccent}
                        onChange={(e) => setBrandAccent(e.target.value)}
                        className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Public Hero Tagline
                    </label>
                    <input
                      type="text"
                      value={brandTagline}
                      onChange={(e) => setBrandTagline(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                  >
                    Save White-Label Theme
                  </button>
                </form>
              </div>
            )}

            {/* Module 3: Giving Day Manager + Live Thermometer + Email/SMS Dispatch */}
            {section === 'giving_day' && (
              <div className="space-y-6">
                {/* Live Giving Day Thermometer & Countdown */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        Giving Day Command Center & Live Thermometer
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Real-time Firestore listeners · Countdown:{' '}
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          {countdownLabel}
                        </span>
                      </p>
                    </div>
                    <Link
                      href={`/giving/${university.slug}`}
                      className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                    >
                      Open Live Public Giving Day
                    </Link>
                  </div>

                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                      <div>
                        <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                          {formatUsdCompact(givingDayTotals.raised)}
                        </span>
                        <span className="text-xs text-slate-500 ml-2">
                          raised of {formatUsdCompact(givingDayTotals.goal)} Giving Day goal
                        </span>
                      </div>
                      <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                        {givingDayTotals.pct}% · {givingDayTotals.donors.toLocaleString()} donors ·{' '}
                        {givingDayTotals.count} featured funds
                      </span>
                    </div>
                    <div className="w-full h-3 bg-white border border-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${givingDayTotals.pct}%`,
                          backgroundColor: university.primaryColor,
                        }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {campaigns.map((c) => (
                      <div
                        key={c.id}
                        className="py-3.5 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <p className="text-sm font-medium text-slate-900">{c.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {c.schoolOrUnit} · Giving Day:{' '}
                            <strong>{c.isGivingDay ? 'Featured' : 'Standard'}</strong> · Challenge:{' '}
                            <strong>{c.multiplierLabel || 'None'}</strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!canWriteCloud) {
                              notify('Sign in and initialize Cloud DB to toggle Giving Day status.');
                              return;
                            }
                            await updateDoc(
                              doc(db, 'universities', university.id, 'campaigns', c.id),
                              {
                                isGivingDay: !c.isGivingDay,
                                updatedAt: serverTimestamp(),
                              }
                            );
                            await refreshPublicData(university.id);
                            notify(`Updated Giving Day flag for ${c.title}.`);
                          }}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          {c.isGivingDay ? 'Remove from Giving Day' : 'Feature on Giving Day'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Department Competition Leaderboard */}
                  <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">
                      Department Fundraising Competition
                    </h3>
                    <div className="divide-y divide-slate-200">
                      {departmentCompetition.map((dept, idx) => {
                        const pct =
                          dept.goalUsd > 0
                            ? Math.min(100, Math.round((dept.raisedUsd / dept.goalUsd) * 100))
                            : 0;
                        return (
                          <div key={dept.department} className="py-3 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <p className="font-medium text-slate-900">
                                #{idx + 1} {dept.department}
                              </p>
                              <p className="text-slate-500 mt-0.5">
                                {dept.donorCount.toLocaleString()} donors · {dept.funds} campaign(s)
                              </p>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              <p className="font-semibold text-slate-900">
                                {formatUsdCompact(dept.raisedUsd)}
                              </p>
                              <p className="text-slate-500">{pct}% of goal</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Automated Email & SMS Notification Center */}
                  <form
                    onSubmit={handleDispatchGivingDayBroadcast}
                    className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Automated Email & SMS Notifications
                      </h3>
                      <span className="text-xs text-slate-500">Power Hour & Retention</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Delivery Channel
                        </label>
                        <select
                          value={notifChannel}
                          onChange={(e) => setNotifChannel(e.target.value as 'email' | 'sms')}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="sms">SMS Text Alert</option>
                          <option value="email">Email Campaign</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Automation Trigger
                        </label>
                        <select
                          value={notifTemplate}
                          onChange={(e) =>
                            setNotifTemplate(
                              e.target.value as
                                | 'giving_day_nudge'
                                | 'sms_power_hour'
                                | 'recurring_renewal'
                                | 'tax_receipt'
                            )
                          }
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="sms_power_hour">Power Hour Match Alert</option>
                          <option value="giving_day_nudge">Giving Day Nudge</option>
                          <option value="recurring_renewal">Recurring Renewal</option>
                          <option value="tax_receipt">Tax Receipt Copy</option>
                        </select>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={notifRecipient}
                      onChange={(e) => setNotifRecipient(e.target.value)}
                      placeholder="Recipient / Alumni Segment"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <textarea
                      rows={2}
                      value={notifSubject}
                      onChange={(e) => setNotifSubject(e.target.value)}
                      placeholder="Notification subject or SMS body..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                    >
                      {notifChannel === 'sms' ? (
                        <MessageSquare className="w-3.5 h-3.5" />
                      ) : (
                        <Mail className="w-3.5 h-3.5" />
                      )}
                      Dispatch {notifChannel.toUpperCase()} Notification
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Module 4: Donor Management & Automated Email/SMS Reminders */}
            {section === 'donors' && (
              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Donor CRM & Recurring / Pledge Retention
                    </h3>
                    <input
                      type="search"
                      value={donorSearch}
                      onChange={(e) => setDonorSearch(e.target.value)}
                      placeholder="Search donor name, email, country..."
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64"
                    />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">Donor</th>
                          <th className="py-3 px-4">Country / Currency</th>
                          <th className="py-3 px-4">Schedule</th>
                          <th className="py-3 px-4">Retention Status</th>
                          <th className="py-3 px-4 text-right">Lifetime USD</th>
                          <th className="py-3 px-4 text-right">Automation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {filteredDonors.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-50">
                            <td className="py-3 px-4">
                              <p className="font-medium text-slate-900">{d.fullName}</p>
                              <p className="text-xs text-slate-500">{d.email}</p>
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">
                              {d.country} · {d.preferredCurrency}
                            </td>
                            <td className="py-3 px-4 text-xs capitalize text-slate-700">
                              {d.recurringFrequency}
                            </td>
                            <td className="py-3 px-4 text-xs font-medium">
                              <span
                                className={
                                  d.retentionStatus === 'reminder_due'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }
                              >
                                {d.retentionStatus.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                              {formatUsdCompact(d.totalGivenUsd)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSendRetentionReminder(
                                      d.id,
                                      d.fullName,
                                      d.recurringFrequency === 'none'
                                        ? 'tax_receipt'
                                        : 'recurring_renewal',
                                      'email'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                  Email
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSendRetentionReminder(
                                      d.id,
                                      d.fullName,
                                      'sms_power_hour',
                                      'sms'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  SMS
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 mb-3">
                    Automated Email & SMS Notification Log
                  </h3>
                  <div className="divide-y divide-slate-200">
                    {combinedReminders.map((log) => (
                      <div
                        key={log.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{log.subject}</p>
                          <p className="text-slate-500 mt-0.5">
                            Channel: <strong className="uppercase">{log.channel || 'email'}</strong>{' '}
                            · To: {log.recipientName} · Trigger:{' '}
                            {log.templateType.replace(/_/g, ' ')}
                          </p>
                        </div>
                        <span className="font-mono text-emerald-700 font-medium capitalize">
                          {log.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Module 5: Multi-Sponsor Matching Gift Engine */}
            {section === 'matching' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Active Matching Challenges ({matchingPools.length})
                    </h3>
                    <span className="text-xs text-slate-500">Multi-sponsor & scoped pools</span>
                  </div>
                  <div className="space-y-4">
                    {matchingPools.map((pool) => {
                      const pct = Math.min(
                        100,
                        Math.round((pool.matchedUsd / pool.poolCapUsd) * 100)
                      );
                      const campTitle =
                        campaigns.find((c) => c.id === pool.campaignId)?.title || pool.campaignId;
                      return (
                        <div key={pool.id} className="p-4 border border-slate-200 rounded-lg">
                          <div className="flex items-center justify-between text-sm gap-2">
                            <span className="font-medium text-slate-900">{pool.sponsorName}</span>
                            <span className="font-mono text-xs font-semibold text-slate-700 shrink-0">
                              {pool.ratioLabel} ({pool.matchType === 'percentage' ? 'Percentage' : 'Dollar Match'}) · {pool.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Campaign: {campTitle} · Scope: {pool.departmentScope || 'All Departments'}
                            {pool.challengeEndIso ? ` · Ends ${pool.challengeEndIso.slice(0, 10)}` : ''}
                          </p>
                          <div className="flex items-center justify-between text-xs font-mono text-slate-500 mt-2 mb-1.5 tabular-nums">
                            <span>Matched: {formatUsdCompact(pool.matchedUsd)}</span>
                            <span>Cap: {formatUsdCompact(pool.poolCapUsd)}</span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <form
                  onSubmit={handleCreateMatchingPool}
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
                >
                  <h3 className="text-sm font-semibold text-slate-900">
                    Configure Matching Gift Challenge
                  </h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Matching Sponsor / Foundation
                    </label>
                    <input
                      type="text"
                      value={matchSponsor}
                      onChange={(e) => setMatchSponsor(e.target.value)}
                      placeholder="e.g., Qualcomm Foundation"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Campaign (supports multiple sponsors)
                    </label>
                    <select
                      value={matchCampaignId}
                      onChange={(e) => setMatchCampaignId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      {campaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Match Structure
                      </label>
                      <select
                        value={matchType}
                        onChange={(e) => {
                          const next = e.target.value as 'dollar_for_dollar' | 'percentage';
                          setMatchType(next);
                          setMatchRatio(next === 'percentage' ? '50%' : '1:1');
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="dollar_for_dollar">Dollar-for-Dollar</option>
                        <option value="percentage">Percentage Match</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Ratio / Rate
                      </label>
                      <select
                        value={matchRatio}
                        onChange={(e) =>
                          setMatchRatio(
                            e.target.value as '1:1' | '2:1' | '3:1' | '50%' | '100%' | '200%'
                          )
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        {matchType === 'dollar_for_dollar' ? (
                          <>
                            <option value="1:1">1:1 Dollar Match</option>
                            <option value="2:1">2:1 Double Match</option>
                            <option value="3:1">3:1 Triple Match</option>
                          </>
                        ) : (
                          <>
                            <option value="50%">50% Match</option>
                            <option value="100%">100% Match</option>
                            <option value="200%">200% Match</option>
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Department Scope
                      </label>
                      <select
                        value={matchDeptScope}
                        onChange={(e) => setMatchDeptScope(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="All Departments">All Departments</option>
                        {DEPARTMENT_OPTIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Maximum Cap (USD)
                      </label>
                      <input
                        type="number"
                        min={1000}
                        value={matchCap}
                        onChange={(e) => setMatchCap(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Challenge Start
                      </label>
                      <input
                        type="date"
                        value={matchStart}
                        onChange={(e) => setMatchStart(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Challenge End
                      </label>
                      <input
                        type="date"
                        value={matchEnd}
                        onChange={(e) => setMatchEnd(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                  >
                    Activate Match Challenge
                  </button>
                </form>
              </div>
            )}

            {/* Module 6: Peer-to-Peer Fundraising & Referral Source Attribution */}
            {section === 'peer_to_peer' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Peer-to-Peer Ambassadors & Referral Attribution
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Track raised, donors, visits, and channel-tagged referral URLs.
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">{peerPages.length} active pages</span>
                </div>
                <div className="divide-y divide-slate-200">
                  {peerPages.map((p) => {
                    const pct = Math.min(100, Math.round((p.raisedUsd / p.goalUsd) * 100));
                    const peerGifts = donations.filter((d) => d.peerPageId === p.id);
                    const sources = peerGifts.reduce(
                      (acc, d) => {
                        const s = d.referralSource || 'direct';
                        acc[s] = (acc[s] || 0) + 1;
                        return acc;
                      },
                      {} as Record<string, number>
                    );
                    return (
                      <div
                        key={p.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-4 text-sm"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{p.ambassadorName}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {p.affiliation} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatUsdCompact(p.raisedUsd)} / {formatUsdCompact(p.goalUsd)} ({pct}%)
                            </span>{' '}
                            · {p.donorCount} donors · {p.referralVisits ?? p.donorCount * 6} referral
                            visits
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 mt-1">
                            Sources:{' '}
                            {Object.keys(sources).length > 0
                              ? Object.entries(sources)
                                  .map(([k, v]) => `${k.toUpperCase()} (${v})`)
                                  .join(' · ')
                              : 'DIRECT'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(['linkedin', 'email', 'x'] as const).map((src) => {
                            const isCopied = copiedPeerKey === `${p.id}-${src}`;
                            return (
                              <button
                                key={src}
                                type="button"
                                onClick={() => handleCopyPeerReferralUrl(p.id, src)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-50"
                              >
                                {isCopied ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                {src.toUpperCase()} URL
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Module 7: Donation Processing, Plaid Receiving Bank, Merchant Controls & Pledge Ledger */}
            {section === 'processing' && (
              <div className="space-y-6">
                {/* Plaid Receiving Bank Account for Incoming University Payouts */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Landmark className="w-4 h-4 text-slate-700" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        University Receiving Bank Account (Plaid Direct Deposit)
                      </h3>
                    </div>
                    {(localPayoutBank || university.plaidConnected) ? (
                      <p className="text-xs text-slate-600">
                        <strong className="text-slate-900">
                          {localPayoutBank?.institutionName || university.plaidInstitutionName}
                        </strong>{' '}
                        · {localPayoutBank?.accountName || university.plaidAccountName} (
                        <span className="font-mono">
                          {localPayoutBank?.accountSubtype || university.plaidAccountSubtype || 'checking'}{' '}
                          •••• {localPayoutBank?.accountMask || university.plaidAccountMask}
                        </span>
                        ) · Routing{' '}
                        <span className="font-mono">
                          •••• {localPayoutBank?.routingLast4 || university.payoutRoutingLast4 || '0021'}
                        </span>{' '}
                        · <span className="text-emerald-700 font-medium">Plaid Verified</span>
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Connect {university.shortName}&apos;s treasury checking account via Plaid to
                        receive direct payouts from incoming card, ACH, and digital wallet gifts.
                      </p>
                    )}
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Incoming Net Ready/Settled: {formatUsdCompact(totalNetUsd)} · Cadence:{' '}
                      {settlementSchedule}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPlaidPayoutOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Landmark className="w-3.5 h-3.5" />
                    {localPayoutBank || university.plaidConnected
                      ? 'Update Receiving Bank via Plaid'
                      : 'Connect Receiving Bank via Plaid'}
                  </button>
                </div>

                <form
                  onSubmit={handleSaveMerchantSettings}
                  className="bg-white border border-slate-200 rounded-xl p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        University Merchant Account & Settlement Control
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {university.shortName} retains direct custody of its PCI-tokenized merchant
                        processor and settlement schedule.
                      </p>
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                    >
                      Save Merchant Configuration
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tokenized Gateway
                      </label>
                      <select
                        value={merchantProcessor}
                        onChange={(e) => setMerchantProcessor(e.target.value as PaymentProcessor)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="stripe_connect">Stripe Connect (Card / ACH / Wallets)</option>
                        <option value="adyen_global">Adyen Global Education</option>
                        <option value="paypal_enterprise">PayPal Braintree Enterprise</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Merchant Account ID
                      </label>
                      <input
                        type="text"
                        value={merchantAccountId}
                        onChange={(e) => setMerchantAccountId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Settlement Cadence
                      </label>
                      <select
                        value={settlementSchedule}
                        onChange={(e) =>
                          setSettlementSchedule(e.target.value as 'daily' | 'weekly' | 'monthly')
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="daily">Daily Direct Deposit</option>
                        <option value="weekly">Weekly Batch Settlement</option>
                        <option value="monthly">Monthly Treasury Sweep</option>
                      </select>
                    </div>
                  </div>
                </form>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Tokenized Multi-Currency Settlement & Pledge Ledger
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Settlement: {university.settlementCurrency} · Schedule: {settlementSchedule}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      Download Settlement CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">Receipt</th>
                          <th className="py-3 px-4">Donor & Tribute</th>
                          <th className="py-3 px-4">Tokenized Method</th>
                          <th className="py-3 px-4">Schedule</th>
                          <th className="py-3 px-4 text-right">Original</th>
                          <th className="py-3 px-4 text-right">Net USD</th>
                          <th className="py-3 px-4 text-right">Receipt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {donations.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-50">
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                              {d.receiptNumber}
                            </td>
                            <td className="py-3 px-4 text-slate-800">
                              <p>{d.publicDisplayName}</p>
                              {d.tributeType && d.tributeType !== 'none' && d.tributeHonoree && (
                                <p className="text-[11px] text-slate-500">
                                  In {d.tributeType} of {d.tributeHonoree}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-700 font-mono">
                              {d.paymentBrand || d.paymentMethod || 'Card'}
                              {d.paymentLast4 ? ` •••• ${d.paymentLast4}` : ''}
                              {d.plaidVerified ? ' · Plaid' : ''}
                            </td>
                            <td className="py-3 px-4 text-slate-600 capitalize">
                              {d.frequency === 'pledge'
                                ? `Pledge (${d.pledgeTotalInstallments || 4}x)`
                                : d.frequency.replace('_', ' ')}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">
                              {formatCurrencyAmount(d.donorAmount, d.donorCurrency)} ({d.donorCurrency})
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatUsdCompact(d.netUsd)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setReceiptPreview(d)}
                                className="text-blue-700 font-medium hover:underline"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Module 8: CRM Integrations */}
            {section === 'integrations' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {integrations.map((integ) => (
                  <div
                    key={integ.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {integ.displayName}
                        </h3>
                        <span
                          className={`text-xs font-medium ${
                            integ.connected ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {integ.connected ? 'Connected' : 'Disconnected'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                        Cadence: {integ.syncMode} · {integ.recordsSynced.toLocaleString()} records
                        synced
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleIntegration(integ.id, integ.connected)}
                      className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 w-fit"
                    >
                      {integ.connected ? 'Pause Sync' : 'Connect Integration'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Module 9: Analytics & Reporting */}
            {section === 'analytics' && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Advancement Analytics & Export
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Real-time retention, recurring/pledge conversion, tokenized methods, and
                      referral channel attribution.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Full CSV Report
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-xs text-slate-500">Recurring & Pledge Share</p>
                    <p className="font-mono text-xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {Math.round(
                        (donations.filter((d) => d.frequency !== 'one_time').length /
                          Math.max(1, donations.length)) *
                          100
                      )}
                      %
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-xs text-slate-500">Donor Fee Coverage Rate</p>
                    <p className="font-mono text-xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {Math.round(
                        (donations.filter((d) => d.feeCovered).length /
                          Math.max(1, donations.length)) *
                          100
                      )}
                      %
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-xs text-slate-500">ACH & Digital Wallets</p>
                    <p className="font-mono text-xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {Math.round(
                        (donations.filter(
                          (d) => d.paymentMethod === 'ach' || d.paymentMethod === 'wallet'
                        ).length /
                          Math.max(1, donations.length)) *
                          100
                      )}
                      %
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                    <p className="text-xs text-slate-500">Peer-Attributed Gifts</p>
                    <p className="font-mono text-xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {donations.filter((d) => Boolean(d.peerPageId)).length}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Module 10: User & Permission Management + Support Ticket */}
            {section === 'users' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">
                      University Staff RBAC Roster ({members.length})
                    </h3>
                    {members.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Sign in as University Admin or Platform Owner to view and edit staff
                        assignments.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {members.map((m) => (
                          <div
                            key={m.uid}
                            className="py-3 flex items-center justify-between text-xs"
                          >
                            <div>
                              <p className="font-medium text-slate-900">{m.displayName}</p>
                              <p className="text-slate-500">{m.email}</p>
                            </div>
                            <span className="font-mono text-slate-700 capitalize">
                              {m.role.replace('_', ' ')} · {m.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={handleAddStaff}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                  >
                    <h3 className="text-sm font-semibold text-slate-900">
                      Assign Staff Role
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="Staff Name"
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <input
                        type="email"
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="staff@university.edu"
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <select
                        value={staffNewRole}
                        onChange={(e) => setStaffNewRole(e.target.value as StaffRole)}
                        className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="university_admin">University Admin</option>
                        <option value="development_officer">Development Officer</option>
                        <option value="campaign_manager">Campaign Manager</option>
                        <option value="finance_personnel">Finance Personnel</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg"
                    >
                      Grant Role Access
                    </button>
                  </form>
                </div>

                <form
                  onSubmit={handleSubmitTicket}
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
                >
                  <h3 className="text-sm font-semibold text-slate-900">
                    Contact FundGrid Support
                  </h3>
                  <p className="text-xs text-slate-500">
                    Submit billing, gateway, CRM sync, or enterprise onboarding requests directly to
                    the Platform Owner queue.
                  </p>
                  <select
                    value={ticketCategory}
                    onChange={(e) =>
                      setTicketCategory(
                        e.target.value as
                          | 'billing'
                          | 'onboarding'
                          | 'gateway'
                          | 'crm_sync'
                          | 'technical'
                      )
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="technical">Technical Support</option>
                    <option value="gateway">Payment Gateway</option>
                    <option value="crm_sync">CRM Integration</option>
                    <option value="billing">Subscription & Billing</option>
                    <option value="onboarding">Enterprise Onboarding</option>
                  </select>
                  <input
                    type="text"
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="Describe your request..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Submit Support Request
                  </button>
                </form>
              </div>
            )}
          </main>
        </div>
      </div>

      {onboardingOpen && (
        <OnboardingWizardModal
          onClose={() => setOnboardingOpen(false)}
          onOnboarded={(uni) => {
            setLocalOnboarded(uni);
            setOnboardingOpen(false);
          }}
        />
      )}

      {receiptPreview && (
        <TaxReceiptModal
          donation={receiptPreview}
          university={university}
          campaign={campaigns.find((c) => c.id === receiptPreview.campaignId)}
          onClose={() => setReceiptPreview(null)}
        />
      )}

      {plaidPayoutOpen && (
        <PlaidBankConnectModal
          scope="university_payout"
          universityId={university.id}
          universityName={university.name}
          onClose={() => setPlaidPayoutOpen(false)}
          onConnected={handleUniversityPlaidConnected}
        />
      )}
    </div>
  );
}
