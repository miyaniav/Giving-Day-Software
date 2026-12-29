import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL;

  // Avoid publishing localhost or a placeholder as the canonical site URL.
  if (!siteUrl) return [];

  return [
    {
      url: new URL('/', siteUrl).toString(),
      changeFrequency: 'weekly',
      priority: 1,
    },
  ];
}
