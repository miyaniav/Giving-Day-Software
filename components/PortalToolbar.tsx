'use client';

import React from 'react';
import Link from 'next/link';
import { Building2, Globe, ShieldCheck, LogIn, LogOut, Database, CheckCircle2 } from 'lucide-react';
import { useFundGrid } from '@/components/FirebaseProvider';

interface PortalToolbarProps {
  currentPortal: 'public' | 'portal' | 'owner';
}

export function PortalToolbar({ currentPortal }: PortalToolbarProps) {
  const {
    user,
    isPlatformOwner,
    staffRole,
    universities,
    activeUniId,
    setActiveUniId,
    cloudSeeded,
    seeding,
    signInWithGoogle,
    signOut,
    initializeCloudData,
  } = useFundGrid();

  return (
    <div className="no-print bg-slate-100 border-b border-slate-200 text-xs text-slate-700">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-500 mr-1 whitespace-nowrap">Workspace:</span>
          <Link
            href="/"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
              currentPortal === 'public'
                ? 'bg-white text-slate-900 border border-slate-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Public Giving Site
          </Link>
          <Link
            href="/portal"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
              currentPortal === 'portal'
                ? 'bg-white text-slate-900 border border-slate-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            University Admin
          </Link>
          <Link
            href="/owner"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
              currentPortal === 'owner'
                ? 'bg-white text-slate-900 border border-slate-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Platform Owner
          </Link>

          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            |
          </span>

          <label className="inline-flex items-center gap-1.5">
            <span className="text-slate-500 whitespace-nowrap">Institution:</span>
            <select
              aria-label="Select active university"
              value={activeUniId}
              onChange={(e) => setActiveUniId(e.target.value)}
              className="bg-white border border-slate-300 rounded-md px-2 py-1 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.shortName} — {u.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2.5">
          {user && !cloudSeeded && isPlatformOwner && (
            <button
              type="button"
              disabled={seeding}
              onClick={initializeCloudData}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap transition-colors"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Syncing Cloud DB...' : 'Initialize Cloud Data'}
            </button>
          )}

          {cloudSeeded && (
            <span className="hidden md:inline-flex items-center gap-1 text-emerald-700 font-medium whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Cloud Synced
            </span>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <span className="text-slate-600 truncate max-w-[180px]">
                {user.displayName || user.email}
                {isPlatformOwner
                  ? ' · Owner'
                  : staffRole
                    ? ` · ${staffRole.replace('_', ' ')}`
                    : ''}
              </span>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-700 hover:text-slate-900 hover:bg-slate-50 whitespace-nowrap transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-900 text-white font-medium hover:bg-slate-800 whitespace-nowrap transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
