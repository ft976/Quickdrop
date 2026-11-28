import type { MetadataRoute } from 'next';
import { getCanonicalBaseUrl } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getCanonicalBaseUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/receiver', '/history'],
        disallow: ['/api/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
