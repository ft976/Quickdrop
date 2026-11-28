import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReceivePane } from '@/components/ReceivePane';
import { SITE_DESCRIPTION, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Receiver',
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: '/receiver',
  },
  openGraph: {
    title: 'Receiver · QuickDrop',
    description: SITE_DESCRIPTION,
    url: `${SITE_URL}/receiver`,
  },
};

export default function ReceiverPage() {
  return (
    <Suspense fallback={null}>
      <ReceivePane />
    </Suspense>
  );
}
