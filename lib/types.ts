import type { SupportedCurrency } from '@/lib/currencies';
import type { CampaignImageKey } from '@/lib/assets';

export type StaffRole =
  | 'university_admin'
  | 'development_officer'
  | 'campaign_manager'
  | 'finance_personnel';

export type PlanId = 'starter' | 'growth' | 'enterprise';
export type BillingCycle = 'monthly' | 'annual';
export type OnboardingStatus = 'active' | 'pending_enterprise_approval' | 'onboarding' | 'suspended';
export type PaymentProcessor = 'stripe_connect' | 'adyen_global' | 'paypal_enterprise';
export type GiftFrequency = 'one_time' | 'monthly' | 'quarterly' | 'annual' | 'pledge';
export type PaymentMethodType = 'card' | 'ach' | 'wallet';
export type TributeType = 'none' | 'honor' | 'memory';
export type ReferralSource = 'direct' | 'email' | 'linkedin' | 'x' | 'qr_code';

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  audience: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  transactionFeePercent: number;
  maxUsers: number;
  maxCampaigns: number;
  storageLimitMb: number;
  enterpriseApprovalRequired: boolean;
}

export interface UniversityTenant {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  tagline?: string;
  ein: string;
  location?: string;
  primaryColor: string;
  accentColor: string;
  settlementCurrency: 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';
  planId: PlanId;
  billingCycle: BillingCycle;
  onboardingStatus: OnboardingStatus;
  paymentProcessor: PaymentProcessor;
  processorConnected: boolean;
  merchantAccountId?: string;
  settlementSchedule?: 'daily' | 'weekly' | 'monthly';
  plaidConnected?: boolean;
  plaidInstitutionName?: string;
  plaidAccountName?: string;
  plaidAccountMask?: string;
  plaidAccountSubtype?: string;
  plaidItemId?: string;
  plaidAccountId?: string;
  payoutRoutingLast4?: string;
  activeUsers: number;
  maxUsers: number;
  storageUsedMb: number;
  storageLimitMb: number;
  licenseRenewalDate: string;
  ownerUid: string;
}

export interface UniversityMember {
  uid: string;
  universityId: string;
  email: string;
  displayName: string;
  role: StaffRole;
  status: 'active' | 'invited' | 'revoked';
}

export interface Campaign {
  id: string;
  universityId: string;
  slug: string;
  title: string;
  schoolOrUnit: string;
  summary: string;
  goalUsd: number;
  raisedUsd: number;
  donorCount: number;
  isGivingDay: boolean;
  multiplierLabel?: string;
  status: 'active' | 'scheduled' | 'completed' | 'paused';
  startsAtIso?: string;
  endsAtIso: string;
  imageKey: CampaignImageKey;
  customImageUrl?: string;
  videoUrl?: string;
  donationPresets?: number[];
  customCallout?: string;
  allowTribute?: boolean;
  allowPledge?: boolean;
}

export interface PeerPage {
  id: string;
  universityId: string;
  campaignId: string;
  creatorUid: string;
  ambassadorName: string;
  affiliation: string;
  story: string;
  goalUsd: number;
  raisedUsd: number;
  donorCount: number;
  referralVisits?: number;
  status: 'active' | 'pending' | 'archived';
}

export interface MatchingPool {
  id: string;
  universityId: string;
  campaignId: string;
  sponsorName: string;
  ratioLabel: '1:1' | '2:1' | '3:1' | '50%' | '100%' | '200%';
  matchType?: 'dollar_for_dollar' | 'percentage';
  matchPercent?: number;
  departmentScope?: string;
  challengeStartIso?: string;
  challengeEndIso?: string;
  poolCapUsd: number;
  matchedUsd: number;
  status: 'active' | 'exhausted' | 'pending_verification';
}

export interface DonationRecord {
  id: string;
  universityId: string;
  campaignId: string;
  donorUid: string;
  publicDisplayName: string;
  affiliation?: string;
  donorCurrency: SupportedCurrency;
  donorAmount: number;
  fxRateToUsd: number;
  amountUsd: number;
  feeUsd: number;
  netUsd: number;
  feeCovered: boolean;
  frequency: GiftFrequency;
  paymentMethod?: PaymentMethodType;
  paymentToken?: string;
  paymentLast4?: string;
  paymentBrand?: string;
  plaidInstitutionName?: string;
  plaidVerified?: boolean;
  pledgeTotalInstallments?: number;
  pledgeInstallmentAmountUsd?: number;
  tributeType?: TributeType;
  tributeHonoree?: string;
  referralSource?: ReferralSource;
  peerPageId?: string;
  employerMatchName?: string;
  receiptNumber: string;
  createdAtIso: string;
}

export interface DonorCrmRecord {
  id: string;
  universityId: string;
  donorUid: string;
  fullName: string;
  email: string;
  country: string;
  preferredCurrency: SupportedCurrency;
  totalGivenUsd: number;
  giftCount: number;
  recurringFrequency: 'none' | 'monthly' | 'quarterly' | 'annual' | 'pledge';
  nextReminderDate?: string;
  lastReceiptNumber?: string;
  retentionStatus: 'healthy' | 'reminder_due' | 'paused';
}

export interface ReminderLog {
  id: string;
  universityId: string;
  donorRecordId: string;
  recipientName: string;
  channel?: 'email' | 'sms';
  templateType: 'recurring_renewal' | 'tax_receipt' | 'giving_day_nudge' | 'sms_power_hour';
  subject: string;
  status: 'sent' | 'scheduled';
  createdAtIso: string;
}

export interface CrmIntegration {
  id: string;
  universityId: string;
  provider: 'slate' | 'salesforce_edu' | 'blackbaud_renxt' | 'hubspot';
  displayName: string;
  connected: boolean;
  syncMode: 'realtime' | 'hourly' | 'daily';
  recordsSynced: number;
}

export interface SupportTicket {
  id: string;
  universityId: string;
  universityName: string;
  createdByUid: string;
  subject: string;
  category: 'billing' | 'onboarding' | 'gateway' | 'crm_sync' | 'technical';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved';
  resolutionNote?: string;
  createdAtIso: string;
}
