# FundGrid Security Specification (Phase 0)

## 1. Core Data Invariants
1. **Tenant & Master Gate Isolation**: Every subcollection under `/universities/{uniId}` (`members`, `campaigns`, `peerPages`, `matchingPools`, `donations`, `donorRecords`, `reminderLogs`, `integrations`) enforces parent university existence (`exists(/databases/$(database)/documents/universities/$(uniId))`) and binds `incoming().universityId == uniId`.
2. **Role-Based Access Control (No Client Privilege Escalation)**:
   - Platform Owner privileges are verified exclusively via `platformAdmins/{uid}` or verified bootstrap email (`chris@inthewindav.com` with `email_verified == true`).
   - University Staff roles (`university_admin`, `development_officer`, `campaign_manager`, `finance_personnel`) are stored in `/universities/{uniId}/members/{uid}`, never on `/users/{uid}`, and cannot be self-escalated by unprivileged users.
3. **PII Isolation**:
   - Public Giving Day feeds read `/universities/{uniId}/donations` which stores only `publicDisplayName`, currency/amount, and receipt number—never email addresses or physical addresses.
   - `/universities/{uniId}/donorRecords` (containing `email`, `fullName`, `country`) and `/users/{uid}` restrict reads strictly to the matching `uid`, verified university staff of `uniId`, or the Platform Owner.
4. **Immutable Ownership & Temporal Integrity**:
   - `createdAt` must equal `request.time` on creation and cannot be altered on update. `updatedAt` must equal `request.time` on update.
   - `donorUid` on donations/donorRecords and `creatorUid` on peerPages must match `request.auth.uid` on creation (unless created by a verified Platform Owner or University Admin during seeding/entry) and remain immutable thereafter.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Shadow Role Escalation on User Profile**: Authenticated user attempts `setDoc('/users/' + uid, { ..., role: 'platform_owner' })` -> Denied by `keys().hasOnly(...)` in `isValidUser`.
2. **Email Spoofing Without Verification**: User with `email: 'chris@inthewindav.com'` and `email_verified: false` attempts admin write -> Denied by `isVerified()` check.
3. **Cross-Tenant Staff Write**: Staff member of `uniA` attempts to update `/universities/uniB/campaigns/c1` -> Denied because `isUniversityStaff('uniB')` is false.
4. **PII Scraping via List Query**: Non-staff donor attempts `getDocs(collection(db, 'universities/usc/donorRecords'))` without `where('donorUid', '==', uid)` -> Denied by `allow list` requiring `resource.data.donorUid == request.auth.uid` or `isUniversityStaff(uniId)`.
5. **ID Poisoning**: Attacker attempts `setDoc` with a 400-char document ID or invalid characters `../admin` -> Denied by `isValidId(id)` regex & size check.
6. **Shadow Ghost Field Injection on Donation**: Attacker submits `isVerified: true` or `adminOverride: true` inside donation payload -> Denied by `keys().hasOnly(...)` in `isValidDonation`.
7. **Timestamp Forgery**: Client sends `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()` -> Denied by `incoming().createdAt == request.time`.
8. **Negative or Zero Amount Donation**: Client submits `donorAmount: -500` or `amountUsd: 0` -> Denied by `data.donorAmount > 0 && data.amountUsd > 0`.
9. **Unauthorized Peer Page Hijack**: User A attempts to update User B's `/universities/usc/peerPages/p1` -> Denied because `existing().creatorUid != request.auth.uid`.
10. **Self-Approval of Enterprise University**: Newly onboarded university owner attempts to update `onboardingStatus: 'active'` on an enterprise plan without Platform Owner approval -> Denied on `universities` update `affectedKeys()` / tier check.
11. **Support Ticket Cross-Tenant Read**: User from `uniA` queries `/supportTickets` without scoping to `createdByUid == request.auth.uid` -> Denied by `allow list` `resource.data` check.
12. **Terminal State Mutation**: Non-admin user attempts to reopen a `resolved` support ticket or modify a `completed` campaign -> Denied by terminal state lock.
