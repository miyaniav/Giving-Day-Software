'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider, testFirestoreConnection } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import {
  SEED_CAMPAIGNS,
  SEED_DONATIONS,
  SEED_DONOR_RECORDS,
  SEED_INTEGRATIONS,
  SEED_MATCHING_POOLS,
  SEED_PEER_PAGES,
  SEED_PLANS,
  SEED_REMINDER_LOGS,
  SEED_TICKETS,
  SEED_UNIVERSITIES,
  seedFundGridDatabase,
} from '@/lib/seed-data';
import type {
  Campaign,
  CrmIntegration,
  DonationRecord,
  DonorCrmRecord,
  MatchingPool,
  PeerPage,
  ReminderLog,
  StaffRole,
  SubscriptionPlan,
  SupportTicket,
  UniversityMember,
  UniversityTenant,
} from '@/lib/types';

const BOOTSTRAP_OWNER_EMAIL = 'chris@inthewindav.com';

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  isPlatformOwner: boolean;
  staffRole: StaffRole | null;
  cloudConnected: boolean;
  cloudSeeded: boolean;
  loadingData: boolean;
  seeding: boolean;
  activeUniId: string;
  setActiveUniId: (uniId: string) => void;
  plans: SubscriptionPlan[];
  universities: UniversityTenant[];
  campaigns: Campaign[];
  peerPages: PeerPage[];
  matchingPools: MatchingPool[];
  donations: DonationRecord[];
  donorRecords: DonorCrmRecord[];
  reminderLogs: ReminderLog[];
  integrations: CrmIntegration[];
  members: UniversityMember[];
  supportTickets: SupportTicket[];
  signInWithGoogle: () => Promise<User | null>;
  signOut: () => Promise<void>;
  refreshPublicData: (targetUniId?: string) => Promise<void>;
  refreshProtectedData: (targetUniId?: string) => Promise<void>;
  initializeCloudData: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isPlatformOwner, setIsPlatformOwner] = useState(false);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [cloudConnected, setCloudConnected] = useState(true);
  const [cloudSeeded, setCloudSeeded] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [activeUniId, setActiveUniId] = useState<string>('usc');

  const [plans, setPlans] = useState<SubscriptionPlan[]>(SEED_PLANS);
  const [universities, setUniversities] = useState<UniversityTenant[]>(SEED_UNIVERSITIES);
  const [campaigns, setCampaigns] = useState<Campaign[]>(
    SEED_CAMPAIGNS.filter((c) => c.universityId === 'usc')
  );
  const [peerPages, setPeerPages] = useState<PeerPage[]>(
    SEED_PEER_PAGES.filter((p) => p.universityId === 'usc')
  );
  const [matchingPools, setMatchingPools] = useState<MatchingPool[]>(
    SEED_MATCHING_POOLS.filter((m) => m.universityId === 'usc')
  );
  const [donations, setDonations] = useState<DonationRecord[]>(
    SEED_DONATIONS.filter((d) => d.universityId === 'usc')
  );
  const [donorRecords, setDonorRecords] = useState<DonorCrmRecord[]>(
    SEED_DONOR_RECORDS.filter((r) => r.universityId === 'usc')
  );
  const [reminderLogs, setReminderLogs] = useState<ReminderLog[]>(
    SEED_REMINDER_LOGS.filter((l) => l.universityId === 'usc')
  );
  const [integrations, setIntegrations] = useState<CrmIntegration[]>(
    SEED_INTEGRATIONS.filter((i) => i.universityId === 'usc')
  );
  const [members, setMembers] = useState<UniversityMember[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>(SEED_TICKETS);

  const loadPublicData = useCallback(
    async (uniId: string) => {
      setLoadingData(true);
      try {
        const [plansSnap, unisSnap] = await Promise.all([
          getDocs(query(collection(db, 'subscriptionPlans'), limit(20))),
          getDocs(query(collection(db, 'universities'), limit(50))),
        ]);

        if (unisSnap.empty) {
          setCloudSeeded(false);
          setPlans(SEED_PLANS);
          setUniversities(SEED_UNIVERSITIES);
          setCampaigns(SEED_CAMPAIGNS.filter((c) => c.universityId === uniId));
          setPeerPages(SEED_PEER_PAGES.filter((p) => p.universityId === uniId));
          setMatchingPools(SEED_MATCHING_POOLS.filter((m) => m.universityId === uniId));
          setDonations(SEED_DONATIONS.filter((d) => d.universityId === uniId));
          setLoadingData(false);
          return;
        }

        setCloudSeeded(true);
        if (!plansSnap.empty) {
          setPlans(plansSnap.docs.map((d) => d.data() as SubscriptionPlan));
        }

        const loadedUnis = unisSnap.docs.map((d) => d.data() as UniversityTenant);
        setUniversities(loadedUnis);

        const effectiveUniId = loadedUnis.some((u) => u.id === uniId)
          ? uniId
          : loadedUnis[0]?.id || 'usc';

        const [campSnap, peerSnap, matchSnap, donSnap] = await Promise.all([
          getDocs(query(collection(db, 'universities', effectiveUniId, 'campaigns'), limit(50))),
          getDocs(query(collection(db, 'universities', effectiveUniId, 'peerPages'), limit(50))),
          getDocs(query(collection(db, 'universities', effectiveUniId, 'matchingPools'), limit(50))),
          getDocs(
            query(
              collection(db, 'universities', effectiveUniId, 'donations'),
              orderBy('createdAt', 'desc'),
              limit(50)
            )
          ),
        ]);

        setCampaigns(campSnap.docs.map((d) => d.data() as Campaign));
        setPeerPages(peerSnap.docs.map((d) => d.data() as PeerPage));
        setMatchingPools(matchSnap.docs.map((d) => d.data() as MatchingPool));
        setDonations(
          donSnap.docs.map((d) => {
            const raw = d.data();
            return {
              ...(raw as Omit<DonationRecord, 'createdAtIso'>),
              createdAtIso: timestampToIso(raw.createdAt),
            };
          })
        );
      } catch (error) {
        console.error('Public data load error:', error);
      } finally {
        setLoadingData(false);
      }
    },
    []
  );

  const loadProtectedData = useCallback(
    async (currentUser: User | null, uniId: string, seeded: boolean, ownerFlag: boolean) => {
      if (!currentUser || !seeded) {
        setDonorRecords(SEED_DONOR_RECORDS.filter((r) => r.universityId === uniId));
        setReminderLogs(SEED_REMINDER_LOGS.filter((l) => l.universityId === uniId));
        setIntegrations(SEED_INTEGRATIONS.filter((i) => i.universityId === uniId));
        setSupportTickets(SEED_TICKETS);
        setMembers([]);
        setStaffRole(null);
        return;
      }

      try {
        // Resolve staff membership on active university
        let detectedRole: StaffRole | null = null;
        try {
          const memberSnap = await getDoc(doc(db, 'universities', uniId, 'members', currentUser.uid));
          if (memberSnap.exists()) {
            const mData = memberSnap.data() as UniversityMember;
            if (mData.status === 'active') {
              detectedRole = mData.role;
            }
          }
        } catch {
          // non-member cannot read other members; expected
        }
        setStaffRole(detectedRole);

        const uniSnap = await getDoc(doc(db, 'universities', uniId));
        const isUniOwner = uniSnap.exists() && (uniSnap.data() as UniversityTenant).ownerUid === currentUser.uid;
        const hasStaffAccess = ownerFlag || isUniOwner || detectedRole !== null;

        if (hasStaffAccess) {
          const [donorsSnap, remSnap, intSnap, memSnap] = await Promise.all([
            getDocs(query(collection(db, 'universities', uniId, 'donorRecords'), limit(50))),
            getDocs(
              query(
                collection(db, 'universities', uniId, 'reminderLogs'),
                orderBy('createdAt', 'desc'),
                limit(50)
              )
            ),
            getDocs(query(collection(db, 'universities', uniId, 'integrations'), limit(20))),
            getDocs(query(collection(db, 'universities', uniId, 'members'), limit(50))),
          ]);

          setDonorRecords(donorsSnap.docs.map((d) => d.data() as DonorCrmRecord));
          setReminderLogs(
            remSnap.docs.map((d) => {
              const raw = d.data();
              return {
                ...(raw as Omit<ReminderLog, 'createdAtIso'>),
                createdAtIso: timestampToIso(raw.createdAt),
              };
            })
          );
          setIntegrations(intSnap.docs.map((d) => d.data() as CrmIntegration));
          setMembers(memSnap.docs.map((d) => d.data() as UniversityMember));
        } else {
          setDonorRecords([]);
          setReminderLogs([]);
          setIntegrations([]);
          setMembers([]);
        }

        // Support tickets: platform owner sees all, university user sees own created tickets
        try {
          const ticketQ = ownerFlag
            ? query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(50))
            : query(collection(db, 'supportTickets'), limit(50));
          if (ownerFlag) {
            const tSnap = await getDocs(ticketQ);
            setSupportTickets(
              tSnap.docs.map((d) => {
                const raw = d.data();
                return {
                  ...(raw as Omit<SupportTicket, 'createdAtIso'>),
                  createdAtIso: timestampToIso(raw.createdAt),
                };
              })
            );
          } else {
            const { where } = await import('firebase/firestore');
            const myTicketQ = query(
              collection(db, 'supportTickets'),
              where('createdByUid', '==', currentUser.uid),
              limit(30)
            );
            const tSnap = await getDocs(myTicketQ);
            setSupportTickets(
              tSnap.docs.map((d) => {
                const raw = d.data();
                return {
                  ...(raw as Omit<SupportTicket, 'createdAtIso'>),
                  createdAtIso: timestampToIso(raw.createdAt),
                };
              })
            );
          }
        } catch {
          setSupportTickets([]);
        }
      } catch (error) {
        console.error('Protected data load warning:', error);
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    testFirestoreConnection().then((ok) => {
      if (mounted) setCloudConnected(ok);
    });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!mounted) return;
      setUser(nextUser);

      if (nextUser) {
        // Ensure /users/{uid} exists cleanly
        try {
          const userRef = doc(db, 'users', nextUser.uid);
          const existingUser = await getDoc(userRef);
          if (!existingUser.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: nextUser.displayName || 'FundGrid User',
              email: nextUser.email || 'user@fundgrid.app',
              photoUrl: nextUser.photoURL || '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error('User profile sync error:', err);
        }

        // Check Platform Owner privilege
        let ownerMatch =
          Boolean(nextUser.emailVerified) &&
          nextUser.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL;
        if (!ownerMatch) {
          try {
            const adminSnap = await getDoc(doc(db, 'platformAdmins', nextUser.uid));
            ownerMatch = adminSnap.exists();
          } catch {
            ownerMatch = false;
          }
        }
        if (mounted) setIsPlatformOwner(ownerMatch);
      } else {
        setIsPlatformOwner(false);
        setStaffRole(null);
      }

      if (mounted) setAuthReady(true);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadPublicData(activeUniId);
      }
    });
    return () => {
      active = false;
    };
  }, [activeUniId, loadPublicData]);

  // Bounded real-time onSnapshot listeners for live Giving Day thermometer, leaderboards & donations
  useEffect(() => {
    if (!cloudSeeded) return;
    let mounted = true;

    let unsubCamp: (() => void) | undefined;
    let unsubPeer: (() => void) | undefined;
    let unsubMatch: (() => void) | undefined;
    let unsubDon: (() => void) | undefined;

    import('firebase/firestore').then(({ onSnapshot }) => {
      if (!mounted) return;
      unsubCamp = onSnapshot(
        query(collection(db, 'universities', activeUniId, 'campaigns'), limit(50)),
        (snap) => {
          if (!snap.empty) {
            setCampaigns(snap.docs.map((d) => d.data() as Campaign));
          }
        },
        (err) => {
          console.error('Live campaigns stream warning:', err);
        }
      );

      unsubPeer = onSnapshot(
        query(collection(db, 'universities', activeUniId, 'peerPages'), limit(50)),
        (snap) => {
          setPeerPages(snap.docs.map((d) => d.data() as PeerPage));
        },
        (err) => {
          console.error('Live peerPages stream warning:', err);
        }
      );

      unsubMatch = onSnapshot(
        query(collection(db, 'universities', activeUniId, 'matchingPools'), limit(50)),
        (snap) => {
          setMatchingPools(snap.docs.map((d) => d.data() as MatchingPool));
        },
        (err) => {
          console.error('Live matchingPools stream warning:', err);
        }
      );

      unsubDon = onSnapshot(
        query(
          collection(db, 'universities', activeUniId, 'donations'),
          orderBy('createdAt', 'desc'),
          limit(50)
        ),
        (snap) => {
          setDonations(
            snap.docs.map((d) => {
              const raw = d.data();
              return {
                ...(raw as Omit<DonationRecord, 'createdAtIso'>),
                createdAtIso: timestampToIso(raw.createdAt),
              };
            })
          );
        },
        (err) => {
          console.error('Live donations stream warning:', err);
        }
      );
    });

    return () => {
      mounted = false;
      unsubCamp?.();
      unsubPeer?.();
      unsubMatch?.();
      unsubDon?.();
    };
  }, [cloudSeeded, activeUniId]);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadProtectedData(user, activeUniId, cloudSeeded, isPlatformOwner);
      }
    });
    return () => {
      active = false;
    };
  }, [authReady, user, activeUniId, cloudSeeded, isPlatformOwner, loadProtectedData]);

  const signInWithGoogle = useCallback(async () => {
    const res = await signInWithPopup(auth, googleProvider);
    return res.user;
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const refreshPublicData = useCallback(
    async (targetUniId?: string) => {
      await loadPublicData(targetUniId || activeUniId);
    },
    [activeUniId, loadPublicData]
  );

  const refreshProtectedData = useCallback(
    async (targetUniId?: string) => {
      await loadProtectedData(user, targetUniId || activeUniId, cloudSeeded, isPlatformOwner);
    },
    [user, activeUniId, cloudSeeded, isPlatformOwner, loadProtectedData]
  );

  const initializeCloudData = useCallback(async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedFundGridDatabase(user.uid, user.email);
      setCloudSeeded(true);
      await loadPublicData(activeUniId);
      await loadProtectedData(user, activeUniId, true, isPlatformOwner);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'initializeCloudData');
    } finally {
      setSeeding(false);
    }
  }, [user, activeUniId, isPlatformOwner, loadPublicData, loadProtectedData]);

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        user,
        isPlatformOwner,
        staffRole,
        cloudConnected,
        cloudSeeded,
        loadingData,
        seeding,
        activeUniId,
        setActiveUniId,
        plans,
        universities,
        campaigns,
        peerPages,
        matchingPools,
        donations,
        donorRecords,
        reminderLogs,
        integrations,
        members,
        supportTickets,
        signInWithGoogle,
        signOut,
        refreshPublicData,
        refreshProtectedData,
        initializeCloudData,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFundGrid() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFundGrid must be used within FirebaseProvider');
  }
  return ctx;
}
