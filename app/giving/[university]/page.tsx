'use client';

import React, { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useFundGrid } from '@/components/FirebaseProvider';
import { PublicGivingPortal } from '@/components/public/PublicGivingPortal';

export default function UniversityGivingRoutePage() {
  const params = useParams<{ university: string }>();
  const { universities, setActiveUniId } = useFundGrid();

  useEffect(() => {
    const slug = params?.university;
    if (!slug) return;
    const match = universities.find((u) => u.slug === slug || u.id === slug);
    if (match) {
      setActiveUniId(match.id);
    }
  }, [params?.university, universities, setActiveUniId]);

  return <PublicGivingPortal />;
}
