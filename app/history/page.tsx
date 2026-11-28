import type { Metadata } from 'next';
import { HistoryPane } from '@/components/HistoryPane';
import { SITE_DESCRIPTION, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'History',
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: '/history',
  },
  openGraph: {
    title: 'History · QuickDrop',
    description: SITE_DESCRIPTION,
    url: `${SITE_URL}/history`,
  },
};

export default function HistoryPage() {
  return <HistoryPane />;
}
