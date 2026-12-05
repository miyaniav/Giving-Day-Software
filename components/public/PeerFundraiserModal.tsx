'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, Users } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { useFundGrid } from '@/components/FirebaseProvider';
import type { Campaign, PeerPage, UniversityTenant } from '@/lib/types';

interface PeerFundraiserModalProps {
  university: UniversityTenant;
  campaigns: Campaign[];
  onClose: () => void;
  onCreated: (page: PeerPage) => void;
}

export function PeerFundraiserModal({
  university,
  campaigns,
  onClose,
  onCreated,
}: PeerFundraiserModalProps) {
  const { user, cloudSeeded, signInWithGoogle, refreshPublicData } = useFundGrid();

  const [campaignId, setCampaignId] = useState(campaigns[0]?.id || '');
  const [ambassadorName, setAmbassadorName] = useState(user?.displayName || '');
  const [affiliation, setAffiliation] = useState("Class of '20 Alumni");
  const [goalUsd, setGoalUsd] = useState('5000');
  const [story, setStory] = useState(
    `I am rallying friends and classmates to support ${university.shortName} students during Giving Day.`
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const goal = Number(goalUsd);
    if (!ambassadorName.trim() || ambassadorName.trim().length < 2) {
      setErrorMsg('Please enter your ambassador display name.');
      return;
    }
    if (story.trim().length < 10) {
      setErrorMsg('Please write a brief personal story (at least 10 characters).');
      return;
    }
    if (!Number.isFinite(goal) || goal < 100) {
      setErrorMsg('Please set a fundraising goal of at least $100.');
      return;
    }

    const peerId = `peer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newPage: PeerPage = {
      id: peerId,
      universityId: university.id,
      campaignId,
      creatorUid: user?.uid || 'preview_ambassador',
      ambassadorName: ambassadorName.trim().slice(0, 100),
      affiliation: affiliation.trim().slice(0, 80) || `${university.shortName} Ambassador`,
      story: story.trim().slice(0, 500),
      goalUsd: goal,
      raisedUsd: 0,
      donorCount: 0,
      status: 'active',
    };

    if (!cloudSeeded) {
      onCreated(newPage);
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

      await setDoc(doc(db, 'universities', university.id, 'peerPages', peerId), {
        ...newPage,
        creatorUid: activeUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await refreshPublicData(university.id);
      onCreated({ ...newPage, creatorUid: activeUser.uid });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `universities/${university.id}/peerPages/${peerId}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 mb-5">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {university.name} · Peer-to-Peer Toolkit
            </p>
            <h2 className="font-display text-xl font-semibold text-slate-900 mt-1">
              Launch Ambassador Campaign
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Supported University Fund
            </label>
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ambassador Name
              </label>
              <input
                type="text"
                value={ambassadorName}
                onChange={(e) => setAmbassadorName(e.target.value)}
                placeholder="Maya Lin '19"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chapter / Class Year
              </label>
              <input
                type="text"
                value={affiliation}
                onChange={(e) => setAffiliation(e.target.value)}
                placeholder="Class of '19 · Seattle"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Personal Goal (USD)
            </label>
            <input
              type="number"
              min={100}
              value={goalUsd}
              onChange={(e) => setGoalUsd(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Why I Give
            </label>
            <textarea
              rows={3}
              value={story}
              onChange={(e) => setStory(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{ backgroundColor: university.primaryColor }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-lg hover:opacity-95 disabled:opacity-60"
            >
              <Users className="w-3.5 h-3.5" />
              {submitting ? 'Publishing...' : 'Publish Ambassador Page'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
