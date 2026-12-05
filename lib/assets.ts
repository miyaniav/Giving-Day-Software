import type { StaticImageData } from 'next/image';
import heroUsc from '@/src/assets/images/hero_usc_campus_1796458454456.jpg';
import engineeringLab from '@/src/assets/images/campaign_engineering_lab_1796458455257.jpg';
import medicalResearch from '@/src/assets/images/campaign_medical_research_1796458455627.jpg';
import studentScholarships from '@/src/assets/images/campaign_student_scholarships_1796458455931.jpg';
import lakesideUniversity from '@/src/assets/images/campus_lakeside_university_1796458455895.jpg';

export type CampaignImageKey = 'hero_usc' | 'engineering' | 'medical' | 'scholarships' | 'lakeside';

export const CAMPAIGN_IMAGES: Record<CampaignImageKey, StaticImageData> = {
  hero_usc: heroUsc,
  engineering: engineeringLab,
  medical: medicalResearch,
  scholarships: studentScholarships,
  lakeside: lakesideUniversity,
};

export function getCampaignImage(key: CampaignImageKey | string): StaticImageData {
  if (key in CAMPAIGN_IMAGES) {
    return CAMPAIGN_IMAGES[key as CampaignImageKey];
  }
  return heroUsc;
}
